import {createExportRecovery} from '../android/ExportRecovery';
import {createIsolatedAndroidRestore,NativeRestoreExecution,nativeExecutionValue} from '../restore/execution/android/runtime';
import {NativeRestoreInspection,unwrapRestoreNative,inspectNativeRestoreZip} from '../restore/android/NativeRestoreInspector';
import {activeCatalogId,restoredCatalogActive} from '../../../library/activeCatalog';
import {scopedCatalogStorageBridge} from '../../../library/RestoredSafStorageProvider';
import {AndroidSafPlugin} from '../../digital/android/bridge';
import {CoverStorageService} from '../../coverStorageService';
import {BackupService} from '../../backupService';
import {BookRepository} from '../../../database/bookRepository';
import {createSyntheticAndroidExporter as openOwnedCatalogExporter,NativeSyntheticExport} from '../android/SyntheticExportRuntime';
import {RestoreProgressTracker,type RestoreUiAdapter,type RestoreUiAnalysis,type RestoreUiProgress} from './restoreModel';
import {demand,restoreResolved} from '../restore/execution/contracts';
import {ExportFailure} from '../export/types';
import type {LegacyExportReport} from '../export/runtime';
import type {SettingsExporter} from '../../../../components/BackupExportSection';
import {ANDROID_BACKUP_CAPACITY,isAndroidLibraryPackage} from '../android/capacity';

export const settingsTargetKey='settings-isolated-restore-target-v1';
export const settingsRestoreStatus=async()=>nativeExecutionValue(await NativeRestoreExecution.restoreStatus());
export async function isolatedLegacyRestoreAvailable(){
  try{return nativeExecutionValue(await NativeRestoreExecution.capabilities()).legacyLifecycle===true;}catch{return false;}
}
export async function isolatedRestoreAvailable() {
  try {const p=nativeExecutionValue(await NativeRestoreExecution.capabilities());return p.enabled && p.isolated && isAndroidLibraryPackage(p.applicationId);}
  catch{return false;}
}
async function cover(path:string) {
  const encoded=await CoverStorageService.readCoverBinary(path);demand(encoded,'MEDIA_UNAVAILABLE');
  return new Blob([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))]);
}
export function createSettingsRestore(targetId:string|undefined,onTarget:(id:string)=>void) {
  let opening:ReturnType<typeof createIsolatedAndroidRestore>|undefined;
  let source:string|undefined,analysis:RestoreUiAnalysis|undefined,preliminary:RestoreUiAnalysis['inspection']|undefined;
  let stop=new AbortController(),progress:((p:RestoreUiProgress)=>void)|undefined;
  const tracker=new RestoreProgressTracker();
  const ensure=()=>{demand(targetId,'ISOLATION_REQUIRED');return opening??=createIsolatedAndroidRestore(targetId,p=>{progress?.(tracker.checkpoint(p));return Promise.resolve();},'dev-isolated').catch(error=>{opening=undefined;throw error;});};
  const status=async()=>{
    const current=await settingsRestoreStatus();demand(!current.active,'OPERATION_CONFLICT');
    if(current.pending.length) {
      const id=current.pending[0].targetId;
      if(targetId!==id){await (await opening)?.close();opening=undefined;targetId=id;onTarget(id);}
    }
    return current;
  };
  const adapter:RestoreUiAdapter={
    platform:'android',autoInspect:true,
    async connect(){
      demand((await status()).pending.length===0,'RECOVERY_REQUIRED');
      if(!targetId) {
        const saf=restoredCatalogActive()?scopedCatalogStorageBridge(AndroidSafPlugin,activeCatalogId()):AndroidSafPlugin;
        const state=await saf.getConfiguration();
        if(state.status!=='success'||!state.value.write||!state.value.persistedWrite) {
          const chosen=await saf.selectDirectory({interaction:'user-initiated'});demand(chosen.status==='success','DIRECTORY_UNAVAILABLE');
        }
        targetId=crypto.randomUUID();localStorage.setItem(settingsTargetKey,targetId);onTarget(targetId);
      }
      await ensure();
    },
    async select(){
      demand((await status()).pending.length===0,'RECOVERY_REQUIRED');
      if(targetId) demand((await (await ensure()).journal.list()).every(restoreResolved),'RECOVERY_REQUIRED');
      stop=new AbortController();analysis=undefined;
      const selected=unwrapRestoreNative(await NativeRestoreInspection.selectSource({interaction:'user-initiated'}));source=selected.sourceToken;preliminary=undefined;
      return{label:'ZIP'};
    },
    async inspect(){
      demand(source,'SOURCE_REQUIRED');
      preliminary=await inspectNativeRestoreZip(source,{complete:false,signal:stop.signal,isolatedLegacy:await isolatedLegacyRestoreAvailable()});
      return preliminary;
    },
    async analyze(p){
      const r=await ensure();demand(source,'SOURCE_REQUIRED');stop=new AbortController();
      analysis=await r.planner.analyze(source,`settings-${crypto.randomUUID()}`,{complete:true,signal:stop.signal,onProgress:e=>p({stage:e.state,filesDone:e.files,filesTotal:e.totalFiles,bytesDone:e.bytes,bytesTotal:0,startedAt:Date.now(),cancelable:true})});return analysis;
    },
    async execute(p){
      const r=await ensure();demand(source&&analysis,'PLAN_REQUIRED');progress=p;tracker.reset(analysis.inspection);stop=new AbortController();
      const auth=await r.authorize(source,analysis.plan,'allow-bounded-synthetic-attempt-with-unknown-saf-space',stop.signal);
      return r.executor.execute(auth,{signal:stop.signal});
    },
    cancel(){stop.abort();},
    async operations(){const current=await status();return current.pending.length?current.pending.filter(x=>x.targetId===targetId).map(x=>x.record):targetId?(await ensure()).journal.list():[];},
    async cancelOperation(id){return(await ensure()).cancelInterrupted(id);},
    async retireInspectionCache(){unwrapRestoreNative(await NativeRestoreInspection.retireUntrustedCache({intent:'retire-inactive-inspection'}));},
    async recover(id){return(await ensure()).recover(id);},
    async library(){
      if(!targetId)return undefined;const r=await ensure();
      if(localStorage.getItem(`settings-legacy-${targetId}`)==='completed') {
        const catalog=await r.domain.read(),covers:Record<string,Blob>={};
        for(const book of catalog.books)if(book.uuid&&book.capaLocalPath)covers[book.uuid]=await cover(book.capaLocalPath);
        return{catalog,covers,integrity:'unavailable',checks:{receipt:'unavailable',catalog:'unavailable',files:'unavailable',covers:'unavailable'},availability:{}};
      }
      return r.inspectLibrary(receipt=>{demand(receipt.coverReference,'MEDIA_UNAVAILABLE');return cover(receipt.coverReference);});
    },
  };
  return {adapter,ensure,
    async recovery(){const r=await ensure();return createExportRecovery(r.targetId,NativeSyntheticExport);},
    async exporter():Promise<SettingsExporter>{
      const r=await ensure();let opened:Awaited<ReturnType<typeof openOwnedCatalogExporter>>|undefined;
      const close=async()=>{const value=opened;opened=undefined;await value?.close();};
      const refreshUnfinished=async()=>{const review=await NativeSyntheticExport.reviewExportOperations({targetId:r.targetId});
        if(review.status!=='success')throw new ExportFailure('RECOVERY_REQUIRED');
        return review.value.newExportAllowed?[]:review.value.operations.filter(x=>x.reason!=='RESOLVED');};
      return{native:true,supported:true,reason:null,availableBytes:null,...ANDROID_BACKUP_CAPACITY,unfinished:await refreshUnfinished(),refreshUnfinished,discardPrepared:close,
        coordinator:{async prepare(options,signal){await close();try{opened=await openOwnedCatalogExporter(r);return await opened.coordinator.prepare(options,signal);}catch(e){await close();throw e;}},
          async export(...args){demand(opened,'ISOLATION_REQUIRED');try{return await opened.coordinator.export(...args);}finally{await close();}}},
        async select(plan){demand(opened,'ISOLATION_REQUIRED');try{const target=await opened.select(plan);return{kind:target.kind,fileName:`MinhaEstante_Backup_v2_${plan.manifest.backupId}.zip`,execute:target.execute.bind(target),confirm:target.confirm?.bind(target),abandon:target.abandon?.bind(target)};}catch(e){await close();throw e;}},
      };
    },
    async legacyExport():Promise<LegacyExportReport>{
      const r=await ensure(),owned=await openOwnedCatalogExporter(r);
      try{const backup=await BackupService.exportZipBackup(undefined,new BookRepository(r.db));
        return{fileName:backup.fileName,booksCount:backup.booksCount,coversCount:backup.coversCount,sizeBytes:backup.blob?.size??0,createdAt:new Date().toISOString(),deliveryRequested:await BackupService.deliverBackupFile(backup)};
      }finally{await owned.close();}
    },
  };
}
