import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { BackupV2RestoreInspection } from '../services/storage/backupV2/restore/contracts';
import type { CatalogSnapshot } from '../services/storage/backupV2/export/types';
import { inspectRestoreZip } from '../services/storage/backupV2/restore/inspectZip';
import { createRestorePlan, findRestoreConflicts, revalidateRestorePlan } from '../services/storage/backupV2/restore/planning';
import { BackupV2RestorePlanner } from '../services/storage/backupV2/restore/BackupV2RestorePlanner';
import { syntheticRestoreFixture, emptyCatalog, restoreCapabilities } from './helpers/syntheticRestoreBackup';
import { BackupCatalogRepository } from '../services/storage/backupV2/export/catalog';
import { WebPersistentDatabaseAdapter } from '../services/database/webPersistentDatabaseAdapter';
import type { DurableRecordStore } from '../services/storage/web/IndexedDbStore';
import { BookRepository } from '../services/database/bookRepository';
import { snapshotDigest } from '../services/storage/backupV2/export/prepare';
import { RestoreCatalogRepository } from '../services/storage/backupV2/restore/catalog';
import { TransactionalSqliteTestDatabase } from './helpers/TransactionalSqliteTestDatabase';
import { DatabaseService } from '../services/database/databaseService';

let inspection: BackupV2RestoreInspection, target: CatalogSnapshot, zip: Blob;
beforeAll(async()=>{const f=await syntheticRestoreFixture();zip=await f.zip();inspection=await inspectRestoreZip(zip);target=f.target();});
const plan=(current=emptyCatalog(),incoming=inspection,capabilities=restoreCapabilities(),mode:'empty-library'|'merge'|'replace-explicit'='empty-library')=>
  createRestorePlan({planId:'synthetic-plan',inspection:incoming,target:current,capabilities,mode});

describe('4.3A identity/conflict policy: planning only, never merge/replace',()=>{
  it('describes a conflict-free empty library with counts, dependencies and source/destination digests',async()=>{
    const p=await plan();expect(p.readiness).toBe('eligible-for-future-empty-library-executor');expect(p.conflicts).toEqual([]);
    expect(p.counts).toEqual({books:2,covers:1,attachments:3,positions:1,sessions:1,progress:1});
    expect(p.operations.filter(o=>o.kind==='create-book')).toHaveLength(2);expect(p.operations.find(o=>o.kind==='rebuild-position-after-media')?.dependsOn).toEqual(['proof-epub']);
    expect(p.source?.sha256).toBe(inspection.source?.sha256);expect(p.targetDigest).toMatch(/^[a-f0-9]{64}$/);
    expect(p.executable).toBe(false);expect(p.readyToCommit).toBe(false);
  });
  it('plans creation for a UUID absent from a nonempty destination without authorizing execution',async()=>{
    const t=emptyCatalog();t.books=[{...target.books[0],id:999,uuid:'different-book',titulo:'Another book',autores:['Another author']}];
    const p=await plan(t);expect(p.operations.filter(o=>o.kind==='create-book')).toHaveLength(2);expect(p.blockers).toContainEqual({code:'TARGET_NOT_EMPTY',at:'plan.target'});
  });
  it('recognizes identical UUID/data without assuming attachments/history are identical',async()=>{
    const t={...emptyCatalog(),books:structuredClone(target.books)};
    const p=await plan(t);expect(p.conflicts.filter(c=>c.kind==='book-identical')).toHaveLength(2);expect(p.operations.filter(o=>o.kind==='create-book')).toEqual([]);
    expect(p.operations.filter(o=>o.kind==='stage-media')).toHaveLength(3);
  });
  it('reports divergent field NAMES for equal UUIDs without copying personal values into the plan',async()=>{
    const t=structuredClone(target);t.books[0].titulo='Synthetic private value';t.books[0].tenho_fisico=true;
    const p=await plan(t);expect(p.conflicts.find(c=>c.kind==='book-different')?.differences).toEqual(['tenho_fisico','titulo']);
    expect(JSON.stringify(p)).not.toContain('Synthetic private value');
  });
  it.each(['isbn13','isbn10'] as const)('treats equal %s and different UUID as a review suggestion only',key=>{
    const i=structuredClone(inspection),t=emptyCatalog();i.books[0][key]='1234567890';t.books=[{...target.books[0],uuid:'other-uuid',[key]:'1234567890'}];
    const cs=findRestoreConflicts(i,t);expect(cs.some(c=>c.kind==='isbn-different-uuid'&&c.severity==='warning'&&c.decision==='keep-separate')).toBe(true);
    expect(cs.some(c=>c.kind==='book-identical')).toBe(false);
  });
  it('treats equal title/author and different UUID as a warning; never merges',()=>{
    const t={...emptyCatalog(),books:[{...target.books[0],uuid:'other-uuid'}]};
    expect(findRestoreConflicts(inspection,t)).toContainEqual(expect.objectContaining({kind:'title-author-different-uuid',decision:'keep-separate',severity:'warning'}));
  });
  it('offers only potential local reuse for a matching attachment hash, format, size and binding',()=>{
    expect(findRestoreConflicts(inspection,target)).toContainEqual(expect.objectContaining({kind:'attachment-identical',decision:'possible-reuse-after-local-verification'}));
  });
  it.each(['checksum','format','sizeBytes','bookId'] as const)('detects attachment conflict on %s',key=>{
    const t=structuredClone(target);Object.assign(t.attachments[0],{[key]:key==='checksum'?'a'.repeat(64):key==='format'?'pdf':key==='sizeBytes'?99:2});
    expect(findRestoreConflicts(inspection,t).some(c=>['attachment-different','attachment-id'].includes(c.kind)&&c.incomingId==='proof-epub')).toBe(true);
  });
  it('detects an attachment ID already used by another book even if the incoming book UUID is new',()=>{
    const t=structuredClone(target);t.books[0].uuid='new-other-uuid';
    expect(findRestoreConflicts(inspection,t).some(c=>c.kind==='attachment-id')).toBe(true);
  });
  it('does not propose reuse based on hash alone in another slot',()=>{
    const t=structuredClone(target);t.attachments[0].bookId=2;
    expect(findRestoreConflicts(inspection,t).filter(c=>c.incomingId==='proof-epub').some(c=>c.kind==='attachment-identical')).toBe(false);
  });
  it('preserves an existing reader position pending an explicit future decision',()=>{
    const t=structuredClone(target);t.positions[0].location='epubcfi(/6/4)';
    expect(findRestoreConflicts(inspection,t)).toContainEqual(expect.objectContaining({kind:'reader-position',differences:['location'],decision:'preserve-existing-pending-policy'}));
  });
  it('detects a position ID collision on a different attachment',()=>{
    const t=structuredClone(target);t.positions[0].attachmentId='proof-pdf';t.positions[0].locationType='pdf_page';t.positions[0].location='2';
    expect(findRestoreConflicts(inspection,t).some(c=>c.kind==='reader-position')).toBe(true);
  });
  it('detects identical session identity without concatenating or summing history',()=>{
    expect(findRestoreConflicts(inspection,target)).toContainEqual(expect.objectContaining({kind:'session-id',identical:true,decision:'preserve-existing-pending-policy'}));
  });
  it('detects divergent session history and active sessions with different identities',()=>{
    const t=structuredClone(target);t.sessions[0].updatedAt=3;
    expect(findRestoreConflicts(inspection,t).find(c=>c.kind==='session-id')?.identical).toBe(false);
    t.sessions[0].id='other-active';t.progress=[];
    expect(findRestoreConflicts(inspection,t).some(c=>c.kind==='active-session')).toBe(true);
  });
  it.each(['id','sessionId'] as const)('detects progress conflict by %s',key=>{
    const t=structuredClone(target);t.progress[0].currentValue=7;if(key==='sessionId')t.progress[0].id='other-progress';
    expect(findRestoreConflicts(inspection,t).some(c=>c.kind===(key==='id'?'progress-id':'progress-session')&&!c.identical)).toBe(true);
  });
  it.each(['merge','replace-explicit'] as const)('%s remains nonexecutable even in an empty library',async mode=>{
    const p=await plan(emptyCatalog(),inspection,restoreCapabilities(),mode);expect(p.readiness).toBe('blocked');expect(p.executable).toBe(false);
    expect(p.blockers).toContainEqual({code:'POLICY_NOT_IMPLEMENTED',at:'plan.mode'});
  });
  it.each(['not-verified','verifying','failed','cancelled','incompatible'] as const)('cannot treat %s as ready',async validation=>{
    const p=await plan(emptyCatalog(),{...inspection,validation});expect(p.readiness).toBe('blocked');expect(p.readyToCommit).toBe(false);
  });
  it('does not invent reader positions for omitted media but plans deliberate history independently',async()=>{
    const f=await syntheticRestoreFixture(0,{includeEbooks:false,includeAudiobooks:true});const p=await plan(emptyCatalog(),await inspectRestoreZip(await f.zip()));
    expect(p.media.filter(m=>m.state==='omitted-by-choice')).toHaveLength(2);expect(p.reading.positionsAfterVerifiedMedia).toEqual([]);
    expect(p.reading.omittedMediaPositionState).toBe('not-exported-or-unknown');expect(p.counts.sessions).toBe(1);expect(p.counts.progress).toBe(1);
  });
  it('rejects ambiguous destination UUIDs instead of treating corrupted state as empty',async()=>{
    const t=structuredClone(target);t.books[1].uuid=t.books[0].uuid;await expect(plan(t)).rejects.toMatchObject({code:'INVALID_REFERENCE'});
  });
});

describe('4.3A resource and staleness boundaries',()=>{
  it('estimates staging plus a future independent copy and metadata overhead',async()=>{
    const p=await plan();expect(p.space.futureCopyBytes).toBe(p.space.stagingBytes);expect(p.space.destinationRequiredBytes).toBe(2*p.space.stagingBytes+p.space.metadataOverheadBytes);
    expect(p.space.assurance).toBe('estimate-only');
  });
  it('keeps internal cache and SAF destination budgets distinct',async()=>{
    const c={...restoreCapabilities(),platform:'android' as const,cacheRequired:true,privateAvailableBytes:1};const p=await plan(emptyCatalog(),inspection,c);
    expect(p.space.cacheBytes).toBe(zip.size);expect(p.blockers.some(b=>b.code==='INSUFFICIENT_SPACE')).toBe(true);
  });
  it.each(['privateAvailableBytes','destinationAvailableBytes'] as const)('blocks unknown %s',async key=>{
    const p=await plan(emptyCatalog(),inspection,{...restoreCapabilities(),[key]:null});expect(p.blockers.some(b=>b.code==='UNKNOWN_SPACE')).toBe(true);
  });
  it('blocks estimated insufficient destination space without deleting anything',async()=>{
    const p=await plan(emptyCatalog(),inspection,{...restoreCapabilities(),destinationAvailableBytes:1});expect(p.blockers.some(b=>b.code==='INSUFFICIENT_SPACE')).toBe(true);
  });
  it.each(['destinationAccessible','stagingSupported','randomAccess','incrementalSha256'] as const)('blocks unavailable %s',async key=>{
    expect((await plan(emptyCatalog(),inspection,{...restoreCapabilities(),[key]:false})).blockers.some(b=>b.code==='CAPABILITY_UNAVAILABLE')).toBe(true);
  });
  it('blocks a destination whose tested limits are lower than the received backup',async()=>{
    expect((await plan(emptyCatalog(),inspection,{...restoreCapabilities(),maxEntryBytes:1})).blockers.some(b=>b.code==='LIMIT_EXCEEDED')).toBe(true);
  });
  it('revalidates unchanged source/catalog/capabilities',async()=>{
    const p=await plan();expect(await revalidateRestorePlan(p,{inspection,target:emptyCatalog(),capabilities:restoreCapabilities()})).toEqual({current:true,reasons:[]});
  });
  it.each(['books','attachments','positions','sessions','progress'] as const)('invalidates a plan after a %s modification',async key=>{
    const t=structuredClone(target),p=await plan(t); if(key==='books')t.books[0].nota=1;
    if(key==='attachments')t.attachments[0].storageReference='changed-local-token';if(key==='positions')t.positions[0].location='epubcfi(/6/4)';
    if(key==='sessions')t.sessions[0].updatedAt++;if(key==='progress')t.progress[0].currentValue++;
    const result=await revalidateRestorePlan(p,{inspection,target:t,capabilities:restoreCapabilities()});expect(result.current).toBe(false);expect(result.reasons).toContain('catalog-changed');
  });
  it('detects replacement of the ZIP even with the same backup ID',async()=>{
    const p=await plan(),changed={...inspection,source:{...inspection.source!,sha256:'a'.repeat(64)}};
    expect((await revalidateRestorePlan(p,{inspection:changed,target:emptyCatalog(),capabilities:restoreCapabilities()})).reasons).toContain('source-changed-or-unverified');
  });
  it('requires reinspection rather than trusting a preliminary source',async()=>{
    const p=await plan();expect((await revalidateRestorePlan(p,{inspection:{...inspection,validation:'not-verified'},target:emptyCatalog(),capabilities:restoreCapabilities()})).current).toBe(false);
  });
  it('detects changed provider capabilities',async()=>{
    const p=await plan();expect((await revalidateRestorePlan(p,{inspection,target:emptyCatalog(),capabilities:{...restoreCapabilities(),destinationAccessible:false}})).reasons).toContain('capabilities-changed');
  });
  it('does not make a plan stale just because sufficient free-space estimates fluctuate',async()=>{
    const p=await plan();expect((await revalidateRestorePlan(p,{inspection,target:emptyCatalog(),capabilities:{...restoreCapabilities(),privateAvailableBytes:100*1024**2}})).current).toBe(true);
  });
  it('makes a plan stale if previously sufficient estimated resources become insufficient',async()=>{
    const p=await plan();expect((await revalidateRestorePlan(p,{inspection,target:emptyCatalog(),capabilities:{...restoreCapabilities(),destinationAvailableBytes:1}})).reasons).toContain('resources-changed');
  });
  it('invalidates a changed IndexedDB revision even if the catalog content was changed back',async()=>{
    const p=await createRestorePlan({planId:'revision-plan',inspection,target:{...emptyCatalog(),domainRevision:1},capabilities:restoreCapabilities()});
    expect((await revalidateRestorePlan(p,{inspection,target:{...emptyCatalog(),domainRevision:3},capabilities:restoreCapabilities()})).reasons).toContain('catalog-changed');
  });
  it('detects modification of a serialized plan and freezes in-memory plans',async()=>{
    const p=await plan();expect(Object.isFrozen(p)).toBe(true);expect(Object.isFrozen(p.operations)).toBe(true);
    const changed=structuredClone(p);Object.assign(changed,{mode:'replace-explicit'});
    expect((await revalidateRestorePlan(changed,{inspection,target:emptyCatalog(),capabilities:restoreCapabilities()})).reasons).toContain('plan-modified');
  });
  it('serializes no managed references, binaries, credentials, full books or positions',async()=>{
    const p=await plan(target),serialized=JSON.stringify(p);expect(serialized).not.toContain('storageReference');expect(serialized).not.toContain('synthetic-proof');
    expect(serialized).not.toContain('epubcfi(');expect(serialized).not.toContain('Autor sintético');expect(JSON.parse(serialized).readyToCommit).toBe(false);
  });
});

class Records implements DurableRecordStore {
  values=new Map<string,unknown>();writes=0;
  async get<T>(key:string){return structuredClone(this.values.get(key)) as T|undefined;}
  async put<T>(key:string,value:T){this.writes++;this.values.set(key,structuredClone(value));}
  async list<T>(prefix:string){return [...this.values].filter(([key])=>key.startsWith(prefix)).map(([,v])=>structuredClone(v)) as T[];}
  async compareAndSet<T>(key:string,revision:number,value:T){await this.put(key,{version:1,revision:revision+1,value});}
}
describe('4.3A read-port coordinator and persisted adapter contract (not physical IndexedDB/SQLite)',()=>{
  it('does not initialize or migrate an unopened library through the initialized read port',async()=>{
    const service=DatabaseService.createTestInstance(),initialize=vi.spyOn(service,'initialize');
    await expect(RestoreCatalogRepository.fromInitializedService(service).read()).rejects.toThrow('initialized library');expect(initialize).not.toHaveBeenCalled();
  });
  it('uses the actual persisted adapter revision without any commit/CAS during analysis or revalidation',async()=>{
    const records=new Records(),db=new WebPersistentDatabaseAdapter(records,async(_n,work)=>work()),book=new BookRepository(db);
    await book.insert({...target.books[0],capaLocalPath:null});const before=await records.get('domain'),writes=records.writes;
    const planner=new BackupV2RestorePlanner({catalog:new RestoreCatalogRepository(db),capabilities:async()=>restoreCapabilities(),inspect:inspectRestoreZip});
    const result=await planner.analyze(zip,'read-only-plan');await planner.revalidate(result.plan,zip);
    expect(await records.get('domain')).toEqual(before);expect(records.writes).toBe(writes);
    expect(result.plan.targetRevision).toBe((before as {revision:number}).revision);
  });
  it('performs no domain writes in real desktop SQLite during planning (not an Android test)',async()=>{
    const db=new TransactionalSqliteTestDatabase();
    try {
      await new BookRepository(db).insert({...target.books[0],capaLocalPath:null});
      const readonlyDb=Object.assign(db,{readInSnapshot:<T>(fn:(tx:TransactionalSqliteTestDatabase)=>Promise<T>)=>db.runInTransaction(()=>fn(db))});
      const execute=vi.spyOn(db,'execute'),before=db.sql.prepare('SELECT total_changes() AS changes').get();
      const planner=new BackupV2RestorePlanner({catalog:new BackupCatalogRepository(readonlyDb),capabilities:async()=>restoreCapabilities(),inspect:inspectRestoreZip});
      const result=await planner.analyze(zip,'sqlite-read-plan');await planner.revalidate(result.plan,zip);
      expect(execute).not.toHaveBeenCalled();expect(db.sql.prepare('SELECT total_changes() AS changes').get()).toEqual(before);
    }finally{await db.close();}
  });
  it('exposes no executor, write port, import callback, provider cleanup or confirmation method',()=>{
    expect(Object.getOwnPropertyNames(BackupV2RestorePlanner.prototype).sort()).toEqual(['analyze','constructor','inspect','revalidate']);
  });
  it('detects destination changes while preparing the final plan',async()=>{
    let n=0;const read=vi.fn(async()=>++n===1?emptyCatalog():structuredClone(target));
    const planner=new BackupV2RestorePlanner({catalog:{read},capabilities:async()=>restoreCapabilities(),inspect:inspectRestoreZip});
    await expect(planner.analyze(zip,'changing-target')).rejects.toMatchObject({code:'CONFLICT'});
  });
  it.each(['content','revision'] as const)('detects %s changes during the closing revalidation snapshot',async change=>{
    const p=await createRestorePlan({planId:'revalidation-boundary',inspection,target:{...emptyCatalog(),domainRevision:1},capabilities:restoreCapabilities()});
    let reads=0;
    const read=vi.fn(async()=>{
      reads++;
      return {...(change==='content' && reads>1 ? structuredClone(target) : emptyCatalog()),domainRevision:change==='revision' && reads>1 ? 2 : 1};
    });
    const planner=new BackupV2RestorePlanner({catalog:{read},capabilities:async()=>restoreCapabilities(),inspect:inspectRestoreZip});
    expect(await planner.revalidate(p,zip)).toEqual({current:false,reasons:['catalog-changed']});
    expect(read).toHaveBeenCalledTimes(2);
  });
  it('honors cancellation during the closing revalidation snapshot',async()=>{
    const p=await plan(),stop=new AbortController();let reads=0;
    const read=vi.fn(async()=>{if(++reads===2)stop.abort();return emptyCatalog();});
    const planner=new BackupV2RestorePlanner({catalog:{read},capabilities:async()=>restoreCapabilities(),inspect:inspectRestoreZip});
    await expect(planner.revalidate(p,zip,{signal:stop.signal})).rejects.toMatchObject({code:'CANCELLED'});
  });
  it('cancellation never calls the destination catalog after source verification is cancelled',async()=>{
    const read=vi.fn(async()=>emptyCatalog()),stop=new AbortController();stop.abort();
    const planner=new BackupV2RestorePlanner({catalog:{read},capabilities:async()=>restoreCapabilities(),inspect:inspectRestoreZip});
    await expect(planner.analyze(zip,'cancelled',{signal:stop.signal})).rejects.toMatchObject({code:'CANCELLED'});expect(read).not.toHaveBeenCalled();
  });
  it('read failures preserve the target and never call any write operation',async()=>{
    const before=await snapshotDigest(target);const planner=new BackupV2RestorePlanner<Blob>({catalog:{read:async()=>{throw Error('read failed');}},
      capabilities:async()=>restoreCapabilities(),inspect:inspectRestoreZip});await expect(planner.analyze(zip,'failed')).rejects.toThrow();expect(await snapshotDigest(target)).toBe(before);
  });
});
