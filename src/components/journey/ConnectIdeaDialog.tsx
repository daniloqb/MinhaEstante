import { useEffect, useMemo, useRef, useState } from 'react';
import type { Book } from '../../types/book';
import type { PersonalEntry, PersonalEntryType, EntryRelationType } from '../../types/personalEntry';
import type { PersonalEntryService } from '../../services/journey/PersonalEntryService';
import type { WoodPalette } from '../../theme/woodTheme';
import { activeCatalogId } from '../../services/library/activeCatalog';
import { DatabaseService } from '../../services/database/databaseService';
import { entriesChanged } from '../../services/journey/context';
import { useI18n } from '../../i18n/I18nContext';
import { JourneyDialog } from './JourneyDialog';
import { ENTRY_TYPES } from './PersonalEntryForm';

export type ConnectionErrorKey = 'duplicateConnection' | 'inspirationCycle' | 'missingIdea' | 'connectionFailed';
export function connectionError(reason: unknown): ConnectionErrorKey {
  const message = reason instanceof Error ? reason.message : '';
  return message === 'DUPLICATE_LINK' ? 'duplicateConnection' : message === 'RELATION_CYCLE' ? 'inspirationCycle' : ['INVALID_REFERENCE', 'ENTRY_NOT_FOUND'].includes(message) ? 'missingIdea' : 'connectionFailed';
}
export function ConnectIdeaDialog({ entry, books, palette, service, catalogId, onClose }: {
  entry: PersonalEntry; books: Book[]; palette: WoodPalette; service: Partial<PersonalEntryService>; catalogId: string; onClose: () => void;
}) {
  const { t } = useI18n(), j = t.journey;
  const [query, setQuery] = useState(''), [type, setType] = useState<PersonalEntryType | ''>(''), [bookUuid, setBookUuid] = useState('');
  const [entries, setEntries] = useState<PersonalEntry[]>([]), [bookNames, setBookNames] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string | null>(null), [relation, setRelation] = useState<EntryRelationType>('inspired_by');
  const [limit, setLimit] = useState(20), [loading, setLoading] = useState(true), [failed, setFailed] = useState(false), [retry, setRetry] = useState(0);
  const [error, setError] = useState<ConnectionErrorKey | null>(null), [saving, setSaving] = useState(false);
  const busy = useRef(false), alive = useRef(true), permitted = useRef(false);
  useEffect(() => {
    alive.current = true; let release: (() => void) | undefined;
    try { release = DatabaseService.getInstance().beginLibraryInteraction(); permitted.current = true; }
    catch { setError('connectionFailed'); }
    return () => { alive.current = false; permitted.current = false; release?.(); };
  }, []);
  useEffect(() => {
    let current = true; setLoading(true); setFailed(false); setEntries([]); setBookNames({}); setLimit(20);
    const timer = setTimeout(() => {
      void service.list?.({ query, ...(type ? { type } : {}), ...(bookUuid ? { bookUuid } : {}) }).then(result => {
        if (current && alive.current && activeCatalogId() === catalogId) { setEntries(result.filter(item => item.uuid !== entry.uuid).map(item => ({ ...item, body:item.body.slice(0,260) }))); setLoading(false); }
      }).catch(() => { if (current && alive.current && activeCatalogId() === catalogId) { setFailed(true); setLoading(false); } });
    }, 180);
    return () => { current = false; clearTimeout(timer); };
  }, [service, catalogId, entry.uuid, query, type, bookUuid, retry]);
  const visible = useMemo(() => entries.slice(0, limit), [entries, limit]);
  useEffect(() => {
    let current = true;
    void Promise.all(visible.map(async item => {
      const links = await service.listBooks?.(item.uuid) ?? [];
      const link = links.find(link => link.isPrimary) ?? links[0];
      return [item.uuid, books.find(book => book.uuid === link?.bookUuid)?.titulo ?? ''] as const;
    })).then(result => { if (current && alive.current && activeCatalogId() === catalogId) setBookNames(Object.fromEntries(result)); }).catch(() => { if (current && alive.current) setFailed(true); });
    return () => { current = false; };
  }, [visible, service, books, catalogId]);
  const save = async () => {
    if (!permitted.current || busy.current || !selected || !service.connect || activeCatalogId() !== catalogId) return;
    busy.current = true; setSaving(true); setError(null);
    try { await service.connect(entry.uuid, selected, relation); if (alive.current && activeCatalogId() === catalogId) { entriesChanged(); onClose(); } }
    catch (reason) { if (alive.current && activeCatalogId() === catalogId) setError(connectionError(reason)); }
    finally { busy.current = false; if (alive.current) setSaving(false); }
  };
  const fieldStyle = { backgroundColor:palette.paperSurfaceElevated, borderColor:palette.paperBorder, color:palette.textOnPaper };
  const fieldClass = 'min-h-11 w-full border rounded-lg px-3 py-2 text-base';
  return <JourneyDialog palette={palette} title={j.connectIdea} onCancel={() => { if (!busy.current) onClose(); }}>
    <fieldset disabled={saving} className="flex flex-col gap-3 min-w-0">
      <input type="search" aria-label={j.search} placeholder={j.search} value={query} onChange={event => setQuery(event.target.value)} className={fieldClass} style={fieldStyle}/>
      <select aria-label={j.type} value={type} onChange={event => setType(event.target.value as PersonalEntryType | '')} className={fieldClass} style={fieldStyle}><option value="">{t.common.all}</option>{ENTRY_TYPES.map(type => <option key={type} value={type}>{j[type]}</option>)}</select>
      <select aria-label={j.bookFilter} value={bookUuid} onChange={event => setBookUuid(event.target.value)} className={fieldClass} style={fieldStyle}><option value="">{j.allBooks}</option>{books.filter(book => book.uuid).map(book => <option key={book.id} value={book.uuid}>{book.titulo}</option>)}</select>
      {loading && <p role="status">{t.common.loading}</p>}
      {failed && <p role="alert">{j.loadError}<button type="button" className="min-h-11 underline ml-2" onClick={() => setRetry(value => value + 1)}>{j.retry}</button></p>}
      {!loading && !failed && entries.length === 0 && <p className="text-sm">{j.noResults}</p>}
      <div className="max-h-64 overflow-y-auto flex flex-col gap-2">
        {visible.map(item => <button type="button" key={item.uuid} aria-pressed={selected === item.uuid} onClick={() => setSelected(item.uuid)} className="text-left rounded-lg p-3 border" style={{ borderColor:selected === item.uuid ? palette.goldPrimary : palette.paperBorder, backgroundColor:palette.paperSurfaceElevated }}>
          <span className="block text-xs font-semibold">{selected === item.uuid ? '✓ ' : ''}{j[item.type]}</span><span className="block text-sm whitespace-pre-wrap break-words line-clamp-3 my-1">{item.body}</span>{bookNames[item.uuid] && <span className="block text-xs">{bookNames[item.uuid]}</span>}
        </button>)}
        {entries.length > limit && <button type="button" className="min-h-11 underline" onClick={() => setLimit(value => value + 20)}>{j.loadMore}</button>}
      </div>
      <label className="flex flex-col gap-1 text-sm">{j.connectionType}<select value={relation} onChange={event => setRelation(event.target.value as EntryRelationType)} className={fieldClass} style={fieldStyle}><option value="inspired_by">{j.thisInspiredBy}</option><option value="related">{j.relatedTo}</option></select></label>
      <p className="text-sm">{relation === 'inspired_by' ? j.inspirationDirection : j.relatedDirection}</p>
      {selected && <p className="text-sm" role="status">{j.ideaSelected}</p>}
    </fieldset>
    {error && <p role="alert" className="my-3" style={{ color:palette.errorRustic }}>{j[error]}</p>}
    <div className="flex gap-3 mt-4"><button disabled={saving || !selected} className="min-h-11 px-4 rounded-lg font-semibold" style={{ backgroundColor:palette.goldPrimary, color:palette.textOnGold }} onClick={() => void save()}>{saving ? j.saving : j.confirmConnection}</button><button disabled={saving} className="min-h-11 px-4 border rounded-lg" onClick={onClose}>{t.common.cancel}</button></div>
  </JourneyDialog>;
}
