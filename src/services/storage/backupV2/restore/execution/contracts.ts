import type { BackupV2RestoreInspection, BackupV2RestorePlan, RestoreSourceIdentity } from '../contracts';
import type { StoredDigitalFile } from '../../../digital/contracts';
import type { RestoreCatalogSnapshot } from '../catalog';
import type { BackupArchiveFile } from '../../contracts';
import type { ExclusiveLock } from '../../../web/IndexedDbStore';

export class RestoreExecutionFailure extends Error {
  constructor(readonly code: string) { super(code); }
}
export function demand(ok: unknown, code: string): asserts ok { if (!ok) throw new RestoreExecutionFailure(code); }
export function cancelled(signal?: AbortSignal) { demand(!signal?.aborted, 'CANCELLED'); }
export type RestoreExecutionState = 'INTENT_DURABLE' | 'STAGING' | 'FILES_VERIFIED' | 'DOMAIN_COMMITTING'
  | 'DOMAIN_COMMITTED' | 'RECONCILED' | 'CANCELLED' | 'FAILED' | 'INTERRUPTED' | 'NEEDS_REVIEW';
export interface RestoreFileIntent extends BackupArchiveFile {
  readonly childId: string;
  readonly kind: 'media' | 'cover';
  readonly bookUuid: string;
  readonly attachmentId?: string;
  readonly type?: 'ebook' | 'audiobook';
  readonly format: string;
  readonly filename: string;
}
/** Private journal metadata; never export local references in reports. */
export interface RestoreStagingReceipt {
  readonly intent: RestoreFileIntent;
  readonly stored?: StoredDigitalFile;
  readonly coverReference?: string;
}
export interface RestoreIdentities {
  books: Record<string, number>;
  attachments: Record<string, string>;
  positions: Record<string, string>;
  sessions: Record<string, string>;
  progress: Record<string, string>;
}
export interface RestoreCommitReceipt {
  readonly version: 1;
  readonly operationId: string;
  readonly sourceVersion?: 1 | 2 | 3 | 4;
  readonly source: RestoreSourceIdentity;
  readonly planDigest: string;
  readonly domainDigest: string;
  readonly stagingDigest: string;
  readonly identities: RestoreIdentities;
}
export interface RestoreExecutionRecord {
  readonly version: 1;
  readonly operationId: string;
  readonly backupId: string;
  /** Absent on historical v2 journals. */
  readonly sourceVersion?: 1 | 2 | 3 | 4;
  readonly source: RestoreSourceIdentity;
  readonly planDigest: string;
  readonly targetDigest: string;
  readonly targetRevision: number | null;
  readonly state: RestoreExecutionState;
  readonly files: readonly RestoreFileIntent[];
  readonly receipts: readonly RestoreStagingReceipt[];
  readonly commit?: RestoreCommitReceipt;
  readonly error?: string;
  /** Terminal only after the executor observed no commit and an empty destination, with I/O drained. */
  readonly cancellation?: {readonly version: 1; readonly noCommit: true; readonly emptyDomain: true; readonly confirmedAt: number};
}
export const restoreResolved = (r: RestoreExecutionRecord) => r.state === 'RECONCILED' || r.state === 'CANCELLED'
  && r.cancellation?.version === 1 && r.cancellation.noCommit === true && r.cancellation.emptyDomain === true;
export interface RestoreDomain {
  assertAvailable(): Promise<void>;
  read(): Promise<RestoreCatalogSnapshot>;
  assertEmpty(): Promise<void>;
  marker(operationId: string): Promise<RestoreCommitReceipt | undefined>;
  commit(record: RestoreExecutionRecord, inspection: BackupV2RestoreInspection, checkpoint?: (point: string) => Promise<void>): Promise<RestoreCommitReceipt>;
}
export interface RestoreStaging<Source> {
  stage(source: Source, intent: RestoreFileIntent, signal?: AbortSignal): Promise<RestoreStagingReceipt>;
  verify(receipt: RestoreStagingReceipt, signal?: AbortSignal): Promise<void>;
  reconcile(receipt: RestoreStagingReceipt, commit: RestoreCommitReceipt): Promise<void>;
}
export interface RestoreExecutionPorts<Source> {
  readonly assertIsolatedDev: () => Promise<void>;
  readonly planner: { analyze(source: Source, planId: string, options?: {signal?: AbortSignal}): Promise<{inspection: BackupV2RestoreInspection;plan: BackupV2RestorePlan}>;
    revalidate(plan: BackupV2RestorePlan, source: Source, options?: {signal?: AbortSignal}): Promise<{current: boolean}> };
  readonly domain: RestoreDomain;
  readonly staging: RestoreStaging<Source>;
  readonly lock: ExclusiveLock;
  readonly checkpoint?: (point: string) => Promise<void>;
  /** Optional native synthetic policy. Default Web policy still requires every blocker absent. */
  readonly assertPlanReadiness?: (plan: BackupV2RestorePlan, inspection: BackupV2RestoreInspection) => Promise<void>;
  /** Native target-scoped serialization for the read/authorization phase. */
  readonly authorizeLock?: <T>(work: () => Promise<T>) => Promise<T>;
  /** After writers drain and no-commit/empty-domain proof, before acknowledging cancellation. */
  readonly cleanupCancelled?: (record: RestoreExecutionRecord) => Promise<void>;
}
