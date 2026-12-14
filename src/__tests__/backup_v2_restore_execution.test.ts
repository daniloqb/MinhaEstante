import {validateBackupReadingData} from '../services/storage/backupV2/validation';
import {describe,it,expect,vi} from 'vitest';
import {syntheticRestoreFixture,restoreCapabilities} from './helpers/syntheticRestoreBackup';
import {TestFiles,TestRecords,testLocks} from './helpers/OpfsTestBackend';
import {TransactionalSqliteTestDatabase} from './helpers/TransactionalSqliteTestDatabase';
import {WebPersistentDatabaseAdapter} from '../services/database/webPersistentDatabaseAdapter';
import {WebOpfsStorageProvider} from '../services/storage/digital/web/WebOpfsStorageProvider';
import {RestoreCatalogRepository} from '../services/storage/backupV2/restore/catalog';
import {BackupV2RestorePlanner} from '../services/storage/backupV2/restore/BackupV2RestorePlanner';
import {inspectRestoreZip} from '../services/storage/backupV2/restore/inspectZip';
import {BackupV2RestoreExecutor} from '../services/storage/backupV2/restore/execution/BackupV2RestoreExecutor';
import {RestoreJournal} from '../services/storage/backupV2/restore/execution/journal';
import {WebRestoreDomain,SqlRestoreDomain,ISOLATED_RESTORE_MARKER_SCHEMA} from '../services/storage/backupV2/restore/execution/domain';
import {WebRestoreStaging} from '../services/storage/backupV2/restore/execution/web';
import {BookRepository} from '../services/database/bookRepository';
import {WebInMemoryDatabaseAdapter} from '../services/database/databaseService';
import {RestoreImportContext} from '../services/database/restoreImportContext';
import {restoreResolved} from '../services/storage/backupV2/restore/execution/contracts';
import type {RestoreExecutionRecord} from '../services/storage/backupV2/restore/execution/contracts';

class StreamingFiles extends TestFiles {
  largest=0;failClose=false;failReadback=false;
  async writeStream(area:'staging'|'committed',token:string,source:ReadableStream<Uint8Array>,max:number,signal?:AbortSignal,progress?:(n:number)=>Promise<void>) {
    const reader=source.getReader(),chunks:Uint8Array[]=[];let size=0;this.writes++;
    try {
      while(true){if(signal?.aborted)throw Error('cancel');const n=await reader.read();if(n.done)break;
        this.largest=Math.max(this.largest,n.value.length);size+=n.value.length;if(size>max||this.failWrite||this.quota)throw Error('write');
        chunks.push(n.value);await progress?.(size);}
      if(this.failClose)throw Error('close');this.data.set(`${area}/${token}`,new Blob(chunks as BlobPart[]));
    }finally{await reader.cancel().catch(()=>undefined);reader.releaseLock();}
  }
  override async read(area:string,token:string){const blob=await super.read(area,token);if(this.failReadback)throw Error('readback');return blob;}
}
async function setup(sql=false,point?: (p:string)=>Promise<void>,options={includeEbooks:true,includeAudiobooks:true},
  mutate?:(fixture:Awaited<ReturnType<typeof syntheticRestoreFixture>>)=>void) {
  const f=await syntheticRestoreFixture(0,options);mutate?.(f);
  const zip=await f.zip(),records=new TestRecords(),files=new StreamingFiles(),lock=testLocks();
  const db=sql?new TransactionalSqliteTestDatabase():new WebPersistentDatabaseAdapter(records,lock);
  if(db instanceof TransactionalSqliteTestDatabase)db.sql.exec(ISOLATED_RESTORE_MARKER_SCHEMA);
  const domain=db instanceof WebPersistentDatabaseAdapter?new WebRestoreDomain(db):new SqlRestoreDomain(db);
  const provider=new WebOpfsStorageProvider({records,files,lock,available:()=>true,storage:{estimate:async()=>({quota:1024**3,usage:0})} as StorageManager});
  await provider.interaction.requestConfiguration({interaction:'user-initiated'});
  const staging=new WebRestoreStaging(provider,files),journal=new RestoreJournal(records);
  const catalog=db instanceof WebPersistentDatabaseAdapter?new RestoreCatalogRepository(db):{read:()=>domain.read()};
  const planner=new BackupV2RestorePlanner({catalog,inspect:inspectRestoreZip,capabilities:async()=>restoreCapabilities()});
  const ports={planner,domain,staging,lock,assertIsolatedDev:async()=>{},checkpoint:point};
  const executor=new BackupV2RestoreExecutor(ports,journal),plan=(await planner.analyze(zip,'execution-test')).plan;
  const authorize=()=>executor.authorize(zip,plan,{intent:'restore-synthetic-empty-library'});
  return {f,zip,records,files,db,domain,provider,staging,journal,planner,executor,plan,authorize,ports};
}
describe('4.3B executor: synthetic metadata/storage doubles and real desktop SQLite',()=>{
  it.each([false,true])('5.1B optional tracking is atomically restored/re-exportable without changing older v2 (SQLite=%s)',async sql=>{
    const t=await setup(sql,undefined,{includeEbooks:true,includeAudiobooks:true},f=>{
      expect(validateBackupReadingData(f.reading,f.manifest,f.books.map(b=>b.uuid!)).valid).toBe(true);
      const media=f.manifest.media.find(m=>m.format==='epub')!;
      f.reading.tracking=[{id:'synthetic-tracking',bookUuid:media.bookUuid,format:'epub',attachmentId:media.id,currentValue:null,totalValue:null,chapter:'Synthetic chapter',createdAt:1,updatedAt:2}];
    });
    try{
      expect(t.plan.counts.tracking).toBe(1);
      expect(validateBackupReadingData({...t.f.reading,tracking:[...t.f.reading.tracking!,{...t.f.reading.tracking![0],id:'another-tracking'}]},t.f.manifest,t.f.books.map(b=>b.uuid!)).valid).toBe(false);
      const done=await t.executor.execute(await t.authorize());expect(done.state).toBe('RECONCILED');
      const snapshot=await t.domain.read();expect(snapshot.tracking).toHaveLength(1);
      const row=snapshot.tracking![0];expect(row).toMatchObject({format:'epub',chapter:'Synthetic chapter'});
      expect(snapshot.attachments.some(a=>a.id===row.attachmentId&&a.bookId===row.bookId)).toBe(true);
      const {prepareExport}=await import('../services/storage/backupV2/export/prepare');
      const {domainRevision:_revision,...portable}=snapshot;
      const result=await prepareExport(portable,{includeEbooks:true,includeAudiobooks:true},async()=>null,crypto.randomUUID());
      const reading=JSON.parse(await result.payloads.find(p=>p.archivePath==='reading.json')!.blob!.text());
      expect(reading.tracking[0].bookUuid).toBe(snapshot.books.find(b=>b.id===row.bookId)!.uuid);
      expect((await t.executor.recover(done.operationId)).state).toBe('RECONCILED');
      expect((await t.domain.read()).tracking).toHaveLength(1);
    }finally{await t.db.close();}
  });

  it('lifecycle: interrupted state survives reopening, blocks another attempt and durable cancellation releases it',async()=>{
    const t=await setup(true,async p=>{if(p==='after-copy')throw Error('synthetic interruption');});
    try {
      const failed=await t.executor.execute(await t.authorize());
      expect(failed.state).toBe('FAILED');expect(t.files.data.size).toBeGreaterThan(0);
      const reopened=new BackupV2RestoreExecutor(t.ports,new RestoreJournal(t.records));
      const interrupted=await reopened.recover(failed.operationId);
      expect(interrupted.state).toBe('INTERRUPTED');expect(await t.domain.marker(failed.operationId)).toBeUndefined();
      await expect(t.authorize()).rejects.toMatchObject({code:'RECOVERY_REQUIRED'});
      const before=[...t.files.data.entries()];
      const done=await reopened.cancelInterrupted(failed.operationId);
      expect(done).toMatchObject({state:'CANCELLED',cancellation:{noCommit:true,emptyDomain:true}});
      expect(restoreResolved((await t.journal.get(done.operationId))!)).toBe(true);
      expect([...t.files.data.entries()]).toEqual(before);
      expect((await reopened.recover(done.operationId)).state).toBe('CANCELLED');
      expect(await t.authorize()).toBeTruthy();
    }finally{await t.db.close();}
  });
  it.each([false,true])('restores all domains atomically, preserves source fields and remaps local IDs (SQLite=%s)',async sql=>{
    const t=await setup(sql);try {
      const done=await t.executor.execute(await t.authorize());expect(done.state).toBe('RECONCILED');
      const target=await t.domain.read();expect(target.books).toHaveLength(2);expect(target.attachments).toHaveLength(3);
      expect(target.positions).toHaveLength(1);expect(target.sessions).toHaveLength(1);expect(target.progress).toHaveLength(1);
      for(const incoming of t.f.books){const book=target.books.find(b=>b.uuid===incoming.uuid)!;
        expect(book).toMatchObject({uuid:incoming.uuid,tenho_fisico:incoming.tenho_fisico,formatos:incoming.formatos,status_leitura:incoming.status_leitura,dataCadastro:1,dataAtualizacao:2});}
      expect(target.attachments.every(a=>a.createdAt===1&&a.updatedAt===2)).toBe(true);
      expect(target.positions[0].updatedAt).toBe(2);expect(target.progress[0].updatedAt).toBe(2);
      expect(target.sessions[0].id).not.toBe(t.f.reading.sessions[0].id);expect(target.sessions[0].updatedAt).toBe(2);
      expect(target.progress[0].sessionId).toBe(target.sessions[0].id);expect(target.positions[0].attachmentId).toBe(done.commit!.identities.attachments['proof-epub']);
      expect(t.files.largest).toBeLessThanOrEqual(65536);
      expect((await t.executor.recover(done.operationId)).state).toBe('RECONCILED');
      expect((await t.executor.recover(done.operationId)).state).toBe('RECONCILED');expect((await t.domain.read()).sessions).toHaveLength(1);
    }finally{await t.db.close();}
  });
  it('rejects JSON authorization and consumes real session authorization once',async()=>{
    const t=await setup();await expect(t.executor.execute(JSON.parse(JSON.stringify(t.plan)))).rejects.toMatchObject({code:'AUTHORIZATION_REQUIRED'});
    const auth=await t.authorize();await t.executor.execute(auth);await expect(t.executor.execute(auth)).rejects.toMatchObject({code:'AUTHORIZATION_REQUIRED'});
  });
  it.each(['merge','replace-explicit'] as const)('blocks %s before any staging',async mode=>{
    const t=await setup();await expect(t.executor.authorize(t.zip,{...t.plan,mode},{intent:'restore-synthetic-empty-library'})).rejects.toMatchObject({code:'MODE_BLOCKED'});expect(t.files.writes).toBe(0);
  });
  it('blocks an adulterated or preliminary plan',async()=>{
    const t=await setup();await expect(t.executor.authorize(t.zip,{...t.plan,executable:true} as never,{intent:'restore-synthetic-empty-library'})).rejects.toMatchObject({code:'PLAN_MODIFIED'});
    await expect(t.executor.authorize(t.zip,{...t.plan,validation:'not-verified'},{intent:'restore-synthetic-empty-library'})).rejects.toMatchObject({code:'PLAN_MODIFIED'});
  });
  it('rejects an occupied library without removing its records',async()=>{
    const t=await setup();await new BookRepository(t.db).insert({...t.f.books[0],capaLocalPath:null});
    const before=await t.domain.read();await expect(t.authorize()).rejects.toMatchObject({code:'TARGET_NOT_EMPTY'});expect(await t.domain.read()).toEqual(before);expect(t.files.writes).toBe(0);
  });
  it('detects source replacement and destination revision changes',async()=>{
    const t=await setup();await expect(t.executor.authorize(new Blob(['changed']),t.plan,{intent:'restore-synthetic-empty-library'})).rejects.toMatchObject({code:'PLAN_STALE'});
    const rows=new WebInMemoryDatabaseAdapter();await rows.initialize();await t.records.compareAndSet('domain',0,rows.exportSnapshot());
    await expect(t.authorize()).rejects.toMatchObject({code:'PLAN_STALE'});
  });
  it.each(['before-staging','after-copy','after-files','before-commit','commit-books','commit-history','commit-before-marker'])('failure at %s retains staging with an empty catalog',async boundary=>{
    const t=await setup(false,async p=>{if(p===boundary)throw Error('synthetic interruption');});
    const record=await t.executor.execute(await t.authorize());expect(record.state).toBe('FAILED');expect((await t.domain.read()).books).toEqual([]);
    expect(await t.domain.marker(record.operationId)).toBeUndefined();expect((await t.executor.recover(record.operationId)).state).toBe('INTERRUPTED');
    expect((await t.domain.read()).attachments).toEqual([]);
  });
  it.each(['after-commit','reconciling'])('recovers committed domain after %s without replaying records',async boundary=>{
    let fail=true;const t=await setup(false,async p=>{if(fail&&p===boundary)throw Error('lost acknowledgement');});
    const record=await t.executor.execute(await t.authorize());expect(record.state).toBe('NEEDS_REVIEW');expect((await t.domain.read()).books).toHaveLength(2);
    fail=false;const reopened=new BackupV2RestoreExecutor(t.ports,new RestoreJournal(t.records));
    expect((await reopened.recover(record.operationId)).state).toBe('RECONCILED');expect((await reopened.recover(record.operationId)).state).toBe('RECONCILED');
    expect((await t.domain.read()).progress).toHaveLength(1);
  });
  it.each(['write','close','readback','quota'])('storage %s failure leaves no domain',async fault=>{
    const t=await setup();if(fault==='write')t.files.failWrite=true;if(fault==='close')t.files.failClose=true;if(fault==='readback')t.files.failReadback=true;if(fault==='quota')t.files.quota=true;
    const result=await t.executor.execute(await t.authorize());expect(result.state).toBe('FAILED');expect((await t.domain.read()).books).toHaveLength(0);
  });
  it('durable intent failure precedes every physical write',async()=>{
    const t=await setup(),auth=await t.authorize();t.records.failJournal=true;await expect(t.executor.execute(auth)).rejects.toThrow();expect(t.files.writes).toBe(0);
  });
  it('rolls back all SQLite rows and the atomic marker on a late transaction failure',async()=>{
    const t=await setup(true,async p=>{if(p==='commit-before-marker')throw Error('late SQL failure');});
    try{const result=await t.executor.execute(await t.authorize());expect(result.state).toBe('FAILED');expect((await t.domain.read()).books).toHaveLength(0);expect(await t.domain.marker(result.operationId)).toBeUndefined();}finally{await t.db.close();}
  });
  it('blocks a SQLite database without opt-in receipt schema before staging',async()=>{
    const t=await setup(true);try{(t.db as TransactionalSqliteTestDatabase).sql.exec('DROP TABLE restore_commit_receipts');await expect(t.authorize()).rejects.toMatchObject({code:'ATOMIC_MARKER_UNAVAILABLE'});expect(t.files.writes).toBe(0);}finally{await t.db.close();}
  });
  it('honors precommit cancellation but reports an actual commit if cancellation arrives inside it',async()=>{
    const stop=new AbortController();const t=await setup(false,async p=>{if(p==='commit-books')stop.abort();});
    const result=await t.executor.execute(await t.authorize(),{signal:stop.signal});expect(result.state).toBe('RECONCILED');expect((await t.domain.read()).books).toHaveLength(2);
  });
  it('cancellation after staging retains files and does not persist bibliographic links',async()=>{
    const stop=new AbortController(),t=await setup(false,async p=>{if(p==='after-files')stop.abort();});
    const result=await t.executor.execute(await t.authorize(),{signal:stop.signal});expect(result.state).toBe('CANCELLED');expect((await t.domain.read()).attachments).toHaveLength(0);
    expect((await t.executor.recover(result.operationId)).state).toBe('CANCELLED');expect(t.files.data.size).toBeGreaterThan(0);
  });
  it('restores deliberate history independently of omitted ebooks',async()=>{
    const t=await setup(false,undefined,{includeEbooks:false,includeAudiobooks:true});
    const result=await t.executor.execute(await t.authorize());expect(result.state).toBe('RECONCILED');const c=await t.domain.read();expect(c.positions).toHaveLength(0);expect(c.sessions).toHaveLength(1);expect(c.attachments).toHaveLength(1);
  });
  it('guards transaction lifetime for controlled repository imports',async()=>{
    const t=await setup();let saved!:RestoreImportContext;await RestoreImportContext.inPrivateSnapshot(new WebInMemoryDatabaseAdapter(),async scope=>{saved=scope;});
    expect(()=>saved.assert(t.db)).toThrow();await expect(new BookRepository(t.db).importRestored(t.f.books[0],saved)).rejects.toThrow();
  });
  it('classifies a missing/changed committed catalog as review rather than replay',async()=>{
    const t=await setup();const done=await t.executor.execute(await t.authorize());
    const book=(await t.domain.read()).books[0];await new BookRepository(t.db).update({...book,nota:3});
    expect((await t.executor.recover(done.operationId)).state).toBe('NEEDS_REVIEW');expect((await t.domain.read()).books).toHaveLength(2);
  });
  it('keeps journal receipts private and records no source authorization handle',async()=>{
    const t=await setup();const done=await t.executor.execute(await t.authorize());const record=await t.journal.get(done.operationId) as RestoreExecutionRecord;
    expect(JSON.stringify(record)).not.toContain('sourceToken');expect(record.receipts).toHaveLength(4);expect(vi.isMockFunction(t.domain.commit)).toBe(false);
  });
  it.each(['m4a','m4b'] as const)('streams a structurally valid %s fixture and restores its compatible audio position',async format=>{
    const box=(type:string,body:Uint8Array)=>{const out=new Uint8Array(body.length+8);new DataView(out.buffer).setUint32(0,out.length);out.set(new TextEncoder().encode(type),4);out.set(body,8);return out;};
    const t=await setup(false,undefined,undefined,f=>{
      const media=f.manifest.media[2];Object.assign(media,{format,filename:`synthetic.${format}`,archivePath:`media/audiobooks/proof-mp3.${format}`});
      f.payloads.delete('media/audiobooks/proof-mp3.mp3');
      const brands=new TextEncoder().encode('M4A \0\0\0\0isom'),moov=new TextEncoder().encode('soun mp4a');
      f.payloads.set(`media/audiobooks/proof-mp3.${format}`,new Blob([box('ftyp',brands),box('moov',moov),box('mdat',new Uint8Array(128))]));
      f.reading.readerPositions.push({id:'audio-position',attachmentId:media.id,locationType:'audio_seconds',location:'1',updatedAt:2});
    });
    const r=await t.executor.execute(await t.authorize());expect(r.state).toBe('RECONCILED');
    const target=await t.domain.read();expect(target.attachments.some(a=>a.format===format)).toBe(true);expect(target.positions.some(p=>p.locationType==='audio_seconds')).toBe(true);
  });
  it('preserves valid epoch-zero timestamps in both persisted domain and imported history',async()=>{
    const t=await setup(false,undefined,undefined,f=>{
      f.books[0].dataCadastro=0;f.books[0].dataAtualizacao=0;
      f.reading.sessions[0]={...f.reading.sessions[0],startedAt:0,updatedAt:0};f.reading.progress[0].updatedAt=0;f.reading.readerPositions[0].updatedAt=0;
    });
    expect((await t.executor.execute(await t.authorize())).state).toBe('RECONCILED');
    const c=await t.domain.read();expect(c.books.find(b=>b.uuid===t.f.books[0].uuid)?.dataAtualizacao).toBe(0);expect(c.sessions[0].updatedAt).toBe(0);expect(c.positions[0].updatedAt).toBe(0);expect(c.progress[0].updatedAt).toBe(0);
  });
  it('rejects forged transaction objects even when they offer an assert method',async()=>{
    const t=await setup();await expect(new BookRepository(t.db).importRestored(t.f.books[0],{db:t.db,assert:()=>{}} as never)).rejects.toThrow();
  });
  it('seals staging receipts into the atomic commit evidence',async()=>{
    const t=await setup(),r=await t.executor.execute(await t.authorize()),changed=structuredClone(r);
    Object.assign(changed.receipts[0],{coverReference:'covers/other-owned-file.png'});await t.journal.save(changed);
    expect((await t.executor.recover(r.operationId)).state).toBe('NEEDS_REVIEW');expect((await t.domain.read()).books).toHaveLength(2);
  });
  it('serializes simultaneous restore sessions across the shared execution lock',async()=>{
    const t=await setup(),second=new BackupV2RestoreExecutor(t.ports,t.journal),authA=await t.authorize();
    const authB=await second.authorize(t.zip,t.plan,{intent:'restore-synthetic-empty-library'});
    const results=await Promise.allSettled([t.executor.execute(authA),second.execute(authB)]);
    expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);expect((await t.domain.read()).books).toHaveLength(2);expect(await t.journal.list()).toHaveLength(1);
  });
  it('keeps UNKNOWN_SPACE and insufficient budgets blocked without inventing capacity',async()=>{
    const t=await setup();
    for(const destinationAvailableBytes of [null,1]) {
      const planner=new BackupV2RestorePlanner({catalog:{read:()=>t.domain.read()},inspect:inspectRestoreZip,capabilities:async()=>({...restoreCapabilities(),destinationAvailableBytes})});
      const executor=new BackupV2RestoreExecutor({...t.ports,planner},t.journal),p=(await planner.analyze(t.zip,'unknown-space')).plan;
      await expect(executor.authorize(t.zip,p,{intent:'restore-synthetic-empty-library'})).rejects.toMatchObject({code:'PLAN_BLOCKED'});
    }
    expect(t.files.writes).toBe(0);
  });
  it('rolls back the full Web domain on a failed atomic CAS',async()=>{
    const t=await setup(),auth=await t.authorize();t.records.failCommit=true;
    const result=await t.executor.execute(auth);expect(result.state).toBe('FAILED');expect((await t.domain.read()).books).toHaveLength(0);
  });
  it('blocks orphan history even when a book-based catalog walk looks empty',async()=>{
    const t=await setup(true);try{
      (t.db as TransactionalSqliteTestDatabase).sql.exec("PRAGMA foreign_keys=OFF; INSERT INTO reading_sessions (id,book_id,status,started_at,updated_at) VALUES ('orphan',999,'active',1,2);");
      expect((await t.domain.read()).books).toHaveLength(0);
      await expect(t.authorize()).rejects.toMatchObject({code:'TARGET_NOT_EMPTY'});expect(t.files.writes).toBe(0);
    }finally{await t.db.close();}
  });
  it('rolls back the receipt together with all rows if SQL COMMIT fails',async()=>{
    let sql:TransactionalSqliteTestDatabase;
    const t=await setup(true,async p=>{if(p==='commit-before-marker')sql.failCommit=true;});sql=t.db as TransactionalSqliteTestDatabase;
    try{
      const r=await t.executor.execute(await t.authorize());expect(r.state).toBe('FAILED');sql.failCommit=false;
      expect((await t.domain.read()).books).toHaveLength(0);expect(await t.domain.marker(r.operationId)).toBeUndefined();
    }finally{await t.db.close();}
  });
  it('never overwrites an existing managed file when a generated token collides',async()=>{
    const t=await setup(),token='00000000-0000-4000-8000-000000000000';
    t.files.data.set(`committed/${token}`,new Blob(['protected-existing-bytes']));
    const uuid=vi.spyOn(crypto,'randomUUID').mockReturnValue(token);
    try{
      const media=t.f.manifest.media.find(m=>m.format==='pdf')!,bytes=t.f.payloads.get('media/ebooks/proof-pdf.pdf')!;
      const result=await t.provider.importStream({operationId:'collision-operation',type:'ebook',format:'pdf',filename:'synthetic.pdf',
        expected:{sizeBytes:media.sizeBytes!,checksum:{algorithm:'sha256',value:media.sha256!}},open:async()=>bytes.stream()});
      expect(result).toMatchObject({status:'error',error:{code:'OPERATION_CONFLICT'}});
      expect(await t.files.data.get(`committed/${token}`)!.text()).toBe('protected-existing-bytes');expect(t.files.writes).toBe(0);
    }finally{uuid.mockRestore();}
  });
  it('recognizes the atomic receipt after losing the final journal write',async()=>{
    let block=true;const t=await setup(false,async p=>{if(block&&p==='after-commit')t.records.failJournal=true;});
    await expect(t.executor.execute(await t.authorize())).rejects.toThrow();
    block=false;t.records.failJournal=false;
    const record=(await t.journal.list())[0];expect(record.state).toBe('DOMAIN_COMMITTING');
    expect((await t.executor.recover(record.operationId)).state).toBe('RECONCILED');expect((await t.domain.read()).sessions).toHaveLength(1);
  });
  it('rejects generated identity collisions instead of replacing rows in the private snapshot',async()=>{
    let uuid:ReturnType<typeof vi.spyOn>|undefined;
    const t=await setup(false,async p=>{if(p==='commit-start')uuid=vi.spyOn(crypto,'randomUUID').mockReturnValue('00000000-0000-4000-8000-000000000000');});
    try{const r=await t.executor.execute(await t.authorize());expect(r.state).toBe('FAILED');expect((await t.domain.read()).books).toHaveLength(0);}
    finally{uuid?.mockRestore();}
  });
});
