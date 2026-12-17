import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpenText, Heart, Plus, Quote } from 'lucide-react';
import type { Book, EstanteStats } from '../types/book';
import type { EntryBookLink, EntryFilter, PersonalEntry, PersonalEntryType } from '../types/personalEntry';
import type { WoodPalette } from '../theme/woodTheme';
import { PersonalEntryService } from '../services/journey/PersonalEntryService';
import { activeCatalogId } from '../services/library/activeCatalog';
import { useI18n } from '../i18n/I18nContext';
import { WoodTopAppBar } from '../components/WoodTopAppBar';
import { PaperCard } from '../components/PaperCard';
import { LibraryManagementConfirm } from '../components/LibraryManagementConfirm';
import { JourneyDialog } from '../components/journey/JourneyDialog';
import { ENTRY_TYPES, PersonalEntryForm } from '../components/journey/PersonalEntryForm';
import { StatsScreen } from './StatsScreen';

type Area = 'diary' | 'quotes' | 'reflections' | 'trajectory';
type Preview = PersonalEntry & { truncated: boolean };
type EntryView = { entry: PersonalEntry; links: EntryBookLink[] };
type JourneyService = Pick<PersonalEntryService, 'list' | 'get' | 'listBooks' | 'saveWithBooks' | 'delete'>;
interface Props {
  palette: WoodPalette; books: Book[]; stats: EstanteStats; catalogId: string;
  onOpenBook: (book: Book) => void; service?: JourneyService;
}
const PAGE_SIZE = 20;
const PREVIEW_LENGTH = 420;

/** A changed startup catalog remounts the entire view, including any previous draft. */
export function JourneyScreen(props: Props) {
  return <JourneyContent key={props.catalogId} {...props} />;
}
function JourneyContent({ palette, books, stats, catalogId, onOpenBook, service: providedService }: Props) {
  const { t, locale } = useI18n(), j = t.journey;
  const service = useMemo(() => providedService ?? new PersonalEntryService(), [providedService]);
  const [area, setArea] = useState<Area>('diary');
  const [query, setQuery] = useState('');
  const [type, setType] = useState<PersonalEntryType | ''>('');
  const [favorites, setFavorites] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const [oldest, setOldest] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [revision, setRevision] = useState(0);
  const [entries, setEntries] = useState<Preview[]>([]);
  const [links, setLinks] = useState<Record<string, EntryBookLink[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<'loadError' | 'deleteError' | null>(null);
  const [notice, setNotice] = useState<'saved' | 'deleted' | null>(null);
  const [detail, setDetail] = useState<EntryView | null>(null);
  const [editor, setEditor] = useState<{ entry: PersonalEntry | null; links: EntryBookLink[]; defaultType: PersonalEntryType } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [opening, setOpening] = useState(false);
  const operation = useRef(0);
  const alive = useRef(true);
  const busyDelete = useRef(false);
  const busyOpen = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; operation.current++; };
  }, []);
  const currentScope = () => alive.current && activeCatalogId() === catalogId;
  const filter = useMemo<EntryFilter>(() => ({
    ...(area === 'quotes' ? { type: 'quote' as const } : area === 'reflections' ? { type: 'reflection' as const } : type ? { type } : {}),
    query, ...(favorites ? { isFavorite: true } : {}), ...(area === 'reflections' && openOnly ? { openQuestion: true } : {}),
  }), [area, type, query, favorites, openOnly]);

  useEffect(() => {
    if (area === 'trajectory') return;
    let current = true;
    setLoading(true); setError(null); setEntries([]); setLinks({}); setLimit(PAGE_SIZE);
    // Only bounded previews enter React state; full text is fetched on opening a record.
    // list() keeps the existing domain query/filter behavior and persistence adapters.
    const timer = setTimeout(() => {
      void service.list(filter).then(result => {
        if (!current || !alive.current || activeCatalogId() !== catalogId) return;
        setEntries(result.map(entry => ({ ...entry, body: entry.body.slice(0, PREVIEW_LENGTH), truncated: entry.body.length > PREVIEW_LENGTH })));
        setLoading(false);
      }).catch(() => {
        if (current && alive.current && activeCatalogId() === catalogId) { setError('loadError'); setLoading(false); }
      });
    }, 180);
    return () => { current = false; clearTimeout(timer); };
  }, [service, catalogId, area, filter, revision]);
  const visible = useMemo(() => (oldest ? [...entries].reverse() : entries).slice(0, limit), [entries, oldest, limit]);
  useEffect(() => {
    if (loading || area === 'trajectory') return;
    let current = true;
    void Promise.all(visible.map(async entry => [entry.uuid, await service.listBooks(entry.uuid)] as const)).then(result => {
      if (current && alive.current && activeCatalogId() === catalogId) setLinks(Object.fromEntries(result));
    }).catch(() => { if (current && alive.current && activeCatalogId() === catalogId) setError('loadError'); });
    return () => { current = false; };
  }, [visible, loading, area, service, catalogId, revision]);

  const open = async (uuid: string) => {
    if (busyOpen.current) return;
    busyOpen.current = true; setOpening(true); setError(null);
    const token = ++operation.current;
    try {
      const [entry, entryLinks] = await Promise.all([service.get(uuid), service.listBooks(uuid)]);
      if (currentScope() && token === operation.current) {
        if (!entry) { setError('loadError'); setRevision(value => value + 1); }
        else setDetail({ entry, links: entryLinks });
      }
    } catch { if (currentScope() && token === operation.current) setError('loadError'); }
    finally { busyOpen.current = false; if (currentScope()) setOpening(false); }
  };
  const remove = async () => {
    if (!detail || busyDelete.current) return;
    busyDelete.current = true; setDeleting(true); setError(null);
    try {
      await service.delete(detail.entry.uuid);
      if (!currentScope()) return;
      setDetail(null); setConfirmDelete(false); setNotice('deleted'); setRevision(value => value + 1);
    } catch { if (currentScope()) { setConfirmDelete(false); setError('deleteError'); } }
    finally { busyDelete.current = false; if (currentScope()) setDeleting(false); }
  };
  const newEntry = () => {
    setNotice(null);
    setEditor({ entry: null, links: [], defaultType: area === 'quotes' ? 'quote' : area === 'reflections' ? 'reflection' : 'note' });
  };
  const date = (value: number) => new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const linkedBooks = (entryLinks: EntryBookLink[]) => entryLinks.map(link => ({ link, book: books.find(book => book.uuid === link.bookUuid) })).filter(item => item.book !== undefined);
  const author = (entry: PersonalEntry, entryLinks: EntryBookLink[]) => {
    const associated = linkedBooks(entryLinks);
    return entry.sourceAttribution?.author || (associated.find(item => item.link.isPrimary) ?? associated[0])?.book?.autores.join(', ');
  };
  const location = (entry: PersonalEntry) => entry.readingAnchor ? `${j[entry.readingAnchor.type]}: ${entry.readingAnchor.value}${entry.readingAnchor.chapter ? ` · ${entry.readingAnchor.chapter}` : ''}` : '';
  const badges = (entry: PersonalEntry) => <div className="flex flex-wrap gap-2 text-xs mt-2" style={{ color: palette.textSecondaryOnPaper }}>
    {entry.isFavorite && <span className="inline-flex items-center gap-1"><Heart size={13} fill="currentColor" aria-hidden="true" />{j.favorite}</span>}
    {entry.type === 'reflection' && entry.openQuestion && <span>{j.openQuestion}</span>}
    {entry.type === 'quote' && entry.homeEligible && <span>{j.homeEligible}</span>}
    {entry.tags.map(tag => <span key={tag} className="break-words">#{tag}</span>)}
  </div>;
  const actionLabel = area === 'quotes' ? j.newQuote : area === 'reflections' ? j.newReflection : j.newEntry;
  const fieldStyle = { backgroundColor: palette.paperSurface, color: palette.textOnPaper, borderColor: palette.paperBorder };
  const fieldClass = 'min-h-11 px-3 py-2 rounded-lg border text-base min-w-0';
  return <div className="flex flex-col w-full flex-1">
    <WoodTopAppBar palette={palette} title={j.title} />
    <main className="w-full max-w-2xl mx-auto px-4 py-4 pb-28 flex flex-col gap-4">
      <div role="tablist" aria-label={j.title} className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {(['diary', 'quotes', 'reflections', 'trajectory'] as Area[]).map(value => <button key={value} role="tab" id={`journey-${value}`} aria-controls="journey-panel" aria-selected={area === value}
          onClick={() => { operation.current++; setArea(value); setQuery(''); setType(''); setFavorites(false); setOpenOnly(false); setNotice(null); }}
          className="min-h-11 px-2 py-2 rounded-lg text-sm font-semibold border"
          style={{ backgroundColor: area === value ? palette.goldPrimary : palette.paperSurface, color: area === value ? palette.textOnGold : palette.textOnPaper, borderColor: palette.paperBorder }}>{j[value]}</button>)}
      </div>
      <section id="journey-panel" role="tabpanel" aria-labelledby={`journey-${area}`} className="flex flex-col gap-4">
        {area === 'trajectory' ? <StatsScreen palette={palette} stats={stats} embedded /> : <>
          <button className="min-h-12 px-4 py-3 rounded-xl font-bold flex items-center justify-center gap-2" style={{ backgroundColor: palette.goldPrimary, color: palette.textOnGold }} onClick={newEntry}><Plus size={20} aria-hidden="true" />{actionLabel}</button>
          <PaperCard palette={palette}>
            <div className="flex flex-col gap-3">
              <input type="search" aria-label={j.search} placeholder={j.search} value={query} onChange={event => setQuery(event.target.value)} className={fieldClass} style={fieldStyle} />
              <div className="flex flex-wrap gap-2">
                {area === 'diary' && <select aria-label={j.type} value={type} onChange={event => setType(event.target.value as PersonalEntryType | '')} className={`${fieldClass} flex-1`} style={fieldStyle}>
                  <option value="">{t.common.all}</option>{ENTRY_TYPES.map(value => <option key={value} value={value}>{j[value]}</option>)}
                </select>}
                <select aria-label={j.order} value={oldest ? 'oldest' : 'newest'} onChange={event => { setOldest(event.target.value === 'oldest'); setLimit(PAGE_SIZE); }} className={`${fieldClass} flex-1`} style={fieldStyle}>
                  <option value="newest">{j.newest}</option><option value="oldest">{j.oldest}</option>
                </select>
              </div>
              <label className="min-h-11 flex gap-3 items-center text-sm"><input type="checkbox" checked={favorites} onChange={event => setFavorites(event.target.checked)} />{j.favorites}</label>
              {area === 'reflections' && <label className="min-h-11 flex gap-3 items-center text-sm"><input type="checkbox" checked={openOnly} onChange={event => setOpenOnly(event.target.checked)} />{j.onlyOpen}</label>}
            </div>
          </PaperCard>
          {notice && <p role="status" style={{ color: palette.textOnWood }}>{j[notice]}</p>}
          {error && <PaperCard palette={palette}><p role="alert" style={{ color: palette.errorRustic }}>{j[error]}</p><button className="min-h-11 underline" onClick={() => setRevision(value => value + 1)}>{j.retry}</button></PaperCard>}
          {(loading || opening) && <p role="status" style={{ color: palette.textOnWood }}>{t.common.loading}</p>}
          {!loading && !error && entries.length === 0 && <PaperCard palette={palette} className="text-center py-7">
            <BookOpenText className="mx-auto mb-3" size={30} aria-hidden="true" />
            <p className="font-serif text-lg leading-relaxed">{query || type || favorites || openOnly ? j.noResults : j.empty}</p>
            <button className="min-h-11 mt-4 underline font-semibold" onClick={newEntry}>{j.firstEntry}</button>
          </PaperCard>}
          {!loading && visible.map(entry => <PaperCard key={entry.uuid} palette={palette} className={entry.type === 'quote' ? 'border-l-4' : ''}>
            <button disabled={opening} onClick={() => void open(entry.uuid)} className="text-left w-full flex flex-col gap-2 min-w-0 disabled:opacity-60" aria-label={`${j.readMore} · ${j[entry.type]} · ${date(entry.createdAt)}`}>
              <span className="flex justify-between gap-2 text-xs" style={{ color: palette.textSecondaryOnPaper }}><span className="font-semibold">{j[entry.type]}</span><time dateTime={new Date(entry.createdAt).toISOString()}>{date(entry.createdAt)}</time></span>
              {entry.type === 'quote' && <Quote size={20} aria-hidden="true" style={{ color: palette.woodBorder }} />}
              <span className={`whitespace-pre-wrap break-words leading-relaxed line-clamp-6 ${entry.type === 'quote' ? 'font-serif text-lg' : 'text-base'}`}>{entry.body}{entry.truncated ? '…' : ''}</span>
              {entry.type === 'quote' && author(entry, links[entry.uuid] ?? []) && <span className="text-sm italic">{author(entry, links[entry.uuid] ?? [])}</span>}
              <span className="text-sm break-words" style={{ color: palette.textSecondaryOnPaper }}>{linkedBooks(links[entry.uuid] ?? []).map(item => item.book!.titulo).join(' · ')}</span>
              {entry.type === 'quote' && entry.sourceAttribution?.work && <span className="text-sm">{entry.sourceAttribution.work}</span>}
              {location(entry) && <span className="text-xs break-words" style={{ color: palette.textSecondaryOnPaper }}>{location(entry)}</span>}
              {badges(entry)}
              <span className="text-sm underline mt-1">{j.readMore}</span>
            </button>
          </PaperCard>)}
          {!loading && entries.length > limit && <button className="min-h-12 rounded-lg border px-4" style={fieldStyle} onClick={() => setLimit(count => count + PAGE_SIZE)}>{j.loadMore}</button>}
        </>}
      </section>
    </main>
    {detail && !editor && <JourneyDialog palette={palette} title={j[detail.entry.type]} onCancel={() => { if (!busyDelete.current) setDetail(null); }}>
      <p className="text-sm mb-2" style={{ color: palette.textSecondaryOnPaper }}>{j.created}: {date(detail.entry.createdAt)}</p>
      {detail.entry.updatedAt !== detail.entry.createdAt && <p className="text-sm mb-4" style={{ color: palette.textSecondaryOnPaper }}>{j.updated}: {date(detail.entry.updatedAt)}</p>}
      <div className={`whitespace-pre-wrap break-words leading-relaxed text-lg ${detail.entry.type === 'quote' ? 'font-serif' : ''}`}>{detail.entry.body}</div>
      {detail.entry.type === 'quote' && author(detail.entry, detail.links) && <p className="italic mt-4">{author(detail.entry, detail.links)}</p>}
      {detail.entry.sourceAttribution?.work && <p className="mt-2 break-words">{detail.entry.sourceAttribution.work}</p>}
      {badges(detail.entry)}
      {location(detail.entry) && <p className="text-sm mt-4 break-words">{location(detail.entry)}</p>}
      <div className="flex flex-col gap-1 mt-4">
        {linkedBooks(detail.links).map(({ book, link }) => <button key={link.uuid} disabled={deleting} className="min-h-11 underline text-left break-words" onClick={() => onOpenBook(book!)}>{book!.titulo}{link.isPrimary ? ` · ${j.primary}` : ''}</button>)}
      </div>
      {error === 'deleteError' && <p role="alert" className="my-3" style={{ color: palette.errorRustic }}>{j.deleteError}</p>}
      <div className="flex flex-wrap gap-3 mt-6">
        <button disabled={deleting} className="min-h-11 px-4 rounded-lg font-bold" style={{ backgroundColor: palette.goldPrimary, color: palette.textOnGold }} onClick={() => { setEditor({ ...detail, defaultType: detail.entry.type }); }}>{t.common.edit}</button>
        <button disabled={deleting} className="min-h-11 px-4 border rounded-lg" style={{ borderColor: palette.paperBorder }} onClick={() => setConfirmDelete(true)}>{t.common.delete}</button>
        <button disabled={deleting} className="min-h-11 px-4 underline" onClick={() => setDetail(null)}>{t.common.back}</button>
      </div>
      {confirmDelete && <LibraryManagementConfirm palette={palette} title={j.deleteTitle} notice={j.deleteNotice} cancel={t.common.cancel} confirm={deleting ? t.common.loading : t.common.delete}
        onCancel={() => { if (!busyDelete.current) setConfirmDelete(false); }} onConfirm={() => void remove()} />}
    </JourneyDialog>}
    {editor && <PersonalEntryForm palette={palette} books={books} {...editor} onCancel={() => setEditor(null)} onSave={async (input, bookUuids, primary) => {
      await service.saveWithBooks(editor.entry?.uuid ?? null, input, bookUuids, primary);
      if (!currentScope()) return;
      setEditor(null); setDetail(null); setNotice('saved'); setRevision(value => value + 1);
    }} />}
  </div>;
}
