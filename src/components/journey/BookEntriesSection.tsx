import { useEffect, useMemo, useState } from 'react';
import type { Book } from '../../types/book';
import type { WoodPalette } from '../../theme/woodTheme';
import type { PersonalEntryType } from '../../types/personalEntry';
import { PersonalEntryService } from '../../services/journey/PersonalEntryService';
import { activeCatalogId } from '../../services/library/activeCatalog';
import { useI18n } from '../../i18n/I18nContext';
import { PaperCard } from '../PaperCard';
import { JourneyDialog } from './JourneyDialog';
import { useContextualEntry } from './ContextualEntryProvider';
import { bookEntryScope } from './entryNavigation';
import { JourneyScreen } from '../../screens/JourneyScreen';

export function BookEntriesSection({ book, palette, onOpenBook }: { book: Book; palette: WoodPalette; onOpenBook?: (book: Book) => void }) {
  const { t } = useI18n(), j = t.journey;
  const context = useContextualEntry();
  const catalogId = activeCatalogId();
  const service = useMemo(() => new PersonalEntryService(), [catalogId]);
  const [counts, setCounts] = useState<Record<PersonalEntryType, number>>({ note: 0, quote: 0, reflection: 0, free: 0 });
  const [revision, setRevision] = useState(0), [loading, setLoading] = useState(true), [failed, setFailed] = useState(false), [all, setAll] = useState(() => Boolean(book.uuid && context?.entryReturns.current.has(bookEntryScope(book.uuid))));
  useEffect(() => { const changed = () => setRevision(value => value + 1); window.addEventListener('personal-entries-changed', changed); return () => window.removeEventListener('personal-entries-changed', changed); }, []);
  useEffect(() => {
    let alive = true; setLoading(true); setFailed(false);
    if (!context || !book.id || !book.uuid) return;
    void service.list({ bookUuid: book.uuid }).then(entries => {
      if (!alive || activeCatalogId() !== catalogId) return;
      const next = { note: 0, quote: 0, reflection: 0, free: 0 };
      entries.forEach(entry => next[entry.type]++); setCounts(next); setLoading(false);
    }).catch(() => { if (alive && activeCatalogId() === catalogId) { setFailed(true); setLoading(false); } });
    return () => { alive = false; };
  }, [book.id, book.uuid, catalogId, service, revision]);
  if (!context || !book.id || !book.uuid) return null;
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return <PaperCard palette={palette} className="flex flex-col gap-3">
    <h3 className="font-serif font-bold text-xl">{j.myEntries}{!loading && !failed ? ` · ${total}` : ''}</h3>
    {loading ? <p role="status" className="text-sm">{t.common.loading}</p> : failed ? <p role="alert" className="text-sm">{j.loadError}<button className="underline min-h-11 ml-2" onClick={() => setRevision(value => value + 1)}>{j.retry}</button></p> : total ?
      <div className="grid grid-cols-2 gap-2 text-sm">{(['note', 'quote', 'reflection', 'free'] as const).map(type => <span key={type}>{j[type]}: {counts[type]}</span>)}</div> : <p className="text-sm" style={{ color: palette.textSecondaryOnPaper }}>{j.noBookEntries}</p>}
    <div className="flex flex-wrap gap-2">
      <button className="min-h-11 rounded-lg px-3 font-semibold" style={{ backgroundColor: palette.goldPrimary, color: palette.textOnGold }} onClick={() => { void context.createEntry({ catalogId, bookId: book.id, bookUuid: book.uuid!, source: 'book', readingAnchor: null }).catch(() => setFailed(true)); }}>{j.addEntry}</button>
      <button className="min-h-11 rounded-lg px-3 border" style={{ borderColor: palette.paperBorder }} onClick={() => setAll(true)}>{j.viewBookEntries}</button>
    </div>
    {all && <JourneyDialog palette={palette} title={`${j.myEntries} · ${book.titulo}`} onCancel={() => setAll(false)}>
      <button className="min-h-11 mb-3 underline" onClick={() => setAll(false)}>{t.common.back}</button>
      <JourneyScreen palette={palette} books={context.books} bookContext={book} catalogId={catalogId} onOpenBook={selected => { setAll(false); onOpenBook?.(selected); }} />
    </JourneyDialog>}
  </PaperCard>;
}
