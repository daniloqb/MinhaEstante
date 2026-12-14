import {restoreContent} from '../restore/contracts';
import type {BackupV2RestoreInspection, BackupV2RestorePlan} from '../restore/contracts';
import {restoreResolved} from '../restore/execution/contracts';
import type {RestoreExecutionRecord, RestoreExecutionState} from '../restore/execution/contracts';
import type {RestoredLibraryInspection} from '../restore/execution/inspection';
import {ANDROID_BACKUP_CAPACITY} from '../android/capacity';
import {exceedsRestoreCapacity} from './capabilities';

export type RestoreUiPhase = 'empty' | 'selecting' | 'selected' | 'inspecting' | 'preliminary' | 'verifying' | 'verified'
  | 'blocked' | 'stale' | 'authorizing' | 'executing' | 'cancelled' | 'failed' | 'interrupted' | 'review' | 'complete';
export interface RestoreUiProgress {stage: string; filesDone: number; filesTotal: number; bytesDone: number; bytesTotal: number; startedAt: number; cancelable: boolean}
export interface RestoreUiAnalysis {inspection: BackupV2RestoreInspection; plan: BackupV2RestorePlan; covers?: Record<string, Blob>}
export type RestoreUiLibrary = RestoredLibraryInspection;
export interface RestoreUiOperation {operationId: string; state: RestoreExecutionState; files: number; verified: number; bytes: number; commit: boolean; reconciled: boolean; review: boolean; error?: string}
export interface RestoreUiAdapter {
  platform: 'web' | 'android'; autoInspect?: boolean; connect?(): Promise<void>;
  select(): Promise<{label: string}>;
  inspect(onProgress: (p: RestoreUiProgress) => void): Promise<BackupV2RestoreInspection>;
  analyze(onProgress: (p: RestoreUiProgress) => void): Promise<RestoreUiAnalysis>;
  execute(onProgress: (p: RestoreUiProgress) => void): Promise<RestoreExecutionRecord>;
  cancelOperation?(id:string):Promise<RestoreExecutionRecord>;
  retireInspectionCache?():Promise<void>;
  cancel(): void; operations(): Promise<RestoreExecutionRecord[]>;
  recover(id: string): Promise<RestoreExecutionRecord>; library(): Promise<RestoreUiLibrary | undefined>;
}
export const checkpointStage = (point: string): Pick<RestoreUiProgress, 'stage' | 'cancelable'> => {
  if (point === 'before-intent' || point === 'after-intent') return {stage: 'durable-intent', cancelable: true};
  if (point === 'before-staging' || point === 'after-copy') return {stage: 'staging', cancelable: true};
  if (point === 'before-file-verification' || point === 'after-file-verification') return {stage: 'file-verification', cancelable: true};
  if (point === 'after-files') return {stage: 'files-verified', cancelable: true};
  if (point === 'before-commit' || point.startsWith('commit-')) return {stage: 'domain-commit', cancelable: false};
  if (point === 'after-commit') return {stage: 'receipt-confirmed', cancelable: false};
  if (point === 'reconciling') return {stage: 'reconciling', cancelable: false};
  return {stage: 'working', cancelable: true};
};
/** Counts acknowledged files, not an estimated transfer percentage. */
export class RestoreProgressTracker {
  private sizes: number[] = []; private copied = 0; private verified = 0; private startedAt = Date.now();
  reset(inspection?: BackupV2RestoreInspection) {
    const content=inspection?restoreContent(inspection):undefined;
    this.sizes = [...content?.covers ?? [], ...content?.media.filter(m => m.state === 'included') ?? []].map(x => x.sizeBytes ?? 0);
    this.copied = 0; this.verified = 0; this.startedAt = Date.now();
  }
  checkpoint(point: string): RestoreUiProgress {
    if (point === 'after-copy') this.copied++;
    if (point === 'after-file-verification') this.verified++;
    const stage = checkpointStage(point), done = stage.stage === 'file-verification' ? this.verified : this.copied;
    return {...stage, filesDone: Math.min(done, this.sizes.length), filesTotal: this.sizes.length,
      bytesDone: this.sizes.slice(0, done).reduce((a, b) => a + b, 0), bytesTotal: this.sizes.reduce((a, b) => a + b, 0), startedAt: this.startedAt};
  }
}
export function summarizeOperation(r: RestoreExecutionRecord): RestoreUiOperation {
  return {operationId: r.operationId, state: r.state, files: r.files.length, verified: retainedFiles(r).verified ? r.receipts.length : 0,
    bytes: r.files.reduce((n, f) => n + f.sizeBytes, 0), commit: !!r.commit, reconciled: r.state === 'RECONCILED', review: r.state === 'NEEDS_REVIEW', ...(r.error ? {error: r.error} : {})};
}
export function phaseFor(analysis?: RestoreUiAnalysis, record?: RestoreExecutionRecord): RestoreUiPhase {
  if (record) {
    if (record.state === 'RECONCILED') return 'complete'; if (record.state === 'NEEDS_REVIEW') return 'review';
    if (record.state === 'CANCELLED') return restoreResolved(record)?'cancelled':'interrupted'; if (record.state === 'INTERRUPTED') return 'interrupted';
    if (record.state === 'FAILED') return 'failed'; return 'interrupted';
  }
  if (!analysis) return 'empty';
  if (analysis.inspection.validation === 'cancelled') return 'cancelled';
  return analysis.inspection.validation === 'verified' ? (analysis.plan.readiness === 'blocked' ? 'blocked' : 'verified') : 'failed';
}
// Recovery consults the atomic receipt even when a post-commit checkpoint was lost.
export const canRecover = (r: RestoreExecutionRecord) => !restoreResolved(r) && (!!r.commit || ['DOMAIN_COMMITTING','DOMAIN_COMMITTED'].includes(r.state));
export const retainedFiles = (r: RestoreExecutionRecord) => ({count: r.receipts.length, planned: r.files.length,
  bytes: r.receipts.reduce((n, x) => n + x.intent.sizeBytes, 0),
  verified: ['FILES_VERIFIED', 'DOMAIN_COMMITTING', 'DOMAIN_COMMITTED', 'RECONCILED'].includes(r.state),
  linked: !!r.commit, reconciled: r.state === 'RECONCILED', review: r.state === 'NEEDS_REVIEW'});
export function eligible(analysis: RestoreUiAnalysis | undefined, platform: 'web' | 'android') {
  if (!analysis || analysis.inspection.validation !== 'verified' || analysis.plan.mode !== 'empty-library' || analysis.plan.conflicts.length) return false;
  if (platform === 'android' && (exceedsRestoreCapacity(analysis.inspection, ANDROID_BACKUP_CAPACITY)
    || (analysis.plan.source?.sizeBytes ?? Infinity) > ANDROID_BACKUP_CAPACITY.maxZipBytes
    || analysis.plan.totalUncompressedBytes > ANDROID_BACKUP_CAPACITY.maxBytes)) return false;
  if (analysis.plan.readiness !== 'blocked') return analysis.plan.blockers.length === 0;
  return platform === 'android' && analysis.plan.blockers.length > 0 && analysis.plan.blockers.every(b => b.code === 'UNKNOWN_SPACE')
    && analysis.plan.space.privateBudgetState === 'sufficient' && analysis.plan.space.destinationBudgetState === 'unknown';
}
