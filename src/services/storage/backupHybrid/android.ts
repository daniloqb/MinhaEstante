import {registerPlugin,type PluginListenerHandle} from '@capacitor/core';
import {DatabaseService} from '../../database/databaseService';
import {activeCatalogId,restoredCatalogActive} from '../../library/activeCatalog';
import {scopedCatalogStorageBridge} from '../../library/RestoredSafStorageProvider';
import {AndroidSafPlugin} from '../digital/android/bridge';
import {BackupCatalogRepository} from '../backupV2/export/catalog';
import {prepareScalableHybridExport,snapshotDigest} from '../backupV2/export/prepare';
import {readExportCover} from '../backupV2/export/runtime';
import {exportLock} from '../backupV2/export/BackupV2ExportCoordinator';
import {ExportFailure,checkCancelled} from '../backupV2/export/types';
import {nativeExportDescriptor} from '../backupV2/android/NativeExportDestination';
import {NativeSyntheticExport} from '../backupV2/android/SyntheticExportRuntime';
import {withHybridPicker} from './lifecycle';
import {hybridExportMetrics} from './metrics';
import {createIsolatedAndroidRestore,NativeRestoreExecution,nativeExecutionValue} from '../backupV2/restore/execution/android/runtime';
import {HybridInspection,inspectHybridFolder,releaseHybridSource} from './inspection';
import {unwrapRestoreNative} from '../backupV2/restore/android/NativeRestoreInspector';
import {validateCompletion} from './validation';
import type {BackupCompletion} from './contracts';
import type {DigitalBackupOptions} from '../backupV2/contracts';

export interface HybridProgress {stage:string;bytesProcessed:number;totalBytes:number|null;filesProcessed:number;totalFiles:number|null;destinationSpaceKnown?:boolean;cancellable?:boolean}
export interface HybridReport {status:'completed';completion:BackupCompletion;metrics:Record<string,number|boolean|null>}
type Reply<T>={status:'success';value:T}|{status:'error';code:string;operationStarted?:boolean};
interface HybridExportBridge {
 prepareJourney(r:object):Promise<Reply<import('./journey/contracts').JourneyDescriptor>>;
 selectHybridDestination(r:object):Promise<Reply<{destinationSpaceKnown:boolean}>>;
 stageMetadata(r:object):Promise<Reply<unknown>>;
 writeHybrid(r:object):Promise<Reply<unknown>>;
 confirmHybrid(r:object):Promise<Reply<HybridReport>>;
 cancel(r:object):Promise<Reply<unknown>>;
 abandon(r:object):Promise<Reply<unknown>>;
 finishHybridOperation(r:object):Promise<Reply<{state:'completed'|'cancelled';report?:HybridReport}>>;
 recoverHybridOperations():Promise<Reply<unknown>>;
 addListener(name:'progress',fn:(e:HybridProgress&{operationId:string})=>void):Promise<PluginListenerHandle>;
}
const NativeHybridExport=registerPlugin<HybridExportBridge>('BackupV2Export');
function value<T>(r:Reply<T>):T{if(r.status==='success')return r.value;throw new ExportFailure(r.code as never);}
async function base64(blob:Blob){const bytes=new Uint8Array(await blob.arrayBuffer());let result='';for(const b of bytes)result+=String.fromCharCode(b);return btoa(result);}

/** One immutable logical snapshot; source ownership and export journal stay in the existing native services. */
export async function exportHybrid(options:DigitalBackupOptions,signal:AbortSignal,onProgress:(p:HybridProgress)=>void){
 return exportLock(async()=>{
  const started=performance.now();let selectionMs=0,preparationStarted=started;
  const db=DatabaseService.getInstance();await db.initialize();
  const catalogId=activeCatalogId(),release=db.beginLibraryInteraction();
  let credentials:{targetId:string;sessionToken:string}|undefined,listener:PluginListenerHandle|undefined,operationId:string|undefined,selected=false,preparationMs=0,cancellation:Promise<unknown>|undefined;
  const restored=restoredCatalogActive(),native=restored?NativeSyntheticExport as unknown as HybridExportBridge:NativeHybridExport;
  const request=(r:object)=>({...r,...credentials});
  const current=async()=>{if(activeCatalogId()!==catalogId)throw new ExportFailure('CONFLICT');if(credentials)value(await NativeSyntheticExport.revalidateSource(credentials));};
  const cancel=()=>{if(operationId)cancellation=native.cancel(request({operationId})).catch(()=>{});};signal.addEventListener('abort',cancel,{once:true});
  const measured=(report:HybridReport)=>({...report,metrics:hybridExportMetrics(report.metrics,preparationMs,performance.now()-started,selectionMs)});
  try{checkCancelled(signal);
   if(restored){const opened=value(await NativeSyntheticExport.openSource({targetId:catalogId}));credentials={targetId:catalogId,sessionToken:opened.sessionToken};}
   await current();const catalog=new BackupCatalogRepository(db,undefined,undefined,'none'),snapshot=await catalog.read(signal);
   const sourceDigest=await snapshotDigest(snapshot);
   const revalidate=async()=>{await current();if(await snapshotDigest(await catalog.read(signal))!==sourceDigest)throw new ExportFailure('CONFLICT');};
   operationId=`backup-${crypto.randomUUID()}`;
   preparationMs=performance.now()-preparationStarted;
   onProgress({stage:'selecting',bytesProcessed:0,totalBytes:null,filesProcessed:0,totalFiles:null});
   const selectionStarted=performance.now();
   const response=await withHybridPicker(()=>native.selectHybridDestination(request({operationId,interaction:'user-initiated'})));
   selectionMs=performance.now()-selectionStarted;preparationStarted=performance.now();
   selected=response.status==='success'||response.operationStarted===true;
   const destination=value(response);checkCancelled(signal);
   const journey=value(await native.prepareJourney(request({operationId})));checkCancelled(signal);
   const plan=await prepareScalableHybridExport(snapshot,journey,options,async book=>credentials?value(await NativeSyntheticExport.coverMetadata({...credentials,bookUuid:book.uuid!})).cover:readExportCover(book),operationId,signal);
   onProgress({stage:'preparing',bytesProcessed:0,totalBytes:plan.totalBytes,filesProcessed:0,totalFiles:plan.payloads.length,destinationSpaceKnown:destination.destinationSpaceKnown});
   for(const source of plan.payloads){checkCancelled(signal);if(!source.blob)continue;
    const data=source.archivePath.endsWith('.json')?{text:await source.blob.text()}:{base64:await base64(source.blob)};
    value(await native.stageMetadata(request({operationId,...nativeExportDescriptor(source,plan),...data})));
   }
   listener=await native.addListener('progress',p=>{if(p.operationId===operationId)onProgress(p);});
   await revalidate();checkCancelled(signal);
   preparationMs+=performance.now()-preparationStarted;
   value(await native.writeHybrid(request({operationId,manifest:JSON.stringify(plan.manifest),sources:plan.payloads.map(p=>nativeExportDescriptor(p,plan))})));
   preparationStarted=performance.now();
   await revalidate();checkCancelled(signal);
   preparationMs+=performance.now()-preparationStarted;
   const result=value(await native.confirmHybrid(request({operationId})));
   await validateCompletion(result.completion);if(result.status!=='completed')throw new ExportFailure('INTEGRITY_MISMATCH');
   return measured(result);
  }catch(error){
   if(selected&&operationId){await cancellation;const ended=value(await native.finishHybridOperation(request({operationId})));
    if(ended.state==='completed'&&ended.report){await validateCompletion(ended.report.completion);return measured(ended.report);}}
   throw error;
  }finally{
   signal.removeEventListener('abort',cancel);await listener?.remove();
   try{await cancellation;if(selected&&operationId)value(await native.finishHybridOperation(request({operationId})));}finally{try{if(credentials)value(await NativeSyntheticExport.closeSource(credentials));}finally{release();}}
  }
 });
}
export const hybridRestoreStatus=()=>NativeRestoreExecution.restoreStatus().then(nativeExecutionValue);
export const chooseHybridRestore=async()=>unwrapRestoreNative(await withHybridPicker(()=>HybridInspection.selectHybridSource({interaction:'user-initiated'}))).sourceToken;
export {inspectHybridFolder,releaseHybridSource};
/** Called only after the verified preview and explicit confirmation. Never prepares a target during folder selection. */
export async function restoreHybrid(source:string,signal:AbortSignal,onProgress:(p:HybridProgress)=>void,onTarget:(id:string)=>void){
 return exportLock(async()=>{
 const db=DatabaseService.getInstance();await db.initialize();
 const release=db.beginLibraryInteraction();let runtime:Awaited<ReturnType<typeof createIsolatedAndroidRestore>>|undefined;
 try{const status=await hybridRestoreStatus();if(status.active||status.pending.length)throw new ExportFailure('RECOVERY_REQUIRED');
  const saf=restoredCatalogActive()?scopedCatalogStorageBridge(AndroidSafPlugin,activeCatalogId()):AndroidSafPlugin;
  const config=await saf.getConfiguration();
  if(config.status!=='success'||!config.value.write||!config.value.persistedWrite){const chosen=await withHybridPicker(()=>saf.selectDirectory({interaction:'user-initiated'}));if(chosen.status!=='success')throw new ExportFailure('PERMISSION_REQUIRED');}
  checkCancelled(signal);const target=crypto.randomUUID();onTarget(target);
  runtime=await createIsolatedAndroidRestore(target,async stage=>{onProgress({stage,bytesProcessed:0,totalBytes:null,filesProcessed:0,totalFiles:null});},'dev-isolated','hybrid');
  const analysis=await runtime.planner.analyze(source,`hybrid-${crypto.randomUUID()}`,{complete:true,signal,onProgress:e=>onProgress({stage:e.state,bytesProcessed:e.bytes,totalBytes:null,filesProcessed:e.files,totalFiles:e.totalFiles})});
  if(analysis.inspection.format!=='hybrid'||analysis.inspection.validation!=='verified')throw new ExportFailure('INTEGRITY_MISMATCH');
  const auth=await runtime.authorize(source,analysis.plan,'allow-bounded-synthetic-attempt-with-unknown-saf-space',signal);
  const record=await runtime.executor.execute(auth,{signal});
  return record.state==='RECONCILED'||record.state==='CANCELLED'?record:await runtime.cancelInterrupted(record.operationId);
 }finally{try{await runtime?.close();await releaseHybridSource(source);}finally{release();}}
 });
}
/** Startup resolves durable outcomes; never replays a copy or an INSERT. Old catalog receipts remain supported internally. */
export async function recoverHybridOperations(){return exportLock(async()=>{
 value(await NativeHybridExport.recoverHybridOperations());
 const status=await hybridRestoreStatus();if(status.active)throw new ExportFailure('CONFLICT');
 for(const pending of status.pending){
  const runtime=await createIsolatedAndroidRestore(pending.targetId,undefined,'dev-isolated',(pending.record.sourceVersion??2)>=3?'hybrid':'zip');
  try{const result=await runtime.cancelInterrupted(pending.record.operationId);if(result.state!=='RECONCILED'&&result.state!=='CANCELLED')throw new ExportFailure('RECOVERY_REQUIRED');}
  finally{await runtime.close();}
 }
 unwrapRestoreNative(await HybridInspection.cleanupHybridCaches());
 return hybridRestoreStatus();
});}
