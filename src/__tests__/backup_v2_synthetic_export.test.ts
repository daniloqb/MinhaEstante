import {describe, expect, it, vi} from 'vitest';
import {syntheticRestoreFixture} from './helpers/syntheticRestoreBackup';
import {TestRecords} from './helpers/OpfsTestBackend';
import {BackupV2ExportCoordinator} from '../services/storage/backupV2/export/BackupV2ExportCoordinator';
import {BackupExportJournal} from '../services/storage/backupV2/export/journal';
import {prepareExport} from '../services/storage/backupV2/export/prepare';
import type {NativeExportCover} from '../services/storage/backupV2/export/types';
import type {SyntheticExportBridge} from '../services/storage/backupV2/android/SyntheticExportRuntime';
import {scopedSyntheticExportBridge} from '../services/storage/backupV2/android/SyntheticExportRuntime';
import {NativeExportDestination, validateNativeSourcesWithBridge} from '../services/storage/backupV2/android/NativeExportDestination';
import {assertNativeRestoreSource} from '../services/storage/backupV2/restore/execution/android/runtime';
import type {IDatabaseService} from '../services/database/types';

describe('4.4A.1 — native descriptor composition (simulated bridge, not SAF proof)', () => {
  it('rejects a fabricated catalog port before reading any database', () => {
    const query = vi.fn();
    expect(() => assertNativeRestoreSource({targetId: 'catalog-a', db: {query} as unknown as IDatabaseService})).toThrow();
    expect(query).not.toHaveBeenCalled();
  });
  async function setup() {
    const f = await syntheticRestoreFixture(), catalog = f.target(), journal = new BackupExportJournal(new TestRecords());
    const cover: NativeExportCover = {kind: 'native-cover', bookUuid: catalog.books[0].uuid!, format: 'png',
      size: f.manifest.covers[0].sizeBytes, sha256: f.manifest.covers[0].sha256};
    const staged: Record<string, unknown>[] = [], written: Record<string, unknown>[] = [];
    const native = {
      validateSources: vi.fn(async () => ({status: 'success', value: {}})),
      stageMetadata: vi.fn(async (request: Record<string, unknown>) => {staged.push(request); return {status: 'success', value: {}};}),
      write: vi.fn(async (request: {sources: Record<string, unknown>[]}) => {written.push(...request.sources); return {status: 'success', value: {
        status: 'verified', outputBytes: 1234, zipSha256: 'a'.repeat(64), durationMs: 1, destination: 'saf',
        entries: request.sources.map(({archivePath, sizeBytes, sha256}) => ({archivePath, sizeBytes, sha256})),
      }};}),
      confirm: vi.fn(async () => ({status: 'success', value: {}})),
      abandon: vi.fn(async () => ({status: 'success', value: {}})),
      cancel: vi.fn(async () => ({status: 'success', value: {}})),
      addListener: vi.fn(async () => ({remove: async () => {}})),
    } as unknown as SyntheticExportBridge;
    const bridge = scopedSyntheticExportBridge(native, {targetId: 'catalog-a', sessionToken: 'ephemeral-a'});
    const coordinator = new BackupV2ExportCoordinator({catalog: {read: async () => structuredClone(catalog)}, journal,
      readCover: async b => b.capaLocalPath ? {...cover, bookUuid: b.uuid!} : null,
      validateMedia: plan => validateNativeSourcesWithBridge(plan, bridge)});
    return {f, catalog, cover, coordinator, native, bridge, staged, written};
  }
  it.each([[true,false,2],[false,true,1],[true,true,3]] as const)('uses the same coordinator for ebook=%s audio=%s', async (includeEbooks, includeAudiobooks, count) => {
    const r = await setup(), before = structuredClone(r.catalog), plan = await r.coordinator.prepare({includeEbooks, includeAudiobooks});
    const report = await r.coordinator.export(plan,new NativeExportDestination(plan.manifest.backupId,r.bridge),new AbortController().signal);
    expect(report.status).toBe('verified'); expect(report.includedMedia).toBe(count); expect(r.catalog).toEqual(before);
    expect(r.staged.every(row => row.archivePath === 'books.json' || row.archivePath === 'reading.json')).toBe(true);
    expect(r.staged.every(row => !('base64' in row))).toBe(true);
    expect(r.written.some(row => 'coverBookUuid' in row)).toBe(true);
    expect(r.written.filter(row => 'storageReference' in row)).toHaveLength(count);
    const reading = JSON.parse(String(r.staged.find(row => row.archivePath === 'reading.json')!.text));
    // This fixture has one EPUB position; selecting audio must not invent one.
    expect(reading.readerPositions).toEqual(includeEbooks ? r.catalog.positions : []);
    expect(reading.sessions).toHaveLength(r.catalog.sessions.length);
    expect(reading.progress).toHaveLength(r.catalog.progress.length);
    expect(JSON.stringify(plan.manifest)).not.toMatch(/nativeCover|coverBookUuid|storageReference|sessionToken/);
    expect(r.native.confirm).toHaveBeenCalledOnce();
  });
  it('keeps unchecked categories outside the v2 path', async () => {
    const r = await setup(); await expect(r.coordinator.prepare({includeEbooks:false,includeAudiobooks:false})).rejects.toMatchObject({code:'CAPABILITY_UNAVAILABLE'});
    expect(r.native.write).not.toHaveBeenCalled();
  });
  it('injects the authorized identity after all caller arguments', async () => {
    const r = await setup();
    await r.bridge.confirm({operationId:'backup-test',targetId:'catalog-b',sessionToken:'other'} as Parameters<typeof r.bridge.confirm>[0]);
    expect(r.native.confirm).toHaveBeenCalledWith({operationId:'backup-test',targetId:'catalog-a',sessionToken:'ephemeral-a'});
  });
  it('prepares an independent operation and uses only the new session credentials after recovery', async () => {
    const r = await setup(), first = await r.coordinator.prepare({includeEbooks:true,includeAudiobooks:true});
    const second = await r.coordinator.prepare({includeEbooks:true,includeAudiobooks:true});
    expect(second.manifest.backupId).not.toBe(first.manifest.backupId);
    const fresh = scopedSyntheticExportBridge(r.native,{targetId:'catalog-a',sessionToken:'new-session'});
    await fresh.confirm({operationId:second.manifest.backupId,sessionToken:'ephemeral-a'} as Parameters<typeof fresh.confirm>[0]);
    expect(r.native.confirm).toHaveBeenLastCalledWith({operationId:second.manifest.backupId,targetId:'catalog-a',sessionToken:'new-session'});
    expect(r.native.write).not.toHaveBeenCalled();
  });
  it.each(['uuid','sha','size'] as const)('rejects invalid native cover %s before selecting a destination', async field => {
    const r = await setup();
    const broken = {...r.cover, ...(field==='uuid' ? {bookUuid:'other-target-book'} : field==='sha' ? {sha256:'invalid'} : {size:3*1024**2})};
    await expect(prepareExport(r.catalog,{includeEbooks:true,includeAudiobooks:true},async b => b.capaLocalPath ? broken : null,'backup-native-test'))
      .rejects.toHaveProperty('code',field==='size'?'LIMIT_EXCEEDED':'INTEGRITY_MISMATCH');
  });
  it('does not confirm a receipt with mismatched media SHA', async () => {
    const r=await setup(), plan=await r.coordinator.prepare({includeEbooks:true,includeAudiobooks:true});
    vi.mocked(r.native.write).mockResolvedValue({status:'success',value:{status:'verified',outputBytes:1234,zipSha256:'a'.repeat(64),durationMs:1,destination:'saf',
      entries:plan.payloads.map(p=>({archivePath:p.archivePath,sizeBytes:p.sizeBytes,sha256:'b'.repeat(64)}))}});
    const result=await r.coordinator.export(plan,new NativeExportDestination(plan.manifest.backupId,r.bridge),new AbortController().signal);
    expect(result).toMatchObject({status:'failed',error:'INTEGRITY_MISMATCH'}); expect(r.native.confirm).not.toHaveBeenCalled();
  });
  it('does not confirm when the source changes after native writing', async () => {
    const r=await setup(), plan=await r.coordinator.prepare({includeEbooks:true,includeAudiobooks:true});
    const write=vi.mocked(r.native.write).getMockImplementation()!;
    vi.mocked(r.native.write).mockImplementation(async req=>{const result=await write(req); r.catalog.books[0].nota=1; return result;});
    const result=await r.coordinator.export(plan,new NativeExportDestination(plan.manifest.backupId,r.bridge),new AbortController().signal);
    expect(result).toMatchObject({status:'failed',error:'CONFLICT'}); expect(r.native.confirm).not.toHaveBeenCalled();
  });
  it.each([
    ['IO_FAILED', false, 'IO_FAILED'], // interrupted write / failed close
    ['MEDIA_UNAVAILABLE', true, 'MEDIA_UNAVAILABLE'], // document cannot be reopened
    ['INTEGRITY_MISMATCH', true, 'INTEGRITY_MISMATCH'],
    ['SESSION_EXPIRED', false, 'CONFLICT'],
    ['OWNERSHIP_MISMATCH', false, 'CONFLICT'],
  ] as const)('never confirms native failure %s (closed=%s)', async (code, outputClosed, error) => {
    const r=await setup(), plan=await r.coordinator.prepare({includeEbooks:true,includeAudiobooks:true});
    vi.mocked(r.native.write).mockResolvedValue({status:'error',code,outputClosed});
    const result=await r.coordinator.export(plan,new NativeExportDestination(plan.manifest.backupId,r.bridge),new AbortController().signal);
    expect(result).toMatchObject({status:'failed',error,outputClosed,partialMayRemain:true});
    expect(r.native.confirm).not.toHaveBeenCalled(); expect(r.native.abandon).toHaveBeenCalledOnce();
  });
  it('propagates cancellation during native streaming and releases the output', async () => {
    const r=await setup(), plan=await r.coordinator.prepare({includeEbooks:true,includeAudiobooks:true}), controller=new AbortController();
    vi.mocked(r.native.write).mockImplementation(async () => {controller.abort();return {status:'error',code:'CANCELLED'};});
    const result=await r.coordinator.export(plan,new NativeExportDestination(plan.manifest.backupId,r.bridge),controller.signal);
    expect(result).toMatchObject({status:'cancelled',partialMayRemain:true});
    expect(r.native.cancel).toHaveBeenCalledWith({operationId:plan.manifest.backupId,targetId:'catalog-a',sessionToken:'ephemeral-a'});
    expect(r.native.confirm).not.toHaveBeenCalled(); expect(r.native.abandon).toHaveBeenCalledOnce();
  });
});
