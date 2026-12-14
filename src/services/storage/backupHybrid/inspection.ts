import {registerPlugin,type PluginListenerHandle} from '@capacitor/core';
import {validateHybridEvidence,type HybridEvidence} from './validation';
import {unwrapRestoreNative} from '../backupV2/restore/android/NativeRestoreInspector';
import {checkRestoreCancelled,failedRestoreInspection} from '../backupV2/restore/validation';
import type {RestoreInspectionOptions} from '../backupV2/restore/contracts';

type Reply<T>={status:'success';value:T}|{status:'error';code:string};
interface HybridInspectionBridge {
 selectHybridSource(request:{interaction:'user-initiated'}):Promise<Reply<{sourceToken:string}>>;
 prepareHybrid(request:{sourceToken:string;operationId:string}):Promise<Reply<HybridEvidence>>;
 verifyHybrid(request:{operationId:string}):Promise<Reply<HybridEvidence>>;
 cancel(request:{operationId:string}):Promise<Reply<unknown>>;
 releaseHybridSource(request:{sourceToken:string}):Promise<Reply<unknown>>;
 cleanupHybridCaches():Promise<Reply<unknown>>;
 addListener(event:'inspectionProgress',fn:(e:{operationId:string;bytes:number;files:number;totalFiles:number})=>void):Promise<PluginListenerHandle>;
}
export const HybridInspection=registerPlugin<HybridInspectionBridge>('BackupV2RestoreInspection');
export async function releaseHybridSource(sourceToken:string){unwrapRestoreNative(await HybridInspection.releaseHybridSource({sourceToken}));}
export async function inspectHybridFolder(sourceToken:string,options:RestoreInspectionOptions={}){
 const operationId=`inspection-${crypto.randomUUID()}`;let listener:PluginListenerHandle|undefined;
 const abort=()=>{void HybridInspection.cancel({operationId}).catch(()=>{});};options.signal?.addEventListener('abort',abort,{once:true});
 try {checkRestoreCancelled(options.signal);
  const first=await validateHybridEvidence(unwrapRestoreNative(await HybridInspection.prepareHybrid({sourceToken,operationId})));
  checkRestoreCancelled(options.signal);if(options.complete===false)return first;
  listener=await HybridInspection.addListener('inspectionProgress',e=>{if(e.operationId===operationId)options.onProgress?.({state:'verifying',...e});});
  const full=await validateHybridEvidence(unwrapRestoreNative(await HybridInspection.verifyHybrid({operationId})));
  checkRestoreCancelled(options.signal);if(full.source?.sha256!==first.source?.sha256)throw Error('SOURCE_CHANGED');return full;
 }catch(error){return failedRestoreInspection(error,options.signal);}finally{options.signal?.removeEventListener('abort',abort);await listener?.remove();}
}
