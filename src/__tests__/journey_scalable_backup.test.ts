import type {IDatabaseService} from '../services/database/types';
import {WebPersistentDatabaseAdapter} from '../services/database/webPersistentDatabaseAdapter';
import {afterEach,describe,expect,it} from 'vitest';
import {mkdtemp,mkdir,open,rm,readFile,writeFile,unlink} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {join} from 'node:path';
import {BlobReader,BlobWriter,ZipReader} from '@zip.js/zip.js';
import {TransactionalSqliteTestDatabase} from './helpers/TransactionalSqliteTestDatabase';
import {TestRecords,testLocks} from './helpers/OpfsTestBackend';
import {syntheticRestoreFixture,zipFixtureEntries,restoreCapabilities} from './helpers/syntheticRestoreBackup';
import type {JourneyDescriptor,JourneyFiles,JourneyRecord} from '../services/storage/backupHybrid/journey/contracts';
import {JOURNEY_INDEX,validPartPath} from '../services/storage/backupHybrid/journey/contracts';
import {writeJourney,readJourney,verifyJourney,stableJson} from '../services/storage/backupHybrid/journey/codec';
import {journeyRows,journeySummary,insertJourneyRow} from '../services/storage/backupHybrid/journey/database';
import {prepareHybridExport,prepareScalableHybridExport,digestBlob} from '../services/storage/backupV2/export/prepare';
import {BackupCatalogRepository} from '../services/storage/backupV2/export/catalog';
import {validateHybridEvidence,type HybridEvidence} from '../services/storage/backupHybrid/validation';
import {completionTuple,HYBRID_LIMITS,type BackupCompletion} from '../services/storage/backupHybrid/contracts';
import {validateBackupReadingData} from '../services/storage/backupV2/validation';
import {BackupV2RestoreExecutor} from '../services/storage/backupV2/restore/execution/BackupV2RestoreExecutor';
import {BackupV2RestorePlanner} from '../services/storage/backupV2/restore/BackupV2RestorePlanner';
import {WebRestoreDomain,SqlRestoreDomain,ISOLATED_RESTORE_MARKER_SCHEMA} from '../services/storage/backupV2/restore/execution/domain';
import {RestoreJournal} from '../services/storage/backupV2/restore/execution/journal';
import {BookRepository} from '../services/database/bookRepository';
import {readPersonalEntryData} from '../services/journey/backup';
import {PersonalEntryService} from '../services/journey/PersonalEntryService';

const cleanup:(()=>unknown|Promise<unknown>)[]=[];
afterEach(async()=>{for(const fn of cleanup.splice(0).reverse())await fn();});
const uuid=(kind:number,n:number)=>`${kind}0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
function database(){const db=new TransactionalSqliteTestDatabase();cleanup.push(()=>db.close());return db;}
async function files(){
 const dir=await mkdtemp('/tmp/booknook-211a-');cleanup.push(()=>rm(dir,{recursive:true,force:true}));await mkdir(join(dir,'jornada'));
 const path=(p:string)=>{if(p!==JOURNEY_INDEX&&!validPartPath(p))throw Error('INVALID_PATH');return join(dir,p);};
 const access:JourneyFiles={async create(p){const fd=await open(path(p),'wx');return{write:async b=>{await fd.write(b);},close:async()=>{await fd.sync();await fd.close();},abort:async()=>{await fd.close();}};},async *read(p){for await(const bytes of createReadStream(path(p),{highWaterMark:65536}))yield bytes;}};
 return {dir,access,path};
}
async function populate(db:TransactionalSqliteTestDatabase,count:number,long=false){
 const book=await new BookRepository(db).insert({id:40,uuid:uuid(9,1),titulo:'Obra sintética',origem:'manual',autores:[],generos:[],formato:'fisico',tenho_fisico:false,status_leitura:'lido',dataCadastro:1,dataAtualizacao:1});
 await db.runInTransaction(async tx=>{
  for(let i=1;i<=count;i++)await insertJourneyRow(tx!,{kind:'entries',value:{uuid:uuid(1,i),type:i%4===0?'quote':i%4===1?'reflection':i%4===2?'note':'free',body:long&&i===1?'Reflexão extensa: ação 🌳\n'.repeat(70000):`Registro sintético ${i}\nAcentuação 漢字 🌳`,createdAt:i,updatedAt:i+1,isFavorite:i%2===0,tags:['ideias'],openQuestion:i%4===1,homeEligible:i%4===0,sourceAttribution:i%4===0?{author:'Autoria sintética',work:'Obra'}:null,readingAnchor:{type:'audio_seconds',value:i/2,chapter:'Capítulo'}}});
  for(let i=1;i<=count;i++)await insertJourneyRow(tx!,{kind:'entryBooks',value:{uuid:uuid(2,i),entryUuid:uuid(1,i),bookUuid:book.uuid!,isPrimary:true,createdAt:i}});
  for(let i=2;i<=count;i++)await insertJourneyRow(tx!,{kind:'entryLinks',value:{uuid:uuid(3,i),sourceUuid:uuid(1,i),targetUuid:uuid(1,i-1),relation:i<30?'inspired_by':'related',createdAt:i}});
 });return book;
}
const catalog=(db:TransactionalSqliteTestDatabase)=>new BackupCatalogRepository({initialize:async()=>{},query:db.query.bind(db),execute:db.execute.bind(db),runInTransaction:db.runInTransaction.bind(db),close:async()=>{},readInSnapshot:fn=>db.runInTransaction(tx=>fn(tx!))},undefined,undefined,'none').read();
async function backup(db:TransactionalSqliteTestDatabase,target=256*1024){
 const f=await files();const descriptor=await db.runInTransaction(tx=>writeJourney(journeyRows(tx!),f.access,undefined,target));
 const prepared=await prepareScalableHybridExport(await catalog(db),descriptor,{includeEbooks:false,includeAudiobooks:false},async()=>null,`backup-${crypto.randomUUID()}`);
 await verifyJourney(descriptor,f.access);
 const evidence=await archiveEvidence(prepared);
 return {...f,descriptor,prepared,evidence,inspection:await validateHybridEvidence(evidence)};
}
async function archiveEvidence(prepared:import('../services/storage/backupHybrid/contracts').PreparedHybrid){
 const zip=await zipFixtureEntries([['manifest.json',new Blob([JSON.stringify(prepared.manifest)])],...prepared.payloads.map(p=>[p.archivePath,p.blob!] as const)]);
 const reader=new ZipReader(new BlobReader(zip),{useWebWorkers:false,checkSignature:true}),json:Record<string,string>={},entries:HybridEvidence['zip']['entries'][number][]=[],inventory:HybridEvidence['zip']['inventory'][number][]=[];
 try{for(const entry of await reader.getEntries()){if(entry.directory||!entry.getData)throw Error();const blob=await entry.getData(new BlobWriter(),{useWebWorkers:false,checkSignature:true});json[entry.filename]=await blob.text();inventory.push({rawPath:entry.filename,kind:'file',uncompressedBytes:blob.size,compressedBytes:entry.compressedSize,encrypted:false,compression:entry.compressionMethod===0?'store':'deflate'});entries.push({archivePath:entry.filename,sizeBytes:blob.size,sha256:await digestBlob(blob),crcVerified:true,payloadSignatureVerified:true,head:[],tail:[]});}}finally{await reader.close();}
 const source={sizeBytes:zip.size,sha256:await digestBlob(zip)};
 const completion:BackupCompletion={format:'minhaestante-backup',formatVersion:prepared.manifest.formatVersion,backupId:prepared.manifest.backupId,createdAt:prepared.manifest.createdAt,data:{relativePath:'dados.zip',...source},files:[],...(prepared.manifest.journey?{journey:prepared.manifest.journey}:{}),setSha256:''};
 completion.setSha256=await digestBlob(new Blob([completionTuple(completion)]));
 const evidence:HybridEvidence={zip:{source,zip64:false,json,entries,inventory,complete:true},completion,external:[],markerVerified:true,journeyVerified:prepared.manifest.formatVersion===4};
 return evidence;
}
async function restore(b:{evidence:HybridEvidence;descriptor?:JourneyDescriptor;access?:JourneyFiles;path?:(p:string)=>string},options:{cancelAfter?:number;corrupt?:boolean}={}){
 const db=database();db.sql.exec(ISOLATED_RESTORE_MARKER_SCHEMA);let rows=0;const controller=new AbortController();
 const domain=new SqlRestoreDomain(db,()=>{if(!b.descriptor||!b.access)throw Error('JOURNEY_SOURCE_REQUIRED');return readJourney(b.descriptor,b.access,controller.signal);});
 const planner=new BackupV2RestorePlanner({catalog:{read:()=>domain.read()},inspect:validateHybridEvidence,capabilities:async()=>({...restoreCapabilities(),maxEntryBytes:HYBRID_LIMITS.maxEntryBytes,maxTotalBytes:HYBRID_LIMITS.maxTotalBytes})});
 const journal=new RestoreJournal(new TestRecords());
 const executor=new BackupV2RestoreExecutor({domain,planner,lock:testLocks(),assertIsolatedDev:async()=>{},staging:{stage:async()=>{throw Error('Unexpected media');},verify:async()=>{},reconcile:async()=>{}},checkpoint:async point=>{if(point==='commit-journey'&&options.cancelAfter&&++rows===options.cancelAfter)controller.abort();}},journal);
 const {plan}=await planner.analyze(b.evidence,'synthetic-journey-plan');expect(plan.blockers).toEqual([]);
 const auth=await executor.authorize(b.evidence,plan,{intent:'restore-synthetic-empty-library'});
 if(options.corrupt){const path=b.path!('jornada/registros-000001.jsonl'),old=await readFile(path);await writeFile(path,old.subarray(0,old.length-5));}
 const result=await executor.execute(auth,{signal:controller.signal});return {db,domain,result};
}

describe('2.1.1A scalable external Journey — synthetic SQLite and real JSONL files/ZIP',()=>{
 it.each([100,1500,5000])('%i entries plus book links/connections export, restore and reexport without the old row/JSON caps',async count=>{
  const source=database(),book=await populate(source,count,count===5000),before=await journeySummary(source),b=await backup(source);
  expect(b.prepared.manifest.formatVersion).toBe(4);expect(b.inspection.reading).not.toHaveProperty('journey');expect(b.descriptor).toMatchObject({entries:count,entryBooks:count,entryLinks:count-1});
  if(count===5000){expect(b.descriptor.totalBytes).toBeGreaterThan(1024**2);const firstPart=await readFile(b.path('jornada/registros-000001.jsonl'));expect(firstPart.length).toBeGreaterThan(1024**2);}
  const t=await restore(b);expect(t.result.state).toBe('RECONCILED');expect(t.result.sourceVersion).toBe(4);expect(await journeySummary(t.db)).toEqual(before);
  expect((await new BookRepository(t.db).getByUuid(book.uuid!))?.id).not.toBe(book.id);
  const again=await backup(t.db);expect(again.descriptor.contentSha256).toBe(b.descriptor.contentSha256);
  expect(await journeySummary(source)).toEqual(before);expect(t.db.sql.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
 },120000);
 it('restores an embedded 2.1.1 v3 backup and reexports the same collection exclusively as external v4',async()=>{
  const source=database();await populate(source,4);const before=await journeySummary(source);
  const legacy=await prepareHybridExport({...await catalog(source),...await readPersonalEntryData(source)},{includeEbooks:false,includeAudiobooks:false},async()=>null,`backup-${crypto.randomUUID()}`);
  const evidence=await archiveEvidence(legacy),inspection=await validateHybridEvidence(evidence);
  expect(inspection.reading?.journey?.entries).toHaveLength(4);expect(evidence.completion).not.toHaveProperty('journey');
  const t=await restore({evidence});expect(t.result.state).toBe('RECONCILED');expect(await journeySummary(t.db)).toEqual(before);
  const next=await backup(t.db);expect(next.prepared.manifest.formatVersion).toBe(4);expect(next.inspection.reading).not.toHaveProperty('journey');expect(next.descriptor.contentSha256).toBe(before.contentSha256);
 });
 it('commits external Journey and the restore receipt in the existing Web CAS boundary',async()=>{
  const source=database();await populate(source,100);const base=(await new PersonalEntryService(source).list())[0];
  for(const id of ['A0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000002'])await insertJourneyRow(source,{kind:'entries',value:{...base,uuid:id,body:'Identidade sintética preservada'}});
  const b=await backup(source),records=new TestRecords();
  const db=new WebPersistentDatabaseAdapter(records,testLocks());cleanup.push(()=>db.close());
  const domain=new WebRestoreDomain(db,()=>readJourney(b.descriptor,b.access));
  const planner=new BackupV2RestorePlanner({catalog:{read:()=>domain.read()},inspect:validateHybridEvidence,capabilities:async()=>restoreCapabilities()});
  const executor=new BackupV2RestoreExecutor({domain,planner,lock:testLocks(),assertIsolatedDev:async()=>{},staging:{stage:async()=>{throw Error('Unexpected media');},verify:async()=>{},reconcile:async()=>{}}},new RestoreJournal(new TestRecords()));
  const {plan}=await planner.analyze(b.evidence,'web-external-journey');
  const result=await executor.execute(await executor.authorize(b.evidence,plan,{intent:'restore-synthetic-empty-library'}));
  expect(result.state).toBe('RECONCILED');expect(await db.readInSnapshot(tx=>journeySummary(tx))).toEqual(await journeySummary(source));
  const reopened=new WebPersistentDatabaseAdapter(records,testLocks());expect(await reopened.readInSnapshot(tx=>journeySummary(tx))).toEqual(await journeySummary(source));expect(await new WebRestoreDomain(reopened).marker(result.operationId)).toBeDefined();
 });
 it.each([false,true])('keeps optional PDF/EPUB/audio selection independent from mandatory Journey (media=%s)',async include=>{
  const f=await syntheticRestoreFixture(),snapshot=f.target(),store=await files(),source=database();await populate(source,4);
  const descriptor=await writeJourney(journeyRows(source),store.access);
  const result=await prepareScalableHybridExport(snapshot,descriptor,{includeEbooks:include,includeAudiobooks:include},async book=>book.capaLocalPath?f.payloads.get(book.capaLocalPath)??null:null,`backup-${crypto.randomUUID()}`);
  expect(result.manifest.journey?.entries).toBe(4);expect(result.manifest.formatVersion).toBe(4);
  expect(result.manifest.media.every(m=>m.state===(include?'included':'omitted'))).toBe(true);
  const reading=JSON.parse(await result.payloads.find(p=>p.archivePath==='reading.json')!.blob!.text());expect(reading).not.toHaveProperty('journey');expect(reading.readerPositions.length).toBe(snapshot.positions.length);
 });
 it('reads an extensive SQLite text without placing the full value in any cursor response',async()=>{
  const db=database();await populate(db,1,true);let largest=0;
  const bounded:IDatabaseService={initialize:async()=>{},execute:db.execute.bind(db),runInTransaction:db.runInTransaction.bind(db),close:async()=>{},
   async query<T>(sql:string,params:any[]=[]){const rows=await db.query<T>(sql,params);const size=new TextEncoder().encode(JSON.stringify(rows)).length;largest=Math.max(largest,size);if(size>256*1024)throw Error('SYNTHETIC_CURSOR_WINDOW');return rows;}};
  const expected=db.sql.prepare('SELECT body FROM personal_entries').get()!.body as string;
  expect(new TextEncoder().encode(expected).length).toBeGreaterThan(1024*1024);
  let actual='';for await(const row of journeyRows(bounded))if(row.kind==='entries'){actual=row.value.body;break;}
  expect(actual===expected).toBe(true);expect(largest).toBeLessThanOrEqual(256*1024);
 });
 it('distinguishes new empty Journey and refuses missing evidence or dual authoritative encodings',async()=>{
  const b=await backup(database());expect(b.descriptor).toMatchObject({entries:0,entryBooks:0,entryLinks:0,parts:0});
  const invalid=structuredClone(b.evidence);delete invalid.journeyVerified;await expect(validateHybridEvidence(invalid)).rejects.toThrow();
  const reading=structuredClone(b.inspection.reading!);(reading as any).journey={entries:[],entryBooks:[],entryLinks:[]};
  expect(validateBackupReadingData(reading,b.prepared.manifest,[]).valid).toBe(false);
  const t=await restore(b);expect(t.result.state).toBe('RECONCILED');
 });
 it.each(['missing','truncated','hash','index'])('refuses %s Journey data before accepting its evidence',async failure=>{
  const db=database();await populate(db,100);const b=await backup(db);const name='jornada/registros-000001.jsonl',path=b.path(name),data=await readFile(path);
  if(failure==='missing')await unlink(path);else if(failure==='index')await writeFile(b.path(JOURNEY_INDEX),'{}\n');else if(failure==='truncated')await writeFile(path,data.subarray(0,data.length-1));else{data[12]^=1;await writeFile(path,data);}
  await expect(verifyJourney(b.descriptor,b.access)).rejects.toThrow();
 });
 it('rolls back books, every personal row and the receipt on mid-restore cancellation or late file corruption',async()=>{
  const db=database();await populate(db,100);const b=await backup(db);
  for(const options of [{cancelAfter:51},{corrupt:true}]){
   const t=await restore(b,options);expect(t.result.state).not.toBe('RECONCILED');expect((await t.domain.read()).books).toEqual([]);expect(await t.domain.marker(t.result.operationId)).toBeUndefined();expect((await journeySummary(t.db)).entries).toBe(0);
  }
 });
 it('cancels export during a long record, aborts writers and never publishes a completion marker',async()=>{
  const db=database();await populate(db,100,true);const f=await files(),controller=new AbortController();let writes=0,aborted=0;
  const access:JourneyFiles={...f.access,create:async path=>{const sink=await f.access.create(path);return {...sink,write:async bytes=>{await sink.write(bytes);if(++writes===4)controller.abort();},abort:async()=>{aborted++;await sink.abort();}};}};
  await expect(writeJourney(journeyRows(db),access,controller.signal)).rejects.toThrow('CANCELLED');expect(aborted).toBeGreaterThan(0);expect((await journeySummary(db)).entries).toBe(100);
 });
 it('fails closed on a partition creation error and invalid records/references, with no partial domain commit',async()=>{
  const db=database();await populate(db,100);const f=await files();
  const access:JourneyFiles={...f.access,create:async path=>{if(path!==JOURNEY_INDEX)throw Error('SYNTHETIC_CREATE_FAILURE');return f.access.create(path);}};
  await expect(writeJourney(journeyRows(db),access)).rejects.toThrow('SYNTHETIC_CREATE_FAILURE');
  const b=await backup(db);const foreign=structuredClone((await new PersonalEntryService(db).listConnections())[0]);foreign.targetUuid=crypto.randomUUID();
  const rows=async function*(){for await(const row of journeyRows(db))yield row.kind==='entryLinks'&&row.value.uuid===foreign.uuid?{kind:'entryLinks',value:foreign} as JourneyRecord:row;};
  const badFiles=await files();const descriptor=await writeJourney(rows(),badFiles.access);const target=database();await new BookRepository(target).insert({id:1,uuid:uuid(9,1),titulo:'Obra sintética',origem:'manual',autores:[],generos:[],formato:'fisico',tenho_fisico:false,status_leitura:'lido',dataCadastro:1,dataAtualizacao:1});
  await expect(target.runInTransaction(async tx=>{for await(const row of readJourney(descriptor,badFiles.access))await insertJourneyRow(tx!,row);})).rejects.toThrow();expect((await journeySummary(target)).entries).toBe(0);
  expect(stableJson(b.descriptor)).not.toContain('Registro sintético');
 });
 it('keeps a JSONL index above 1 MiB readable without a fixed partition-count quota',async()=>{
  const db=database();await populate(db,2500);const b=await backup(db,1);
  expect(b.descriptor.parts).toBe(7499);expect(b.descriptor.sizeBytes).toBeGreaterThan(1024*1024);await verifyJourney(b.descriptor,b.access);
 },120000);
});
