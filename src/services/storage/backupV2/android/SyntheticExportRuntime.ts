import {Capacitor, registerPlugin} from '@capacitor/core';
import type {IDatabaseService} from '../../../database/types';
import type {NativeExportBridge} from './NativeExportDestination';
import {NativeExportDestination, validateNativeSourcesWithBridge} from './NativeExportDestination';
import {BackupV2ExportCoordinator} from '../export/BackupV2ExportCoordinator';
import {BackupCatalogRepository} from '../export/catalog';
import {BackupExportJournal} from '../export/journal';
import {ExportFailure, type NativeExportCover, type PreparedExport} from '../export/types';
import {IndexedDbStore, type DurableRecordStore} from '../../web/IndexedDbStore';
import {BackupService} from '../../backupService';
import {BookRepository} from '../../../database/bookRepository';
import type {FileObservation} from '../../../../dev/backupCycle/semantic';
import {assertNativeRestoreSource} from '../restore/execution/android/runtime';
import type {ExportRecoveryBridge} from './ExportRecovery';
import {ANDROID_BACKUP_CAPACITY} from './capacity';

type Reply<T> = {status: 'success'; value: T} | {status: 'error'; code: string};
interface SourceProof {
  targetId: string; sessionToken: string; revision: string; books: number; attachments: number; expiresInMs: number;
  categories: {ebooks: number; audiobooks: number};
  journals: {restore: 'RECONCILED' | 'LEGACY_COMPLETED' | 'EMPTY_CREATED'; media: 'COMPLETED'; exports: ('completed' | 'failed' | 'cancelled' | 'abandoned')[]};
}
export interface SyntheticExportBridge extends NativeExportBridge, ExportRecoveryBridge {
  catalogChoices(): Promise<Reply<{targets: string[]}>>;
  openSource(request: {targetId: string}): Promise<Reply<SourceProof>>;
  closeSource(request: {targetId: string; sessionToken: string}): Promise<Reply<unknown>>;
  revalidateSource(request: {targetId: string; sessionToken: string}): Promise<Reply<{current: true}>>;
  coverMetadata(request: {targetId: string; sessionToken: string; bookUuid: string}): Promise<Reply<{cover: NativeExportCover | null}>>;
  inspectSource(request: {targetId: string; sessionToken: string}): Promise<Reply<{observations: FileObservation[]}>>;
}
export const NativeSyntheticExport = registerPlugin<SyntheticExportBridge>('SyntheticBackupExport');
function value<T>(reply: Reply<T>): T {
  if (reply.status === 'success') return reply.value;
  const code = ['CONFLICT','SESSION_EXPIRED','INVALID_SESSION','OWNERSHIP_MISMATCH'].includes(reply.code) ? 'CONFLICT'
    : reply.code === 'ISOLATION_REQUIRED' ? 'CAPABILITY_UNAVAILABLE'
    : ['RECOVERY_REQUIRED','PERMISSION_REQUIRED','MEDIA_UNAVAILABLE','INTEGRITY_MISMATCH','LIMIT_EXCEEDED','CANCELLED'].includes(reply.code) ? reply.code : 'IO_FAILED';
  throw new ExportFailure(code as ConstructorParameters<typeof ExportFailure>[0]);
}
/** Session credentials are injected AFTER caller arguments. Never infer a DB/SAF path from JavaScript. */
export function scopedSyntheticExportBridge(native: SyntheticExportBridge, proof: Pick<SourceProof, 'targetId' | 'sessionToken'>): NativeExportBridge {
  const invoke = (method: keyof NativeExportBridge, request: object = {}) =>
    (native[method] as (request: object) => Promise<unknown>)({...request, ...proof});
  return {
    capabilities: () => invoke('capabilities') as ReturnType<NativeExportBridge['capabilities']>,
    diagnoseChromeExternal: () => invoke('diagnoseChromeExternal') as ReturnType<NativeExportBridge['diagnoseChromeExternal']>,
    selectChromeExternalDiagnostic: request => invoke('selectChromeExternalDiagnostic', request) as ReturnType<NativeExportBridge['selectChromeExternalDiagnostic']>,
    setDiagnosticFault: request => invoke('setDiagnosticFault', request) as ReturnType<NativeExportBridge['setDiagnosticFault']>,
    validateSources: request => invoke('validateSources', request) as ReturnType<NativeExportBridge['validateSources']>,
    selectDestination: request => invoke('selectDestination', request) as ReturnType<NativeExportBridge['selectDestination']>,
    stageMetadata: request => invoke('stageMetadata', request) as ReturnType<NativeExportBridge['stageMetadata']>,
    write: request => invoke('write', request) as ReturnType<NativeExportBridge['write']>,
    confirm: request => invoke('confirm', request) as ReturnType<NativeExportBridge['confirm']>,
    cancel: request => invoke('cancel', request) as ReturnType<NativeExportBridge['cancel']>,
    abandon: request => invoke('abandon', request) as ReturnType<NativeExportBridge['abandon']>,
    unfinished: () => invoke('unfinished') as ReturnType<NativeExportBridge['unfinished']>,
    addListener: (event, callback) => native.addListener(event, callback),
  };
}
export async function createSyntheticAndroidExporter(runtime: {targetId: string; db: IDatabaseService},
  native: SyntheticExportBridge = NativeSyntheticExport) {
  if (!__ATTACHMENTS_DEV_BUILD__ || Capacitor.getPlatform() !== 'android' || !Capacitor.isPluginAvailable('SyntheticBackupExport')) throw new ExportFailure('CAPABILITY_UNAVAILABLE');
  try {assertNativeRestoreSource(runtime);} catch {throw new ExportFailure('CAPABILITY_UNAVAILABLE');}
  const opened = value(await native.openSource({targetId: runtime.targetId}));
  const credentials = {targetId: runtime.targetId, sessionToken: opened.sessionToken};
  if (opened.targetId !== runtime.targetId) {await native.closeSource(credentials); throw new ExportFailure('CAPABILITY_UNAVAILABLE');}
  const bridge = scopedSyntheticExportBridge(native, credentials);
  const catalog = new BackupCatalogRepository(runtime.db);
  const assertCurrent = async () => {value(await native.revalidateSource(credentials));};
  const backend = new IndexedDbStore(`minhaestante-synthetic-export-${runtime.targetId}`);
  const checkRecord = <T,>(record: T) => {
    if (!record || typeof record !== 'object' || !('sourceTargetId' in record) || record.sourceTargetId !== runtime.targetId) throw new ExportFailure('RECOVERY_REQUIRED');
    return record;
  };
  const records: DurableRecordStore = {
    async get<T>(key: string) {const r = await backend.get<T>(key); return r === undefined ? undefined : checkRecord(r);},
    async put<T>(key: string, record: T) {await backend.put(key, {...record, sourceTargetId: runtime.targetId, sourceRevision: opened.revision});},
    async list<T>(prefix: string) {return (await backend.list<T>(prefix)).map(checkRecord);},
    async compareAndSet() {throw new ExportFailure('CAPABILITY_UNAVAILABLE');},
  };
  const journal = new BackupExportJournal(records);
  const coordinator = new BackupV2ExportCoordinator({
    catalog: {async read(signal) {await assertCurrent(); const snapshot = await catalog.read(signal); await assertCurrent(); return snapshot;}},
    readCover: async book => {await assertCurrent(); return value(await native.coverMetadata({...credentials, bookUuid: book.uuid!})).cover;},
    validateMedia: plan => validateNativeSourcesWithBridge(plan, bridge), journal, maxBytes: ANDROID_BACKUP_CAPACITY.maxBytes,
  });
  return {
    coordinator, proof: {targetId: opened.targetId, revision: opened.revision, books: opened.books, attachments: opened.attachments,
      categories: opened.categories, journals: opened.journals},
    async select(plan: PreparedExport) {
      value(await bridge.selectDestination({operationId: plan.manifest.backupId, interaction: 'user-initiated'}));
      return new NativeExportDestination(plan.manifest.backupId, bridge);
    },
    // Native receipts are authoritative for SAF. Retain old JS checkpoints for audit;
    // a reconciled native operation must not be presented as unresolved by its stale JS mirror.
    unfinished: async () => value(await native.reviewExportOperations({targetId: runtime.targetId})).operations.filter(r => !['completed','abandoned'].includes(r.stage)),
    async observe() {
      await assertCurrent(); const snapshot = await catalog.read();
      const {observations} = value(await native.inspectSource(credentials)); await assertCurrent();
      return {snapshot, observations};
    },
    async legacy() {
      await assertCurrent(); BackupService.setRepository(new BookRepository(runtime.db));
      try {const result = await BackupService.exportZipBackup(); await assertCurrent(); return result;}
      finally {BackupService.setRepository(null);}
    },
    close: async () => {value(await native.closeSource(credentials));},
  };
}
