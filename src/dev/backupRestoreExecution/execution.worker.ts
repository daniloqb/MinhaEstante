/// <reference lib="webworker" />
import {createIsolatedWebRestore} from '../../services/storage/backupV2/restore/execution/runtime';
import {syntheticProofInput} from '../../services/storage/backupV2/experimental/syntheticDataset';
import {prepareExport,canonical} from '../../services/storage/backupV2/export/prepare';
import {boundedBlobStream,writeBackupZip} from '../../services/storage/backupV2/zip/streamingZip';
import type {CatalogSnapshot} from '../../services/storage/backupV2/export/types';
import {restoreCatalogDigest} from '../../services/storage/backupV2/restore/digest';
import {BookRepository} from '../../services/database/bookRepository';
import {RestoreFailure} from '../../services/storage/backupV2/restore/validation';
import {readRestoreCoverPreviews} from '../../services/storage/backupV2/restore/execution/web';
import {demand,RestoreExecutionFailure} from '../../services/storage/backupV2/restore/execution/contracts';

const scope=self as unknown as DedicatedWorkerGlobalScope;
let stop=new AbortController();
let peer:{runtime:Awaited<ReturnType<typeof createIsolatedWebRestore>>;authorization:object}|undefined;
let ui:{id:string;source?:File;runtime?:Awaited<ReturnType<typeof createIsolatedWebRestore>>;plan?:Awaited<ReturnType<Awaited<ReturnType<typeof createIsolatedWebRestore>>['planner']['analyze']>>['plan'];authorization?:object}|undefined;
const uiProgress=(stage:string,filesDone=0,filesTotal=0,bytesDone=0,bytesTotal=0,cancelable=true)=>scope.postMessage({type:'progress',value:{stage,filesDone,filesTotal,bytesDone,bytesTotal,startedAt:Date.now(),cancelable}});
async function uiRuntime(id:string){
  if(ui?.id===id&&ui.runtime)return ui.runtime;
  const runtime=await createIsolatedWebRestore(`restore-synthetic-43b-${id}`,async point=>{scope.postMessage({type:'checkpoint',point});});
  ui={id,runtime};return runtime;
}
async function uiCommand(id:string,command:string,file?:File,operationId?:string){
  const rt=await uiRuntime(id);
  if(command==='ui-fixture'){const prepared=await fixture(id);ui!.source=prepared.zip;ui!.plan=undefined;ui!.authorization=undefined;return {label:prepared.zip.name,size:prepared.zip.size,file:prepared.zip};}
  if(command==='ui-select'){demand(file instanceof File,'SOURCE_REQUIRED');ui!.source=file;ui!.plan=undefined;ui!.authorization=undefined;return {label:file.name,size:file.size};}
  if(command==='ui-inspect'){
    demand(ui?.source,'SOURCE_REQUIRED');
    return rt.planner.inspect(ui.source,{complete:false,signal:stop.signal});
  }
  if(command==='ui-analyze'){
    demand(ui?.source,'SOURCE_REQUIRED');stop=new AbortController();uiProgress('inspecting',0,0,0,ui.source.size,true);
    const value=await rt.planner.analyze(ui.source,`ui-${crypto.randomUUID()}`,{complete:true,signal:stop.signal,onProgress:e=>uiProgress(e.state,e.files,e.totalFiles,e.bytes,0,true)});
    const covers=await readRestoreCoverPreviews(ui.source,value.inspection,stop.signal);
    ui.plan=value.plan;uiProgress(value.inspection.validation,value.inspection.verifiedEntries.length,value.inspection.verifiedEntries.length,0,0,true);return {...value,covers};
  }
  if(command==='ui-authorize'){demand(ui?.source&&ui.plan,'PLAN_REQUIRED');uiProgress('authorizing');ui.authorization=await rt.executor.authorize(ui.source,ui.plan,{intent:'restore-synthetic-empty-library',signal:stop.signal});return {authorized:true};}
  if(command==='ui-execute'){demand(ui?.authorization,'AUTHORIZATION_REQUIRED');const authorization=ui.authorization;ui.authorization=undefined;const result=await rt.executor.execute(authorization,{signal:stop.signal});return result;}
  if(command==='ui-operations')return rt.journal.list();
  if(command==='ui-recover'){demand(operationId,'OPERATION_REQUIRED');return rt.executor.recover(operationId);}
  if(command==='ui-library')return rt.inspectLibrary();
  throw new RestoreExecutionFailure('INVALID_COMMAND');
}
async function authorizePeer(id:string,name:string) {
  const root=await (await navigator.storage.getDirectory()).getDirectoryHandle(`restore-43b-fixture-${id}`);
  const zip=await (await root.getFileHandle('integrated-web.zip')).getFile(),runtime=await createIsolatedWebRestore(name);
  const plan=(await runtime.planner.analyze(zip,'peer-plan')).plan;
  peer={runtime,authorization:await runtime.executor.authorize(zip,plan,{intent:'restore-synthetic-empty-library'})};
  return {authorized:true};
}
async function fixture(id:string) {
  const input=await syntheticProofInput(1024**2),root=await (await navigator.storage.getDirectory()).getDirectoryHandle(`restore-43b-fixture-${id}`,{create:true});
  const payloads=new Map<string,File>();
  for(const s of input.sources){const h=await root.getFileHandle(s.archivePath.replaceAll('/','-'),{create:true});await (await s.open()).pipeTo(await h.createWritable());payloads.set(s.archivePath,await h.getFile());}
  const sourceBooks=JSON.parse(await payloads.get('books.json')!.text()) as CatalogSnapshot['books'];
  sourceBooks.push({...sourceBooks[0],uuid:'restore-43b-third-book',titulo:'Terceiro livro sintético',capaLocalPath:null});
  const books=sourceBooks.map((b,index)=>({...b,id:(index+1)*101,tenho_fisico:index!==1,status_leitura:(['lendo','lido','abandonado'] as const)[index],
    formato:(['fisico','audiolivro','ebook'] as const)[index],formatos:([['fisico','ebook'],['audiolivro'],['ebook']] as const)[index].slice()}));
  const attachments=input.manifest.media.map(m=>({id:m.id,bookId:books.find(b=>b.uuid===m.bookUuid)!.id,type:m.type,format:m.format,
    filename:m.filename,sizeBytes:m.sizeBytes!,checksum:m.sha256,storageProvider:'web_digital',storageReference:`fixture-${m.id}`,createdAt:m.createdAt,updatedAt:m.updatedAt}));
  const sessions=books.map((b,index)=>({id:`fixture-session-${index}`,bookId:b.id,status:(['active','completed','abandoned'] as const)[index],
    startedAt:1,updatedAt:4,completedAt:index===1?3:null,abandonedAt:index===2?3:null}));
  const original:CatalogSnapshot={books,attachments,positions:attachments.map(a=>({id:`position-${a.id}`,attachmentId:a.id,
    locationType:a.format==='epub'?'epub_cfi':a.format==='pdf'?'pdf_page':'audio_seconds',location:a.format==='epub'?'epubcfi(/6/2)':'1',updatedAt:2})),sessions,
    progress:sessions.map(s=>({id:`progress-${s.id}`,sessionId:s.id,unit:'pages',currentValue:3,totalValue:20,source:'manual',updatedAt:2}))};
  const prepared=await prepareExport(original,{includeEbooks:true,includeAudiobooks:true},async()=>payloads.get('covers/proof.png')!,`backup-${crypto.randomUUID()}`);
  const handle=await root.getFileHandle('integrated-web.zip',{create:true});
  await writeBackupZip({manifest:prepared.manifest,bookUuids:books.map(b=>b.uuid!),sources:prepared.payloads.map(p=>{
    const media=input.manifest.media.find(m=>m.state==='included'&&m.archivePath===p.archivePath);
    const bytes=p.blob??payloads.get(media?.state==='included'?media.archivePath:'')!;
    return {archivePath:p.archivePath,sizeBytes:p.sizeBytes,open:()=>boundedBlobStream(bytes)};
  })},await handle.createWritable(),{level:0});
  return {zip:await handle.getFile(),original};
}
const normalizeBook=(b:CatalogSnapshot['books'][number])=>({uuid:b.uuid,titulo:b.titulo,autores:b.autores,tenho_fisico:b.tenho_fisico,
  formatos:b.formatos,status_leitura:b.status_leitura,nota:b.nota,dataCadastro:b.dataCadastro,dataAtualizacao:b.dataAtualizacao});
async function run(id:string) {
  demand(__ATTACHMENTS_DEV_BUILD__&&/^[a-f0-9-]{36}$/.test(id),'ISOLATED_DEV_REQUIRED');
  const {zip,original}=await fixture(id),name=`restore-synthetic-43b-${id}`,rt=await createIsolatedWebRestore(name,p=>{scope.postMessage({type:'checkpoint',point:p});return Promise.resolve();});
  const checks:{name:string;passed:boolean}[]=[];
  const check=(name:string,passed:boolean)=>{checks.push({name,passed});};
  const plan=(await rt.planner.analyze(zip,'diagnostic-plan')).plan;
  const auth=await rt.executor.authorize(zip,plan,{intent:'restore-synthetic-empty-library'});
  const result=await rt.executor.execute(auth,{signal:stop.signal});
  check('commit-reconciled',result.state==='RECONCILED');demand(result.state==='RECONCILED','DIAGNOSTIC_RESTORE_FAILED');
  const target=await rt.domain.read();
  check('three-books',target.books.length===3);check('three-covers',result.receipts.filter(r=>r.intent.kind==='cover').length===3);
  check('three-media',target.attachments.length===3);check('three-positions',target.positions.length===3);
  check('sessions-preserved',target.sessions.length===3);check('progress-preserved',target.progress.length===3);
  for(const incoming of original.books)check('bibliography-possession-modalities-status',canonical(normalizeBook(target.books.find(b=>b.uuid===incoming.uuid)!))===canonical(normalizeBook(incoming)));
  check('numeric-book-ids-remapped',target.books.every(b=>!original.books.some(o=>o.id===b.id)));
  check('new-managed-identities',target.attachments.every(a=>!a.storageReference.startsWith('fixture-')&&!original.attachments.some(o=>o.id===a.id)));
  for(const receipt of result.receipts){await rt.staging.verify(receipt);check('readback-size-sha-format',true);}
  const digest=await restoreCatalogDigest(target);
  const reopened=await createIsolatedWebRestore(name);
  check('recovery-after-reopen',(await reopened.executor.recover(result.operationId)).state==='RECONCILED');
  check('repeated-recovery',(await reopened.executor.recover(result.operationId)).state==='RECONCILED');
  check('recovery-no-duplicates',await restoreCatalogDigest(await reopened.domain.read())===digest);
  await rt.records.put('diagnostic-baseline',{operationId:result.operationId,digest});
  for(const [boundary,committed] of [['after-files',false],['after-commit',true]] as const) {
    const faultName=`restore-synthetic-43b-${crypto.randomUUID()}`;
    const context=await createIsolatedWebRestore(faultName,async p=>{if(p===boundary)throw Error('synthetic');});
    const p=(await context.planner.analyze(zip,'fault-plan')).plan;
    const a=await context.executor.authorize(zip,p,{intent:'restore-synthetic-empty-library'}),r=await context.executor.execute(a);
    check(`failure-${boundary}`,r.state===(committed?'NEEDS_REVIEW':'FAILED'));
    check(`atomic-${boundary}`,(await context.domain.read()).books.length===(committed?3:0));
    const recovered=await createIsolatedWebRestore(faultName);
    check(`recovery-${boundary}`,(await recovered.executor.recover(r.operationId)).state===(committed?'RECONCILED':'INTERRUPTED'));
  }
  const concurrent=await createIsolatedWebRestore(`restore-synthetic-43b-${crypto.randomUUID()}`,async p=>{
    if(p==='before-commit')await new BookRepository(concurrent.db).insert({...original.books[2],capaLocalPath:null});
  });
  const cp=(await concurrent.planner.analyze(zip,'concurrent-plan')).plan;
  const cr=await concurrent.executor.execute(await concurrent.executor.authorize(zip,cp,{intent:'restore-synthetic-empty-library'}));
  check('concurrent-catalog-blocked',cr.state==='FAILED');check('concurrent-book-preserved',(await concurrent.domain.read()).books.length===1);
  const cancellation=new AbortController(),c=await createIsolatedWebRestore(`restore-synthetic-43b-${crypto.randomUUID()}`,async p=>{if(p==='after-files')cancellation.abort();});
  const p=(await c.planner.analyze(zip,'cancel-plan')).plan;
  const cancelled=await c.executor.execute(await c.executor.authorize(zip,p,{intent:'restore-synthetic-empty-library'}),{signal:cancellation.signal});
  check('precommit-cancel',cancelled.state==='CANCELLED');check('cancel-domain-empty',(await c.domain.read()).books.length===0);
  const kotlin=await fetch('/__restore_execution_kotlin/kotlin.zip');
  if(kotlin.ok&&kotlin.body){
    const root=await (await navigator.storage.getDirectory()).getDirectoryHandle(`restore-43b-kotlin-${crypto.randomUUID()}`,{create:true});
    const handle=await root.getFileHandle('received.zip',{create:true});await kotlin.body.pipeTo(await handle.createWritable());
    const received=await handle.getFile(),dest=await createIsolatedWebRestore(`restore-synthetic-43b-${crypto.randomUUID()}`);
    const kp=(await dest.planner.analyze(received,'kotlin-plan')).plan;
    const restored=await dest.executor.execute(await dest.executor.authorize(received,kp,{intent:'restore-synthetic-empty-library'}));
    check('kotlin-zip-restored-to-web',restored.state==='RECONCILED');
    check('kotlin-zip-data',(await dest.domain.read()).books.length===2&&(await dest.domain.read()).attachments.length===3);
  }
  return {checks:checks.length,passed:checks.filter(c=>c.passed).length,failures:checks.filter(c=>!c.passed).map(c=>c.name),results:checks,source:'prepareExport/writeBackupZip',namespace:name};
}
async function proof(id:string) {
  const rt=await createIsolatedWebRestore(`restore-synthetic-43b-${id}`),baseline=await rt.records.get<{operationId:string;digest:string}>('diagnostic-baseline');
  demand(baseline,'BASELINE_REQUIRED');const r=await rt.executor.recover(baseline.operationId),digest=await restoreCatalogDigest(await rt.domain.read());
  return {snapshot:digest,verified:r.state==='RECONCILED'?'verified':r.state,preserved:digest===baseline.digest};
}
let running=false;
scope.onmessage=event=>{
  if(event.data.type==='cancel'){stop.abort();return;}
  const {requestId,id,command,name,file,operationId}=event.data;
  if(running){scope.postMessage({type:'failed',requestId,code:'OPERATION_CONFLICT'});return;}
  running=true;stop=new AbortController();
  const work=command.startsWith('ui-')?uiCommand(id,command,file,operationId):command==='proof'?proof(id):command==='peer-authorize'?authorizePeer(id,name):command==='peer-execute'
    ? (async()=>{demand(peer,'AUTHORIZATION_REQUIRED');const r=await peer.runtime.executor.execute(peer.authorization,{signal:stop.signal});return {state:r.state};})():run(id);
  void work.then(value=>scope.postMessage({type:'complete',requestId,value}))
    .catch(error=>scope.postMessage({type:'failed',requestId,code:error instanceof RestoreExecutionFailure || error instanceof RestoreFailure?error.code:'DIAGNOSTIC_FAILED'}))
    .finally(()=>{running=false;});
};
