/// <reference lib="webworker" />
import { inspectRestoreZip } from '../inspectZip';
import type { RestoreInspectionOptions } from '../contracts';
const scope = self as unknown as DedicatedWorkerGlobalScope;
const stop = new AbortController(); let started = false;
scope.onmessage = event => {
  if (event.data.type === 'cancel') { stop.abort(); return; }
  if (started) return;
  started = true;
  void inspectRestoreZip(event.data.blob, { complete: event.data.complete, signal: stop.signal,
    onProgress: (progress: Parameters<NonNullable<RestoreInspectionOptions['onProgress']>>[0]) => scope.postMessage({ type: 'progress', progress }) })
    .then(inspection => scope.postMessage({ type: 'complete', inspection }))
    .catch(() => scope.postMessage({ type: 'failed' }));
};
