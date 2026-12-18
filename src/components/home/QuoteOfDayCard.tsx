import { useEffect, useMemo, useRef, useState } from 'react';
import { Quote } from 'lucide-react';
import type { Book } from '../../types/book';
import type { EntryBookLink, PersonalEntry } from '../../types/personalEntry';
import type { WoodPalette } from '../../theme/woodTheme';
import { useI18n } from '../../i18n/I18nContext';
import { activeCatalogId } from '../../services/library/activeCatalog';
import { PersonalEntryService } from '../../services/journey/PersonalEntryService';
import { isEligibleQuote, quoteOfDayRotation, type QuoteOfDayRotation } from '../../services/journey/quoteOfDay';
import { PaperCard } from '../PaperCard';
import { useEntryNavigation } from '../journey/entryNavigation';
import { PersonalEntryDetail, entryAuthor, entryBooks } from '../journey/PersonalEntryDetail';

type QuoteService = Pick<PersonalEntryService, 'eligibleQuotes' | 'get' | 'listBooks'>;
interface Props {
  palette: WoodPalette; books: Book[]; catalogId: string; refreshRevision?: number;
  onOpenQuotes: () => void; onOpenBook: (book: Book) => void;
  service?: QuoteService; rotation?: QuoteOfDayRotation;
}
type QuoteView = { entry: PersonalEntry | null; links: EntryBookLink[] };
export function QuoteOfDayCard(props: Props) { return <ScopedQuoteOfDay key={props.catalogId} {...props} />; }
function ScopedQuoteOfDay({ palette, books, catalogId, refreshRevision = 0, onOpenQuotes, onOpenBook, service: providedService, rotation = quoteOfDayRotation }: Props) {
  const { t } = useI18n(), j = t.journey;
  const service = useMemo(() => providedService ?? new PersonalEntryService(), [providedService]);
  const [view, setView] = useState<QuoteView | null>(null), [failed, setFailed] = useState(false);
  const navigation = useEntryNavigation(catalogId, service, 'home-quote');
  const detail = navigation.detail, setDetail = navigation.setRoot;
  const authorizedRoots = useRef<Set<string> | null>(null);
  const navigationRef = useRef(navigation); navigationRef.current = navigation;
  const [opening, setOpening] = useState(false);
  const alive = useRef(true), revision = useRef(0), openingRef = useRef(false);
  const refreshRef = useRef<() => void>(() => {});
  const currentScope = () => alive.current && activeCatalogId() === catalogId;
  useEffect(() => {
    alive.current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      const token = ++revision.current;
      // Revoked/deleted content must disappear while its eligibility is rechecked.
      setView(null); setFailed(false);
      try {
        const entries = await service.eligibleQuotes();
        if (!alive.current || token !== revision.current || activeCatalogId() !== catalogId) return;
        authorizedRoots.current = new Set(entries.filter(isEligibleQuote).map(entry => entry.uuid));
        if (navigationRef.current.rootUuid() && !entries.some(entry => isEligibleQuote(entry) && entry.uuid === navigationRef.current.rootUuid())) navigationRef.current.clear();
        const entry = rotation.choose(catalogId, entries);
        const links = entry ? await service.listBooks(entry.uuid) : [];
        if (alive.current && token === revision.current && activeCatalogId() === catalogId) setView({ entry, links });
      } catch { if (alive.current && token === revision.current && activeCatalogId() === catalogId) setFailed(true); }
    };
    const changed = () => { void refresh(); };
    const focus = () => { if (document.visibilityState === 'visible') void refresh(); };
    const scheduleDay = () => {
      const now = new Date(), midnight = new Date(now); midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(() => { void refresh(); scheduleDay(); }, Math.max(1, midnight.getTime() - now.getTime() + 50));
    };
    refreshRef.current = changed;
    void refresh(); scheduleDay();
    window.addEventListener('personal-entries-changed', changed);
    window.addEventListener('focus', focus);
    return () => {
      alive.current = false; revision.current++; clearTimeout(timer);
      window.removeEventListener('personal-entries-changed', changed); window.removeEventListener('focus', focus);
    };
  }, [catalogId, service, rotation, books, refreshRevision]);
  useEffect(() => {
    if (detail && authorizedRoots.current && !authorizedRoots.current.has(navigation.rootUuid() ?? '')) navigation.clear();
  }, [detail, view, navigation.clear]);
  const open = async () => {
    if (!view?.entry || openingRef.current || !currentScope()) return;
    openingRef.current = true; setOpening(true);
    const token = revision.current;
    try {
      const [entry, links] = await Promise.all([service.get(view.entry.uuid), service.listBooks(view.entry.uuid)]);
      if (!currentScope() || token !== revision.current) return;
      if (!entry || !isEligibleQuote(entry)) { refreshRef.current(); return; }
      setView({ entry, links }); setDetail({ entry, links });
    } catch { if (currentScope() && token === revision.current) refreshRef.current(); }
    finally { openingRef.current = false; if (currentScope()) setOpening(false); }
  };
  if (!currentScope() || failed) return null;
  const entry = view?.entry;
  const associated = view ? entryBooks(view.links, books) : [];
  const source = associated.find(item => item.link.isPrimary) ?? associated[0];
  // Bound just the visual preview; the original record is never changed.
  const preview = entry?.body.slice(0, 420).replace(/[\uD800-\uDBFF]$/, '');
  return <section aria-label={j.dailyQuote}>
    <PaperCard palette={palette}>
      <h2 className="font-serif font-bold text-lg flex items-center gap-2 mb-2"><Quote size={20} aria-hidden="true" style={{ color: palette.woodBorder }} />{j.dailyQuote}</h2>
      {!view ? <p role="status" className="text-sm" style={{ color: palette.textSecondaryOnPaper }}>{t.common.loading}</p> : entry ?
        <button type="button" disabled={opening} onClick={() => void open()} className="w-full text-left flex flex-col gap-2 min-w-0 disabled:opacity-60" aria-label={j.viewQuote}>
          <span className="font-serif text-lg sm:text-xl leading-relaxed whitespace-pre-wrap break-words line-clamp-5">{preview}{entry.body.length > 420 ? '…' : ''}</span>
          {entryAuthor(entry, view.links, books) && <span className="text-sm italic break-words line-clamp-2">{entryAuthor(entry, view.links, books)}</span>}
          {source && <span className="text-sm break-words line-clamp-2" style={{ color: palette.textSecondaryOnPaper }}>{source.book.titulo}</span>}
          <span className="min-h-11 flex items-center text-sm underline font-semibold">{opening ? t.common.loading : j.viewQuote}</span>
        </button> : <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <p className="text-sm flex-1" style={{ color: palette.textSecondaryOnPaper }}>{j.dailyQuoteInvite}</p>
          <button type="button" className="min-h-11 text-sm underline font-semibold text-left" onClick={onOpenQuotes}>{j.quotes}</button>
        </div>}
    </PaperCard>
    {detail && authorizedRoots.current?.has(navigation.rootUuid() ?? '') && <PersonalEntryDetail {...detail} books={books} palette={palette} onBack={navigation.back} onOpenBook={book => { navigation.rememberBook(); onOpenBook(book); }} service={service} catalogId={catalogId} onOpenEntry={navigation.open} busy={navigation.busy} error={navigation.failed ? j.loadError : undefined} />}
  </section>;
}
