import {useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode} from 'react';
import {useI18n} from '../i18n/I18nContext';
import type {WoodPalette} from '../theme/woodTheme';
import {BackupV2RestoreFlowController, safeRestoreError} from '../services/storage/backupV2/settings/RestoreFlowController';
import {restoreResolved} from '../services/storage/backupV2/restore/execution/contracts';
import {canRecover} from '../services/storage/backupV2/settings/restoreModel';
import type {RestoreUiAdapter} from '../services/storage/backupV2/settings/restoreModel';
import {restoreMessages, message} from '../services/storage/backupV2/settings/restoreMessages';
import {backupPresentationMessages} from '../services/storage/backupV2/settings/presentationMessages';
import {exceedsRestoreCapacity, type RestoreCapacity} from '../services/storage/backupV2/settings/capabilities';

export interface LegacyRestorePreview {
  books: number; covers: number; fileName: string; done: boolean; unavailable?:boolean;
  restore(): Promise<void>;
}
export default function BackupRestoreFlow({adapter, palette, disabled=false, onBusyChange, legacy, resultActions, capacity, onNewRestore}: {
  adapter: RestoreUiAdapter; palette: WoodPalette; disabled?: boolean; onBusyChange: (busy:boolean)=>void;
  legacy?: LegacyRestorePreview; resultActions?: ReactNode; capacity?: RestoreCapacity; onNewRestore?:()=>void;
}) {
  const {locale}=useI18n(), t=backupPresentationMessages[locale], m=restoreMessages[locale];
  const controller=useMemo(()=>new BackupV2RestoreFlowController(adapter),[adapter]);
  const s=useSyncExternalStore(controller.subscribe,controller.getSnapshot,controller.getSnapshot);
  const [legacyBusy,setLegacyBusy]=useState(false),[legacyError,setLegacyError]=useState<string>(),[legacyConsent,setLegacyConsent]=useState(false);
  const result=useRef<HTMLDivElement>(null), wasBusy=useRef(false), legacyFlight=useRef(false);
  const busy=s.busy||legacyBusy, inspection=s.analysis?.inspection??s.preliminary, plan=s.analysis?.plan;
  const completed=legacy?.done || s.phase==='complete' && s.library?.integrity==='verified';
  const pending=s.operations.filter(row=>!restoreResolved(row));
  const overLimit=!!inspection&&!!capacity&&exceedsRestoreCapacity(inspection,capacity);
  useEffect(()=>{void controller.refresh();return()=>controller.cancel();},[controller]);
  useEffect(()=>{onBusyChange(busy);return()=>onBusyChange(false);},[busy,onBusyChange]);
  useEffect(()=>{if(wasBusy.current&&!busy)result.current?.focus();wasBusy.current=busy;},[busy]);
  const errorText=(code:string)=>code==='archive'||code==='manifest'?t.invalid:code==='unsupported'?t.incompatible:code==='source'||code==='missing'?t.unavailable
    :code==='limit'?t.overLimit:code==='space'?t.space:code==='inspection'?t.inspectionUnavailable:code==='recovery'||code==='journal'?t.pendingHint:code==='operation'?t.failed:code==='environment'?t.restoreUnavailable:message(m,`error_${code}`);
  const button='min-h-11 rounded-xl border px-4 py-3 font-semibold disabled:opacity-50 focus-visible:outline focus-visible:outline-2';
  const primary={backgroundColor:palette.goldPrimary,color:palette.textOnGold,borderColor:palette.woodBorder};
  async function verify() {
    if(disabled||busy)return;
    await controller.connect();
    if(!controller.getSnapshot().error && controller.getSnapshot().library)await controller.verify();
  }
  async function restoreLegacy() {
    if(!legacy||legacy.unavailable||!legacyConsent||busy||disabled||legacyFlight.current)return;
    legacyFlight.current=true;setLegacyBusy(true);setLegacyError(undefined);
    try {await legacy.restore();await controller.refresh();}catch(e){setLegacyError(errorText(safeRestoreError(e)));}
    finally{legacyFlight.current=false;setLegacyBusy(false);setLegacyConsent(false);}
  }
  const inspectionUntrusted=inspection?.issues.some(issue=>issue.code==='INSPECTION_CACHE_UNTRUSTED');
  const progressText=s.cancelling?t.cancellingRestore:legacyBusy?t.restoringBooks:s.phase==='selecting'?t.select:s.phase==='inspecting'||s.phase==='verifying'?t.checkingBackup:
    ['staging','files-verified'].includes(s.progress?.stage??'')?t.restoringFiles:s.progress?.stage==='domain-commit'?t.restoringBooks:
    ['file-verification','receipt-confirmed','reconciling'].includes(s.progress?.stage??'')?t.checkingResult:t.preparing;
  return <section data-backup-restore aria-busy={busy} className="flex flex-col gap-4 min-w-0 font-sans text-sm" style={{color:palette.textOnPaper}}>
    <p>{t.restoreHint}</p>
    {!completed&&<button data-testid="restore-select" type="button" className={`${button} self-start`} style={primary} disabled={disabled||busy||!!pending.length||!!s.record&&restoreResolved(s.record)} onClick={()=>{setLegacyConsent(false);setLegacyError(undefined);void controller.select();}}>{t.select}</button>}
    <div ref={result} tabIndex={-1} role="status" aria-live="polite" aria-atomic="true" data-phase={s.phase}>
      {busy&&<><p>{progressText}</p><progress aria-label={progressText} max={s.progress?.filesTotal||undefined} value={s.progress?.filesTotal?s.progress.filesDone:undefined}/>
        {s.progress?.cancelable&&!legacyBusy&&<button data-testid="restore-cancel" type="button" className={button} onClick={controller.cancel}>{t.cancelRestore}</button>}</>}
      {s.error&&<p>{errorText(s.error)}</p>}{legacyError&&<p>{legacyError}</p>}
      {s.phase==='cancelled'&&<p>{s.record&&restoreResolved(s.record)?t.cancelledRestore:s.record?t.retained:t.cancelled}</p>}
      {s.record&&s.phase!=='complete'&&s.phase!=='cancelled'&&<p>{t.retained}</p>}
      {completed&&<><h3 className="font-serif font-bold text-lg">{t.restored}</h3><p>{legacy?.done?t.legacyVerified:m.verified}</p></>}
    </div>
    {inspection?.format==='unknown'&&inspection.validation!=='cancelled'&&<div role="alert">{inspection.issues.map((issue,i)=><p key={i}>{errorText(safeRestoreError(issue))}</p>)}</div>}
    {inspectionUntrusted&&adapter.retireInspectionCache&&<div className="border rounded-xl p-3"><p>{t.reviewInspectionHint}</p>
      <button data-testid="restore-review-inspection" type="button" className={button} disabled={disabled||busy||!!pending.length} onClick={()=>void controller.retireInspectionCache()}>{t.reviewInspection}</button></div>}
    {inspection&&inspection.format!=='unknown'&&!completed&&<div data-testid="restore-preview" className="border rounded-xl p-4 flex flex-col gap-3" style={{borderColor:palette.woodBorder}}>
      <h3 className="font-semibold">{t.found}</h3>
      <p>Backup {inspection.format==='v2'?'v2':inspection.format==='legacy'?'v1':'—'}{inspection.manifest?.createdAt&&` · ${new Date(inspection.manifest.createdAt).toLocaleString(locale)}`}</p>
      {inspection.format==='legacy'&&legacy&&<p className="break-all">{legacy.fileName}</p>}
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
        <dt>{m.books}</dt><dd>{legacy?.books??inspection.books.length}</dd>
        <dt>{m.covers}</dt><dd>{legacy?.covers??inspection.manifest?.covers.length??inspection.legacyContent?.covers.length??'—'}</dd>
        <dt>{m.ebook}</dt><dd>{inspection.manifest?.media.filter(row=>row.type==='ebook'&&row.state==='included').length??0}</dd>
        <dt>{m.audiobook}</dt><dd>{inspection.manifest?.media.filter(row=>row.type==='audiobook'&&row.state==='included').length??0}</dd>
        {inspection.reading&&<><dt>{m.positions}</dt><dd>{inspection.reading.readerPositions.length}</dd><dt>{m.sessions}</dt><dd>{inspection.reading.sessions.length}</dd><dt>{m.records}</dt><dd>{inspection.reading.progress.length}</dd></>}
      </dl>
      <p>{inspection.format==='legacy'&&legacy?t.legacyVerified:inspection.validation==='verified'?m.verified:t.preliminary}</p>
      {inspection.manifest?.media.some(row=>row.state==='omitted')&&<p>{m.omittedUnavailable}: {inspection.manifest.media.filter(row=>row.state==='omitted').length}</p>}
      {!!inspection.issues.length&&<ul>{inspection.issues.map((issue,i)=><li key={i}>{errorText(safeRestoreError(issue))}</li>)}</ul>}
      {!legacy?.unavailable&&<p>{t.preserve}</p>}
      {capacity&&(inspection.format==='v2'||inspection.legacyContent)&&<p className="text-xs">{t.restoreLimit
        .replace('{zip}',String((capacity.maxZipBytes??capacity.maxBytes)/1024**2))
        .replace('{total}',String(capacity.maxBytes/1024**2)).replace('{files}',String(capacity.maxFiles))}</p>}
      {overLimit&&<p role="alert">{t.overLimit}</p>}
      {(inspection.format==='v2'||inspection.legacyContent)&&inspection.validation==='not-verified'&&!plan&&<button data-testid="restore-verify" type="button" className={button} style={primary} disabled={disabled||busy||overLimit||!!inspection.issues.length} onClick={()=>void verify()}>{t.verify}</button>}
      {plan&&<>
        {plan.blockers.filter(row=>row.code!=='UNKNOWN_SPACE').map((row,i)=><p key={i} role="alert">{errorText(safeRestoreError(row))}</p>)}
        <label className="flex gap-3 items-center min-h-11"><input data-testid="restore-consent" type="checkbox" checked={s.consent} disabled={disabled||busy} onChange={e=>controller.setConsent(e.target.checked)}/>{t.restoreConfirm}</label>
        {plan.space.destinationBudgetState==='unknown'&&<label className="flex gap-3 items-center min-h-11"><input data-testid="restore-space-consent" type="checkbox" checked={s.unknownSpaceConsent} disabled={disabled||busy} onChange={e=>controller.setUnknownSpaceConsent(e.target.checked)}/>{m.boundedConsent}</label>}
        <button data-testid="restore-execute" type="button" className={button} style={primary} disabled={disabled||overLimit||!controller.canExecute} onClick={()=>void controller.execute()}>{t.execute}</button>
      </>}
      {inspection.format==='legacy'&&(legacy?.unavailable||!legacy&&!inspection.legacyContent)&&<p role="status">{t.legacyLifecycleUnavailable}</p>}
      {inspection.format==='legacy'&&legacy&&!legacy.unavailable&&<>
        <label className="flex gap-3 items-center min-h-11"><input data-testid="restore-legacy-consent" type="checkbox" checked={legacyConsent} disabled={disabled||busy} onChange={e=>setLegacyConsent(e.target.checked)}/>{t.restoreConfirm}</label>
        <button data-testid="restore-legacy" type="button" className={button} style={primary} disabled={disabled||busy||!legacyConsent||!!pending.length} onClick={()=>void restoreLegacy()}>{t.execute}</button>
      </>}
    </div>}
    {!!pending.length&&<aside className="border rounded-xl p-3"><h3 className="font-semibold">{t.interruptedTitle}</h3><p>{t.interruptedHint}</p><p>{t.restorePendingHint}</p>
      {pending.map(op=><div key={op.operationId} className="border-t py-3">
        {canRecover(op)&&<button data-testid="restore-recover" type="button" className={button} disabled={disabled||busy} onClick={()=>void controller.recover(op.operationId)}>{t.continueRestore}</button>}
        {adapter.cancelOperation&&!op.commit&&!['DOMAIN_COMMITTED','RECONCILED'].includes(op.state)&&<button data-testid="restore-cancel-operation" type="button" className={button} disabled={disabled||busy} onClick={()=>void controller.cancelOperation(op.operationId)}>{t.cancelRestore}</button>}
        <details><summary className="min-h-11 py-3 cursor-pointer">{t.details}</summary><p className="break-all">{op.operationId} · {op.state}</p></details>
      </div>)}
    </aside>}
    {s.phase==='cancelled'&&!pending.length&&s.record&&restoreResolved(s.record)&&onNewRestore&&<button data-testid="restore-new" className={button} type="button" disabled={disabled||busy} onClick={onNewRestore}>{t.newRestore}</button>}
    {completed&&<>{resultActions}{onNewRestore&&<button data-testid="restore-new" className={`${button} self-start`} type="button" disabled={disabled||busy} onClick={onNewRestore}>{t.newRestore}</button>}</>}
    {s.phase==='complete'&&!completed&&<p role="alert">{t.pendingHint}</p>}
  </section>;
}
