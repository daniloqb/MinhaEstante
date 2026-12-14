import {createRoot} from 'react-dom/client';
import {androidRestoreSession} from './session';
import {createIsolatedAndroidRestore} from '../../services/storage/backupV2/restore/execution/android/runtime';
import {AndroidSafPlugin} from '../../services/storage/digital/android/bridge';
import {CoverStorageService} from '../../services/storage/coverStorageService';
import {RestoreApp, type RestoreUiAdapter} from '../backupRestoreUi/RestoreApp';
import {RestoreProgressTracker, type RestoreUiAnalysis, type RestoreUiProgress} from '../backupRestoreUi/model';
import {inspectedInventory} from '../backupCycle/inspection';
import {SyntheticExportPanel} from './SyntheticExportPanel';
import {createSyntheticAndroidExporter, NativeSyntheticExport} from '../../services/storage/backupV2/android/SyntheticExportRuntime';
import type {RestoreStagingReceipt} from '../../services/storage/backupV2/restore/execution/contracts';
import {selectedCatalog, semanticInventory} from '../backupCycle/semantic';
import type {DigitalBackupOptions} from '../../services/storage/backupV2/contracts';

let source: string | undefined, analysis: RestoreUiAnalysis | undefined;
let abort = new AbortController(), progress: ((p: RestoreUiProgress) => void) | undefined;
const tracker = new RestoreProgressTracker(), targetKey = 'restore-android-target';
const session = androidRestoreSession(() => localStorage.getItem(targetKey),
  id => createIsolatedAndroidRestore(id, async point => progress?.(tracker.checkpoint(point))));
const ensure = () => session.ensure();
async function readNativeCover(receipt: RestoreStagingReceipt) {
  if (!receipt.coverReference) throw Error('COVER_UNAVAILABLE');
  const data = await CoverStorageService.readCoverBinary(receipt.coverReference);
  if (!data) throw Error('COVER_UNAVAILABLE');
  const raw = atob(data), bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
  return new Blob([bytes], {type: receipt.intent.format === 'png' ? 'image/png' : receipt.intent.format === 'webp' ? 'image/webp' : 'image/jpeg'});
}
function inspectionProgress(p: (event: RestoreUiProgress) => void, startedAt: number) {
  return (e: {state: string; files: number; totalFiles: number; bytes: number}) => p({stage: e.state,
    filesDone: e.files, filesTotal: e.totalFiles, bytesDone: e.bytes, bytesTotal: 0, startedAt, cancelable: true});
}
const adapter: RestoreUiAdapter = {
  platform: 'android',
  async connect() {
    if (session.exists()) {await ensure(); return;}
    const selected = await AndroidSafPlugin.selectDirectory({interaction: 'user-initiated'});
    if (selected.status !== 'success') throw Object.assign(Error('DIRECTORY_UNAVAILABLE'), {code: 'DIRECTORY_UNAVAILABLE'});
    // Persist identity BEFORE preparation. Opening failure must never silently switch targets.
    localStorage.setItem(targetKey, crypto.randomUUID()); await ensure();
  },
  async select() {const r = await ensure(), selected = await r.select(); source = selected.sourceToken; analysis = undefined; return {label: 'ZIP · SAF'};},
  async inspect(p) {
    const r = await ensure(); if (!source) throw Object.assign(Error('SOURCE_REQUIRED'), {code: 'SOURCE_REQUIRED'});
    abort = new AbortController(); return r.planner.inspect(source, {complete: false, signal: abort.signal, onProgress: inspectionProgress(p, Date.now())});
  },
  async analyze(p) {
    const r = await ensure(); if (!source) throw Object.assign(Error('SOURCE_REQUIRED'), {code: 'SOURCE_REQUIRED'});
    abort = new AbortController(); analysis = await r.planner.analyze(source, `ui-android-${crypto.randomUUID()}`,
      {complete: true, signal: abort.signal, onProgress: inspectionProgress(p, Date.now())}); return analysis;
  },
  async execute(p) {
    progress = p; const r = await ensure(); if (!source || !analysis) throw Object.assign(Error('PLAN_REQUIRED'), {code: 'PLAN_REQUIRED'});
    tracker.reset(analysis.inspection); abort = new AbortController();
    const auth = await r.authorize(source, analysis.plan, 'allow-bounded-synthetic-attempt-with-unknown-saf-space', abort.signal);
    return r.executor.execute(auth, {signal: abort.signal});
  },
  cancel() {abort.abort();},
  async operations() {return session.exists() ? (await ensure()).journal.list() : [];},
  async recover(id) {return (await ensure()).recover(id);},
  async library() {
    if (!session.exists()) return undefined;
    return (await ensure()).inspectLibrary(readNativeCover);
  },
};
async function openExportTarget(targetId: string) {
  const choices = await NativeSyntheticExport.catalogChoices();
  if (choices.status !== 'success' || !choices.value.targets.includes(targetId)) throw Error('ISOLATION_REQUIRED');
  const runtime = await createIsolatedAndroidRestore(targetId);
  let exporter: Awaited<ReturnType<typeof createSyntheticAndroidExporter>> | undefined;
  try {
    exporter = await createSyntheticAndroidExporter(runtime);
    const observed = await exporter.observe(), opened = exporter;
    return {...exporter, inventory: (options: DigitalBackupOptions) => semanticInventory(selectedCatalog(observed.snapshot, options), observed.observations),
      close: async () => {try {await opened.close();} finally {await runtime.close();}}};
  } catch(error) {await exporter?.close().catch(() => undefined); await runtime.close(); throw error;}
}
createRoot(document.getElementById('root')!).render(<><RestoreApp adapter={adapter}/><SyntheticExportPanel
  choices={async () => {const r = await NativeSyntheticExport.catalogChoices(); if (r.status !== 'success') throw Error('ISOLATION_REQUIRED'); return r.value.targets;}}
  open={openExportTarget} recoveryBridge={NativeSyntheticExport}/></>);
Object.assign(window, {androidRestoreUi: {operations: adapter.operations, cancel: adapter.cancel,
  // Read-only evidence for isolated restoretest validation; no execution capability is exposed.
  inventory: async () => {const value = await adapter.library(); return value ? inspectedInventory(value, await adapter.operations()) : undefined;},
}});
