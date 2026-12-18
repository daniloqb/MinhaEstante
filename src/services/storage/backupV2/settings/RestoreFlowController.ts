import type {BackupV2RestoreInspection} from '../restore/contracts';
import {restoreResolved} from '../restore/execution/contracts';
import type {RestoreExecutionRecord} from '../restore/execution/contracts';
import {eligible, phaseFor, type RestoreUiAdapter, type RestoreUiAnalysis, type RestoreUiLibrary, type RestoreUiPhase, type RestoreUiProgress} from './restoreModel';

export type RestoreUiError = 'archive' | 'manifest' | 'unsupported' | 'missing' | 'integrity' | 'limit' | 'source'
  | 'space' | 'environment' | 'stale' | 'conflict' | 'recovery' | 'worker' | 'journal' | 'operation' | 'inspection';
export function safeRestoreError(error: unknown): RestoreUiError | 'cancelled' {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  if (['CANCELLED', 'OPERATION_CANCELLED'].includes(code)) return 'cancelled';
  if (['PLAN_STALE', 'PLAN_MODIFIED', 'VERIFICATION_REQUIRED', 'AUTHORIZATION_REQUIRED', 'SOURCE_CHANGED', 'CATALOG_CHANGED'].includes(code)) return 'stale';
  if (['TARGET_NOT_EMPTY', 'CONFLICT', 'OPERATION_CONFLICT', 'PLAN_BLOCKED'].includes(code)) return 'conflict';
  if (['INTEGRITY_MISMATCH', 'INVALID_HASH', 'INVALID_RECEIPT', 'COMMITTED_DOMAIN_CHANGED'].includes(code)) return 'integrity';
  if (['ARCHIVE_INVALID', 'ZIP_READ_FAILED', 'INVALID_PATH', 'DUPLICATE_ENTRY', 'UNEXPECTED_ENTRY', 'INVALID_SIZE'].includes(code)) return 'archive';
  if (['MANIFEST_INVALID', 'INVALID_MANIFEST', 'INVALID_REFERENCE', 'NON_PORTABLE_FIELD'].includes(code)) return 'manifest';
  if (['UNSUPPORTED_VERSION', 'UNSUPPORTED_ENTRY', 'INCOMPATIBLE_VERSION'].includes(code)) return 'unsupported';
  if (code === 'MISSING_ENTRY') return 'missing';
  if (code === 'INSPECTION_CACHE_UNTRUSTED') return 'inspection';
  if (code === 'LIMIT_EXCEEDED') return 'limit';
  if (['INSUFFICIENT_SPACE', 'QUOTA_EXCEEDED'].includes(code)) return 'space';
  if (['ISOLATION_REQUIRED', 'ISOLATED_DEV_REQUIRED', 'CAPABILITY_UNAVAILABLE', 'PROVIDER_UNAVAILABLE', 'ATOMIC_MARKER_UNAVAILABLE'].includes(code)) return 'environment';
  if (['MEDIA_UNAVAILABLE', 'DIRECTORY_UNAVAILABLE', 'PERMISSION_REQUIRED', 'IO_FAILED'].includes(code)) return 'source';
  if (['RECOVERY_REQUIRED', 'COMMIT_OUTCOME_UNKNOWN', 'RECOVERY_REQUIRES_REVIEW', 'RECONCILIATION_REQUIRED',
    'COMMIT_RECEIPT_MISSING', 'COMMIT_RECEIPT_MISMATCH', 'CANCELLATION_REQUIRES_REVIEW', 'STAGING_RETAINED_NO_AUTOMATIC_REPLAY'].includes(code)) return 'recovery';
  if (code === 'WORKER_INTERRUPTED') return 'worker';
  if (code === 'JOURNAL_UNAVAILABLE') return 'journal';
  return 'operation';
}
export interface RestoreFlowState {
  phase: RestoreUiPhase; busy: boolean; source: string; consent: boolean; unknownSpaceConsent: boolean;
  preliminary?: BackupV2RestoreInspection; analysis?: RestoreUiAnalysis; record?: RestoreExecutionRecord;
  cancelling?:boolean; operations: RestoreExecutionRecord[]; library?: RestoreUiLibrary; progress?: RestoreUiProgress; error?: RestoreUiError;
}
/** Coordinates presentation only. All validation, authorization and writes stay in existing ports. */
export class BackupV2RestoreFlowController {
  private state: RestoreFlowState = {phase: 'empty', busy: false, source: '', consent: false, unknownSpaceConsent: false, operations: []};
  private listeners = new Set<() => void>();
  constructor(readonly adapter: RestoreUiAdapter) {}
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {this.listeners.add(listener); return () => {this.listeners.delete(listener);};};
  private update(patch: Partial<RestoreFlowState>) {this.state = {...this.state, ...patch}; this.listeners.forEach(f => f());}
  setConsent = (consent: boolean) => this.update({consent});
  setUnknownSpaceConsent = (unknownSpaceConsent: boolean) => this.update({unknownSpaceConsent});
  coverUnavailable = () => {
    if (this.state.library) this.update({library: {...this.state.library, integrity: 'unavailable',
      checks: {...this.state.library.checks, covers: 'unavailable'}}});
  };
  private onProgress = (progress: RestoreUiProgress) => this.update({progress,
    ...(this.state.phase === 'authorizing' && progress.stage !== 'authorizing' ? {phase: 'executing' as const} : {})});
  get canExecute() {
    const s = this.state, c = s.library?.catalog;
    return !s.busy && s.consent && !s.error && !!c && [c.books, c.attachments, c.positions, c.sessions, c.progress].every(x => x.length === 0)
      && s.operations.every(restoreResolved) && eligible(s.analysis, this.adapter.platform)
      && (s.analysis?.plan.space.destinationBudgetState !== 'unknown' || (this.adapter.platform === 'android' && s.unknownSpaceConsent));
  }
  private async action(phase: RestoreUiPhase, work: () => Promise<void>) {
    if (this.state.busy) return;
    this.update({busy: true, phase, error: undefined, cancelling:false, progress: {stage: phase, filesDone: 0, filesTotal: 0, bytesDone: 0, bytesTotal: 0, startedAt: Date.now(), cancelable: ['inspecting', 'verifying', 'authorizing'].includes(phase)}});
    try {await work();}
    catch (error) {
      const code = safeRestoreError(error);
      this.update({phase: code === 'cancelled' ? 'cancelled' : code === 'stale' ? 'stale' : 'failed',
        error: code === 'cancelled' ? undefined : code, consent: false, unknownSpaceConsent: false,
        ...(code === 'stale' ? {analysis: undefined} : {})});
    } finally {this.update({busy: false});}
  }
  private async readDestination() {
    this.update({library: undefined});
    const operations = await this.adapter.operations();
    // Do not silently retain a previous success when current destination access fails.
    const pending=operations.find(x=>!restoreResolved(x));
    this.update({operations, library: undefined,...(pending&&pending.operationId!==this.state.record?.operationId?{record:pending,phase:'interrupted' as const}:{})});
    this.update({library: await this.adapter.library()});
  }
  refresh = () => this.action(this.state.phase, async () => {
    await this.readDestination();
    const r = this.state.operations.find(x => !restoreResolved(x)) ?? this.state.operations[0];
    if (r) this.update({record: r, phase: phaseFor(undefined, r), consent: false, unknownSpaceConsent: false});
  });
  connect = () => this.action(this.state.phase, async () => {await this.adapter.connect?.(); await this.readDestination();});
  select = () => this.action('selecting', async () => {
    const pending=(await this.adapter.operations()).find(x=>!restoreResolved(x));
    if(pending){await this.readDestination();this.update({record:pending,phase:'interrupted'});return;}
    this.update({source:'',consent: false, unknownSpaceConsent: false, analysis: undefined, preliminary: undefined, record: undefined});
    const source = await this.adapter.select(); this.update({source: source.label, phase: 'selected'});
    if(this.adapter.autoInspect){this.update({phase:'inspecting',progress:{stage:'inspecting',filesDone:0,filesTotal:0,bytesDone:0,bytesTotal:0,startedAt:Date.now(),cancelable:true}});const preliminary=await this.adapter.inspect(this.onProgress);this.update({preliminary,phase:preliminary.validation==='not-verified'&&(preliminary.format==='v2'||preliminary.legacyContent)?'preliminary':preliminary.format==='legacy'?'blocked':preliminary.validation==='cancelled'?'cancelled':'failed'});}
  });
  inspect = () => this.action('inspecting', async () => {
    this.update({analysis: undefined, preliminary: undefined, consent: false, unknownSpaceConsent: false});
    const preliminary = await this.adapter.inspect(this.onProgress);
    this.update({preliminary, phase: preliminary.validation === 'cancelled' ? 'cancelled'
      : (preliminary.format === 'v2' || preliminary.legacyContent) && preliminary.validation === 'not-verified' ? 'preliminary' : preliminary.format === 'legacy' ? 'blocked' : 'failed'});
  });
  verify = () => this.action('verifying', async () => {
    this.update({analysis: undefined, consent: false, unknownSpaceConsent: false});
    const analysis = await this.adapter.analyze(this.onProgress);
    this.update({analysis, phase: phaseFor(analysis)});
    await this.readDestination();
  });
  execute = () => {
    if (!this.canExecute) return Promise.resolve();
    return this.action('authorizing', async () => {
      this.update({consent: false, unknownSpaceConsent: false});
      const record = await this.adapter.execute(this.onProgress);
      this.update({record, phase: phaseFor(undefined, record)});
      await this.readDestination();
    });
  };
  recover = (id: string) => this.action('executing', async () => {
    this.update({consent: false, unknownSpaceConsent: false, analysis: undefined});
    const record = await this.adapter.recover(id);
    this.update({record, phase: phaseFor(undefined, record)});
    await this.readDestination();
  });
  cancelOperation = (id:string) => this.action('executing',async()=>{
    if(!this.adapter.cancelOperation)return;
    this.update({consent:false,analysis:undefined,unknownSpaceConsent:false});
    const record=await this.adapter.cancelOperation(id);
    this.update({record,phase:phaseFor(undefined,record)});await this.readDestination();
  });
  retireInspectionCache = () => this.action('review',async()=>{
    if(!this.adapter.retireInspectionCache)return;
    try {await this.adapter.retireInspectionCache();}
    catch(error){await this.readDestination();throw error;}
    const preliminary=await this.adapter.inspect(this.onProgress);
    this.update({preliminary,phase:preliminary.validation==='not-verified'?'preliminary':'failed'});
  });
  cancel = () => {if (this.state.busy && this.state.progress?.cancelable && !this.state.cancelling) {
    this.update({cancelling:true,progress:{...this.state.progress,cancelable:false}});this.adapter.cancel();
  }};
}
