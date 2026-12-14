import {trackingMessages} from '../services/reader/trackingMessages';
import {lazy, Suspense} from 'react';
const RecoverySection = (import.meta.env.DEV || __ATTACHMENTS_DEV_BUILD__) ? lazy(() => import('./BackupExportRecoverySection')) : null;
import type {RecoveryFactory} from './BackupExportRecoverySection';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nContext';
import type { WoodPalette } from '../theme/woodTheme';
import { defaultDigitalBackupOptions } from '../services/storage/backupV2/contracts';
import type { DigitalBackupOptions } from '../services/storage/backupV2/contracts';
import type {createBackupExporter} from '../services/storage/backupV2/export/runtime';
import {exportLegacySettingsBackup, type LegacyExportReport} from '../services/storage/backupV2/settings/legacy';
import {exceedsExportCapacity} from '../services/storage/backupV2/settings/capabilities';
import {backupPresentationMessages} from '../services/storage/backupV2/settings/presentationMessages';
import { ExportFailure } from '../services/storage/backupV2/export/types';
import type { ExportProgress, ExportReport, PreparedExport } from '../services/storage/backupV2/export/types';
import { settingsBackupMessages } from '../services/storage/backupV2/settings/messages';
import { backupExportMessages } from '../services/storage/backupV2/i18n/messages';
export type SettingsExporter = Omit<Awaited<ReturnType<typeof createBackupExporter>>, 'coordinator'> & {coordinator: Pick<Awaited<ReturnType<typeof createBackupExporter>>['coordinator'],'prepare'|'export'>; discardPrepared?: () => Promise<void>; maxFiles?: number};
type Runtime = SettingsExporter;

export default function BackupExportSection({ palette, legacyExport, exporterFactory, bookCount, coverCount, attachmentCounts, disabled = false, onBusyChange, recoveryFactory }: {
  palette: WoodPalette; legacyExport?: () => Promise<void | LegacyExportReport>; exporterFactory?: () => Promise<Runtime>;
  recoveryFactory?:RecoveryFactory; bookCount?: number; coverCount?: number; attachmentCounts?: {ebooks: number; audio: number}; disabled?: boolean; onBusyChange?: (busy: boolean) => void; restoreAvailable?: boolean;
}) {
  const { locale } = useI18n(), text = backupExportMessages[locale], settings = settingsBackupMessages[locale], ui = backupPresentationMessages[locale];
  const [initializing, setInitializing] = useState(true), [retry, setRetry] = useState(0);
  const [runtime, setRuntime] = useState<Runtime>(), [options, setOptions] = useState(defaultDigitalBackupOptions), [plan, setPlan] = useState<PreparedExport>();
  const [recoveryBusy,setRecoveryBusy]=useState(false);
  const [busy, setBusy] = useState(false), [phase, setPhase] = useState<'preparing' | 'selecting' | 'exporting' | 'legacy'>('preparing');
  const [progress, setProgress] = useState<ExportProgress>(), [report, setReport] = useState<ExportReport>(), [error, setError] = useState<string>();
  const [legacy, setLegacy] = useState<LegacyExportReport>(), [metadata, setMetadata] = useState<{date: string; books: number; fileName?: string; ebooks: boolean; audio: boolean}>();
  const [pending, setPending] = useState<Runtime['unfinished']>([]), [blockedFile, setBlockedFile] = useState<string>();
  const controller = useRef<AbortController | undefined>(undefined), action = useRef<HTMLButtonElement>(null), inFlight = useRef(false);
  const focusAfterExport = useRef(false), selected = options.includeEbooks || options.includeAudiobooks;
  useEffect(() => { let alive = true; setInitializing(true); setRuntime(undefined);
    if (!exporterFactory) {setInitializing(false);return;}
    void exporterFactory().then(value => {if(alive){setRuntime(value);setPending(value.unfinished);setError(undefined);}})
      .catch(e => {if(alive)setError(e instanceof ExportFailure ? e.code : 'CAPABILITY_UNAVAILABLE');})
      .finally(() => {if(alive)setInitializing(false);});
    return () => {alive=false;controller.current?.abort();};
  }, [exporterFactory,retry]);
  useEffect(()=>()=>{controller.current?.abort();if(!inFlight.current)void runtime?.discardPrepared?.().catch(()=>undefined);},[runtime]);
  useEffect(() => {onBusyChange?.(busy||recoveryBusy||!!plan); return () => onBusyChange?.(false);}, [busy,recoveryBusy,plan,onBusyChange]);
  useEffect(() => { if (!busy && focusAfterExport.current) { focusAfterExport.current = false; action.current?.focus(); } }, [busy]);
  async function reset() {
    try {await runtime?.discardPrepared?.();setPlan(undefined);setProgress(undefined);setOptions(defaultDigitalBackupOptions());}
    catch(e){showError(e);}
  }
  async function discard() {
    if(inFlight.current||disabled)return;
    inFlight.current=true;setBusy(true);
    try {await reset();}finally{finish();}
  }
  function choose(value: Partial<DigitalBackupOptions>) { setOptions(prior => ({ ...prior, ...value })); setPlan(undefined); setReport(undefined); setError(undefined); setBlockedFile(undefined); setLegacy(undefined); setMetadata(undefined); }
  async function refreshPending() {if (!runtime) return []; const rows = await runtime.refreshUnfinished(); setPending(rows); return rows;}
  function showError(e: unknown) {setError(e instanceof ExportFailure ? e.code : 'IO_FAILED'); if(e instanceof ExportFailure) setBlockedFile(e.file?.filename);}
  function begin() {inFlight.current=true; setBusy(true); setPlan(undefined); setProgress(undefined); setError(undefined); setBlockedFile(undefined); setReport(undefined); setLegacy(undefined); setMetadata(undefined);}
  function finish() {inFlight.current=false; focusAfterExport.current=true; setBusy(false);}
  async function prepare() {
    if (inFlight.current || disabled || recoveryBusy) return;
    if (selected && (!runtime || !runtime.supported)) return;
    const stop = new AbortController(); controller.current = stop; begin(); setPhase(selected ? 'preparing' : 'legacy');
    try {
      if (!selected) {const result = legacyExport ? await legacyExport() : await exportLegacySettingsBackup(); if(result)setLegacy(result); return;}
      if ((await refreshPending()).length) throw new ExportFailure('RECOVERY_REQUIRED');
      const prepared=await runtime!.coordinator.prepare(options, stop.signal);
      if(exceedsExportCapacity(prepared,runtime!))throw new ExportFailure('LIMIT_EXCEEDED');
      setPlan(prepared);
    } catch(e) {showError(e);await runtime?.discardPrepared?.().catch(()=>setError('RECOVERY_REQUIRED'));} finally {finish();}
  }
  function save() {
    if (!runtime || !plan || inFlight.current || disabled || recoveryBusy) return;
    const prepared = plan, stop = new AbortController(); controller.current = stop;
    // Keep showSaveFilePicker in the click gesture. No database work before this call.
    let destination: ReturnType<Runtime['select']>;
    try {destination=runtime.select(prepared);} catch(e) {showError(e);setPlan(undefined);return;}
    inFlight.current=true; setBusy(true);setPhase('selecting');setError(undefined);
    void (async () => {
      try {
        const target = await destination; setPhase('exporting');
        const outcome = await runtime.coordinator.export(prepared,target,stop.signal,setProgress);
        setReport(outcome);setMetadata({date:new Date().toISOString(),books:prepared.plan.booksCount,fileName:target.fileName,ebooks:prepared.manifest.options.includeEbooks,audio:prepared.manifest.options.includeAudiobooks}); await reset();
      } catch(e) {if(e instanceof DOMException && e.name === 'AbortError') setError('CANCELLED'); else showError(e);await reset();}
      finally {await refreshPending().catch(() => setError('RECOVERY_REQUIRED'));finish();}
    })();
  }
  const errorMessage = (code?: string) => code === 'CANCELLED' ? text.cancelled : code === 'INSUFFICIENT_SPACE' ? text.space
    : code === 'MEDIA_UNAVAILABLE' || code === 'PERMISSION_REQUIRED' ? text.unavailable : code === 'CONFLICT' ? text.conflict
    : code === 'RECOVERY_REQUIRED' ? settings.pending : code === 'SESSION_EXPIRED' ? text.sessionExpired
    : code === 'INTEGRITY_MISMATCH' ? text.integrityFailed : code === 'LIMIT_EXCEEDED' ? ui.exportTooLarge : code === 'CAPABILITY_UNAVAILABLE' ? ui.digitalUnavailable : ui.failed;
  const buttonStyle = {backgroundColor:palette.goldPrimary,color:palette.textOnGold};
  const secondaryStyle = {borderColor:palette.woodBorder,color:palette.textOnPaper};
  const buttonClass = 'min-h-11 focus-visible:outline focus-visible:outline-2 rounded-xl px-3.5 py-3 font-sans font-semibold text-sm border disabled:opacity-60 cursor-pointer';
  return <section data-backup-export aria-busy={busy} className="flex flex-col gap-3 font-sans text-sm min-w-0" style={{color:palette.textOnPaper}}>
    <p>{ui.backupHint}</p>
    <p className="text-xs">{trackingMessages(locale).backupHint}</p>
    <p className="text-sm" style={{color:palette.textSecondaryOnPaper}}>{bookCount !== undefined && <span>{text.books}: {bookCount}</span>}
      {coverCount !== undefined && <span> · {ui.localCovers}: {coverCount}</span>}
      {attachmentCounts && <span> · {ui.knownFiles}: {attachmentCounts.ebooks + attachmentCounts.audio}</span>}</p>
    <fieldset disabled={busy || recoveryBusy || disabled || !!plan || !exporterFactory} className="flex flex-col gap-2"><legend className="font-semibold mb-2">{text.digitalFiles}</legend>
      <label className="flex items-center gap-3 min-h-11 cursor-pointer"><input data-testid="backup-ebooks" type="checkbox" checked={options.includeEbooks} onChange={e => choose({includeEbooks:e.target.checked})}/>{text.ebooks}{attachmentCounts && ` · ${attachmentCounts.ebooks}`}</label>
      <label className="flex items-center gap-3 min-h-11 cursor-pointer"><input data-testid="backup-audio" type="checkbox" checked={options.includeAudiobooks} onChange={e => choose({includeAudiobooks:e.target.checked})}/>{text.audio}{attachmentCounts && ` · ${attachmentCounts.audio}`}</label>
    </fieldset>
    <p className="text-xs" style={{color:palette.textSecondaryOnPaper}}>{selected ? ui.digitalHint : ui.legacyHint}</p>
    {!exporterFactory && <p className="text-xs">{ui.digitalUnavailable}</p>}
    {selected && runtime?.maxBytes && <p className="text-xs">{ui.limit}: {Math.floor(runtime.maxBytes / 1024**2)} MiB{runtime.maxFiles ? ` · ${runtime.maxFiles} ${ui.filesLimit}` : ''}</p>}
    {selected && initializing && <p role="status">{settings.loading}</p>}
    {selected && !initializing && (!runtime || !runtime.supported) && <><p role="status">{errorMessage(error ?? 'CAPABILITY_UNAVAILABLE')}</p>
      <button type="button" className={buttonClass} style={secondaryStyle} onClick={() => setRetry(n=>n+1)}>{settings.retry}</button></>}
    {(pending.length > 0 || error === 'RECOVERY_REQUIRED') && <aside data-testid="backup-pending" className="rounded-xl border p-3" style={secondaryStyle}>
      <p>{ui.pendingHint}</p>
      {recoveryFactory && RecoverySection ? <details><summary className="min-h-11 py-3 cursor-pointer font-semibold">{ui.pending}</summary>
        <Suspense fallback={<p role="status">{settings.loading}</p>}><RecoverySection factory={recoveryFactory} palette={palette} disabled={busy||disabled||!!plan} onBusyChange={setRecoveryBusy} onChanged={refreshPending} refreshKey={pending.map(row=>`${row.operationId}:${row.stage}`).join('|')}/></Suspense>
      </details> : <button type="button" disabled={busy || disabled} className={buttonClass} onClick={() => void refreshPending().catch(showError)}>{text.refreshPending}</button>}
    </aside>}
    {plan && <div className="rounded-xl border p-3 flex flex-col gap-2" style={secondaryStyle} data-backup-preview>
      <p>{text.books}: {plan.plan.booksCount} · {text.covers}: {plan.plan.coversCount}</p>
      <p>{text.ebooks}: {plan.manifest.media.filter(row => row.type === 'ebook' && row.state === 'included').length} · {text.audio}: {plan.manifest.media.filter(row => row.type === 'audiobook' && row.state === 'included').length}</p>
      <p>{text.inputBytes}: {plan.totalBytes.toLocaleString(locale)} · {text.omitted}: {plan.plan.omitted.length}</p>
      {plan.totalBytes >= 32*1024**2 && <p>{text.largeBackup}</p>}
      <details><summary className="min-h-11 py-3 cursor-pointer">{ui.details}</summary>
        <p>{text.files}: {plan.payloads.length+1} · {text.spaceEstimate}: {runtime?.availableBytes?.toLocaleString(locale) ?? text.unknown}</p>
        {runtime?.native && <p>{text.staging}</p>}
      </details>
    </div>}
    <div className="flex flex-wrap gap-2">
      {!plan && <button data-testid="backup-create" ref={action} type="button" className={buttonClass} style={buttonStyle} disabled={busy || recoveryBusy || disabled || selected && (!runtime?.supported || pending.length > 0)} onClick={() => void prepare()}>{text.create}</button>}
      {plan && <><button data-testid="backup-save" ref={action} type="button" className={buttonClass} style={buttonStyle} disabled={busy || recoveryBusy || disabled} onClick={save}>{text.destination}</button>
        <button data-testid="backup-discard" type="button" className={buttonClass} style={secondaryStyle} disabled={busy || disabled} onClick={()=>void discard()}>{text.discard}</button></>}
      {busy && phase !== 'legacy' && phase !== 'selecting' && progress?.cancellable !== false && <button data-testid="backup-cancel" type="button" className={buttonClass} style={secondaryStyle} onClick={() => controller.current?.abort()}>{text.cancel}</button>}
    </div>
    <div data-testid="backup-result" tabIndex={-1} role="status" aria-live="polite" aria-atomic="true" className="text-sm break-words">
      {busy && <><p>{phase === 'selecting' ? text.selecting : phase === 'legacy' ? ui.creating : progress?.stage === 'verifying' ? ui.verifying : progress?.stage === 'finalizing' ? ui.creating : progress ? ui.processing : ui.preparing}</p>
        {phase === 'selecting' && <p>{text.selectorHint}</p>}
        <progress aria-label={text.exporting} max={progress?.totalBytes || undefined} value={progress?.totalBytes ? Math.min(progress.bytesProcessed,progress.totalBytes) : undefined}/></>}
      {error && <p>{errorMessage(error)}</p>}{blockedFile && <p>{text.blocked}: {blockedFile}</p>}
      {legacy && <><h4 className="font-semibold">{ui.generated}</h4><p>{legacy.deliveryRequested ? text.deliveryUnknown : text.deliveryFailed}</p>
        <p>{text.resultDate}: {new Date(legacy.createdAt).toLocaleString(locale)}</p><p className="break-all">{text.fileName}: {legacy.fileName}</p>
        <p>{text.books}: {legacy.booksCount} · {text.covers}: {legacy.coversCount} · {text.outputBytes}: {legacy.sizeBytes.toLocaleString(locale)}</p><p>{ui.legacyHint}</p></>}
      {report && <><h4 className="font-semibold">{report.status === 'verified' ? ui.complete : ui.inconclusive}</h4>
        <p>{report.status === 'verified' ? text.verified : report.outputClosed ? text.writtenUnverified : errorMessage(report.error)}</p>
        {metadata && <><p>{text.resultDate}: {new Date(metadata.date).toLocaleString(locale)} · {text.books}: {metadata.books}</p>{metadata.fileName && <p className="break-all">{text.fileName}: {metadata.fileName}</p>}
          <p>{metadata.ebooks && text.ebooks}{metadata.ebooks && metadata.audio && ' · '}{metadata.audio && text.audio}</p></>}
        {report.partialMayRemain && <p>{text.partial}</p>}
        {report.receipt && <p>{text.outputBytes}: {report.receipt.outputBytes.toLocaleString(locale)}</p>}
        <p>{text.included}: {report.includedMedia} · {text.omitted}: {report.omitted.length}</p>
        <details><summary className="min-h-11 py-3 cursor-pointer">{ui.details}</summary>
          {report.receipt && <p className="break-all">SHA-256: {report.receipt.zipSha256}</p>}
          {!!report.blockedFiles.length && <ul>{report.blockedFiles.map(file => <li key={file.attachmentId}>{file.filename}</li>)}</ul>}
        </details>
      </>}
    </div>
  </section>;
}
