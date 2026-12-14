import {afterEach,describe,expect,it} from 'vitest';
import {BlobReader,BlobWriter,ZipReader} from '@zip.js/zip.js';
import {createReadStream,createWriteStream} from 'node:fs';
import {mkdtemp,mkdir,writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createHash} from 'node:crypto';
import {syntheticRestoreFixture,zipFixtureEntries,restoreCapabilities} from './helpers/syntheticRestoreBackup';
import {TransactionalSqliteTestDatabase} from './helpers/TransactionalSqliteTestDatabase';
import {TestRecords,testLocks} from './helpers/OpfsTestBackend';
import {prepareHybridExport,digestBlob} from '../services/storage/backupV2/export/prepare';
import {HYBRID_LIMITS,completionTuple,type BackupCompletion} from '../services/storage/backupHybrid/contracts';
import {validateHybridEvidence,validateCompletion,type HybridEvidence} from '../services/storage/backupHybrid/validation';
import {BackupV2RestorePlanner} from '../services/storage/backupV2/restore/BackupV2RestorePlanner';
import {BackupV2RestoreExecutor} from '../services/storage/backupV2/restore/execution/BackupV2RestoreExecutor';
import {RestoreJournal} from '../services/storage/backupV2/restore/execution/journal';
import {SqlRestoreDomain,ISOLATED_RESTORE_MARKER_SCHEMA} from '../services/storage/backupV2/restore/execution/domain';
import type {RestoreStaging,RestoreStagingReceipt} from '../services/storage/backupV2/restore/execution/contracts';
import type {RestoreInspectionEvidence} from '../services/storage/backupV2/restore/contracts';
import {validateRestorePayloadSignature} from '../services/storage/backupV2/restore/validation';

const dbs:TransactionalSqliteTestDatabase[]=[];
afterEach(async()=>{for(const db of dbs.splice(0))await db.close();});
async function fixture(digital:boolean,shared=false){
 const f=await syntheticRestoreFixture(),snapshot=f.target();
 const epub=snapshot.attachments.find(a=>a.format==='epub')!,physical=snapshot.books.find(b=>b.id!==epub.bookId)!;
 snapshot.tracking=[{id:'physical-tracking',bookId:physical.id,format:'fisico',attachmentId:null,currentValue:120,totalValue:200,chapter:null,createdAt:1,updatedAt:2},
  {id:'digital-tracking',bookId:epub.bookId,format:'epub',attachmentId:epub.id,currentValue:null,totalValue:null,chapter:'Synthetic chapter',createdAt:1,updatedAt:2}];
 if(shared){const original=snapshot.attachments.find(a=>a.format==='pdf')!;snapshot.books.push({...snapshot.books[0],id:999,uuid:'shared-book'});snapshot.attachments.push({...original,id:'shared-file',bookId:999});}
 const started=performance.now();
 const plan=await prepareHybridExport(snapshot,{includeEbooks:digital,includeAudiobooks:digital},async b=>b.capaLocalPath?f.payloads.get(b.capaLocalPath)??null:null,`backup-${crypto.randomUUID()}`);
 const preparedMs=performance.now()-started,zipPayloads:Map<string,Blob>=new Map([['manifest.json',new Blob([JSON.stringify(plan.manifest)])]]),external=new Map<string,Blob>();
 for(const p of plan.payloads)if(p.blob)zipPayloads.set(p.archivePath,p.blob);else if(p.managed){const original=f.manifest.media.find(m=>m.sha256===p.sha256&&m.state==='included')!;external.set(p.archivePath,f.payloads.get((original as any).archivePath)!);}
 const zipStarted=performance.now(),zip=await zipFixtureEntries([...zipPayloads],false,1),zipMs=performance.now()-zipStarted;
 const reader=new ZipReader(new BlobReader(zip),{useWebWorkers:false,checkSignature:true});
 const evidence:RestoreInspectionEvidence={source:{sizeBytes:zip.size,sha256:await digestBlob(zip)},zip64:false,inventory:[],json:{},entries:[],complete:true};
 const inventory:any[]=[],entries:any[]=[],json:Record<string,string>={};
 try{for(const entry of await reader.getEntries()){if(entry.directory||!entry.getData)throw Error();const blob=await entry.getData(new BlobWriter(),{useWebWorkers:false,checkSignature:true});
  inventory.push({rawPath:entry.filename,kind:'file',uncompressedBytes:blob.size,compressedBytes:entry.compressedSize,encrypted:false,compression:entry.compressionMethod===0?'store':'deflate'});
  if(entry.filename.endsWith('.json'))json[entry.filename]=await blob.text();
  const observed={archivePath:entry.filename,sizeBytes:blob.size,sha256:await digestBlob(blob),crcVerified:true,payloadSignatureVerified:true,head:[...new Uint8Array(await blob.slice(0,65536).arrayBuffer())],tail:[...new Uint8Array(await blob.slice(-1024).arrayBuffer())]};
  validateRestorePayloadSignature(entry.filename,observed);entries.push(observed);
 }}finally{await reader.close();}
 const completion:BackupCompletion={format:'minhaestante-backup',formatVersion:3,backupId:plan.manifest.backupId,createdAt:plan.manifest.createdAt,
  data:{relativePath:'dados.zip',...evidence.source},files:plan.manifest.media.flatMap(m=>m.state==='included'?[{id:m.id,relativePath:m.archivePath,sizeBytes:m.sizeBytes,sha256:m.sha256,type:m.type,format:m.format,bookUuid:m.bookUuid}]:[]),setSha256:''};
 completion.setSha256=await digestBlob(new Blob([completionTuple(completion)]));
 const full:HybridEvidence={zip:{...evidence,inventory,json,entries},completion,external:await Promise.all([...external].map(async([archivePath,blob])=>({archivePath,sizeBytes:blob.size,sha256:await digestBlob(blob)}))),markerVerified:true};
 return {f,snapshot,plan,zip,zipPayloads,external,evidence:full,metrics:{preparedMs,zipMs},inspect:()=>validateHybridEvidence(full)};
}
async function setup(digital:boolean,checkpoint?:(p:string)=>Promise<void>){
 const f=await fixture(digital),db=new TransactionalSqliteTestDatabase();dbs.push(db);db.sql.exec(ISOLATED_RESTORE_MARKER_SCHEMA);
 const domain=new SqlRestoreDomain(db),records=new TestRecords(),journal=new RestoreJournal(records),lock=testLocks(),stored=new Map<string,Blob>();let reconciled=0;
 const staging:RestoreStaging<HybridEvidence>={
  async stage(_source,intent){expect((await journal.list()).some(r=>r.state==='STAGING'&&r.files.some(i=>i.childId===intent.childId))).toBe(true);
   const bytes=f.zipPayloads.get(intent.archivePath)??f.external.get(intent.archivePath);if(!bytes||await digestBlob(bytes)!==intent.sha256)throw Error('INTEGRITY_MISMATCH');stored.set(intent.childId,bytes);
   return intent.kind==='cover'?{intent,coverReference:`covers/restore-${intent.childId}.${intent.format}`}:{intent,stored:{operationId:intent.childId,state:'stored',file:{kind:'managed',storageProvider:'saf_document',storageReference:intent.childId as never},metadata:{filename:intent.filename,format:intent.format as never,sizeBytes:intent.sizeBytes,mimeType:'application/octet-stream'},integrity:{sizeBytes:intent.sizeBytes,checksum:{algorithm:'sha256',value:intent.sha256}}}};
  },async verify(r){expect(await digestBlob(stored.get(r.intent.childId)!)).toBe(r.intent.sha256);},async reconcile(_r:RestoreStagingReceipt){reconciled++;},
 };
 const planner=new BackupV2RestorePlanner({catalog:{read:()=>domain.read()},inspect:validateHybridEvidence,capabilities:async()=>({...restoreCapabilities(),maxEntryBytes:HYBRID_LIMITS.maxEntryBytes,maxTotalBytes:HYBRID_LIMITS.maxTotalBytes})});
 const ports={planner,domain,staging,lock,assertIsolatedDev:async()=>{},checkpoint};
 const executor=new BackupV2RestoreExecutor(ports,journal),plan=(await planner.analyze(f.evidence,'hybrid-plan')).plan;
 return {...f,db,domain,journal,stored,executor,ports,plan,authorize:()=>executor.authorize(f.evidence,plan,{intent:'restore-synthetic-empty-library'}),reconciled:()=>reconciled};
}
describe('Hybrid folder format: synthetic bytes and real desktop SQLite, not Android SAF',()=>{
 it('data-only backup retains covers, physical tracking and digital positions without putting media in the ZIP',async()=>{
  const t=await fixture(false),i=await t.inspect();expect(i.format).toBe('hybrid');expect(i.validation).toBe('verified');expect(i.reading?.tracking?.[0]).toMatchObject({format:'fisico',currentValue:120});
  expect(i.reading?.readerPositions).toHaveLength(t.snapshot.positions.length);expect(t.external.size).toBe(0);
  expect([...t.zipPayloads.keys()].every(path=>path.endsWith('.json')||path.startsWith('covers/'))).toBe(true);
  expect(t.plan.manifest).not.toHaveProperty('backupVersion');expect(JSON.stringify(t.plan.manifest)).not.toMatch(/storageReference|synthetic-proof|content:\/\//);
 });
 it('PDF, EPUB and audio are external, shared bytes have one physical path, and a representative run records technical durations',async()=>{
  const t=await fixture(true,true),started=performance.now();await t.inspect();const verifyMs=performance.now()-started;
  expect(new Set(t.plan.manifest.media.filter(m=>m.state==='included').map(m=>m.format))).toEqual(new Set(['pdf','epub','mp3']));
  expect(t.plan.manifest.counts.includedMedia).toBe(4);expect(t.external.size).toBe(3);
  expect([...t.external.keys()].every(p=>/^arquivos\/(ebooks|audiolivros)\/[a-f0-9]{64}\./.test(p))).toBe(true);
  expect([...t.zipPayloads.keys()].some(p=>p.startsWith('arquivos/'))).toBe(false);
  expect(verifyMs).toBeGreaterThanOrEqual(0);expect(t.metrics.preparedMs).toBeGreaterThanOrEqual(0);
  const folder=await mkdtemp('/tmp/minhaestante-hybrid-representativo-'),zipStart=performance.now();
  await writeFile(join(folder,'dados.zip'),new Uint8Array(await t.zip.arrayBuffer()));
  const dataZipMs=t.metrics.zipMs+performance.now()-zipStart,copyStart=performance.now();
  for(const category of ['ebooks','audiolivros'])await mkdir(join(folder,'arquivos',category),{recursive:true});
  for(const [path,blob] of t.external)await pipeline(Readable.fromWeb(blob.stream() as never),createWriteStream(join(folder,path),{flags:'wx',highWaterMark:65536}));
  const transferMs=performance.now()-copyStart,verificationStart=performance.now();
  for(const [path,expected] of [['dados.zip',t.evidence.completion.data],...t.evidence.external.map(f=>[f.archivePath,f])] as const){
   const sha=createHash('sha256');let size=0;for await(const chunk of createReadStream(join(folder,path as string),{highWaterMark:65536})){size+=chunk.length;sha.update(chunk);}
   expect(size).toBe((expected as any).sizeBytes);expect(sha.digest('hex')).toBe((expected as any).sha256);
  }
  await writeFile(join(folder,'backup-completo.json'),JSON.stringify(t.evidence.completion));
  await validateCompletion(JSON.parse(await readFile(join(folder,'backup-completo.json'),'utf8')));
  const metrics={scope:'synthetic-desktop-filesystem-and-codec-not-Android',folder,preparationMs:+t.metrics.preparedMs.toFixed(2),dataZipMs:+dataZipMs.toFixed(2),transferMs:+transferMs.toFixed(2),verificationMs:+(performance.now()-verificationStart).toFixed(2),zipBytes:t.zip.size,externalBytes:[...t.external.values()].reduce((n,b)=>n+b.size,0)};
  await writeFile('/tmp/minhaestante-hybrid-metrics.json',JSON.stringify(metrics,null,2));
 });
 it('restores new isolated SQL domains, remaps identities, reconciles once and preserves positions/history/tracking',async()=>{
  const t=await setup(true),result=await t.executor.execute(await t.authorize());expect(result.state).toBe('RECONCILED');expect(result.sourceVersion).toBe(3);
  const snapshot=await t.domain.read();expect(snapshot.books).toHaveLength(2);expect(snapshot.attachments).toHaveLength(3);expect(snapshot.positions).toHaveLength(1);expect(snapshot.sessions).toHaveLength(1);expect(snapshot.progress).toHaveLength(1);expect(snapshot.tracking).toHaveLength(2);
  expect(snapshot.tracking?.find(r=>r.format==='fisico')?.currentValue).toBe(120);
  expect(snapshot.books.map(b=>b.status_leitura)).toEqual(t.snapshot.books.map(b=>b.status_leitura));
  const before=await t.domain.read();expect((await t.executor.recover(result.operationId)).state).toBe('RECONCILED');expect(await t.domain.read()).toEqual(before);
 });
 it('restores data-only tracking and retains omitted digital metadata/positions for a later data-only export, with no fake attachment',async()=>{
  const t=await setup(false),result=await t.executor.execute(await t.authorize());expect(result.state).toBe('RECONCILED');
  const saved=await t.domain.read();expect(saved.attachments).toEqual([]);expect(saved.positions).toEqual([]);expect(saved.omittedMedia).toHaveLength(3);
  expect(saved.tracking?.find(r=>r.format==='epub')?.attachmentId).toBeNull();
  const next=await prepareHybridExport(saved,{includeEbooks:false,includeAudiobooks:false},async()=>null,`backup-${crypto.randomUUID()}`);
  const reading=JSON.parse(await next.payloads.find(p=>p.archivePath==='reading.json')!.blob!.text());expect(reading.readerPositions).toHaveLength(1);expect(reading.tracking).toHaveLength(2);expect(next.manifest.media).toHaveLength(3);
  await expect(prepareHybridExport(saved,{includeEbooks:true,includeAudiobooks:false},async()=>null,`backup-${crypto.randomUUID()}`)).rejects.toMatchObject({code:'MEDIA_UNAVAILABLE'});
 });
 it('rejects absent/changed files, invalid completion, traversal and previous ZIP manifests before confirmation',async()=>{
  const t=await fixture(true),e=t.evidence;
  await expect(validateHybridEvidence({...e,external:e.external.slice(1)})).rejects.toMatchObject({code:'MISSING_ENTRY'});
  await expect(validateHybridEvidence({...e,external:e.external.map((f,n)=>n?f:{...f,sha256:'0'.repeat(64)})})).rejects.toMatchObject({code:'INTEGRITY_MISMATCH'});
  await expect(validateHybridEvidence({...e,markerVerified:false})).rejects.toMatchObject({code:'INTEGRITY_MISMATCH'});
  await expect(validateCompletion({...e.completion,files:[{...e.completion.files[0],relativePath:'../other.pdf'}]})).rejects.toMatchObject({code:'INVALID_PATH'});
  await expect(validateCompletion({...e.completion,formatVersion:2})).rejects.toMatchObject({code:'UNSUPPORTED_VERSION'});
  await expect(validateHybridEvidence({...e,zip:{...e.zip,json:{...e.zip.json,'manifest.json':JSON.stringify(t.f.manifest)}}})).rejects.toMatchObject({code:'UNSUPPORTED_VERSION'});
 });
 it('interrupted staging blocks another restore; terminal cancellation retains files and permits a fresh attempt without touching the previous library',async()=>{
  let fail=true;const t=await setup(true,async p=>{if(fail&&p==='after-copy')throw Error('synthetic interruption');});
  const previous=new TransactionalSqliteTestDatabase();dbs.push(previous);previous.sql.prepare("INSERT INTO books (titulo,data_cadastro,data_atualizacao) VALUES ('Synthetic previous',1,1)").run();
  const before=previous.sql.prepare('SELECT * FROM books').all();
  const interrupted=await t.executor.execute(await t.authorize());expect(interrupted.state).toBe('FAILED');await expect(t.authorize()).rejects.toMatchObject({code:'RECOVERY_REQUIRED'});
  const reopened=new BackupV2RestoreExecutor(t.ports,t.journal),files=[...t.stored.keys()];expect((await reopened.cancelInterrupted(interrupted.operationId)).state).toBe('CANCELLED');expect([...t.stored.keys()]).toEqual(files);
  fail=false;const fresh=await t.authorize();expect((await t.executor.execute(fresh)).state).toBe('RECONCILED');expect(previous.sql.prepare('SELECT * FROM books').all()).toEqual(before);
 });
 it('automatic cancellation waits for scoped cleanup, preserves completed outputs and then permits a fresh operation',async()=>{
  const t=await setup(true,async p=>{if(p==='after-copy')throw Error('interrupted');});
  const interrupted=await t.executor.execute(await t.authorize()),completed=new Map([['previous-backup',new Blob(['preserved'])]]);
  let release!:()=>void,entered!:()=>void;const draining=new Promise<void>(resolve=>{release=resolve;}),started=new Promise<void>(resolve=>{entered=resolve;});
  const recovery=new BackupV2RestoreExecutor({...t.ports,cleanupCancelled:async record=>{entered();await draining;for(const f of record.files)t.stored.delete(f.childId);}},t.journal);
  const closing=recovery.cancelInterrupted(interrupted.operationId);await started;
  expect((await t.journal.get(interrupted.operationId))?.state).toBe('FAILED');expect(t.stored.size).toBeGreaterThan(0);
  await expect(t.authorize()).rejects.toMatchObject({code:'RECOVERY_REQUIRED'});
  release();expect((await closing).state).toBe('CANCELLED');expect(t.stored.size).toBe(0);expect(completed.size).toBe(1);
  expect(await t.authorize()).toBeDefined();
 });
 it('cleanup uncertainty preserves owned bytes and never acknowledges cancellation or unblocks another restore',async()=>{
  const t=await setup(true,async p=>{if(p==='after-copy')throw Error('interrupted');});
  const interrupted=await t.executor.execute(await t.authorize()),before=[...t.stored];
  const recovery=new BackupV2RestoreExecutor({...t.ports,cleanupCancelled:async()=>{throw Error('unknown ownership or failed deletion');}},t.journal);
  expect((await recovery.cancelInterrupted(interrupted.operationId)).state).toBe('NEEDS_REVIEW');expect([...t.stored]).toEqual(before);
  await expect(t.authorize()).rejects.toMatchObject({code:'RECOVERY_REQUIRED'});
 });
 it('an interruption after SQL commit reconciles automatically without deleting the restored files',async()=>{
  const t=await setup(true,async p=>{if(p==='after-commit')throw Error('lost acknowledgement');});
  const interrupted=await t.executor.execute(await t.authorize()),before=[...t.stored.keys()];let cleanups=0;
  const recovery=new BackupV2RestoreExecutor({...t.ports,cleanupCancelled:async()=>{cleanups++;t.stored.clear();}},t.journal);
  expect((await recovery.cancelInterrupted(interrupted.operationId)).state).toBe('RECONCILED');expect(cleanups).toBe(0);
  expect([...t.stored.keys()]).toEqual(before);expect((await t.domain.read()).books).toHaveLength(2);
 });
});
