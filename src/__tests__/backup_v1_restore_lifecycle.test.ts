import {describe, expect, it, vi} from 'vitest';
import {restoreCapabilities} from './helpers/syntheticRestoreBackup';
import {syntheticLegacyRestoreFixture as fixture} from './helpers/isolatedLegacyRestoreFixture';
import {TestFiles, TestRecords, testLocks} from './helpers/OpfsTestBackend';
import {digestBlob} from '../services/storage/backupV2/export/prepare';
import {TransactionalSqliteTestDatabase} from './helpers/TransactionalSqliteTestDatabase';
import {validateIsolatedLegacyEvidence} from '../services/storage/backupV2/restore/legacy';
import {validateRestoreEvidence,validateRestoreBooks} from '../services/storage/backupV2/restore/validation';
import {ANDROID_RESTORE_LIMITS} from '../services/storage/backupV2/restore/contracts';
import {BackupV2RestorePlanner} from '../services/storage/backupV2/restore/BackupV2RestorePlanner';
import {BackupV2RestoreExecutor} from '../services/storage/backupV2/restore/execution/BackupV2RestoreExecutor';
import {SqlRestoreDomain, ISOLATED_RESTORE_MARKER_SCHEMA} from '../services/storage/backupV2/restore/execution/domain';
import {WebRestoreStaging} from '../services/storage/backupV2/restore/execution/web';
import {RestoreJournal} from '../services/storage/backupV2/restore/execution/journal';
import {WebOpfsStorageProvider} from '../services/storage/digital/web/WebOpfsStorageProvider';
import {inspectRestoredLibrary} from '../services/storage/backupV2/restore/execution/inspection';
import {BackupV2RestoreFlowController} from '../services/storage/backupV2/settings/RestoreFlowController';
import type {RestoreUiAdapter} from '../services/storage/backupV2/settings/restoreModel';

class StreamingTestFiles extends TestFiles {
  async writeStream(area:'staging'|'committed',token:string,source:ReadableStream<Uint8Array>,max:number,signal?:AbortSignal) {
    const blob=await new Response(source).blob();if(blob.size>max)throw Error('synthetic size limit');await this.write(area,token,blob,signal);
  }
}
async function setup(checkpoint?:(p:string)=>Promise<void>,fixtureOptions:{mirroredCoverUrl?:boolean}={}) {
  const f=await fixture(fixtureOptions), records=new TestRecords(), files=new StreamingTestFiles(), lock=testLocks();
  // Actual desktop SQLite transactions/positional parameters. Storage is a double, not Android SAF.
  const db=new TransactionalSqliteTestDatabase();db.sql.exec(ISOLATED_RESTORE_MARKER_SCHEMA);
  const domain=new SqlRestoreDomain(db), journal=new RestoreJournal(records);
  const provider=new WebOpfsStorageProvider({records,files,lock,available:()=>true,storage:{estimate:async()=>({quota:1024**3,usage:0})} as StorageManager});
  await provider.interaction.requestConfiguration({interaction:'user-initiated'});
  const staging=new WebRestoreStaging(provider,files);
  const planner=new BackupV2RestorePlanner({catalog:{read:()=>domain.read()},
    inspect:async(_zip:Blob,options)=>validateIsolatedLegacyEvidence({...f.evidence,complete:options.complete!==false},ANDROID_RESTORE_LIMITS),
    capabilities:async()=>restoreCapabilities()});
  const ports={planner,domain,staging,lock,assertIsolatedDev:async()=>{},checkpoint};
  const executor=new BackupV2RestoreExecutor(ports,journal);
  const plan=(await planner.analyze(f.zip,'legacy-lifecycle')).plan;
  const authorize=()=>executor.authorize(f.zip,plan,{intent:'restore-synthetic-empty-library'});
  const inspect=()=>inspectRestoredLibrary({domain,journal,verify:r=>staging.verify(r),readCover:r=>staging.readCover(r)});
  return {f,db,domain,journal,staging,files,records,ports,planner,executor,plan,authorize,inspect};
}

describe('journaled isolated v1 restore (desktop SQLite and storage doubles)',()=>{
  it('keeps public v1 routing and identifies isolated v1 without manufacturing a v2 manifest',async()=>{
    const f=await fixture();
    expect(validateRestoreEvidence(f.evidence,ANDROID_RESTORE_LIMITS)).toMatchObject({format:'legacy',validation:'incompatible',legacyFlow:'BackupService.restoreFromZip'});
    const first=validateIsolatedLegacyEvidence(f.evidence,ANDROID_RESTORE_LIMITS);
    expect(first).toMatchObject({format:'legacy',validation:'verified',manifest:null,reading:null});
    expect(first.books).toHaveLength(2);expect(first.books[0].uuid).toBe('preserved-uuid');
    expect(validateIsolatedLegacyEvidence(f.evidence,ANDROID_RESTORE_LIMITS).books).toEqual(first.books);
    const preliminary=validateIsolatedLegacyEvidence({...f.evidence,complete:false},ANDROID_RESTORE_LIMITS);
    expect(preliminary.validation).toBe('not-verified');expect(preliminary.verifiedEntries).toEqual([]);
  });
  it.each(['missing-cover','crc','signature','extra-media','duplicate-json','duplicate-uuid'] as const)('refuses %s before any journal or writes',async fault=>{
    const {evidence}=await fixture();const e=structuredClone(evidence) as any;
    if(fault==='missing-cover')e.inventory=e.inventory.filter((r:any)=>!r.rawPath.startsWith('covers/'));
    if(fault==='crc')e.entries[2].crcVerified=false;
    if(fault==='signature')e.entries[2].payloadSignatureVerified=false;
    if(fault==='extra-media')e.inventory.push({...e.inventory[2],rawPath:'media/ebooks/unexpected.pdf'});
    if(fault==='duplicate-json')e.json['books.json']='[{"titulo":"one","titulo":"two"}]';
    if(fault==='duplicate-uuid'){const b=JSON.parse(e.json['books.json']);b[1].uuid=b[0].uuid;e.json['books.json']=JSON.stringify(b);}
    expect(()=>validateIsolatedLegacyEvidence(e,ANDROID_RESTORE_LIMITS)).toThrow();
  });
  it('uses a stable manifest date for missing legacy timestamps and rejects mismatched JSON evidence',async()=>{
    const {evidence}=await fixture();const e=structuredClone(evidence) as any;
    const books=JSON.parse(e.json['books.json']);
    delete books[1].dataCadastro;delete books[1].dataAtualizacao;
    e.json['books.json']=JSON.stringify(books);const blob=new Blob([e.json['books.json']]);
    const entry=e.entries.find((f:any)=>f.archivePath==='books.json');
    Object.assign(entry,{sizeBytes:blob.size,sha256:await digestBlob(blob)});
    e.inventory.find((f:any)=>f.rawPath==='books.json').uncompressedBytes=blob.size;
    const first=validateIsolatedLegacyEvidence(e,ANDROID_RESTORE_LIMITS);
    expect(first.books[1]).toMatchObject({dataCadastro:1700000000000,dataAtualizacao:1700000000000});
    expect(validateIsolatedLegacyEvidence(e,ANDROID_RESTORE_LIMITS).books).toEqual(first.books);
    e.json['books.json']=e.json['books.json'].replace('Same title','Different title');
    expect(()=>validateIsolatedLegacyEvidence(e,ANDROID_RESTORE_LIMITS)).toThrow('INTEGRITY_MISMATCH');
  });
  it('restores legacy display URLs that mirror an included cover without relaxing v2 portability',async()=>{
    const t=await setup(undefined,{mirroredCoverUrl:true});try {
      const raw=JSON.parse(t.f.evidence.json['books.json']);
      expect(()=>validateRestoreBooks([raw[0]],ANDROID_RESTORE_LIMITS)).toThrow('NON_PORTABLE_FIELD');
      const preliminary=validateIsolatedLegacyEvidence({...t.f.evidence,complete:false},ANDROID_RESTORE_LIMITS);
      expect(preliminary.books.every(b=>b.capaUrl===null&&b.capaLocalPath==='covers/shared.cover.png')).toBe(true);
      expect((await t.executor.execute(await t.authorize())).state).toBe('RECONCILED');
      const restored=await t.domain.read();expect(restored.books).toHaveLength(2);
      expect(restored.books.every(b=>b.capaUrl===null&&b.capaLocalPath?.startsWith('covers/restore-'))).toBe(true);
      const checked=await t.inspect();expect(checked.integrity).toBe('verified');expect(Object.keys(checked.covers)).toHaveLength(2);
    }finally{await t.db.close();}
  });
  it.each(['unrelated','missing','unsafe'] as const)('still refuses %s local cover references in v1',async kind=>{
    const {evidence}=await fixture({mirroredCoverUrl:true});
    const raw=JSON.parse(evidence.json['books.json']);
    if(kind==='unrelated')raw[0].capaUrl='covers/different.png';
    if(kind==='missing'){raw[0].capaLocalPath='covers/missing.png';raw[0].capaUrl=raw[0].capaLocalPath;}
    if(kind==='unsafe'){raw[0].capaLocalPath='../private.png';raw[0].capaUrl=raw[0].capaLocalPath;}
    expect(()=>validateIsolatedLegacyEvidence({...evidence,complete:false,json:{...evidence.json,'books.json':JSON.stringify(raw)}},ANDROID_RESTORE_LIMITS)).toThrow();
  });
  it('persists fields, dates, independent ownership and shared cover with an atomic v1 receipt',async()=>{
    const t=await setup();try {
      expect(t.plan).toMatchObject({backupVersion:1,counts:{books:2,covers:1,attachments:0},blockers:[]});
      const r=await t.executor.execute(await t.authorize());
      expect(r).toMatchObject({state:'RECONCILED',sourceVersion:1,commit:{sourceVersion:1}});
      const c=await t.domain.read();expect(c.books).toHaveLength(2);expect(c.attachments).toEqual([]);expect(c.sessions).toEqual([]);
      expect(c.books.find(b=>b.uuid==='preserved-uuid')).toMatchObject({uuid:'preserved-uuid',tenho_fisico:false,status_leitura:'lido',nota:0,dataCadastro:0,dataAtualizacao:1700000001000});
      expect(c.books.find(b=>b.uuid!=='preserved-uuid')).toMatchObject({tenho_fisico:true,status_leitura:'nenhum',nota:4.5,dataCadastro:1700000000001,dataAtualizacao:1700000001001});
      expect(c.books[1].capaLocalPath).toBe(c.books[0].capaLocalPath);
      const inspected=await t.inspect();expect(inspected.integrity).toBe('verified');expect(Object.keys(inspected.covers)).toHaveLength(2);
      const reopened=new BackupV2RestoreExecutor(t.ports,new RestoreJournal(t.records));
      expect((await reopened.recover(r.operationId)).state).toBe('RECONCILED');expect((await t.domain.read()).books).toEqual(c.books);
    }finally{await t.db.close();}
  });
  it('persists intent before staging and retains a pending operation across reopen until proven cancellation',async()=>{
    let t:Awaited<ReturnType<typeof setup>>;
    t=await setup(async p=>{if(p==='after-copy')throw Error('synthetic process boundary');});
    try {
      const stage=vi.spyOn(t.staging,'stage');stage.mockImplementationOnce(async(...args)=>{
        expect((await t.journal.list())[0].state).toBe('STAGING');return WebRestoreStaging.prototype.stage.apply(t.staging,args);
      });
      const r=await t.executor.execute(await t.authorize());expect(r.state).toBe('FAILED');
      const before=[...t.files.data];expect(before.length).toBeGreaterThan(0);
      const reopened=new BackupV2RestoreExecutor(t.ports,new RestoreJournal(t.records));
      expect((await reopened.recover(r.operationId)).state).toBe('INTERRUPTED');
      await expect(t.authorize()).rejects.toMatchObject({code:'RECOVERY_REQUIRED'});
      const cancelled=await reopened.cancelInterrupted(r.operationId);
      expect(cancelled).toMatchObject({state:'CANCELLED',cancellation:{version:1,noCommit:true,emptyDomain:true}});
      expect([...t.files.data]).toEqual(before);expect(await t.domain.marker(r.operationId)).toBeUndefined();
      expect((await t.domain.read()).books).toEqual([]);expect(await t.authorize()).toBeTruthy();
    }finally{await t.db.close();}
  });
  it.each(['commit-books','commit-before-marker'])('rolls back both domain and receipt after failure at %s',async point=>{
    let reached=false;
    const t=await setup(async p=>{if(p===point){reached=true;throw Error('synthetic transaction failure');}});try {
      const r=await t.executor.execute(await t.authorize());expect(reached).toBe(true);expect(r.state).toBe('FAILED');
      expect((await t.domain.read()).books).toEqual([]);expect(await t.domain.marker(r.operationId)).toBeUndefined();
      expect((await t.executor.cancelInterrupted(r.operationId)).state).toBe('CANCELLED');
    }finally{await t.db.close();}
  });
  it('reconciles a lost commit acknowledgement after reopen without repeating SQL imports',async()=>{
    const t=await setup(async p=>{if(p==='after-commit')throw Error('lost callback');});try {
      const r=await t.executor.execute(await t.authorize());expect(r.state).toBe('NEEDS_REVIEW');
      expect(await t.domain.marker(r.operationId)).toMatchObject({sourceVersion:1});
      const persisted=(await t.domain.read()).books;
      const commit=vi.spyOn(t.domain,'commit');
      const reopened=new BackupV2RestoreExecutor({...t.ports,checkpoint:undefined},new RestoreJournal(t.records));
      expect((await reopened.cancelInterrupted(r.operationId)).state).toBe('RECONCILED');
      expect(commit).not.toHaveBeenCalled();expect((await t.domain.read()).books).toEqual(persisted);
    }finally{await t.db.close();}
  });
  it('fails closed when the durable intent cannot be saved',async()=>{
    const t=await setup();try {
      const authorization=await t.authorize();t.records.failJournal=true;
      await expect(t.executor.execute(authorization)).rejects.toThrow();
      expect(t.files.writes).toBe(0);expect((await t.domain.read()).books).toEqual([]);
    }finally{await t.db.close();}
  });
  it('waits for a staging writer to settle before confirming cancellation, retaining its files',async()=>{
    const t=await setup();try {
      const abort=new AbortController();let release!:()=>void;
      const writer=new Promise<void>(resolve=>release=resolve),original=t.staging.stage.bind(t.staging);
      let entered=false;
      vi.spyOn(t.staging,'stage').mockImplementationOnce(async(source,intent)=>{
        const receipt=await original(source,intent);entered=true;await writer;return receipt;
      });
      let settled=false;const operation=t.executor.execute(await t.authorize(),{signal:abort.signal}).then(r=>{settled=true;return r;});
      await vi.waitFor(()=>expect(entered).toBe(true));abort.abort();await Promise.resolve();
      expect(settled).toBe(false);expect((await t.journal.list())[0].state).toBe('STAGING');
      release();expect(await operation).toMatchObject({state:'CANCELLED',cancellation:{noCommit:true,emptyDomain:true}});
      expect(t.files.data.size).toBeGreaterThan(0);expect((await t.domain.read()).books).toEqual([]);
    }finally{await t.db.close();}
  });
  it('keeps review blocking when an interrupted target is not empty and has no atomic receipt',async()=>{
    const t=await setup(async p=>{if(p==='after-intent')throw Error('interrupt');});try {
      const r=await t.executor.execute(await t.authorize());
      t.db.sql.exec("INSERT INTO books (uuid,titulo,origem,autores_json,generos_json,formato,tenho_fisico,status_leitura,data_cadastro,data_atualizacao) VALUES ('unexpected','Synthetic','manual','[]','[]','fisico',0,'nenhum',1,2)");
      expect(await t.executor.cancelInterrupted(r.operationId)).toMatchObject({state:'NEEDS_REVIEW'});
      await expect(t.authorize()).rejects.toMatchObject({code:'RECOVERY_REQUIRED'});
      expect((await t.domain.read()).books).toHaveLength(1);
    }finally{await t.db.close();}
  });
  it('uses normal verification and confirmation in the UI controller, including native space consent',async()=>{
    const t=await setup();try {
      let analysis:Awaited<ReturnType<typeof t.planner.analyze>>;
      const adapter:RestoreUiAdapter={platform:'android',autoInspect:true,select:async()=>({label:'v1.zip'}),
        inspect:()=>t.planner.inspect(t.f.zip,{complete:false}),analyze:async()=>analysis=await t.planner.analyze(t.f.zip,'ui-legacy'),
        execute:async()=>t.executor.execute(await t.executor.authorize(t.f.zip,analysis.plan,{intent:'restore-synthetic-empty-library'})),
        cancel:()=>{},operations:()=>t.journal.list(),recover:id=>t.executor.recover(id),library:t.inspect};
      const flow=new BackupV2RestoreFlowController(adapter);await flow.select();
      expect(flow.getSnapshot().phase).toBe('preliminary');expect(await t.journal.list()).toEqual([]);
      await flow.verify();expect(flow.canExecute).toBe(false);flow.setConsent(true);expect(flow.canExecute).toBe(true);
      await flow.execute();expect(flow.getSnapshot()).toMatchObject({phase:'complete',library:{integrity:'verified'},record:{sourceVersion:1}});
    }finally{await t.db.close();}
  });
});
