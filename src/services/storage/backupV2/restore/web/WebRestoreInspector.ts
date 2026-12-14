import type { BackupV2RestoreInspection, RestoreInspectionOptions } from '../contracts';
import { WEB_RESTORE_LIMITS } from '../contracts';
import { failedRestoreInspection, RestoreFailure } from '../validation';

/** A received local File/Blob works independently of external export support. No OPFS writes. */
export function inspectWebRestoreZip(blob: Blob, options: RestoreInspectionOptions = {},
  createWorker = () => new Worker(new URL('./inspect.worker.ts', import.meta.url), { type: 'module' })): Promise<BackupV2RestoreInspection> {
  if (options.signal?.aborted) return Promise.resolve(failedRestoreInspection(new RestoreFailure('CANCELLED')));
  let worker: Worker;
  try { worker = createWorker(); } catch { return Promise.resolve(failedRestoreInspection(new RestoreFailure('CAPABILITY_UNAVAILABLE'))); }
  return new Promise(resolve => {
    let settled = false, abortTimer: ReturnType<typeof setTimeout> | undefined;
    const timeout = setTimeout(() => finish(failedRestoreInspection(new RestoreFailure('LIMIT_EXCEEDED'))), WEB_RESTORE_LIMITS.maxProcessingMs + 5000);
    const finish = (result: BackupV2RestoreInspection) => {
      if (settled) return; settled = true; clearTimeout(timeout); clearTimeout(abortTimer);
      options.signal?.removeEventListener('abort', cancel); worker.terminate();
      resolve(options.signal?.aborted ? failedRestoreInspection(new RestoreFailure('CANCELLED')) : result);
    };
    const cancel = () => {
      if (settled || abortTimer) return;
      abortTimer = setTimeout(() => finish(failedRestoreInspection(new RestoreFailure('CANCELLED'))), 1000);
      try { worker.postMessage({ type: 'cancel' }); } catch { finish(failedRestoreInspection(new RestoreFailure('CANCELLED'))); }
    };
    options.signal?.addEventListener('abort', cancel, { once: true });
    worker.onerror = () => finish(failedRestoreInspection(new RestoreFailure('IO_FAILED')));
    worker.onmessageerror = () => finish(failedRestoreInspection(new RestoreFailure('IO_FAILED')));
    worker.onmessage = event => {
      if (settled) return;
      if (event.data.type === 'progress') { options.onProgress?.(event.data.progress); return; }
      finish(options.signal?.aborted ? failedRestoreInspection(new RestoreFailure('CANCELLED')) : event.data.type === 'complete'
        ? event.data.inspection : failedRestoreInspection(new RestoreFailure('IO_FAILED')));
    };
    try { worker.postMessage({ type: 'start', blob, complete: options.complete !== false }); if (options.signal?.aborted) cancel(); }
    catch { finish(failedRestoreInspection(new RestoreFailure('CAPABILITY_UNAVAILABLE'))); }
  });
}
