import {describe, expect, it, vi} from 'vitest';
import {restoreUiRuntime} from './helpers/restoreUiRuntime';
import {BookRepository} from '../services/database/bookRepository';
import {inspectRestoredLibrary} from '../services/storage/backupV2/restore/execution/inspection';
import {RestoreExecutionFailure} from '../services/storage/backupV2/restore/execution/contracts';

async function restored() {
  const r = await restoreUiRuntime(); const a = await r.adapter.analyze(() => {});
  const done = await r.executor.execute(await r.executor.authorize(r.zip, a.plan, {intent: 'restore-synthetic-empty-library'}));
  expect(done.state).toBe('RECONCILED'); return {...r, done};
}
describe('4.3C read-only integrity after restoration/reopening (storage doubles)', () => {
  it('rechecks catalog and every managed payload, preserving remapped IDs, possession and reading history', async () => {
    const t = await restored(), before = structuredClone(t.records.data), writes = t.files.writes;
    const audit = await t.inspect(); expect(audit.integrity).toBe('verified');
    expect(audit.checks).toEqual({catalog: 'verified', receipt: 'verified', files: 'verified', covers: 'verified'});
    for (const original of t.fixture.books) expect(audit.catalog.books.find(b => b.uuid === original.uuid)).toMatchObject({
      tenho_fisico: original.tenho_fisico, status_leitura: original.status_leitura, formatos: original.formatos});
    expect(audit.catalog.attachments.map(a => a.format).sort()).toEqual(['epub', 'mp3', 'pdf']);
    expect(audit.catalog.positions[0].attachmentId).toBe(t.done.commit!.identities.attachments['proof-epub']);
    expect(audit.catalog.progress[0].sessionId).toBe(audit.catalog.sessions[0].id);
    expect(Object.keys(audit.covers)).toHaveLength(1); expect(t.files.writes).toBe(writes); expect(t.records.data).toEqual(before);
  });
  it('does not trust a reconciled journal when catalog content changes', async () => {
    const t = await restored(); await new BookRepository(t.db).insert({...t.fixture.books[0], uuid: 'extra', capaLocalPath: null});
    const audit = await t.inspect(); expect(audit.integrity).toBe('divergent'); expect(audit.checks.catalog).toBe('divergent');
  });
  it('detects missing or corrupted media instead of issuing a success label', async () => {
    const t = await restored(), media = t.done.receipts.find(r => r.intent.kind === 'media')!;
    const token = media.stored!.file.storageReference; t.files.data.set(`committed/${token}`, new Blob(['altered']));
    expect((await t.inspect()).integrity).not.toBe('verified');
  });
  it('detects an unavailable persisted cover even when its journal is reconciled', async () => {
    const t = await restored(), cover = t.done.receipts.find(r => r.intent.kind === 'cover')!;
    t.files.data.delete(`committed/${cover.intent.childId}`);
    const audit = await t.inspect(); expect(audit.checks.covers).toBe('unavailable'); expect(audit.integrity).toBe('unavailable');
  });
  it('compares cover display bytes rather than accepting a different readable image', async () => {
    const t = await restored(); const audit = await inspectRestoredLibrary({domain: t.domain, journal: t.journal,
      verify: r => t.staging.verify(r), readCover: async () => new Blob(['another image'])});
    expect(audit.checks.covers).toBe('divergent'); expect(audit.integrity).toBe('divergent');
  });
  it('refuses a modified journal receipt without running reconciliation', async () => {
    const t = await restored(); await t.journal.save({...t.done, planDigest: 'tampered'});
    const reconcile = vi.spyOn(t.staging, 'reconcile'); expect((await t.inspect()).checks.receipt).toBe('divergent'); expect(reconcile).not.toHaveBeenCalled();
  });
  it('reports pending reconciliation rather than replaying a partial operation', async () => {
    const t = await restored(); await t.journal.save({...t.done, state: 'DOMAIN_COMMITTING', commit: undefined});
    const before = structuredClone(t.records.data); expect((await t.inspect()).integrity).toBe('pending'); expect(t.records.data).toEqual(before);
  });
  it('detects concurrent metadata edits during media readback', async () => {
    const t = await restored(); let changed = false;
    const audit = await inspectRestoredLibrary({domain: t.domain, journal: t.journal, readCover: r => t.staging.readCover(r),
      verify: async r => {await t.staging.verify(r); if (!changed) {changed = true; await new BookRepository(t.db).insert({...t.fixture.books[0], uuid: 'concurrent', capaLocalPath: null});}}});
    expect(audit.integrity).toBe('divergent'); expect(audit.checks.catalog).toBe('divergent');
  });
  it('distinguishes readback unavailability from a hash mismatch', async () => {
    const t = await restored(); const audit = await inspectRestoredLibrary({domain: t.domain, journal: t.journal,
      verify: async () => {throw new RestoreExecutionFailure('IO_FAILED');}, readCover: r => t.staging.readCover(r)});
    expect(audit.integrity).toBe('unavailable'); expect(audit.checks.files).toBe('unavailable');
  });
});

describe('4.3C bounded source cover previews', () => {
  it('reads and hashes the verified ZIP cover without writing storage or changing its archive path', async () => {
    const t = await restoreUiRuntime(), inspection = await t.planner.inspect(t.zip), before = t.files.writes;
    const {readRestoreCoverPreviews} = await import('../services/storage/backupV2/restore/execution/web');
    const covers = await readRestoreCoverPreviews(t.zip, inspection);
    expect(Object.keys(covers)).toEqual([inspection.books.find(b => b.capaLocalPath)!.uuid]);
    expect(Object.values(covers)[0].type).toBe('image/png'); expect(t.files.writes).toBe(before);
  });
  it('does not inflate cover previews for a preliminary-only inspection', async () => {
    const t = await restoreUiRuntime(), inspection = await t.planner.inspect(t.zip, {complete: false});
    const {readRestoreCoverPreviews} = await import('../services/storage/backupV2/restore/execution/web');
    expect(await readRestoreCoverPreviews(t.zip, inspection)).toEqual({});
  });
  it('rejects a stale cover payload rather than treating an old verified manifest as new evidence', async () => {
    const t = await restoreUiRuntime(), inspection = await t.planner.inspect(t.zip);
    const {readRestoreCoverPreviews} = await import('../services/storage/backupV2/restore/execution/web');
    const changed = {...inspection, manifest: {...inspection.manifest!, covers: inspection.manifest!.covers.map(c => ({...c, sha256: '0'.repeat(64)}))}};
    await expect(readRestoreCoverPreviews(t.zip, changed)).rejects.toMatchObject({code: 'SOURCE_CHANGED'});
  });
});
