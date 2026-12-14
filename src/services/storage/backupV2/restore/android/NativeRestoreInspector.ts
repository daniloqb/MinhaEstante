import { registerPlugin } from '@capacitor/core';
import type { BackupIssue } from '../../contracts';
import { ANDROID_RESTORE_LIMITS } from '../contracts';
import type { BackupV2RestoreInspection, RestoreInspectionEvidence, RestoreInspectionOptions } from '../contracts';
import { checkRestoreCancelled, failedRestoreInspection, RestoreFailure, validateRestoreEvidence } from '../validation';
import { validateRestoreInventory } from '../validation';

type Result<T> = { status: 'success'; value: T } | { status: 'error'; code: string };
interface Bridge {
  capabilities(): Promise<Result<{ enabled: boolean; temporaryAvailableBytes: number }>>;
  selectSource(request: { interaction: 'user-initiated' }): Promise<Result<{ sourceToken: string }>>;
  prepare(request: { sourceToken: string; operationId: string }): Promise<Result<RestoreInspectionEvidence>>;
  verify(request: { operationId: string }): Promise<Result<RestoreInspectionEvidence>>;
  cancel(request: { operationId: string }): Promise<Result<unknown>>;
}
export const NativeRestoreInspection = registerPlugin<Bridge>('BackupV2RestoreInspection');
const codes = new Set(['ARCHIVE_INVALID','INVALID_REFERENCE','INVALID_PATH','INVALID_SIZE','DUPLICATE_ENTRY','MISSING_ENTRY','UNSUPPORTED_ENTRY',
  'UNEXPECTED_ENTRY','INTEGRITY_MISMATCH','LIMIT_EXCEEDED','MEDIA_UNAVAILABLE','CONFLICT','CAPABILITY_UNAVAILABLE','INSUFFICIENT_SPACE','PERMISSION_REQUIRED','IO_FAILED','CANCELLED','RECOVERY_REQUIRED']);
export function unwrapRestoreNative<T>(value: Result<T>): T {
  if (value.status === 'success') return value.value;
  throw new RestoreFailure((codes.has(value.code) ? value.code : 'IO_FAILED') as BackupIssue['code']);
}
/** Session token remains outside plans. Each reinspection copies the CURRENT authorized source to a new owned cache. */
export async function inspectNativeRestoreZip(sourceToken: string, options: RestoreInspectionOptions = {}): Promise<BackupV2RestoreInspection> {
  const operationId = `inspection-${crypto.randomUUID()}`;
  const cancel = () => { void NativeRestoreInspection.cancel({ operationId }).catch(() => undefined); };
  options.signal?.addEventListener('abort', cancel, { once: true });
  try {
    checkRestoreCancelled(options.signal);
    const preliminaryEvidence = unwrapRestoreNative(await NativeRestoreInspection.prepare({ sourceToken, operationId }));
    checkRestoreCancelled(options.signal); validateRestoreInventory(preliminaryEvidence.inventory, ANDROID_RESTORE_LIMITS);
    const preliminary = validateRestoreEvidence(preliminaryEvidence, ANDROID_RESTORE_LIMITS);
    if (preliminary.format !== 'v2' || options.complete === false) return preliminary;
    const evidence = unwrapRestoreNative(await NativeRestoreInspection.verify({ operationId })); checkRestoreCancelled(options.signal);
    validateRestoreInventory(evidence.inventory, ANDROID_RESTORE_LIMITS);
    if (evidence.source.sha256 !== preliminary.source?.sha256 || evidence.source.sizeBytes !== preliminary.source.sizeBytes) throw new RestoreFailure('INTEGRITY_MISMATCH');
    return validateRestoreEvidence(evidence, ANDROID_RESTORE_LIMITS);
  } catch (error) { return failedRestoreInspection(error, options.signal); }
  finally { options.signal?.removeEventListener('abort', cancel); }
}
