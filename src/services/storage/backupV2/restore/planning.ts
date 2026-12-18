import {restoreContent} from './contracts';
import type { Book } from '../../../../types/book';
import type { CatalogSnapshot } from '../export/types';
import { canonical } from '../export/prepare';
import { restoreCatalogDigest } from './digest';
import type { RestoreCatalogSnapshot } from './catalog';
import { IncrementalSha256 } from '../../digital/web/sha256';
import type { BackupIssue, BackupRestoreMode } from '../contracts';
import type { BackupV2RestoreCapabilities, BackupV2RestoreConflict, BackupV2RestoreInspection, BackupV2RestorePlan, RestoreLogicalOperation } from './contracts';
import { isBackupLogicalId } from '../validation';
import { requireRestore } from './validation';

function digest(value: unknown) { const sha = new IncrementalSha256(); sha.update(new TextEncoder().encode(canonical(value))); return sha.hex(); }
function freeze<T>(value: T): T { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } return value; }
function differences(a: Record<string, unknown>, b: Record<string, unknown>): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(key => canonical(a[key] ?? null) !== canonical(b[key] ?? null)).sort();
}
function bookData(book: Book): Record<string, unknown> {
  const { id: _id, capaLocalPath, capaUrl, ...rest } = book;
  // A local display path is not portable identity. Actual destination bytes still require future verification.
  return { ...rest, hasLocalCover: !!capaLocalPath, capaUrl: capaUrl?.startsWith('https://') ? capaUrl : null };
}
function normalized(value: string) { return value.normalize('NFC').trim().toLocaleLowerCase('pt-BR'); }
function capabilityDigest(c: BackupV2RestoreCapabilities) {
  const { privateAvailableBytes: _private, destinationAvailableBytes: _destination, ...features } = c; return digest(features);
}
function budgetState(available: number | null, needed: number): 'unknown' | 'insufficient' | 'sufficient' {
  return available === null ? 'unknown' : available < needed ? 'insufficient' : 'sufficient';
}
function assertTarget(snapshot: CatalogSnapshot) {
  requireRestore([snapshot.books,snapshot.attachments,snapshot.positions,snapshot.sessions,snapshot.progress,snapshot.tracking??[],snapshot.omittedMedia??[]].every(rows => rows.length <= 4096), 'LIMIT_EXCEEDED', 'target.records');
  const bookIds = new Set(snapshot.books.map(b => b.id)), uuids = new Set(snapshot.books.map(b => b.uuid));
  requireRestore(bookIds.size === snapshot.books.length && uuids.size === snapshot.books.length
    && snapshot.books.every(b => isBackupLogicalId(b.uuid)), 'INVALID_REFERENCE', 'target.books');
  const attachments = new Set(snapshot.attachments.map(a => a.id)), sessions = new Set(snapshot.sessions.map(s => s.id));
  for (const rows of [snapshot.attachments, snapshot.positions, snapshot.sessions, snapshot.progress,snapshot.tracking??[]]) {
    requireRestore(new Set(rows.map(r => r.id)).size === rows.length, 'INVALID_REFERENCE', 'target.identity');
  }
  requireRestore(snapshot.attachments.every(a => bookIds.has(a.bookId)) && snapshot.positions.every(p => attachments.has(p.attachmentId))
    && (snapshot.tracking??[]).every(t=>bookIds.has(t.bookId)&&(!t.attachmentId||attachments.has(t.attachmentId))) && new Set((snapshot.tracking??[]).map(t=>t.bookId)).size===(snapshot.tracking??[]).length
    && snapshot.sessions.every(s => bookIds.has(s.bookId)) && snapshot.progress.every(p => sessions.has(p.sessionId)), 'INVALID_REFERENCE', 'target.references');
}
/** No providers, database handles or write callbacks can enter this pure policy function. */
export function findRestoreConflicts(inspection: BackupV2RestoreInspection, target: CatalogSnapshot): readonly BackupV2RestoreConflict[] {
  assertTarget(target);
  const conflicts: BackupV2RestoreConflict[] = [], existingBooks = new Map(target.books.map(b => [b.uuid!, b]));
  const bookUuid = new Map(target.books.map(b => [b.id, b.uuid!]));
  const add = (kind: BackupV2RestoreConflict['kind'], uuid: string, incomingId: string, existingId: string, diff: readonly string[], warning = false) => {
    requireRestore(conflicts.length < 4096, 'LIMIT_EXCEEDED', 'plan.conflicts');
    conflicts.push({ kind, bookUuid: uuid, incomingId, existingId, differences: diff, identical: diff.length === 0,
      severity: warning ? 'warning' : 'review', decision: warning ? 'keep-separate' : kind === 'attachment-identical'
        ? 'possible-reuse-after-local-verification' : 'preserve-existing-pending-policy' });
  };
  for (const incoming of inspection.books) {
    const same = existingBooks.get(incoming.uuid!);
    if (same) {
      const diff = differences(bookData(incoming), bookData(same));
      add(diff.length ? 'book-different' : 'book-identical', incoming.uuid!, incoming.uuid!, same.uuid!, diff);
    }
    for (const current of target.books) if (current.uuid !== incoming.uuid) {
      if (incoming.isbn13 && incoming.isbn13 === current.isbn13 || incoming.isbn10 && incoming.isbn10 === current.isbn10)
        add('isbn-different-uuid', incoming.uuid!, incoming.uuid!, current.uuid!, ['uuid'], true);
      if (normalized(incoming.titulo) === normalized(current.titulo)
        && canonical(incoming.autores.map(normalized)) === canonical(current.autores.map(normalized)))
        add('title-author-different-uuid', incoming.uuid!, incoming.uuid!, current.uuid!, ['uuid'], true);
      if (incoming.idExterno && incoming.idExterno === current.idExterno && incoming.origem === current.origem)
        add('external-id', incoming.uuid!, incoming.uuid!, current.uuid!, ['uuid'], true);
    }
  }
  for (const incoming of inspection.manifest?.media ?? []) {
    const currentBook = existingBooks.get(incoming.bookUuid);
    const candidates = target.attachments.filter(a => a.id === incoming.id || a.bookId === currentBook?.id && a.type === incoming.type);
    for (const current of candidates) {
      const diff = differences({ bookUuid: incoming.bookUuid, type: incoming.type, format: incoming.format, sizeBytes: incoming.sizeBytes, sha256: incoming.sha256 },
        { bookUuid: bookUuid.get(current.bookId), type: current.type, format: current.format, sizeBytes: current.sizeBytes, sha256: current.checksum });
      const identical = incoming.state === 'included' && incoming.sha256 !== null && diff.length === 0;
      add(current.id === incoming.id && bookUuid.get(current.bookId) !== incoming.bookUuid ? 'attachment-id'
        : identical ? 'attachment-identical' : 'attachment-different', incoming.bookUuid, incoming.id, current.id, diff);
    }
  }
  for (const incoming of inspection.reading?.readerPositions ?? []) {
    const media = inspection.manifest!.media.find(a => a.id === incoming.attachmentId)!;
    const currentBook = existingBooks.get(media.bookUuid);
    const slot = target.attachments.find(a => a.bookId === currentBook?.id && a.type === media.type);
    for (const current of target.positions.filter(p => p.id === incoming.id || p.attachmentId === slot?.id)) {
      add('reader-position', media.bookUuid, incoming.id, current.id, differences({ ...incoming }, { ...current }));
    }
  }
  for (const incoming of inspection.reading?.sessions ?? []) {
    for (const current of target.sessions) {
      const { bookId, ...row } = current, currentUuid = bookUuid.get(bookId);
      if (incoming.id === current.id) add('session-id', incoming.bookUuid, incoming.id, current.id,
        differences({ ...incoming }, { ...row, bookUuid: currentUuid }));
      else if (incoming.status === 'active' && current.status === 'active' && incoming.bookUuid === currentUuid)
        add('active-session', incoming.bookUuid, incoming.id, current.id, ['id']);
    }
  }
  for (const incoming of inspection.reading?.progress ?? []) {
    const uuid = inspection.reading!.sessions.find(s => s.id === incoming.sessionId)!.bookUuid;
    for (const current of target.progress) if (incoming.id === current.id || incoming.sessionId === current.sessionId)
      add(incoming.id === current.id ? 'progress-id' : 'progress-session', uuid, incoming.id, current.id, differences({ ...incoming }, { ...current }));
  }
  return conflicts;
}
export async function createRestorePlan(input: { readonly planId: string; readonly inspection: BackupV2RestoreInspection;
  readonly target: RestoreCatalogSnapshot; readonly capabilities: BackupV2RestoreCapabilities; readonly mode?: BackupRestoreMode }): Promise<BackupV2RestorePlan> {
  requireRestore(isBackupLogicalId(input.planId), 'INVALID_REFERENCE', 'plan.id');
  const { inspection: i, target, capabilities: c } = input, mode = input.mode ?? 'empty-library';
  requireRestore(target.domainRevision === undefined || Number.isSafeInteger(target.domainRevision) && target.domainRevision >= 0, 'INVALID_REFERENCE', 'target.revision');
  requireRestore(['empty-library','merge','replace-explicit'].includes(mode), 'INVALID_REFERENCE', 'plan.mode');
  assertTarget(target);
  requireRestore([c.maxEntryBytes,c.maxTotalBytes].every(n => Number.isSafeInteger(n) && n > 0)
    && [c.privateAvailableBytes,c.destinationAvailableBytes].every(n => n === null || Number.isSafeInteger(n) && n >= 0), 'INVALID_SIZE', 'capabilities');
  const blockers: BackupV2RestorePlan['blockers'][number][] = [...i.issues], warnings: BackupIssue[] = [];
  const content = restoreContent(i);
  if (!content) blockers.push({ code: 'UNSUPPORTED_VERSION', at: 'plan.format' });
  if (i.validation !== 'verified') blockers.push({ code: 'VERIFICATION_REQUIRED', at: 'plan.validation' });
  if (mode !== 'empty-library') blockers.push({ code: 'POLICY_NOT_IMPLEMENTED', at: 'plan.mode' });
  if (mode === 'empty-library' && ((target.journeySummary?.entries??0)>0 || [target.books,target.attachments,target.positions,target.sessions,target.progress,target.tracking??[],target.omittedMedia??[],target.entries??[],target.entryBooks??[],target.entryLinks??[]].some(rows => rows.length > 0))) blockers.push({ code: 'TARGET_NOT_EMPTY', at: 'plan.target' });
  const conflicts = findRestoreConflicts(i, target);
  if (conflicts.some(c => c.severity === 'review')) blockers.push({ code: 'CONFLICT', at: 'plan.conflicts' });
  const requiredCapabilities = ['random-access','incremental-sha256','destination-access','recoverable-staging'];
  if (!c.randomAccess || !c.incrementalSha256 || !c.destinationAccessible || !c.stagingSupported) blockers.push({ code: 'CAPABILITY_UNAVAILABLE', at: 'plan.capabilities' });
  const totalUncompressedBytes = content?.files.reduce((sum,f) => sum + (f.sizeBytes ?? 0), 0) ?? 0;
  if (totalUncompressedBytes > c.maxTotalBytes || content?.files.some(f => f.sizeBytes > c.maxEntryBytes)) blockers.push({ code: 'LIMIT_EXCEEDED', at: 'plan.capabilities' });
  const fileBytes = (content?.covers.reduce((sum,c) => sum+c.sizeBytes,0) ?? 0)
    + (content?.media.reduce((sum,m) => sum+(m.state === 'included' ? m.sizeBytes : 0),0) ?? 0);
  const zipBytes = i.source?.sizeBytes ?? 0, cacheBytes = c.cacheRequired ? zipBytes : 0;
  const metadataOverheadBytes = Math.max(1024 * 1024, Math.ceil((i.format==='hybrid'?zipBytes:totalUncompressedBytes) * 0.05));
  const journeyBytes=i.format==='hybrid'&&i.manifest&&'journey' in i.manifest?i.manifest.journey?.totalBytes??0:0;
  const privateRequiredBytes = cacheBytes + metadataOverheadBytes + journeyBytes;
  const destinationRequiredBytes = fileBytes * (i.format==='hybrid'?1:2) + metadataOverheadBytes;
  // On Web both estimates consume the same origin quota. Never add internal free bytes to external SAF free bytes.
  const destinationNeed = c.platform === 'web' ? destinationRequiredBytes + cacheBytes + journeyBytes : destinationRequiredBytes;
  const space = { zipBytes, cacheBytes, stagingBytes: fileBytes, futureCopyBytes: fileBytes, metadataOverheadBytes,
    privateRequiredBytes, destinationRequiredBytes, privateBudgetState: budgetState(c.privateAvailableBytes,privateRequiredBytes),
    destinationBudgetState: budgetState(c.destinationAvailableBytes,destinationNeed), assurance: 'estimate-only' as const };
  if (c.privateAvailableBytes === null || c.destinationAvailableBytes === null) blockers.push({ code: 'UNKNOWN_SPACE', at: 'plan.space' });
  if (c.privateAvailableBytes !== null && c.privateAvailableBytes < privateRequiredBytes
    || c.destinationAvailableBytes !== null && c.destinationAvailableBytes < destinationNeed) blockers.push({ code: 'INSUFFICIENT_SPACE', at: 'plan.space' });
  const operations: RestoreLogicalOperation[] = [];
  for (const book of i.books) {
    operations.push({ kind: target.books.some(b => b.uuid === book.uuid) ? 'review-book' : 'create-book', bookUuid: book.uuid!, incomingId: book.uuid!, dependsOn: [] });
    if (book.capaLocalPath) operations.push({ kind: 'stage-cover', bookUuid: book.uuid!, incomingId: book.capaLocalPath, dependsOn: [book.uuid!] });
  }
  const media = (i.manifest?.media ?? []).map(m => ({ attachmentId: m.id, bookUuid: m.bookUuid, type: m.type, format: m.format,
    state: m.state === 'included' ? i.validation === 'verified' ? 'included-verified' as const : 'included-unverified' as const
      : m.reason === 'category-not-selected' ? 'omitted-by-choice' as const : 'omitted-unavailable' as const,
    action: m.state === 'included' ? 'future-import-and-rebind' as const : 'preserve-omission' as const }));
  for (const m of media) {
    if (m.action === 'future-import-and-rebind') operations.push({ kind: 'stage-media', bookUuid: m.bookUuid, incomingId: m.attachmentId, dependsOn: [m.bookUuid] });
    if (m.state === 'omitted-unavailable') warnings.push({ code: 'MEDIA_UNAVAILABLE', at: 'plan.omittedMedia' });
  }
  for (const p of i.reading?.readerPositions ?? []) {
    const m = media.find(m => m.attachmentId === p.attachmentId)!;
    operations.push({ kind: 'rebuild-position-after-media', bookUuid: m.bookUuid, incomingId: p.id, dependsOn: [m.attachmentId] });
  }
  for (const s of i.reading?.sessions ?? []) operations.push({ kind: 'restore-session', bookUuid: s.bookUuid, incomingId: s.id, dependsOn: [s.bookUuid] });
  for (const p of i.reading?.progress ?? []) operations.push({ kind: 'restore-progress', bookUuid: i.reading!.sessions.find(s => s.id === p.sessionId)!.bookUuid,
    incomingId: p.id, dependsOn: [p.sessionId] });
  for(const t of i.reading?.tracking??[])operations.push({kind:'restore-tracking',bookUuid:t.bookUuid,incomingId:t.id,dependsOn:[t.bookUuid]});
  const plan = { planVersion: 1 as const, planId: input.planId, backupVersion: content?.sourceVersion ?? null, backupId: content?.backupId ?? null,
    source: i.source, targetDigest: await restoreCatalogDigest(target), targetRevision: target.domainRevision ?? null, capabilitiesDigest: capabilityDigest(c), mode,
    counts: { ...(i.reading?.tracking?.length?{tracking:i.reading.tracking.length}:{}),books: i.books.length, covers: content?.covers.length ?? 0, attachments: media.filter(m => m.action === 'future-import-and-rebind').length,
      positions: i.reading?.readerPositions.length ?? 0, sessions: i.reading?.sessions.length ?? 0, progress: i.reading?.progress.length ?? 0 },
    totalUncompressedBytes, space, operations, media, reading: { positionsAfterVerifiedMedia: i.reading?.readerPositions.map(p => p.id) ?? [],
      omittedMediaPositionState: 'not-exported-or-unknown' as const, sessionsIndependentOfMedia: true as const },
    conflicts, warnings, blockers, requiredCapabilities, validation: i.validation,
    readiness: blockers.length ? 'blocked' as const : 'eligible-for-future-empty-library-executor' as const, executable: false as const, readyToCommit: false as const };
  return freeze(structuredClone({ ...plan, planDigest: digest(plan) }));
}
export function verifyRestorePlanDigest(plan: BackupV2RestorePlan): boolean {
  const { planDigest, ...body } = plan; return digest(body) === planDigest;
}
/** Snapshot boundary only. The future executor must also check immediately before its short commit. */
export async function revalidateRestorePlan(plan: BackupV2RestorePlan, current: {
  readonly inspection: BackupV2RestoreInspection; readonly target: RestoreCatalogSnapshot; readonly capabilities: BackupV2RestoreCapabilities;
}): Promise<{ readonly current: boolean; readonly reasons: readonly string[] }> {
  const reasons: string[] = [];
  if (!verifyRestorePlanDigest(plan)) reasons.push('plan-modified');
  if (current.inspection.validation !== 'verified' || canonical(current.inspection.source) !== canonical(plan.source)
    || (restoreContent(current.inspection)?.backupId ?? null) !== plan.backupId) reasons.push('source-changed-or-unverified');
  if (await restoreCatalogDigest(current.target) !== plan.targetDigest || (current.target.domainRevision ?? null) !== plan.targetRevision) reasons.push('catalog-changed');
  if (capabilityDigest(current.capabilities) !== plan.capabilitiesDigest) reasons.push('capabilities-changed');
  const destinationNeed = plan.space.destinationRequiredBytes + (current.capabilities.platform === 'web' ? plan.space.cacheBytes : 0);
  if (budgetState(current.capabilities.privateAvailableBytes,plan.space.privateRequiredBytes) !== plan.space.privateBudgetState
    || budgetState(current.capabilities.destinationAvailableBytes,destinationNeed) !== plan.space.destinationBudgetState) reasons.push('resources-changed');
  if (canonical(findRestoreConflicts(current.inspection, current.target)) !== canonical(plan.conflicts)) reasons.push('conflicts-changed');
  return { current: reasons.length === 0, reasons };
}
