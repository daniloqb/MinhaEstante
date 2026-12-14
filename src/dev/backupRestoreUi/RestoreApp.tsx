import {useEffect, useMemo, useRef, useState, useSyncExternalStore} from 'react';
import {getBookFormats, type Book} from '../../types/book';
import {BackupV2RestoreFlowController, safeRestoreError} from './BackupV2RestoreFlowController';
import {retainedFiles, type RestoreUiAdapter, type RestoreUiPhase} from './model';
import {message, restoreLocales, restoreMessages, type RestoreLocale, type RestoreMessages} from './messages';
import {backupExportMessages} from '../../services/storage/backupV2/i18n/messages';
import './restore.css';
export type {RestoreUiAdapter} from './model';

const short = (s: string) => s.length > 24 ? `${s.slice(0, 12)}…${s.slice(-8)}` : s;
function Cover({blob, label, onUnavailable}: {blob?: Blob; label: string; onUnavailable?: () => void}) {
  const [url, setUrl] = useState<string>(), [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false); if (!blob) {setUrl(undefined); return;}
    const next = URL.createObjectURL(blob); setUrl(next); return () => URL.revokeObjectURL(next);
  }, [blob]);
  return <div className="cover">{url && !failed ? <img src={url} alt={label} onError={() => {setFailed(true); onUnavailable?.();}}/> : <span>{label}</span>}</div>;
}
const terms: Record<string, string> = {
  fisico: 'physical', ebook: 'ebook', audiolivro: 'audiobook', audiobook: 'audiobook', lendo: 'reading', lido: 'read',
  quero_ler: 'wantRead', abandonado: 'abandoned', nenhum: 'none', active: 'active', completed: 'completed', abandoned: 'abandoned',
  manual: 'manual', automatic: 'automatic', reader_device: 'automatic', pages: 'pages', percentage: 'percent', percent: 'percent', seconds: 'seconds',
  verified: 'verified', divergent: 'divergent', unavailable: 'unavailable', pending: 'reconciliationPending',
  'not-verified': 'notVerified', failed: 'phase_failed', cancelled: 'phase_cancelled', incompatible: 'error_unsupported',
  unknown: 'unknown', sufficient: 'sufficient', insufficient: 'insufficient', 'included-verified': 'included',
  'included-unverified': 'notVerified', 'omitted-by-choice': 'omittedChoice', 'omitted-unavailable': 'omittedUnavailable',
};
function BookMetadata({book, m}: {book: Book; m: RestoreMessages}) {
  return <><h3>{book.titulo}</h3><p>{book.autores?.join(', ')}</p>
    <p>{m.formats}: {getBookFormats(book).map(x => message(m, terms[x] ?? 'unknown')).join(' · ')}</p>
    <p>{book.tenho_fisico ? m.owned : m.notOwned} · {m.status}: {message(m, terms[book.status_leitura ?? 'nenhum'] ?? 'none')}</p></>;
}
const stageKeys: Record<string, string> = {'durable-intent': 'stage_intent', staging: 'stage_staging', 'file-verification': 'stage_verify',
  'files-verified': 'stage_files', 'domain-commit': 'stage_commit', 'receipt-confirmed': 'stage_receipt', reconciling: 'stage_reconcile',
  inspecting: 'phase_inspecting', verifying: 'phase_verifying', verified: 'phase_verified', authorizing: 'phase_authorizing'};
const operationKeys: Record<string, string> = {INTENT_DURABLE: 'stage_intent', STAGING: 'stage_staging', FILES_VERIFIED: 'stage_files',
  DOMAIN_COMMITTING: 'stage_commit', DOMAIN_COMMITTED: 'stage_receipt', RECONCILED: 'phase_complete', CANCELLED: 'phase_cancelled',
  FAILED: 'phase_failed', INTERRUPTED: 'phase_interrupted', NEEDS_REVIEW: 'review'};
const stageIndex = (phase: RestoreUiPhase) => ['empty', 'selecting', 'selected', 'inspecting'].includes(phase) ? 0
  : ['preliminary', 'verifying'].includes(phase) ? 1 : ['verified', 'blocked', 'stale'].includes(phase) ? 2
  : phase === 'authorizing' ? 3 : phase === 'executing' ? 4 : phase === 'complete' ? 6 : 5;

export function RestoreApp({adapter,embedded=false,appLocale,overrides,onBusyChange,onLibrary}: {adapter: RestoreUiAdapter;embedded?:boolean;appLocale?:RestoreLocale;overrides?:Partial<RestoreMessages>;onBusyChange?:(busy:boolean)=>void;onLibrary?:(library:import('./model').RestoreUiLibrary|undefined)=>void}) {
  const controller = useMemo(() => new BackupV2RestoreFlowController(adapter), [adapter]);
  const s = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const [locale, setLocale] = useState<RestoreLocale>(() => {
    const saved = localStorage.getItem('restore-ui-language'); return restoreLocales.includes(saved as RestoreLocale) ? saved as RestoreLocale : 'pt-BR';
  });
  const selectedLocale=appLocale??locale;
  const m = {...restoreMessages[selectedLocale],...overrides}, status = useRef<HTMLDivElement>(null), wasBusy = useRef(false), [now, setNow] = useState(Date.now());
  useEffect(() => {void controller.refresh();}, [controller]);
  useEffect(()=>{onLibrary?.(s.library);},[s.library,onLibrary]);
  useEffect(() => {if(!embedded){document.documentElement.lang = locale; localStorage.setItem('restore-ui-language', locale);}}, [locale,embedded]);
  useEffect(()=>{onBusyChange?.(s.busy);return()=>onBusyChange?.(false);},[s.busy,onBusyChange]);
  useEffect(()=>()=>{controller.cancel();},[controller]);
  useEffect(() => {if (wasBusy.current && !s.busy) status.current?.focus(); wasBusy.current = s.busy;}, [s.busy]);
  useEffect(() => {if (!s.busy) return; const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer);}, [s.busy]);
  const fmt = (n: number) => new Intl.NumberFormat(selectedLocale, {style: 'unit', unit: 'byte', notation: 'compact'}).format(n);
  const term = (code: string) => message(m, terms[code] ?? 'unknown');
  const inspection = s.analysis?.inspection ?? s.preliminary, plan = s.analysis?.plan, counts = plan?.counts;
  const catalog = s.library?.catalog, occupied = catalog && Object.values(catalog).some(x => Array.isArray(x) && x.length > 0);
  const mainStatus = s.busy && s.phase==='selecting' ? m.select : s.error ? message(m, `error_${s.error}`) : s.phase === 'complete'
    ? s.library?.integrity === 'verified' ? m.complete : m.reconciledPending : message(m, `phase_${s.phase}`);
  const headings = [m.select, m.verify, m.plan, m.authorize, m.progress, m.recover, m.library];
  const Root=embedded?'section':'main';
  return <Root className={`restore-shell${embedded ? ' embedded' : ''}`}>
    <header><div><span className="dev-pill">DEV · {adapter.platform.toUpperCase()}</span><h1>{m.title}</h1><p>{m.isolated}</p></div>
      {!embedded && <label className="language"><span>{m.language}</span><select data-testid="language" value={locale} onChange={e => setLocale(e.target.value as RestoreLocale)}>{restoreLocales.map(x => <option key={x}>{x}</option>)}</select></label>}</header>
    <nav aria-label={m.progress}><ol>{headings.map((label, i) => <li key={label} aria-current={i === stageIndex(s.phase) ? 'step' : undefined}>{i + 1}. {label}</li>)}</ol></nav>
    <div ref={status} tabIndex={-1} role="status" aria-live="polite" aria-atomic="true" data-phase={s.phase} className={`status ${s.error || ['review', 'failed', 'blocked', 'stale'].includes(s.phase) ? 'danger' : ''}`}>{mainStatus}</div>
    <section className="card"><h2>{m.source}</h2><div className="actions">
      {adapter.connect && !s.library && <button data-testid="configure" disabled={s.busy} onClick={() => void controller.connect()}>{m.configure}</button>}
      <button data-testid="select" disabled={s.busy || (adapter.platform === 'android' && !s.library && !adapter.autoInspect)} onClick={() => void controller.select()}>{m.select}</button>
      <button data-testid="inspect" disabled={s.busy || !s.source} onClick={() => void controller.inspect()}>{m.inspect}</button>
      <button data-testid="verify" disabled={s.busy || s.preliminary?.format !== 'v2' || s.preliminary.validation !== 'not-verified' || !s.library} onClick={() => void controller.verify()}>{m.verify}</button>
    </div><p>{s.source || m.empty}</p>
      {inspection?.format === 'legacy' && <p className="warning">{m.legacy}</p>}
      {inspection?.validation === 'not-verified' && <p className="warning">{m.preliminaryNotice}</p>}
      {!!inspection?.issues.length && <ul className="warning">{inspection.issues.map((issue, i) => <li key={i}>{issueMessage(m, issue.code)}</li>)}</ul>}
      {inspection?.manifest && <dl><dt>{m.version}</dt><dd>2</dd><dt>{m.backupId}</dt><dd>{short(inspection.manifest.backupId)}</dd>
        <dt>{m.generated}</dt><dd>{new Date(inspection.manifest.createdAt).toLocaleString(selectedLocale)}</dd>
        <dt>{m.size}</dt><dd>{fmt(inspection.source?.sizeBytes ?? 0)}</dd><dt>{m.books}</dt><dd>{inspection.books.length}</dd>
        {(['ebooks', 'audiobooks'] as const).map(category => <Row key={category} label={category === 'ebooks' ? m.ebook : m.audiobook}
          value={!inspection.manifest!.options[category === 'ebooks' ? 'includeEbooks' : 'includeAudiobooks'] ? m.categoryOff
            : !inspection.manifest!.media.some(x => x.type === (category === 'ebooks' ? 'ebook' : 'audiobook')) ? m.categoryEmpty : m.included}/>)}</dl>}
    </section>
    {plan && <><section className="grid summary" aria-label={m.plan}>
      {([['books', m.books], ['covers', m.covers], ['attachments', m.attachments], ['positions', m.positions], ['sessions', m.sessions], ['progress', m.records]] as const).map(([key, label]) => <article key={key}><strong>{label}</strong><span>{counts?.[key] ?? 0}</span></article>)}
    </section><section className="card"><h2>{m.plan}</h2><p>{occupied ? m.occupiedDestination : m.emptyDestination}</p>
      <dl><Row label={m.size} value={fmt(plan.totalUncompressedBytes)}/><Row label={m.staging} value={fmt(plan.space.stagingBytes)}/><Row label={m.copy} value={fmt(plan.space.futureCopyBytes)}/>
        <Row label={m.capacity} value={term(plan.space.destinationBudgetState)}/></dl>
      {plan.space.destinationBudgetState === 'unknown' && <p className="warning">{m.unknownSpace}</p>}
      {!!plan.blockers.length && <ul className="warning">{plan.blockers.map((b, i) => <li key={i}>{b.code === 'UNKNOWN_SPACE' ? m.unknownSpace : issueMessage(m, b.code)}</li>)}</ul>}
      <h3>{m.conflicts}</h3>{plan.conflicts.length ? <ul>{plan.conflicts.map((c, i) => <li key={i}>{m.review} · {short(c.bookUuid)} <code>{c.kind}</code></li>)}</ul> : <p>{m.noConflicts}</p>}
    </section><section className="card authorize"><h2>{m.authorize}</h2>
      <label><input data-testid="consent" type="checkbox" disabled={s.busy} checked={s.consent} onChange={e => controller.setConsent(e.target.checked)}/>{m.explicit}</label>
      {adapter.platform === 'android' && plan.space.destinationBudgetState === 'unknown' && <label className="warning"><input data-testid="unknown-space-consent" type="checkbox" disabled={s.busy} checked={s.unknownSpaceConsent} onChange={e => controller.setUnknownSpaceConsent(e.target.checked)}/>{m.boundedConsent}</label>}
      <button data-testid="execute" className="execute" disabled={!controller.canExecute} onClick={() => void controller.execute()}>{m.authorize}</button>
    </section></>}
    {!!inspection?.books.length && <section className="card"><h2>{m.books}</h2><div className="books">{inspection.books.map(book => <article key={book.uuid ?? book.id}>
      {book.uuid && s.analysis?.covers?.[book.uuid] && <Cover blob={s.analysis.covers[book.uuid]} label={`${m.covers}: ${book.titulo}`}/>}
      <BookMetadata book={book} m={m}/><p>{m.covers}: {book.capaLocalPath ? m.yes : m.no}</p>
      {plan?.media.filter(x => x.bookUuid === book.uuid).map(x => <p key={x.attachmentId}>{x.format.toUpperCase()} · {term(x.state)}</p>)}</article>)}</div></section>}
    {s.busy && s.progress && <section className="card" aria-label={m.progress}><h2>{m.progress}</h2>
      {s.phase==='selecting'?<p>{backupExportMessages[selectedLocale].selectorHint}</p>:<>
      <progress aria-label={m.progress} value={s.progress.filesTotal ? s.progress.filesDone : undefined} max={s.progress.filesTotal || undefined}/>
      <p aria-live="polite">{message(m, stageKeys[s.progress.stage] ?? 'stage_working')} · {m.files}: {s.progress.filesDone}/{s.progress.filesTotal || '—'} · {m.bytes}: {fmt(s.progress.bytesDone)} / {s.progress.bytesTotal ? fmt(s.progress.bytesTotal) : '—'}</p>
      <p>{m.elapsed}: {Math.max(0, Math.floor((now - s.progress.startedAt) / 1000))} s</p>
      {s.progress.cancelable ? <button data-testid="cancel" onClick={controller.cancel}>{m.cancel}</button> : <p>{m.cancelLate}</p>}</> }
    </section>}
    <section className="card"><div className="section-title"><h2>{m.operations}</h2><button data-testid="refresh" disabled={s.busy} onClick={() => void controller.refresh()}>{m.refresh}</button></div>
      {!s.operations.length && <p>{m.noOperations}</p>}{s.operations.map(op => {const r = retainedFiles(op); return <article className="operation" key={op.operationId}>
        <div><strong>{short(op.operationId)}</strong><p className="state">{message(m, operationKeys[op.state])}</p>
          <p>{m.pending}: {r.count}/{r.planned} · {fmt(r.bytes)}</p><p>{m.checks}: {r.verified ? m.verified : m.notVerified} · {m.linked}: {r.linked ? m.yes : m.no}</p>
          <p>{m.retainedNotice}</p>{op.error && <p>{issueMessage(m, op.error)}</p>}</div>
        <button data-testid="recover" disabled={s.busy} onClick={() => void controller.recover(op.operationId)}>{m.recover}</button>
      </article>;})}<p>{m.recoveryNotice}</p>
    </section>
    {s.library && <section className="card" data-testid="library"><h2>{m.library}</h2><p>{occupied ? m.occupiedDestination : m.emptyDestination}</p>
      <h3>{m.integrityReport}</h3><p data-testid="integrity">{term(s.library.integrity)}</p><dl>{Object.entries(s.library.checks).map(([key, value]) => <Row key={key} label={message(m, key === 'files' ? 'attachments' : key)} value={term(value)}/>)}</dl>
      {s.library.identities && !embedded && <details><summary>{m.identities}</summary>{Object.entries(s.library.identities).map(([kind, identities]) => <div className="history-table" key={kind}><table><caption>{message(m, kind === 'progress' ? 'records' : kind)}</caption><thead><tr><th>{m.sourceId}</th><th>{m.localId}</th></tr></thead><tbody>{Object.entries(identities).map(([sourceId, localId]) => <tr key={sourceId}><td>{sourceId}</td><td>{String(localId)}</td></tr>)}</tbody></table></div>)}</details>}
      <div className="books">{s.library.catalog.books.map(book => <article key={book.uuid}><Cover blob={book.uuid ? s.library!.covers[book.uuid] : undefined} label={`${m.covers}: ${book.titulo}`} onUnavailable={controller.coverUnavailable}/>
        <BookMetadata book={book} m={m}/>{!embedded&&<small>{book.uuid}</small>}
        {s.library!.catalog.attachments.filter(a => a.bookId === book.id).map(a => <p key={a.id}>{term(a.type)} · {a.format.toUpperCase()} · {fmt(a.sizeBytes)} · SHA-256: {a.checksum?.slice(0, 12) ?? '—'} · {term(s.library!.availability[a.id] ?? 'pending')}</p>)}
      </article>)}</div><p>{m.mediaNotice}</p><h3>{m.history}</h3><p>{m.historyNotice}</p>
      <div className="history-table"><table><caption>{m.positions}</caption><thead><tr><th>{m.books}</th><th>{m.attachments}</th><th>{m.positions}</th></tr></thead><tbody>{s.library.catalog.positions.map(p => {const a = s.library!.catalog.attachments.find(a => a.id === p.attachmentId); return <tr key={p.id}><td>{s.library!.catalog.books.find(b => b.id === a?.bookId)?.titulo}</td><td>{a?.format.toUpperCase()}</td><td><code>{p.locationType}</code>: {p.location}</td></tr>;})}</tbody></table></div>
      <div className="history-table"><table><caption>{m.sessions}</caption><thead><tr><th>{m.books}</th><th>{m.status}</th><th>{m.records}</th></tr></thead><tbody>{s.library.catalog.sessions.map(session => <tr key={session.id}><td>{s.library!.catalog.books.find(b => b.id === session.bookId)?.titulo}</td><td>{term(session.status)}<p>{m.startedAt}: {new Date(session.startedAt).toLocaleString(selectedLocale)}</p><p>{m.updatedAt}: {new Date(session.updatedAt).toLocaleString(selectedLocale)}</p></td><td>{s.library!.catalog.progress.filter(p => p.sessionId === session.id).map(p => <p key={p.id}>{term(p.unit)}: {p.currentValue} / {p.totalValue ?? '—'} · {term(p.source)}</p>)}</td></tr>)}</tbody></table></div>
    </section>}
  </Root>;
}
function Row({label, value}: {label: string; value: string | number}) {return <><dt>{label}</dt><dd>{value}</dd></>;}
function issueMessage(m: RestoreMessages, code: string) {
  const error = safeRestoreError({code}); return error === 'cancelled' ? m.phase_cancelled : message(m, `error_${error}`);
}
