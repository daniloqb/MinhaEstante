import {validateIsolatedLegacyEvidence} from '../legacy';
import { registerPlugin } from '@capacitor/core';
import type { BackupIssue } from '../../contracts';
import { ANDROID_RESTORE_LIMITS } from '../contracts';
import type { BackupV2RestoreInspection, RestoreInspectionEvidence, RestoreInspectionOptions } from '../contracts';
import { checkRestoreCancelled, failedRestoreInspection, RestoreFailure, validateRestoreEvidence } from '../validation';
import { validateRestoreInventory } from '../validation';
import type {PluginListenerHandle} from '@capacitor/core';

type Result<T> = { status: 'success'; value: T } | { status: 'error'; code: string };
interface Bridge {
  retireUntrustedCache(request:{intent:'retire-inactive-inspection'}):Promise<Result<{retired:number;evidencePreserved:boolean}>>;
  addListener?(event: 'inspectionProgress', listener: (event: {operationId: string; bytes: number; files: number; totalFiles: number}) => void): Promise<PluginListenerHandle>;
  capabilities(): Promise<Result<{ enabled: boolean; temporaryAvailableBytes: number }>>;
  legacySource(request: {sourceToken: string}): Promise<Result<{url: string; sizeBytes: number; sha256: string}>>;
  selectSource(request: { interaction: 'user-initiated' }): Promise<Result<{ sourceToken: string }>>;
  prepare(request: { sourceToken: string; operationId: string }): Promise<Result<RestoreInspectionEvidence>>;
  verify(request: { operationId: string }): Promise<Result<RestoreInspectionEvidence>>;
  cancel(request: { operationId: string }): Promise<Result<unknown>>;
}
export const NativeRestoreInspection = registerPlugin<Bridge>('BackupV2RestoreInspection');
const codes = new Set(['ARCHIVE_INVALID','INVALID_REFERENCE','INVALID_PATH','INVALID_SIZE','DUPLICATE_ENTRY','MISSING_ENTRY','UNSUPPORTED_ENTRY',
  'UNEXPECTED_ENTRY','INTEGRITY_MISMATCH','LIMIT_EXCEEDED','MEDIA_UNAVAILABLE','CONFLICT','CAPABILITY_UNAVAILABLE','INSUFFICIENT_SPACE','PERMISSION_REQUIRED','IO_FAILED','OPERATION_CONFLICT','CANCELLED','RECOVERY_REQUIRED','INSPECTION_CACHE_UNTRUSTED']);
export function unwrapRestoreNative<T>(value: Result<T>): T {
  if (value.status === 'success') return value.value;
  throw new RestoreFailure((codes.has(value.code) ? value.code : 'IO_FAILED') as BackupIssue['code']);
}
/** Session token remains outside plans. Each reinspection fingerprints the CURRENT SAF source;
 * only identical bytes may reuse an owned, read-only private snapshot. */
export async function inspectNativeRestoreZip(sourceToken: string, options: RestoreInspectionOptions & {isolatedLegacy?: boolean} = {}): Promise<BackupV2RestoreInspection> {
  const operationId = `inspection-${crypto.randomUUID()}`;
  let listener: PluginListenerHandle | undefined;
  const cancel = () => { void NativeRestoreInspection.cancel({ operationId }).catch(() => undefined); };
  options.signal?.addEventListener('abort', cancel, { once: true });
  try {
    checkRestoreCancelled(options.signal);
    const preliminaryEvidence = unwrapRestoreNative(await NativeRestoreInspection.prepare({ sourceToken, operationId }));
    checkRestoreCancelled(options.signal); validateRestoreInventory(preliminaryEvidence.inventory, ANDROID_RESTORE_LIMITS);
    const initial = validateRestoreEvidence(preliminaryEvidence, ANDROID_RESTORE_LIMITS);
    const legacy = initial.format === 'legacy' && options.isolatedLegacy === true;
    const preliminary = legacy ? validateIsolatedLegacyEvidence(preliminaryEvidence, ANDROID_RESTORE_LIMITS) : initial;
    if ((!legacy && preliminary.format !== 'v2') || options.complete === false) return preliminary;
    if (options.onProgress && NativeRestoreInspection.addListener) {
      listener = await NativeRestoreInspection.addListener('inspectionProgress', e => {
        if (e.operationId === operationId) options.onProgress?.({state: 'verifying', bytes: e.bytes, files: e.files, totalFiles: e.totalFiles});
      });
    }
    const evidence = unwrapRestoreNative(await NativeRestoreInspection.verify({ operationId })); checkRestoreCancelled(options.signal);
    validateRestoreInventory(evidence.inventory, ANDROID_RESTORE_LIMITS);
    if (evidence.source.sha256 !== preliminary.source?.sha256 || evidence.source.sizeBytes !== preliminary.source.sizeBytes) throw new RestoreFailure('INTEGRITY_MISMATCH');
    return legacy ? validateIsolatedLegacyEvidence(evidence, ANDROID_RESTORE_LIMITS) : validateRestoreEvidence(evidence, ANDROID_RESTORE_LIMITS);
  } catch (error) { return failedRestoreInspection(error, options.signal); }
  finally { options.signal?.removeEventListener('abort', cancel); await listener?.remove().catch(() => undefined); }
}
