import {useCallback,useEffect,useRef,useState} from 'react';
import {App} from '@capacitor/app';
import type {WoodPalette} from '../theme/woodTheme';
import {useI18n} from '../i18n/I18nContext';
import {PaperCard} from './PaperCard';
import LibraryActivationSection from './LibraryActivationSection';
import {LibraryActivationGate} from './LibraryActivationGate';
import {backupPresentationMessages} from '../services/storage/backupV2/settings/presentationMessages';
import {backupExportMessages} from '../services/storage/backupV2/i18n/messages';
import {restoreMessages} from '../services/storage/backupV2/settings/restoreMessages';
import {hybridMessages} from '../services/storage/backupHybrid/messages';
import {exportHybrid,recoverHybridOperations,chooseHybridRestore,inspectHybridFolder,releaseHybridSource,restoreHybrid,type HybridProgress,type HybridReport} from '../services/storage/backupHybrid/android';
import {cancelHybridWhenInactive} from '../services/storage/backupHybrid/lifecycle';
import {exportLock} from '../services/storage/backupV2/export/BackupV2ExportCoordinator';
import type {BackupV2RestoreInspection} from '../services/storage/backupV2/restore/contracts';
import {DatabaseService} from '../services/database/databaseService';

export interface HybridBackupSectionProps {palette:WoodPalette;disabled?:boolean;onBusyChange:(value:boolean)=>void}
export default function HybridBackupSection({palette,disabled=false,onBusyChange}:HybridBackupSectionProps){
 const{locale}=useI18n(),t=hybridMessages(locale),ui=backupPresentationMessages[locale],ex=backupExportMessages[locale],r=restoreMessages[locale];
 const[flow,setFlow]=useState<'backup'|'restore'>(),[ebooks,setEbooks]=useState(false),[audio,setAudio]=useState(false),[busy,setBusy]=useState(false),[libraryBusy,setLibraryBusy]=useState(false),[resultBusy,setResultBusy]=useState(false);
 const auxBusy=libraryBusy||resultBusy;
 const[progress,setProgress]=useState<HybridProgress>(),[failure,setFailure]=useState<string>(),[report,setReport]=useState<HybridReport>(),[inspection,setInspection]=useState<BackupV2RestoreInspection>(),[source,setSource]=useState<string>();
 const[ready,setReady]=useState(false),[confirm,setConfirm]=useState(false),[target,setTarget]=useState<string>(),[completed,setCompleted]=useState(false),[cancelled,setCancelled]=useState(false),[cancelling,setCancelling]=useState(false);
 const active=useRef(false),alive=useRef(true),stop=useRef(new AbortController());
 const sourceRef=useRef<string>(undefined);
 const refresh=useCallback(async()=>{const value=await recoverHybridOperations();if(value.active||value.pending.length)throw Error('RECOVERY_REQUIRED');if(alive.current)setReady(true);},[]);
 useEffect(()=>{alive.current=true;void refresh().catch(()=>{if(alive.current)setFailure('RECOVERY_REQUIRED');});
  const background=App.addListener('appStateChange',({isActive})=>cancelHybridWhenInactive(isActive,()=>{if(active.current)stop.current.abort();}));
  return()=>{alive.current=false;stop.current.abort();void background.then(handle=>handle.remove());if(sourceRef.current)void releaseHybridSource(sourceRef.current).catch(()=>{});};},[refresh]);
 useEffect(()=>{onBusyChange(busy||auxBusy);return()=>onBusyChange(false);},[busy,auxBusy,onBusyChange]);
 async function run(work:(signal:AbortSignal)=>Promise<void>){if(active.current||disabled||auxBusy||!ready)return;active.current=true;stop.current=new AbortController();setBusy(true);setCancelled(false);setCancelling(false);setFailure(undefined);setProgress(undefined);let release:(()=>void)|undefined;
  try{release=DatabaseService.getInstance().beginLibraryInteraction();await work(stop.current.signal);}
  catch(e){if(alive.current){if(e instanceof Error&&(e.message==='CANCELLED'||e.message==='OPERATION_CANCELLED')){setCancelled(true);setInspection(undefined);setSource(undefined);}else setFailure(e instanceof Error?e.message:'IO_FAILED');}}
  finally{release?.();if(alive.current){await refresh().catch(()=>{setReady(false);setFailure('RECOVERY_REQUIRED');});setBusy(false);setCancelling(false);}active.current=false;}
 }
 const update=(p:HybridProgress)=>{if(alive.current)setProgress(p);};
 const locked=busy||auxBusy||disabled;
 const button='min-h-11 border rounded-xl px-4 py-3 font-semibold text-sm disabled:opacity-50';
 const style={backgroundColor:palette.goldPrimary,color:palette.textOnGold,borderColor:palette.woodBorder};
 const stage=cancelling?t.cancelling:progress?({selecting:ex.selecting,preparing:t.generating,transferring:t.copying,verifying:t.verifying,verified:r.verified}[progress.stage]??t.preparing):t.preparing;
 return <PaperCard palette={palette} elevated className="flex flex-col gap-4 font-sans">
  <h2 className="font-serif font-bold text-xl">{ui.title}</h2>
  <div className="grid grid-cols-2 gap-3">{(['backup','restore'] as const).map(value=><button key={value} className={button} disabled={locked} style={flow===value?style:undefined} aria-pressed={flow===value} onClick={()=>{if(sourceRef.current){setReady(false);void releaseHybridSource(sourceRef.current).then(refresh).catch(()=>setFailure('RECOVERY_REQUIRED'));sourceRef.current=undefined;}setFlow(value);setReport(undefined);setInspection(undefined);setSource(undefined);setCompleted(false);setConfirm(false);setEbooks(false);setAudio(false);setCancelled(false);}}>{ui[value]}</button>)}</div>
  {flow==='backup'&&<section className="space-y-4"><p>{t.data}</p><p className="text-sm">{t.folder}</p>
   <label className="flex items-center gap-3 min-h-11"><input type="checkbox" checked={ebooks} disabled={locked} onChange={e=>setEbooks(e.target.checked)}/>{ex.ebooks}</label>
   <label className="flex items-center gap-3 min-h-11"><input type="checkbox" checked={audio} disabled={locked} onChange={e=>setAudio(e.target.checked)}/>{ex.audio}</label>
   <button className={button} style={style} disabled={locked||!ready} onClick={()=>void run(async signal=>{setReport(undefined);const result=await exportHybrid({includeEbooks:ebooks,includeAudiobooks:audio},signal,update);if(alive.current)setReport(result);})}>{ui.backup}</button>
   {report&&<div role="status" className="space-y-2"><p>{t.complete}</p><p>{ex.files}: {new Set(report.completion.files.map(f=>f.relativePath)).size+(report.completion.journey?report.completion.journey.parts+1:0)}</p>
    <details><summary className="min-h-11 py-3 cursor-pointer">{t.metrics}</summary><dl className="grid grid-cols-2 gap-2">{([
     ['preparationMs',t.metricPreparation],['dataZipMs',t.metricZip],['transferMs',t.metricTransfer],['verificationMs',t.metricVerification],
     ['processingMs',t.metricProcessing],['selectionMs',t.metricSelection],['totalMs',t.metricTotal],
    ] as const).map(([key,label])=><div key={key} className="contents"><dt>{label}</dt><dd>{typeof report.metrics[key]==='number'?`${report.metrics[key]} ms`:'—'}</dd></div>)}</dl><p>{ex.outputBytes}: {String(report.metrics.bytesTransferred)}</p></details></div>}
  </section>}
  {flow==='restore'&&<section className="space-y-4"><p>{t.folder}</p>
   <button className={button} disabled={locked||!ready} onClick={()=>void run(signal=>exportLock(async()=>{setInspection(undefined);setSource(undefined);setConfirm(false);setCompleted(false);
    if(sourceRef.current){await releaseHybridSource(sourceRef.current);sourceRef.current=undefined;}
    const token=await chooseHybridRestore();let retained=false;
    try{const result=await inspectHybridFolder(token,{complete:true,signal,onProgress:e=>update({stage:e.state,bytesProcessed:e.bytes,totalBytes:null,filesProcessed:e.files,totalFiles:e.totalFiles})});
     if(result.validation!=='verified'||result.format!=='hybrid')throw Error(result.issues[0]?.code??'INTEGRITY_MISMATCH');if(alive.current&&!signal.aborted){sourceRef.current=token;setSource(token);setInspection(result);retained=true;}}
    finally{if(!retained)await releaseHybridSource(token);}
   }))}>{t.select}</button>
   {inspection&&<div className="space-y-3"><p>{t.verified}</p><p>{ex.books}: {inspection.books.length} · {ex.covers}: {inspection.manifest?.covers.length} · {ex.files}: {inspection.manifest?.counts.includedMedia} · {t.tracking}: {inspection.reading?.tracking?.length??0} · {t.positions}: {inspection.reading?.readerPositions.length??0} · {ex.omitted}: {inspection.manifest?.counts.omittedMedia}</p>
    <label className="flex gap-3 items-start"><input type="checkbox" checked={confirm} disabled={locked||completed} onChange={e=>setConfirm(e.target.checked)}/><span>{t.consent}</span></label>
    <button className={button} style={style} disabled={locked||!ready||!confirm||completed} onClick={()=>void run(async signal=>{if(!source)return;const result=await restoreHybrid(source,signal,update,id=>{if(alive.current)setTarget(id);});if(result.state==='CANCELLED')throw Error('CANCELLED');if(result.state!=='RECONCILED')throw Error(result.error??'RECOVERY_REQUIRED');if(alive.current){setCompleted(true);setConfirm(false);}})}>{t.confirm}</button>
   </div>}
   {completed&&<><p role="status">{t.restored}</p><LibraryActivationSection palette={palette} disabled={locked} targetId={target} resultOnly onBusyChange={setResultBusy}/></>}
  </section>}
  {busy&&<div role="status" aria-live="polite"><p>{stage}</p>{progress&&<><p>{progress.filesProcessed}{progress.totalFiles!==null?` / ${progress.totalFiles}`:''} · {progress.bytesProcessed}{progress.totalBytes!==null?` / ${progress.totalBytes}`:''} bytes</p>
   {progress.totalBytes!==null&&progress.totalBytes>0&&<progress className="w-full" max={progress.totalBytes} value={Math.min(progress.totalBytes,progress.bytesProcessed)}/>}</>}
   <button className={button} disabled={cancelling||progress?.cancellable===false} onClick={()=>{setCancelling(true);stop.current.abort();}}>{ex.cancel}</button></div>}
  {progress?.destinationSpaceKnown===false&&<p>{t.space}</p>}
  {cancelled&&<p role="status">{t.cancelled}</p>}
  {!ready&&!failure&&<p role="status">{t.recovering}</p>}
  {failure&&<div role="alert"><p>{failure==='RECOVERY_REQUIRED'||failure==='CLEANUP_FAILED'?t.blocked:t.error}</p><p className="text-sm">{failure==='UNSUPPORTED_VERSION'?t.unavailable:failure==='INSUFFICIENT_SPACE'?ex.space:failure==='LIMIT_EXCEEDED'?ex.limit:failure==='CONFLICT'?ex.conflict:''}</p></div>}
  <LibraryActivationGate palette={palette} disabled={locked} onBusyChange={setLibraryBusy} secondary/>
 </PaperCard>;
}
