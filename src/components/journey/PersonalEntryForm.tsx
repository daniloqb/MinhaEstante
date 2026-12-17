import { useEffect, useMemo, useRef, useState } from 'react';
import type { Book } from '../../types/book';
import type { CreatePersonalEntry, EntryBookLink, PersonalEntry, PersonalEntryType, ReadingAnchor } from '../../types/personalEntry';
import type { WoodPalette } from '../../theme/woodTheme';
import { useI18n } from '../../i18n/I18nContext';
import { JourneyError, validateEntry } from '../../services/journey/validation';
import { LibraryManagementConfirm } from '../LibraryManagementConfirm';
import { formatEntryAnchor, type EntryContext } from '../../services/journey/context';
import { JourneyDialog } from './JourneyDialog';

export const ENTRY_TYPES: PersonalEntryType[] = ['note', 'quote', 'reflection', 'free'];
const ANCHOR_TYPES: ReadingAnchor['type'][] = ['physical_page', 'pdf_page', 'chapter_text', 'audio_seconds', 'epub_cfi'];
interface Props {
  palette: WoodPalette; books: Book[]; entry: PersonalEntry | null; links: EntryBookLink[]; defaultType: PersonalEntryType;
  onSave: (input: CreatePersonalEntry, bookUuids: string[], primary: string | null) => Promise<void>;
  onCancel: () => void; initialContext?: EntryContext;
  initialBookUuids?: string[]; initialPrimary?: string | null; allowedTypes?: PersonalEntryType[]; notice?: string;
}

export function PersonalEntryForm({ palette, books, entry, links, defaultType, onSave, onCancel, initialContext, initialBookUuids = [], initialPrimary = null, allowedTypes = ENTRY_TYPES, notice }: Props) {
  const { t } = useI18n(), j = t.journey;
  const initialAnchor = entry?.readingAnchor ?? initialContext?.readingAnchor ?? null;
  const origin = initialContext?.bookUuid ?? (entry?.readingAnchor ? links.find(link => link.isPrimary)?.bookUuid : undefined);
  const [draft, setDraft] = useState(() => ({
    type: entry?.type ?? defaultType, body: entry?.body ?? '', tags: entry?.tags.join(', ') ?? '',
    isFavorite: entry?.isFavorite ?? false, openQuestion: entry?.openQuestion ?? false, homeEligible: entry?.homeEligible ?? false,
    author: entry?.sourceAttribution?.author ?? '', work: entry?.sourceAttribution?.work ?? '',
    anchorType: initialAnchor?.type ?? '', anchorValue: String(initialAnchor?.value ?? ''), chapter: initialAnchor?.chapter ?? '',
    bookUuids: entry ? links.map(link => link.bookUuid) : initialContext ? [initialContext.bookUuid] : initialBookUuids, primary: links.find(link => link.isPrimary)?.bookUuid ?? initialContext?.bookUuid ?? initialPrimary ?? '',
  }));
  const anchoredPrimary = draft.anchorType ? (origin ?? draft.primary) : '';
  const initial = useRef(JSON.stringify(draft));
  const dirty = JSON.stringify(draft) !== initial.current;
  const [bookQuery, setBookQuery] = useState('');
  const [showBooks, setShowBooks] = useState(false);
  const [bookLimit, setBookLimit] = useState(20);
  const [discarding, setDiscarding] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [dirty]);
  const patch = (value: Partial<typeof draft>) => setDraft(previous => ({ ...previous, ...value }));
  const requestClose = () => { if (!savingRef.current) { if (dirty) setDiscarding(true); else onCancel(); } };
  const availableBooks = useMemo(() => {
    const counts = new Map<string, number>();
    books.forEach(book => { if (book.uuid) counts.set(book.uuid, (counts.get(book.uuid) ?? 0) + 1); });
    // An ambiguous legacy UUID cannot be associated by the domain either.
    return books.filter(book => book.uuid && counts.get(book.uuid) === 1);
  }, [books]);
  const bookMatches = useMemo(() => {
    const query = bookQuery.normalize('NFC').toLocaleLowerCase();
    return availableBooks.filter(book => !draft.bookUuids.includes(book.uuid!) &&
      `${book.titulo} ${book.autores.join(' ')}`.normalize('NFC').toLocaleLowerCase().includes(query));
  }, [availableBooks, bookQuery, draft.bookUuids]);
  const inputStyle = { backgroundColor: palette.paperSurfaceElevated, borderColor: palette.paperBorder, color: palette.textOnPaper };
  const inputClass = 'w-full min-h-11 border rounded-lg px-3 py-2 text-base';
  const submit = async () => {
    if (savingRef.current) return;
    savingRef.current = true; setSaving(true); setError(null);
    try {
      const numeric = ['physical_page', 'pdf_page', 'audio_seconds'].includes(draft.anchorType);
      const readingAnchor = draft.anchorType ? {
        type: draft.anchorType, value: numeric ? (draft.anchorValue.trim() ? Number(draft.anchorValue) : NaN) : draft.anchorValue,
        ...(draft.chapter.trim() ? { chapter: draft.chapter } : {}),
      } as ReadingAnchor : null;
      const attribution = { ...(draft.author.trim() ? { author: draft.author } : {}), ...(draft.work.trim() ? { work: draft.work } : {}) };
      const input: CreatePersonalEntry = {
        type: draft.type, body: draft.body, tags: entry && draft.tags === entry.tags.join(', ') ? entry.tags : [...new Set(draft.tags.split(',').map(tag => tag.trim()).filter(Boolean))],
        isFavorite: draft.isFavorite, openQuestion: draft.type === 'reflection' && draft.openQuestion,
        homeEligible: draft.type === 'quote' && draft.homeEligible,
        sourceAttribution: draft.type === 'quote' && Object.keys(attribution).length ? attribution : null, readingAnchor,
      };
      const now = Date.now();
      validateEntry({ ...input, uuid: entry?.uuid ?? crypto.randomUUID(), createdAt: entry?.createdAt ?? now, updatedAt: Math.max(now, entry?.updatedAt ?? 0) });
      await onSave(input, draft.bookUuids, draft.primary || null);
    } catch (reason) {
      setError(reason instanceof JourneyError && reason.message === 'INVALID_ENTRY' ? j.invalid : j.saveError);
    } finally { savingRef.current = false; setSaving(false); }
  };
  return <JourneyDialog palette={palette} title={entry ? j.editEntry : j.newEntry} onCancel={requestClose}>
    {notice && <p className="text-sm mb-4">{notice}</p>}
    {initialContext && initialContext.source !== 'book' && !initialAnchor && <p className="text-sm mb-4">{j.locationUnavailable}</p>}
    {initialAnchor && <p className="text-sm mb-4 break-words">{formatEntryAnchor(initialAnchor, j)}</p>}
    <form onSubmit={event => { event.preventDefault(); void submit(); }} className="flex flex-col gap-4">
      <fieldset disabled={saving} className="flex flex-col gap-4 min-w-0">
        <label className="flex flex-col gap-1 text-sm font-semibold">{j.type}
          <select disabled={allowedTypes.length === 1} value={draft.type} onChange={event => patch({ type: event.target.value as PersonalEntryType, homeEligible: false, openQuestion: false })} className={inputClass} style={inputStyle}>
            {allowedTypes.map(type => <option key={type} value={type}>{j[type]}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">{draft.type === 'quote' ? j.quoteBody : j.body}
          <textarea required value={draft.body} onChange={event => patch({ body: event.target.value })} rows={10}
            className={`${inputClass} min-h-56 resize-y leading-relaxed font-normal`} style={inputStyle} />
        </label>
        {draft.type === 'quote' && <>
          <label className="flex flex-col gap-1 text-sm">{j.author}<input value={draft.author} onChange={event => patch({ author: event.target.value })} className={inputClass} style={inputStyle} /></label>
          <label className="flex flex-col gap-1 text-sm">{j.work}<input value={draft.work} onChange={event => patch({ work: event.target.value })} className={inputClass} style={inputStyle} /></label>
          <label className="flex items-center gap-3 min-h-11"><input type="checkbox" checked={draft.homeEligible} onChange={event => patch({ homeEligible: event.target.checked })} />{j.homeEligible}</label>
          <p className="text-sm" style={{ color: palette.textSecondaryOnPaper }}>{j.homeHint}</p>
        </>}
        {draft.type === 'reflection' && <label className="flex items-center gap-3 min-h-11"><input type="checkbox" checked={draft.openQuestion} onChange={event => patch({ openQuestion: event.target.checked })} />{j.openQuestion}</label>}
        <label className="flex items-center gap-3 min-h-11"><input type="checkbox" checked={draft.isFavorite} onChange={event => patch({ isFavorite: event.target.checked })} />{j.favorite}</label>
        <label className="flex flex-col gap-1 text-sm">{j.tags}<input value={draft.tags} onChange={event => patch({ tags: event.target.value })} className={inputClass} style={inputStyle} /></label>
        <fieldset className="border rounded-lg p-3 flex flex-col gap-3 min-w-0" style={{ borderColor: palette.paperBorder }}>
          <legend className="text-sm px-1">{j.books}</legend>
          {draft.bookUuids.map(uuid => <div key={uuid} className="flex gap-2 items-center justify-between text-sm">
            <span className="min-w-0 break-words">{books.find(book => book.uuid === uuid)?.titulo ?? uuid}</span>
            <button type="button" disabled={Boolean(anchoredPrimary && uuid === anchoredPrimary)} aria-label={`${j.removeBook}: ${books.find(book => book.uuid === uuid)?.titulo ?? uuid}`} className="min-h-11 min-w-11 border rounded-lg shrink-0" onClick={() => patch({ bookUuids: draft.bookUuids.filter(id => id !== uuid), primary: draft.primary === uuid ? '' : draft.primary })}>×</button>
          </div>)}
          <button type="button" className="min-h-11 text-left underline" onClick={() => setShowBooks(previous => !previous)} aria-expanded={showBooks}>{j.bookSearch}</button>
          {showBooks && <>
            <input type="search" aria-label={j.bookSearch} placeholder={j.bookSearch} value={bookQuery} onChange={event => { setBookQuery(event.target.value); setBookLimit(20); }} className={inputClass} style={inputStyle} />
            <div className="max-h-52 overflow-y-auto flex flex-col gap-1">
              {bookMatches.slice(0, bookLimit).map(book => <button key={book.uuid} type="button" className="text-left border rounded-lg p-2 min-h-11" style={{ borderColor: palette.paperBorder }} onClick={() => patch({ bookUuids: [...draft.bookUuids, book.uuid!] })}>
                <span className="block font-semibold">{book.titulo}</span><span className="text-sm">{book.autores.join(', ')}</span>
              </button>)}
              {bookMatches.length === 0 && <p className="text-sm">{j.noBooks}</p>}
              {bookMatches.length > bookLimit && <button type="button" className="min-h-11 underline" onClick={() => setBookLimit(count => count + 20)}>{j.moreBooks}</button>}
            </div>
          </>}
          {draft.bookUuids.length > 0 && <label className="flex flex-col gap-1 text-sm">{j.primary}
            <select disabled={Boolean(anchoredPrimary)} value={draft.primary} onChange={event => patch({ primary: event.target.value })} className={inputClass} style={inputStyle}>
              <option value="">{j.noPrimary}</option>
              {draft.bookUuids.map(uuid => <option key={uuid} value={uuid}>{books.find(book => book.uuid === uuid)?.titulo ?? uuid}</option>)}
            </select>
          </label>}
        </fieldset>
        <label className="flex flex-col gap-1 text-sm">{j.location}
          <select value={draft.anchorType} onChange={event => patch({ anchorType: event.target.value, ...(event.target.value && origin ? { primary: origin, bookUuids: [...new Set([...draft.bookUuids, origin])] } : {}) })} className={inputClass} style={inputStyle}>
            <option value="">{j.none}</option>{ANCHOR_TYPES.map(type => <option key={type} value={type}>{j[type]}</option>)}
          </select>
        </label>
        {draft.anchorType && <>
          <p className="text-sm">{j.anchorCaution}{draft.primary ? ` · ${books.find(book => book.uuid === draft.primary)?.titulo ?? ''}` : ''}</p>
          <label className="flex flex-col gap-1 text-sm">{j.locationValue}<input value={draft.anchorValue} onChange={event => patch({ anchorValue: event.target.value })} inputMode={['physical_page', 'pdf_page', 'audio_seconds'].includes(draft.anchorType) ? 'decimal' : 'text'} className={inputClass} style={inputStyle} /></label>
          <label className="flex flex-col gap-1 text-sm">{j.chapter}<input value={draft.chapter} onChange={event => patch({ chapter: event.target.value })} className={inputClass} style={inputStyle} /></label>
        </>}
      </fieldset>
      {error && <p ref={errorRef} role="alert" tabIndex={-1} style={{ color: palette.errorRustic }}>{error}</p>}
      <div className="sticky bottom-0 flex flex-wrap gap-3 py-3 border-t" style={{ backgroundColor: palette.paperSurface, borderColor: palette.paperBorder }}>
        <button type="submit" disabled={saving} className="min-h-11 px-5 rounded-lg font-bold disabled:opacity-50" style={{ backgroundColor: palette.goldPrimary, color: palette.textOnGold }}>{saving ? j.saving : t.common.save}</button>
        <button type="button" disabled={saving} onClick={requestClose} className="min-h-11 px-4 rounded-lg border" style={{ borderColor: palette.paperBorder }}>{t.common.cancel}</button>
      </div>
    </form>
    {discarding && <LibraryManagementConfirm palette={palette} title={j.discardTitle} notice={j.discardNotice} cancel={j.keepEditing} confirm={j.discard} onCancel={() => setDiscarding(false)} onConfirm={onCancel} />}
  </JourneyDialog>;
}
