import {createRoot} from 'react-dom/client';
import {RestoreApp, type RestoreUiAdapter} from '../backupRestoreUi/RestoreApp';
import {RestoreProgressTracker, type RestoreUiAnalysis, type RestoreUiProgress} from '../backupRestoreUi/model';
import {inspectedInventory} from '../backupCycle/inspection';

const key = 'restore-execution-synthetic-43b-id', prior = localStorage.getItem(key);
const id = prior && /^[a-f0-9-]{36}$/.test(prior) ? prior : crypto.randomUUID();
localStorage.setItem(key, id);
const worker = new Worker(new URL('./execution.worker.ts', import.meta.url), {type: 'module'});
const tracker = new RestoreProgressTracker();
let serial = 0, progress: ((p: RestoreUiProgress) => void) | undefined, inspection: RestoreUiAnalysis['inspection'] | undefined;
const pending = new Map<number, {resolve: (v: unknown) => void; reject: (e: Error) => void}>();
worker.onmessage = e => {
  if (e.data.type === 'progress') {progress?.(e.data.value); return;}
  if (e.data.type === 'checkpoint') {progress?.(tracker.checkpoint(e.data.point)); return;}
  const p = pending.get(e.data.requestId); if (!p) return; pending.delete(e.data.requestId);
  if (e.data.type === 'complete') p.resolve(e.data.value); else p.reject(Object.assign(Error(e.data.code), {code: e.data.code}));
};
worker.onerror = () => {for (const p of pending.values()) p.reject(Object.assign(Error('WORKER_INTERRUPTED'), {code: 'WORKER_INTERRUPTED'})); pending.clear();};
const call = <T,>(command: string, payload: Record<string, unknown> = {}, onProgress?: typeof progress) => new Promise<T>((resolve, reject) => {
  progress = onProgress; const requestId = ++serial;
  pending.set(requestId, {resolve: value => resolve(value as T), reject}); worker.postMessage({command, id, requestId, ...payload});
});
const pick = () => new Promise<File>((resolve, reject) => {
  const input = document.createElement('input'); input.type = 'file'; input.accept = '.zip,application/zip'; input.hidden = true;
  input.dataset.testid = 'zip-input'; document.body.append(input);
  input.onchange = () => {const file = input.files?.[0]; input.remove(); if (file) resolve(file); else reject(Object.assign(Error('CANCELLED'), {code: 'CANCELLED'}));};
  input.addEventListener('cancel', () => {input.remove(); reject(Object.assign(Error('CANCELLED'), {code: 'CANCELLED'}));}, {once: true}); input.click();
});
const adapter: RestoreUiAdapter = {
  platform: 'web', async select() {const file = await pick(); inspection = undefined; return call('ui-select', {file});},
  inspect: p => call('ui-inspect', {}, p),
  async analyze(p) {const value = await call<RestoreUiAnalysis>('ui-analyze', {}, p); inspection = value.inspection; return value;},
  async execute(p) {tracker.reset(inspection); await call('ui-authorize', {}, p); return call('ui-execute', {}, p);},
  cancel() {worker.postMessage({type: 'cancel'});}, operations: () => call('ui-operations'),
  recover: operationId => call('ui-recover', {operationId}), library: () => call('ui-library'),
};
createRoot(document.getElementById('root')!).render(<RestoreApp adapter={adapter}/>);
// DEV-only fixture/proof ports. UI validation selects this File through the real file input.
const legacy = {run: () => call('run'), proof: async () => ({...await call<object>('proof'), standalone: matchMedia('(display-mode: standalone)').matches, offline: !navigator.onLine}), cancel: adapter.cancel};
Object.assign(window, {restoreExecutionTest: legacy, restoreExecutionUi: {
  fixture: async () => (await call<{file: File}>('ui-fixture')).file,
  operations: adapter.operations, library: adapter.library, recover: adapter.recover,
  inventory: async () => {const value = await adapter.library(); return value ? inspectedInventory(value, await adapter.operations()) : undefined;},
}});
