import { registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import type { ExportDestination, ExportExecution, ExportProgress, ExportReceipt, PreparedExport } from '../export/types';
import { ExportFailure, checkCancelled } from '../export/types';
import type { BackupErrorCode } from '../contracts';
import type {ExportRecoveryBridge} from './ExportRecovery';

type Result<T> = { status: 'success'; value: T } | { status: 'error'; code: string; outputClosed?: boolean };
export interface NativeExportBridge {
  diagnoseChromeExternal(): Promise<Result<unknown>>;
  selectChromeExternalDiagnostic(request: { interaction: 'user-initiated' }): Promise<Result<unknown>>;
  setDiagnosticFault(request: { operationId: string; mode: 'write' | 'finalize' | 'verify' }): Promise<Result<unknown>>;
  capabilities(): Promise<Result<{ enabled: boolean; maxBytes: number; temporaryAvailableBytes: number }>>;
  validateSources(request: { sources: unknown[] }): Promise<Result<unknown>>;
  selectDestination(request: { operationId: string; interaction: 'user-initiated' }): Promise<Result<unknown>>;
  stageMetadata(request: { operationId: string; archivePath: string; sizeBytes: number; sha256: string; text?: string; base64?: string }): Promise<Result<unknown>>;
  write(request: { operationId: string; manifest: string; sources: unknown[] }): Promise<Result<ExportReceipt>>;
  confirm(request: { operationId: string }): Promise<Result<unknown>>;
  abandon(request: { operationId: string }): Promise<Result<unknown>>;
  cancel(request: { operationId: string }): Promise<Result<unknown>>;
  unfinished(request?: {includeCompleted?: boolean}): Promise<Result<{ operations: { operationId: string; stage: string; blocking?: boolean }[] }>>;
  addListener(event: 'progress', callback: (progress: ExportProgress) => void): Promise<PluginListenerHandle>;
}
export const NativeBackupExport = registerPlugin<NativeExportBridge & ExportRecoveryBridge>('BackupV2Export');
const codes = new Set(['INVALID_MANIFEST','INVALID_REFERENCE','INVALID_PATH','INTEGRITY_MISMATCH','LIMIT_EXCEEDED','MEDIA_UNAVAILABLE',
  'CONFLICT','CAPABILITY_UNAVAILABLE','INSUFFICIENT_SPACE','PERMISSION_REQUIRED','IO_FAILED','CANCELLED','RECOVERY_REQUIRED']);
function unwrap<T>(value: Result<T>, preserveExpiry = false): T {
  if (value.status === 'success') return value.value;
  const code = value.code === 'SESSION_EXPIRED' && preserveExpiry ? 'SESSION_EXPIRED' : ['INVALID_SESSION','SESSION_EXPIRED','OWNERSHIP_MISMATCH'].includes(value.code) ? 'CONFLICT'
    : value.code === 'ISOLATION_REQUIRED' ? 'CAPABILITY_UNAVAILABLE'
    : codes.has(value.code) ? value.code : value.code === 'INTEGRITY' ? 'INTEGRITY_MISMATCH' : 'IO_FAILED';
  throw new ExportFailure(code as BackupErrorCode, undefined, value.outputClosed === true);
}
export function nativeExportDescriptor(source: PreparedExport['payloads'][number], plan?: {manifest:Pick<PreparedExport['manifest'],'media'>}) {
  return { archivePath: source.archivePath, sizeBytes: source.sizeBytes, sha256: source.sha256, ...(source.managed ? {
    storageReference: source.managed.storageReference, attachmentId: source.managed.id, bookId: source.managed.bookId, format: source.managed.format,
    ...(plan ? {bookUuid: plan.manifest.media.find(m => m.id === source.managed!.id)?.bookUuid, type: source.managed.type} : {}),
  } : {}), ...(source.nativeCover ? {coverBookUuid: source.nativeCover.bookUuid} : {}) };
}
export async function validateNativeSources(plan: PreparedExport) {return validateNativeSourcesWithBridge(plan, NativeBackupExport);}
export async function validateNativeSourcesWithBridge(plan: PreparedExport, bridge: NativeExportBridge) {
  for (const row of plan.payloads.filter(row => row.managed)) {
    try { unwrap(await bridge.validateSources({ sources: [nativeExportDescriptor(row, plan)] })); }
    catch (error) { throw new ExportFailure(error instanceof ExportFailure ? error.code : 'MEDIA_UNAVAILABLE', { attachmentId: row.managed!.id, filename: row.managed!.filename }); }
  }
}
export async function selectNativeExportDestination(plan: PreparedExport): Promise<ExportDestination> {
  unwrap(await NativeBackupExport.selectDestination({ operationId: plan.manifest.backupId, interaction: 'user-initiated' }), true);
  return new NativeExportDestination(plan.manifest.backupId, NativeBackupExport, true);
}
export class NativeExportDestination implements ExportDestination {
  readonly kind = 'saf' as const;
  get fileName() { return this.preserveExpiry ? `MinhaEstante_Backup_v2_${this.operationId}.zip` : undefined; }
  constructor(private readonly operationId: string, private readonly native: NativeExportBridge = NativeBackupExport, private readonly preserveExpiry = false) {}
  async execute(request: ExportExecution): Promise<ExportReceipt> {
    const cancel = () => { void this.native.cancel({ operationId: this.operationId }).catch(() => undefined); };
    request.signal.addEventListener('abort', cancel, { once: true });
    let listener: PluginListenerHandle | undefined;
    try {
      checkCancelled(request.signal); await request.checkpoint('preparing', 'incomplete');
      for (const source of request.payloads) {
        checkCancelled(request.signal);
        if (!source.blob) continue;
        const data = source.archivePath.endsWith('.json') ? { text: await source.blob.text() } : { base64: await new Promise<string>((resolve, reject) => {
          const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = () => reject(new ExportFailure('IO_FAILED')); reader.readAsDataURL(source.blob!);
        }) };
        unwrap(await this.native.stageMetadata({ operationId: this.operationId, ...nativeExportDescriptor(source, request), ...data }), this.preserveExpiry);
      }
      checkCancelled(request.signal); await request.revalidate(); await request.checkpoint('transferring', 'incomplete');
      listener = await this.native.addListener('progress', progress => { if (progress.operationId === this.operationId) request.onProgress(progress); });
      const receipt = unwrap(await this.native.write({ operationId: this.operationId, manifest: JSON.stringify(request.manifest), sources: request.payloads.map(source => nativeExportDescriptor(source, request)) }), this.preserveExpiry);
      checkCancelled(request.signal); await request.checkpoint('verifying', 'closed-unverified');
      return receipt;
    } finally { request.signal.removeEventListener('abort', cancel); await listener?.remove(); }
  }
  async confirm() { unwrap(await this.native.confirm({ operationId: this.operationId }), this.preserveExpiry); }
  async abandon() { unwrap(await this.native.abandon({ operationId: this.operationId })); }
}
