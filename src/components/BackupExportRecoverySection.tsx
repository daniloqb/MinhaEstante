import {useEffect,useRef,useState} from 'react';
import type {WoodPalette} from '../theme/woodTheme';
import {useI18n} from '../i18n/I18nContext';
import {backupExportMessages} from '../services/storage/backupV2/i18n/messages';
import {exportRecoveryMessages} from '../dev/backupRestoreAndroid/exportRecoveryMessages';
import {ExportRecoveryFailure} from '../services/storage/backupV2/android/ExportRecovery';
import type {createExportRecovery,ExportRecoveryAction,ExportRecoveryOperation,ExportRecoveryReview} from '../services/storage/backupV2/android/ExportRecovery';

type Service=ReturnType<typeof createExportRecovery>;
export type RecoveryFactory=()=>Promise<Service|undefined>;
export default function BackupExportRecoverySection({factory,palette,disabled,onBusyChange,onChanged,refreshKey}:{factory:RecoveryFactory;palette:WoodPalette;disabled:boolean;onBusyChange:(busy:boolean)=>void;onChanged:()=>Promise<unknown>;refreshKey:string}) {
  const{locale}=useI18n(),m=exportRecoveryMessages[locale];
  const[retry,setRetry]=useState(0);
  const[service,setService]=useState<Service>(),[review,setReview]=useState<ExportRecoveryReview>(),[busy,setBusy]=useState(false),[failure,setFailure]=useState<string>(),[reviewed,setReviewed]=useState<string>();
  const[confirmation,setConfirmation]=useState<{row:ExportRecoveryOperation;action:ExportRecoveryAction}>();
  const inFlight=useRef(false),confirmButton=useRef<HTMLButtonElement>(null);
  useEffect(()=>{let live=true;setReview(undefined);setService(undefined);setReviewed(undefined);setConfirmation(undefined);
    setFailure(undefined);
    void factory().then(value=>{if(live)setService(value);}).catch(()=>{if(live)setFailure('RECOVERY_REQUIRED');});
    return()=>{live=false;};},[factory,retry]);
  useEffect(()=>{if(!service||busy)return;let live=true;
    void service.review().then(value=>{if(live)setReview(value);}).catch(error=>{if(live)setFailure(error instanceof ExportRecoveryFailure?error.reason:'RECOVERY_REQUIRED');});
    return()=>{live=false;};},[service,refreshKey,busy]);
  useEffect(()=>{if(confirmation)confirmButton.current?.focus();},[confirmation]);
  useEffect(()=>{onBusyChange(busy);return()=>onBusyChange(false);},[busy,onBusyChange]);
  async function run(row?:ExportRecoveryOperation,action?:ExportRecoveryAction,confirmed=false) {
    if(disabled||inFlight.current||!service)return;
    if(row&&action&&!['inspect','verify'].includes(action)&&!confirmed){setConfirmation({row,action});return;}
    inFlight.current=true;setBusy(true);setFailure(undefined);setConfirmation(undefined);
    try {
      setReview(row&&action?await service.act(row,action,confirmed):await service.review());setReviewed(row?.operationId);
      // A later list-refresh failure must not erase a successful, durable decision.
      await onChanged().catch(()=>setFailure('IO_FAILED'));
    }
    catch(error){setFailure(error instanceof ExportRecoveryFailure?error.reason:'RECOVERY_REQUIRED');setReviewed(undefined);}
    finally{inFlight.current=false;setBusy(false);}
  }
  if(!service&&!failure)return null;
  const locked=disabled||busy;
  const buttonClass='min-h-11 rounded-xl border px-3 py-2 text-sm font-semibold disabled:opacity-60';
  return <section data-testid="settings-export-recovery" aria-busy={busy} className="border rounded-xl p-3 flex flex-col gap-3" style={{borderColor:palette.woodBorder}}>
    <h4 className="font-semibold">{m.title}</h4>
    <button type="button" className={buttonClass} disabled={locked} onClick={()=>service?void run():setRetry(n=>n+1)}>{m.review}</button>
    {failure&&<p role="alert">{failure==='CONFLICT'?backupExportMessages[locale].conflict:m.reasons[failure]??m.unavailable}</p>}
    <div role="status" aria-live="polite">{review&&<><p>{m.reasons[review.reason]??m.reasons.NEEDS_REVIEW}</p>{!review.operations.length&&<p>{m.empty}</p>}</>}
    {review?.operations.map(row=><article key={row.operationId} data-operation-id={row.operationId} className="border-t py-3 flex flex-col gap-2">
      <h5>{row.operationId.slice(0,15)}…{row.operationId.slice(-6)} · {m.stages[row.stage]??m.reasons.NEEDS_REVIEW}</h5>
      {row.createdAt>0&&<p>{new Date(row.createdAt).toLocaleString(locale)}</p>}
      <p>{row.destination==='selected'?m.selected:m.unknown} · {(row.hasReceipt??row.integrity!=='unknown')?m.receiptPresent:m.receiptAbsent}</p>
      <p>{m.external[row.externalState??'unchecked']??m.external.unchecked}</p><p>{m.reasons[row.reason]??m.reasons.NEEDS_REVIEW}</p>
      {row.auditCount>0&&<p>{m.audit}: {row.auditCount} · {new Date(row.decidedAt).toLocaleString(locale)}</p>}
      <button type="button" className={buttonClass} data-testid="export-operation-review" disabled={locked} onClick={()=>void run(row)}>{m.review}</button>
      {reviewed===row.operationId&&row.actions.map(action=><button type="button" className={buttonClass} key={action} data-testid={`export-recovery-${action}`} disabled={locked} onClick={()=>void run(row,action)}>{m[action]}</button>)}
    </article>)}</div>
    {confirmation&&<div role="alertdialog" aria-modal="true" aria-label={m.confirm} className="border rounded-xl p-3 flex flex-col gap-3">
      <p>{confirmation.action==='retire'?m.retireNotice:confirmation.action==='close'?m.notice:m.reconcileNotice}</p>
      <button type="button" ref={confirmButton} className={buttonClass} style={{backgroundColor:palette.goldPrimary,color:palette.textOnGold}} data-testid="export-recovery-confirm" disabled={locked} onClick={()=>void run(confirmation.row,confirmation.action,true)}>{m.confirm}</button>
      <button type="button" className={buttonClass} disabled={locked} onClick={()=>setConfirmation(undefined)}>{backupExportMessages[locale].cancel}</button>
    </div>}
  </section>;
}
