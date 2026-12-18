import type {ReadingTracking} from '../../../reader/ReadingTracking';
import type { Book } from '../../../../types/book';
import type { BookAttachment, ReaderPosition, ReadingProgress, ReadingSession } from '../../../../types/digitalMedia';
import type { BackupArchiveFile, BackupErrorCode, BackupExportPlan, BackupOperationCheckpoint, BackupOperationProgress, BackupV2Manifest } from '../contracts';

export class ExportFailure extends Error {
  constructor(readonly code: BackupErrorCode, readonly file?: { attachmentId: string; filename: string }, readonly outputClosed = false) { super(code); }
}
export function checkCancelled(signal?: AbortSignal) { if (signal?.aborted) throw new ExportFailure('CANCELLED'); }
export interface CatalogSnapshot {
  journeySummary?: import('../../backupHybrid/journey/contracts').JourneySummary;
  entries?: import('../../../../types/personalEntry').PersonalEntry[];
  entryBooks?: import('../../../../types/personalEntry').EntryBookLink[];
  entryLinks?: import('../../../../types/personalEntry').EntryLink[];
  omittedMedia?: import('../../backupHybrid/omitted').OmittedMedia[];
  tracking?: ReadingTracking[];
  books: Book[]; attachments: BookAttachment[]; positions: ReaderPosition[]; sessions: ReadingSession[]; progress: ReadingProgress[];
}
/** Bytes stay in provider/Worker. These local references are never serialized in the ZIP or report. */
export interface ExportPayload extends BackupArchiveFile {
  blob?: Blob;
  managed?: BookAttachment;
  nativeCover?: {bookUuid: string};
}
/** Metadata observed by the isolated native source. The native lease revalidates ownership on open. */
export interface NativeExportCover {
  kind: 'native-cover'; size: number; sha256: string; format: 'png' | 'jpg' | 'webp'; bookUuid: string;
}
export type ExportCover = Blob | NativeExportCover;
export interface PreparedExport {
  manifest: BackupV2Manifest;
  plan: BackupExportPlan;
  snapshotDigest: string;
  payloads: readonly ExportPayload[];
  totalBytes: number;
}
export interface ExportProgress extends BackupOperationProgress {
  currentPath: string | null;
  outputBytes: number;
}
export interface ExportExecution {
  operationId: string;
  manifest: BackupV2Manifest;
  payloads: readonly ExportPayload[];
  signal: AbortSignal;
  onProgress: (event: ExportProgress) => void;
  checkpoint: (stage: BackupOperationCheckpoint['stage'], state: BackupOperationCheckpoint['outputState']) => Promise<void>;
  revalidate: () => Promise<void>;
}
export interface ExportReceipt {
  status: 'verified'; outputBytes: number; zipSha256: string; entries: readonly BackupArchiveFile[];
  durationMs: number; destination: 'saf' | 'web-external' | 'test-opfs';
}
export interface ExportDestination {
  kind: ExportReceipt['destination'];
  readonly fileName?: string;
  execute(request: ExportExecution): Promise<ExportReceipt>;
  abandon?(): Promise<void>;
  confirm?(): Promise<void>;
}
export interface ExportReport {
  operationId: string;
  status: 'verified' | 'failed' | 'cancelled';
  error?: BackupErrorCode;
  receipt?: ExportReceipt;
  omitted: readonly { attachmentId: string; reason: string; filename: string }[];
  partialMayRemain: boolean;
  outputClosed: boolean;
  requested: { ebooks: number; audiobooks: number };
  includedMedia: number;
  blockedFiles: readonly { attachmentId: string; filename: string }[];
}
