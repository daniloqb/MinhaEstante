import {useEffect, useState} from 'react';
import {backupExportMessages} from '../../services/storage/backupV2/i18n/messages';
import {defaultDigitalBackupOptions} from '../../services/storage/backupV2/contracts';
import {ExportFailure, type ExportProgress, type PreparedExport, type ExportReport} from '../../services/storage/backupV2/export/types';
import type {createSyntheticAndroidExporter} from '../../services/storage/backupV2/android/SyntheticExportRuntime';
import {BackupService} from '../../services/storage/backupService';
import {restoreLocales, restoreMessages, type RestoreLocale} from '../backupRestoreUi/messages';
import type {SemanticInventory} from '../backupCycle/semantic';
import type {DigitalBackupOptions} from '../../services/storage/backupV2/contracts';
import {createExportRecovery, type ExportRecoveryAction, type ExportRecoveryBridge, type ExportRecoveryOperation, type ExportRecoveryReview} from '../../services/storage/backupV2/android/ExportRecovery';
import {exportRecoveryMessages} from './exportRecoveryMessages';

type Runtime = Awaited<ReturnType<typeof createSyntheticAndroidExporter>> & {inventory: (options: DigitalBackupOptions) => SemanticInventory};
export function SyntheticExportPanel({choices, open, recoveryBridge}: {choices: () => Promise<string[]>; open: (id: string) => Promise<Runtime>; recoveryBridge: ExportRecoveryBridge}) {
  const [ids, setIds] = useState<string[]>([]), [selected, setSelected] = useState('');
  const [options, setOptions] = useState(defaultDigitalBackupOptions), [busy, setBusy] = useState(false);
  const [runtime, setRuntime] = useState<Runtime>(), [plan, setPlan] = useState<PreparedExport>();
  const [report, setReport] = useState<ExportReport>(), [error, setError] = useState<string>(), [progress, setProgress] = useState<ExportProgress>();
  const [locale, setLocale] = useState<RestoreLocale>('pt-BR'), [stop, setStop] = useState<AbortController>();
  const [pending, setPending] = useState(0);
  const [review, setReview] = useState<ExportRecoveryReview>(), [recoveryBusy, setRecoveryBusy] = useState(false);
  const [reviewed, setReviewed] = useState<string>(), [confirmation, setConfirmation] = useState<{row: ExportRecoveryOperation; action: ExportRecoveryAction}>();
  useEffect(() => {
    let live = true;
    void choices().then(values => {
      if (!live) return;
      setIds(values);
      const prior = localStorage.getItem('synthetic-export-target') ?? localStorage.getItem('restore-android-target');
      setSelected(values.includes(prior ?? '') ? prior! : values[0] ?? '');
    }).catch(() => {if(live) setError('CAPABILITY_UNAVAILABLE');});
    return () => {live = false;};
  }, [choices]);
  useEffect(() => {
    let live = true;
    setReview(undefined); setReviewed(undefined); setConfirmation(undefined);
    if (selected) {
      localStorage.setItem('synthetic-export-target',selected);
      void createExportRecovery(selected,recoveryBridge).review().then(r => {if(live) setReview(r);})
        .catch(() => {if(live) setError('RECOVERY_REQUIRED');});
    }
    return () => {live = false;};
  }, [selected,recoveryBridge]);
  useEffect(() => {
    const language = () => {const lang = document.documentElement.lang as RestoreLocale; setLocale(restoreLocales.includes(lang) ? lang : 'pt-BR');};
    language(); const observer = new MutationObserver(language); observer.observe(document.documentElement, {attributes: true, attributeFilter: ['lang']});
    return () => observer.disconnect();
  }, []);
  const text = backupExportMessages[locale], m = restoreMessages[locale], recoveryText = exportRecoveryMessages[locale];
  const locked = busy || recoveryBusy;
  const allowed = review?.targetId === selected && review.newExportAllowed;
  async function refreshRecovery() {
    const r = await createExportRecovery(selected,recoveryBridge).review(); setReview(r); return r;
  }
  async function reviewOperation(id?: string) {
    if (locked || runtime) return;
    setRecoveryBusy(true); setError(undefined); setConfirmation(undefined);
    try {await refreshRecovery(); setReviewed(id);} catch {setReview(undefined);setError('RECOVERY_REQUIRED');}
    finally {setRecoveryBusy(false);}
  }
  async function recover(row: ExportRecoveryOperation, action: ExportRecoveryAction, confirmed = false) {
    if (locked || runtime) return;
    if (!['inspect','verify'].includes(action) && !confirmed) {setConfirmation({row,action});return;}
    setRecoveryBusy(true);setError(undefined);setConfirmation(undefined);
    try {setReview(await createExportRecovery(selected,recoveryBridge).act(row,action,confirmed));setReviewed(row.operationId);}
    catch {setError('RECOVERY_REQUIRED'); await refreshRecovery().catch(() => setReview(undefined));}
    finally {setRecoveryBusy(false);}
  }
  async function prepare() {
    if (locked || !selected || !allowed) return;
    setBusy(true); setError(undefined); setReport(undefined); setProgress(undefined);
    let opened: Runtime | undefined;
    try {
      opened = await open(selected);
      if (!options.includeEbooks && !options.includeAudiobooks) {
        const legacy = await opened.legacy(); await BackupService.deliverBackupFile(legacy); await opened.close();
        setError('LEGACY'); return;
      }
      setPending((await opened.unfinished()).length);
      const controller = new AbortController(); setStop(controller);
      setPlan(await opened.coordinator.prepare(options, controller.signal)); setRuntime(opened);
    } catch(e) {await opened?.close().catch(() => undefined); setError(e instanceof ExportFailure ? e.code : 'IO_FAILED');}
    finally {setBusy(false);}
  }
  async function save() {
    if (!runtime || !plan || busy) return;
    setBusy(true); setError(undefined);
    const controller = new AbortController(); setStop(controller);
    try {
      const destination = await runtime.select(plan);
      const outcome = await runtime.coordinator.export(plan, destination, controller.signal, setProgress);
      setReport(outcome);
      // No token, native path, URI or provider reference in diagnostic evidence.
      Object.assign(window, {syntheticExportEvidence: {report: outcome, manifest: plan.manifest, expected: runtime.inventory(plan.manifest.options),
        sourceTargetId: runtime.proof.targetId, revision: runtime.proof.revision}});
    } catch(e) {setError(e instanceof ExportFailure ? e.code : 'IO_FAILED');}
    finally {await runtime.close().catch(() => undefined); setRuntime(undefined); setPlan(undefined); await refreshRecovery().catch(() => setReview(undefined)); setBusy(false);}
  }
  async function discard() {
    try {await runtime?.close(); setRuntime(undefined); setPlan(undefined); await refreshRecovery();}
    catch {setError('CONFLICT');}
  }
  const errorText = error === 'LEGACY' ? text.standard : error === 'CANCELLED' ? text.cancelled : error === 'CONFLICT' ? text.conflict
    : error === 'RECOVERY_REQUIRED' ? text.recovery : error === 'CAPABILITY_UNAVAILABLE' ? text.unsupported : text.failed;
  return <section className="restore-shell"><section className="card" aria-busy={busy} data-testid="synthetic-export">
    <h2>{text.title} · DEV · restoretest</h2><p>{m.isolated}</p>
    <button data-testid="export-list" disabled={locked || !!runtime} onClick={() => void choices().then(values => {setIds(values); if(!values.includes(selected)) setSelected(values[0] ?? '');}).catch(() => setError('CAPABILITY_UNAVAILABLE'))}>{m.source}</button>
    <label>{m.source}<select data-testid="export-source" value={selected} disabled={locked || !!runtime} onChange={e => setSelected(e.target.value)}><option value="">—</option>{ids.map(id => <option key={id} value={id}>{id.slice(0,8)}…{id.slice(-4)}</option>)}</select></label>
    {selected && <p><code>{selected}</code></p>}
    <label><input data-testid="export-ebooks" type="checkbox" checked={options.includeEbooks} disabled={busy || !!plan} onChange={e => setOptions({...options, includeEbooks: e.target.checked})}/>{text.ebooks}</label>
    <label><input data-testid="export-audio" type="checkbox" checked={options.includeAudiobooks} disabled={busy || !!plan} onChange={e => setOptions({...options, includeAudiobooks: e.target.checked})}/>{text.audio}</label>
    <p>{options.includeEbooks || options.includeAudiobooks ? text.v2 : text.standard}</p>
    <section data-testid="export-recovery" aria-busy={recoveryBusy}>
      <h3>{recoveryText.title}</h3>
      <button data-testid="export-recovery-refresh" disabled={locked || !!runtime || !selected} onClick={() => void reviewOperation()}>{m.refresh}</button>
      <div role="status" aria-live="polite">
        {!review && selected && <p>{m.unavailable}</p>}
        {review?.targetId === selected && <>
          <p>{recoveryText.reasons[review.reason] ?? recoveryText.reasons.NEEDS_REVIEW}</p>
          {!review.operations.length && <p>{recoveryText.empty}</p>}
          {review.operations.map(row => <article key={row.operationId} data-operation-id={row.operationId}>
            <h4><code>{row.operationId.slice(0,15)}…{row.operationId.slice(-6)}</code> · {row.stage}</h4>
            <p>{m.generated}: {row.createdAt ? new Date(row.createdAt).toLocaleString(locale) : text.unknown}</p>
            <p>{row.destination === 'selected' ? recoveryText.selected : recoveryText.unknown} · {m.integrityReport}: {row.integrity === 'verified' ? m.verified : row.integrity === 'recorded' ? m.receipt : m.notVerified}</p>
            <p>{recoveryText.reasons[row.reason] ?? recoveryText.reasons.NEEDS_REVIEW}</p>
            {!!row.auditCount && <p>{recoveryText.audit}: {row.auditCount} · {new Date(row.decidedAt).toLocaleString(locale)}</p>}
            <button data-testid="export-operation-review" disabled={locked || !!runtime} onClick={() => void reviewOperation(row.operationId)}>{recoveryText.review}</button>
            {reviewed === row.operationId && row.actions.map(action => <button key={action} data-testid={`export-recovery-${action}`} disabled={locked || !!runtime}
              onClick={() => void recover(row,action)}>{recoveryText[action]}</button>)}
          </article>)}
        </>}
      </div>
      {confirmation && <div role="alertdialog" aria-modal="true" aria-label={recoveryText.confirm}>
        <p>{confirmation.action === 'retire' ? recoveryText.retireNotice : confirmation.action === 'close' ? recoveryText.notice : recoveryText.reconcileNotice}</p>
        <button data-testid="export-recovery-confirm" disabled={locked} onClick={() => void recover(confirmation.row,confirmation.action,true)}>{recoveryText.confirm}</button>
        <button disabled={locked} onClick={() => setConfirmation(undefined)}>{text.cancel}</button>
      </div>}
    </section>
    <button data-testid="export-prepare" disabled={locked || !!plan || !selected || !allowed} onClick={() => void prepare()}>{review?.operations.some(row => row.auditCount) ? recoveryText.start : text.prepare}</button>
    {runtime && <><p>{text.books}: {runtime.proof.books} · {m.attachments}: {runtime.proof.attachments} · {m.version}: <code>{runtime.proof.revision.slice(0,12)}</code></p>
      <p>{text.ebooks}: {runtime.proof.categories.ebooks} · {text.audio}: {runtime.proof.categories.audiobooks}</p>
      <p>{m.linked}: {runtime.proof.journals.restore} / {runtime.proof.journals.media} · {text.title}: {runtime.proof.journals.exports.join(', ') || '—'}</p></>}
    {!!pending && <p>{text.recovery} ({pending})</p>}
    {plan && <><p>{text.files}: {plan.payloads.length+1} · {text.inputBytes}: {plan.totalBytes} · {text.omitted}: {plan.plan.omitted.length}</p><p>{text.staging}</p>
      <button data-testid="export-save" disabled={busy} onClick={() => void save()}>{text.destination}</button>
      <button disabled={busy} onClick={() => void discard()}>{text.cancel}</button></>}
    {busy && <button data-testid="export-cancel" onClick={() => stop?.abort()}>{text.cancel}</button>}
    <div role="status" aria-live="polite" aria-atomic="true" data-testid="export-status">
      {busy && <><p>{progress?.stage === 'verifying' ? text.verifying : progress ? text.exporting : text.preparing}</p>
        <progress max={progress?.totalBytes ?? undefined} value={progress?.totalBytes ? progress.bytesProcessed : undefined}/>
        {progress && <p>{text.files}: {progress.filesProcessed}/{progress.totalFiles ?? '—'} · {text.inputBytes}: {progress.bytesProcessed} · {text.outputBytes}: {progress.outputBytes}</p>}</>}
      {error && <p>{errorText}</p>}
      {report && <><p>{report.status === 'verified' ? text.verified : report.status === 'cancelled' ? text.cancelled : text.failed}</p>
        {report.receipt && <p>SHA-256: <code>{report.receipt.zipSha256}</code> · {text.outputBytes}: {report.receipt.outputBytes}</p>}
        {report.partialMayRemain && <p>{text.partial}</p>}
        {report.status !== 'verified' && report.outputClosed && <p>{text.writtenUnverified}</p>}</>}
    </div>
  </section></section>;
}
