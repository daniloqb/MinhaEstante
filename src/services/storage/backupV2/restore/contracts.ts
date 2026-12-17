import type { Book } from '../../../../types/book';
import type { BackupArchiveEntry, BackupArchiveFile, BackupIssue, BackupReadingData, BackupRestoreMode, BackupV2Manifest, HybridManifest, BackupValidationLimits } from '../contracts';
import { DEFAULT_BACKUP_LIMITS } from '../contracts';
import { ANDROID_EXPORT_MAX_BYTES, ANDROID_EXPORT_MAX_ENTRY_BYTES, WEB_EXPORT_MAX_BYTES, WEB_EXPORT_MAX_ENTRY_BYTES } from '../export/prepare';

export type RestoreVerificationState = 'not-verified' | 'verifying' | 'verified' | 'failed' | 'cancelled' | 'incompatible';
export interface RestoreLimits extends BackupValidationLimits {
  readonly maxZipBytes: number;
  readonly maxJsonBytes: number;
  readonly maxCoverBytes: number;
}
/** DEV policy ceilings, NOT a claim of >4 GiB or universal provider support. */
export const WEB_RESTORE_LIMITS: Readonly<RestoreLimits> = Object.freeze({ ...DEFAULT_BACKUP_LIMITS,
  maxEntries: 4096, maxEntryBytes: WEB_EXPORT_MAX_ENTRY_BYTES, maxTotalBytes: WEB_EXPORT_MAX_BYTES,
  maxManifestBytes: 1024 * 1024, maxJsonBytes: 1024 * 1024, maxCoverBytes: 2 * 1024 * 1024,
  maxProcessingMs: 120_000, maxZipBytes: 132 * 1024 * 1024,
});
export const ANDROID_RESTORE_LIMITS: Readonly<RestoreLimits> = Object.freeze({ ...WEB_RESTORE_LIMITS,
  maxEntryBytes: ANDROID_EXPORT_MAX_ENTRY_BYTES, maxTotalBytes: ANDROID_EXPORT_MAX_BYTES, maxZipBytes: 104 * 1024 * 1024,
});
export interface RestoreSourceIdentity { readonly sizeBytes: number; readonly sha256: string }
export interface RestoreEntryEvidence extends BackupArchiveFile {
  readonly crcVerified: boolean;
  readonly payloadSignatureVerified: boolean;
  /** Bounded header/tail, not media bytes. Ephemeral inspector evidence; never part of a plan. */
  readonly head: readonly number[];
  readonly tail: readonly number[];
}
/** Platform inspectors return observations, never physical source references or writable handles. */
export interface RestoreInspectionEvidence {
  readonly source: RestoreSourceIdentity;
  readonly zip64: boolean;
  readonly inventory: readonly BackupArchiveEntry[];
  readonly json: Readonly<Record<string, string>>;
  readonly entries: readonly RestoreEntryEvidence[];
  readonly complete: boolean;
}
export interface BackupV2RestoreInspection {
  readonly journeySource?:string;
  readonly format: 'v2' | 'hybrid' | 'legacy' | 'unknown';
  readonly validation: RestoreVerificationState;
  readonly source: RestoreSourceIdentity | null;
  readonly zip64: boolean;
  readonly manifest: BackupV2Manifest | HybridManifest | null;
  readonly books: readonly Book[];
  readonly reading: BackupReadingData | null;
  readonly issues: readonly BackupIssue[];
  readonly verifiedEntries: readonly BackupArchiveFile[];
  readonly legacyFlow?: 'BackupService.restoreFromZip';
  /** Only the isolated Android ingress opts into journaled v1 execution. No v2 manifest is manufactured. */
  readonly legacyContent?: {
    readonly backupId: string;
    readonly createdAt: string;
    readonly files: readonly BackupArchiveFile[];
    readonly covers: readonly BackupArchiveFile[];
  };
}
/** Common execution inputs; the archive's source version remains explicit. */
export function restoreContent(i: BackupV2RestoreInspection): {
  sourceVersion: 1 | 2 | 3 | 4; backupId: string; covers: readonly BackupArchiveFile[];
  media: BackupV2Manifest['media']; reading: BackupReadingData; files: readonly BackupArchiveFile[]; fileCount: number;
} | undefined {
  if ((i.format === 'v2' || i.format === 'hybrid') && i.manifest && i.reading) return {
    sourceVersion: i.format === 'hybrid' ? (i.manifest as HybridManifest).formatVersion : 2 as const, backupId: i.manifest.backupId, covers: i.manifest.covers,
    media: i.manifest.media, reading: i.reading,
    files: [i.manifest.bibliography, i.manifest.reading, ...i.manifest.covers, ...i.manifest.media.filter(m => m.state === 'included')],
    fileCount: 3 + i.manifest.covers.length + i.manifest.media.filter(m => m.state === 'included').length,
  };
  if (i.format === 'legacy' && i.legacyContent) return {
    sourceVersion: 1 as const, backupId: i.legacyContent.backupId, covers: i.legacyContent.covers,
    media: [] as BackupV2Manifest['media'], reading: {readerPositions: [], sessions: [], progress: []} as BackupReadingData,
    files: i.legacyContent.files, fileCount: i.legacyContent.files.length,
  };
  return undefined;
}
export interface BackupV2RestoreCapabilities {
  readonly platform: 'web' | 'android';
  readonly randomAccess: boolean;
  readonly incrementalSha256: boolean;
  readonly destinationAccessible: boolean;
  readonly stagingSupported: boolean;
  /** Proven/policy inspection ceilings; quota is a separate observation. */
  readonly maxEntryBytes: number;
  readonly maxTotalBytes: number;
  readonly cacheRequired: boolean;
  readonly privateAvailableBytes: number | null;
  readonly destinationAvailableBytes: number | null;
}
export type RestoreConflictKind = 'book-identical' | 'book-different' | 'isbn-different-uuid' | 'title-author-different-uuid'
  | 'external-id' | 'attachment-id' | 'attachment-identical' | 'attachment-different' | 'reader-position'
  | 'session-id' | 'active-session' | 'progress-id' | 'progress-session';
export interface BackupV2RestoreConflict {
  readonly kind: RestoreConflictKind;
  readonly bookUuid: string;
  readonly incomingId: string;
  readonly existingId: string;
  readonly differences: readonly string[];
  readonly identical: boolean;
  readonly severity: 'review' | 'warning';
  readonly decision: 'preserve-existing-pending-policy' | 'possible-reuse-after-local-verification' | 'keep-separate';
}
export interface RestoreLogicalOperation {
  readonly kind: 'create-book' | 'review-book' | 'stage-cover' | 'stage-media' | 'rebuild-position-after-media'
    | 'restore-session' | 'restore-progress' | 'restore-tracking';
  readonly bookUuid: string;
  readonly incomingId: string;
  readonly dependsOn: readonly string[];
}
export interface BackupV2RestoreMediaPlan {
  readonly attachmentId: string;
  readonly bookUuid: string;
  readonly type: 'ebook' | 'audiobook';
  readonly format: string;
  readonly state: 'included-verified' | 'included-unverified' | 'omitted-by-choice' | 'omitted-unavailable';
  readonly action: 'future-import-and-rebind' | 'preserve-omission';
}
export interface BackupV2RestorePlan {
  readonly planVersion: 1;
  readonly planId: string;
  readonly backupVersion: 1 | 2 | 3 | 4 | null;
  readonly backupId: string | null;
  readonly source: RestoreSourceIdentity | null;
  readonly targetDigest: string;
  readonly targetRevision: number | null;
  readonly capabilitiesDigest: string;
  readonly mode: BackupRestoreMode;
  readonly counts: { readonly tracking?: number; readonly books: number; readonly covers: number; readonly attachments: number; readonly positions: number; readonly sessions: number; readonly progress: number };
  readonly totalUncompressedBytes: number;
  readonly space: { readonly zipBytes: number; readonly cacheBytes: number; readonly stagingBytes: number; readonly futureCopyBytes: number;
    readonly metadataOverheadBytes: number; readonly privateRequiredBytes: number; readonly destinationRequiredBytes: number;
    readonly privateBudgetState: 'unknown' | 'insufficient' | 'sufficient'; readonly destinationBudgetState: 'unknown' | 'insufficient' | 'sufficient'; readonly assurance: 'estimate-only' };
  readonly operations: readonly RestoreLogicalOperation[];
  readonly media: readonly BackupV2RestoreMediaPlan[];
  /** Counts of positions not exported cannot be inferred from an omission. */
  readonly reading: { readonly positionsAfterVerifiedMedia: readonly string[]; readonly omittedMediaPositionState: 'not-exported-or-unknown'; readonly sessionsIndependentOfMedia: true };
  readonly conflicts: readonly BackupV2RestoreConflict[];
  readonly warnings: readonly BackupIssue[];
  readonly blockers: readonly (BackupIssue | { readonly code: 'POLICY_NOT_IMPLEMENTED' | 'TARGET_NOT_EMPTY' | 'VERIFICATION_REQUIRED' | 'UNKNOWN_SPACE'; readonly at: string })[];
  readonly requiredCapabilities: readonly string[];
  readonly validation: RestoreVerificationState;
  readonly readiness: 'eligible-for-future-empty-library-executor' | 'blocked';
  readonly executable: false;
  readonly readyToCommit: false;
  /** Detect accidental modification of a serialized plan. Not an authenticity signature. */
  readonly planDigest: string;
}
export interface RestoreInspectionOptions {
  readonly complete?: boolean;
  readonly signal?: AbortSignal;
  readonly onProgress?: (event: { state: RestoreVerificationState; bytes: number; files: number; totalFiles: number }) => void;
}
