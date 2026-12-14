import {describe, expect, it, vi} from 'vitest';
import {androidRestoreSession} from '../dev/backupRestoreAndroid/session';
import {canRecover, checkpointStage, eligible, phaseFor, retainedFiles, RestoreProgressTracker, summarizeOperation} from '../dev/backupRestoreUi/model';
import {BackupV2RestoreFlowController, safeRestoreError} from '../dev/backupRestoreUi/BackupV2RestoreFlowController';
import {restoreLocales, restoreMessages} from '../dev/backupRestoreUi/messages';
import type {RestoreExecutionRecord} from '../services/storage/backupV2/restore/execution/contracts';
import {restoreUiRuntime} from './helpers/restoreUiRuntime';
import {BookRepository} from '../services/database/bookRepository';
import {zipFixtureEntries} from './helpers/syntheticRestoreBackup';
import {inspectRestoreZip} from '../services/storage/backupV2/restore/inspectZip';
import {ANDROID_BACKUP_CAPACITY} from '../services/storage/backupV2/android/capacity';

const record = (state: RestoreExecutionRecord['state'], extra: Partial<RestoreExecutionRecord> = {}): RestoreExecutionRecord => ({version: 1,
  operationId: `restore-${'1'.repeat(8)}-${'1'.repeat(4)}-${'1'.repeat(4)}-${'1'.repeat(4)}-${'1'.repeat(12)}`,
  backupId: 'synthetic', source: {sizeBytes: 10, sha256: 'a'.repeat(64)}, planDigest: 'p', targetDigest: 't', targetRevision: 0,
  state, files: [{archivePath: 'media/a.pdf', sizeBytes: 10, sha256: 'a'.repeat(64), childId: 'c', kind: 'media', bookUuid: 'b', attachmentId: 'a', type: 'ebook', format: 'pdf', filename: 'a.pdf'}], receipts: [], ...extra});
async function prepared(checkpoint?: (p: string) => Promise<void>) {
  const r = await restoreUiRuntime(checkpoint), flow = new BackupV2RestoreFlowController(r.adapter);
  await flow.refresh(); await flow.select(); await flow.inspect(); await flow.verify(); return {...r, flow};
}
describe('4.3C flow: real planner/executor with synthetic storage doubles', () => {
  it('requires selection, preliminary inspection, complete verification and fresh explicit consent', async () => {
    const t = await restoreUiRuntime(), flow = new BackupV2RestoreFlowController(t.adapter), phases: string[] = [];
    flow.subscribe(() => phases.push(flow.getSnapshot().phase));
    expect(flow.getSnapshot().phase).toBe('empty'); await flow.refresh(); await flow.select(); expect(flow.getSnapshot().phase).toBe('selected');
    await flow.inspect(); expect(flow.getSnapshot().phase).toBe('preliminary'); expect(flow.canExecute).toBe(false);
    await flow.verify(); expect(flow.getSnapshot().phase).toBe('verified'); expect(flow.canExecute).toBe(false);
    await flow.execute(); expect((await t.domain.read()).books).toHaveLength(0);
    flow.setConsent(true); expect(flow.canExecute).toBe(true); await flow.execute();
    expect(phases).toEqual(expect.arrayContaining(['inspecting', 'verifying', 'authorizing', 'executing', 'complete']));
    expect(flow.getSnapshot().library?.integrity).toBe('verified'); expect(flow.getSnapshot().consent).toBe(false);
    expect(flow.getSnapshot().library?.catalog.positions).toHaveLength(1);
    expect(flow.getSnapshot().library?.catalog.sessions).toHaveLength(1);
    expect(flow.getSnapshot().library?.catalog.progress).toHaveLength(1);
    expect(Object.keys(flow.getSnapshot().library!.covers)).toHaveLength(1);
    expect(flow.canExecute).toBe(false);
  });
  it('reopens from durable journal without retaining source, plan or authorization', async () => {
    const t = await prepared(); t.flow.setConsent(true); await t.flow.execute();
    const reopened = new BackupV2RestoreFlowController(t.adapter); await reopened.refresh();
    expect(reopened.getSnapshot()).toMatchObject({phase: 'complete', source: '', consent: false, library: {integrity: 'verified'}});
    expect(reopened.getSnapshot().analysis).toBeUndefined(); expect(reopened.canExecute).toBe(false);
    await reopened.recover(reopened.getSnapshot().operations[0].operationId);
    expect(reopened.getSnapshot().library!.catalog.books).toHaveLength(2);
  });
  it('blocks occupied targets and preserves their content', async () => {
    const t = await prepared(); await new BookRepository(t.db).insert({...t.fixture.books[0], capaLocalPath: null});
    await t.flow.verify(); t.flow.setConsent(true); expect(t.flow.canExecute).toBe(false);
    await t.flow.execute(); expect((await t.domain.read()).books).toHaveLength(1);
  });
  it('shows a stale plan, revokes consent and requires a new verification', async () => {
    const t = await prepared(); await new BookRepository(t.db).insert({...t.fixture.books[0], capaLocalPath: null});
    t.adapter.execute = async () => {throw {code: 'PLAN_STALE', message: 'content://private'};};
    t.flow.setConsent(true); await t.flow.execute(); expect(t.flow.getSnapshot()).toMatchObject({phase: 'stale', error: 'stale', consent: false});
    expect(t.flow.getSnapshot().analysis).toBeUndefined();
  });
  it('cancels before commit and retains files without a success state', async () => {
    let flow: BackupV2RestoreFlowController;
    const t = await prepared(async point => {if (point === 'after-copy') flow.cancel();}); flow = t.flow;
    flow.setConsent(true); await flow.execute(); expect(flow.getSnapshot().phase).toBe('cancelled');
    expect((await t.domain.read()).books).toHaveLength(0); expect(t.files.data.size).toBeGreaterThan(0);
    await flow.recover(flow.getSnapshot().operations[0].operationId); expect(flow.getSnapshot().phase).toBe('cancelled');
  });
  it('prevents late cancellation and reconciles the committed catalog', async () => {
    let flow: BackupV2RestoreFlowController;
    const t = await prepared(async point => {if (point === 'commit-books') flow.cancel();}); flow = t.flow;
    const cancel = vi.spyOn(t.adapter, 'cancel'); flow.setConsent(true); await flow.execute();
    expect(cancel).not.toHaveBeenCalled(); expect(flow.getSnapshot().phase).toBe('complete');
  });
  it('recovers a lost post-commit journal checkpoint through the atomic receipt', async () => {
    const t = await prepared(); t.flow.setConsent(true); await t.flow.execute();
    const done = t.flow.getSnapshot().operations[0]; await t.journal.save({...done, commit: undefined, state: 'DOMAIN_COMMITTING'});
    const before = await t.domain.read(), reopened = new BackupV2RestoreFlowController(t.adapter); await reopened.refresh();
    expect(reopened.getSnapshot().phase).toBe('interrupted'); await reopened.recover(done.operationId);
    expect(reopened.getSnapshot().phase).toBe('complete'); expect(await t.domain.read()).toEqual(before);
  });
  it('does not hide journal failures or replace destination initialization failures', async () => {
    const t = await restoreUiRuntime(); t.adapter.operations = async () => {throw {code: 'JOURNAL_UNAVAILABLE'};};
    const flow = new BackupV2RestoreFlowController(t.adapter); await flow.refresh();
    expect(flow.getSnapshot()).toMatchObject({phase: 'failed', error: 'journal'}); expect(flow.canExecute).toBe(false);
  });
  it('preserves a cancellation returned as an inspection result rather than an exception', async () => {
    const t = await prepared(); t.adapter.inspect = async () => ({...t.flow.getSnapshot().analysis!.inspection, validation: 'cancelled', issues: [{code: 'CANCELLED', at: 'inspection'}]});
    const flow = new BackupV2RestoreFlowController(t.adapter); await flow.select(); await flow.inspect();
    expect(flow.getSnapshot().phase).toBe('cancelled'); expect(flow.canExecute).toBe(false);
  });
  it('revokes the visual integrity label if the browser cannot decode a verified cover', async () => {
    const t = await prepared(); t.flow.setConsent(true); await t.flow.execute(); t.flow.coverUnavailable();
    expect(t.flow.getSnapshot().library).toMatchObject({integrity: 'unavailable', checks: {covers: 'unavailable'}});
  });
  it('serializes actions while inspection is pending and cooperates with cancellation', async () => {
    const t = await prepared(); let reject!: (e: unknown) => void;
    t.adapter.analyze = () => new Promise((_resolve, fail) => {reject = fail;});
    const flow = t.flow, work = flow.verify(), select = vi.spyOn(t.adapter, 'select');
    await flow.select(); expect(select).not.toHaveBeenCalled(); reject({code: 'CANCELLED'}); await work;
    expect(flow.getSnapshot().phase).toBe('cancelled'); expect(flow.getSnapshot().consent).toBe(false);
  });
  it('keeps legacy ZIPs separate and exposes invalid ZIP issues without authorization', async () => {
    const legacy = await zipFixtureEntries([['manifest.json', new Blob([JSON.stringify({version: 1, appId: 'com.booknookapp'})])]]);
    const t = await restoreUiRuntime(); t.adapter.inspect = () => inspectRestoreZip(legacy, {complete: false});
    const flow = new BackupV2RestoreFlowController(t.adapter); await flow.select(); await flow.inspect();
    expect(flow.getSnapshot().preliminary?.format).toBe('legacy'); expect(flow.canExecute).toBe(false);
    t.adapter.inspect = () => inspectRestoreZip(new Blob(['invalid'])); await flow.inspect();
    expect(flow.getSnapshot().preliminary?.issues.length).toBeGreaterThan(0); expect(flow.getSnapshot().phase).toBe('failed');
  });
  it('blocks unknown Web space and demands a separate bounded Android consent', async () => {
    const t = await prepared(), a = t.flow.getSnapshot().analysis!;
    const source={...a.plan.source!,sizeBytes:24*1024**2};
    const covers=Array.from({length:14},(_,i)=>({...a.inspection.manifest!.covers[0],archivePath:`covers/ui-${i}.png`}));
    const unknown = {...a, inspection:{...a.inspection,source,manifest:{...a.inspection.manifest!,covers}},
      plan: {...a.plan,source,totalUncompressedBytes:24*1024**2,readiness: 'blocked' as const, blockers: [{code: 'UNKNOWN_SPACE' as const, at: 'space'}],
      space: {...a.plan.space, destinationBudgetState: 'unknown' as const}}};
    expect(eligible(unknown, 'web')).toBe(false); expect(eligible(unknown, 'android')).toBe(true);
    const android = {...t.adapter, platform: 'android' as const, analyze: async () => unknown}, flow = new BackupV2RestoreFlowController(android);
    await flow.verify(); flow.setConsent(true); expect(flow.canExecute).toBe(false);
    flow.setUnknownSpaceConsent(true); expect(flow.canExecute).toBe(true);
    expect(eligible({...unknown, plan: {...unknown.plan, totalUncompressedBytes: ANDROID_BACKUP_CAPACITY.maxBytes+1}}, 'android')).toBe(false);
    expect(eligible({...unknown, plan: {...unknown.plan, source:{...source,sizeBytes:ANDROID_BACKUP_CAPACITY.maxZipBytes+1}}}, 'android')).toBe(false);
    expect(eligible({...unknown,inspection:{...unknown.inspection,manifest:{...unknown.inspection.manifest,covers:Array.from({length:1024},()=>covers[0])}}},'android')).toBe(false);
  });
});
describe('4.3C presentation, counters and translations', () => {
  it('offers continuation only for a possible or confirmed commit, never precommit replay',()=>{
    for(const state of ['INTENT_DURABLE','STAGING','FILES_VERIFIED','INTERRUPTED','FAILED','CANCELLED','RECONCILED'] as const)expect(canRecover(record(state))).toBe(false);
    expect(canRecover(record('DOMAIN_COMMITTING'))).toBe(true);expect(canRecover(record('DOMAIN_COMMITTED'))).toBe(true);
  });
  it('does not count a receipt as proof of verified staging', () => {
    expect(retainedFiles(record('FAILED'))).toEqual({count: 0, planned: 1, bytes: 0, verified: false, linked: false, reconciled: false, review: false});
    expect(summarizeOperation(record('DOMAIN_COMMITTED')).reconciled).toBe(false);
    expect(phaseFor(undefined, record('NEEDS_REVIEW'))).toBe('review');
  });
  it('counts actual acknowledged copies and verification without resetting the clock', async () => {
    const t = await prepared(), tracker = new RestoreProgressTracker(); tracker.reset(t.flow.getSnapshot().analysis!.inspection);
    const start = tracker.checkpoint('before-intent'), copied = tracker.checkpoint('after-copy'), verified = tracker.checkpoint('after-file-verification');
    expect(copied.filesDone).toBe(1); expect(copied.bytesDone).toBeGreaterThan(0);
    expect(verified.startedAt).toBe(start.startedAt); expect(checkpointStage('commit-history').cancelable).toBe(false);
  });
  it('contains six full independent dictionaries rather than English fallback', () => {
    expect(restoreLocales).toHaveLength(6);
    for (const locale of restoreLocales) {
      expect(Object.keys(restoreMessages[locale])).toEqual(Object.keys(restoreMessages['en-US']));
      expect(Object.values(restoreMessages[locale]).every(s => s.trim().length > 0)).toBe(true);
      if (locale !== 'en-US') for (const key of ['boundedConsent', 'retainedNotice', 'recoveryNotice', 'unknownSpace', 'error_operation'] as const)
        expect(restoreMessages[locale][key]).not.toBe(restoreMessages['en-US'][key]);
    }
  });
  it('never includes private errors or arbitrary codes in the presentation model', () => {
    expect(safeRestoreError({code: 'content://private/file', message: '/data/user/private'})).toBe('operation');
    expect(safeRestoreError(new Error('content://private/file'))).toBe('operation');
    expect(safeRestoreError({code: 'INTEGRITY_MISMATCH'})).toBe('integrity');
  });
});

describe('4.3C Android session identity (connection doubles, not native SQLite)', () => {
  it('never creates a replacement target when reopening the saved target fails', async () => {
    const id = crypto.randomUUID(), open = vi.fn(async (_id: string) => {throw {code: 'RECOVERY_REQUIRED'};});
    const session = androidRestoreSession(() => id, open);
    await expect(session.ensure()).rejects.toMatchObject({code: 'RECOVERY_REQUIRED'});
    await expect(session.ensure()).rejects.toMatchObject({code: 'RECOVERY_REQUIRED'});
    expect(open.mock.calls).toEqual([[id], [id]]);
  });
  it('shares one pending connection during concurrent initial reads', async () => {
    let ready!: (value: object) => void; const instance = {}, open = vi.fn(() => new Promise<object>(resolve => {ready = resolve;}));
    const session = androidRestoreSession(() => crypto.randomUUID(), open), a = session.ensure(), b = session.ensure();
    expect(open).toHaveBeenCalledTimes(1); ready(instance);
    expect(await a).toBe(instance); expect(await b).toBe(instance); expect(await session.ensure()).toBe(instance);
  });
  it('requires an explicitly configured target before opening any native connection', async () => {
    const open = vi.fn(async () => ({})), session = androidRestoreSession(() => null, open);
    await expect(session.ensure()).rejects.toMatchObject({code: 'DIRECTORY_UNAVAILABLE'}); expect(open).not.toHaveBeenCalled();
  });
});
