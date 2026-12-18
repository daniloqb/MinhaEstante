import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Heart } from 'lucide-react';
import type { Book } from '../../types/book';
import type { EntryBookLink, PersonalEntry } from '../../types/personalEntry';
import type { WoodPalette } from '../../theme/woodTheme';
import { useI18n } from '../../i18n/I18nContext';
import { PersonalEntryService } from '../../services/journey/PersonalEntryService';
import { activeCatalogId } from '../../services/library/activeCatalog';
import { EntryConnections } from './EntryConnections';
import { InspiredReflectionForm } from './InspiredReflectionForm';
import { entriesChanged, formatEntryAnchor } from '../../services/journey/context';
import { JourneyDialog } from './JourneyDialog';

export function entryBooks(links: EntryBookLink[], books: Book[]) {
  return links.flatMap(link => { const book = books.find(item => item.uuid === link.bookUuid); return book ? [{ link, book }] : []; });
}
export function entryAuthor(entry: PersonalEntry, links: EntryBookLink[], books: Book[]) {
  const associated = entryBooks(links, books);
  return entry.sourceAttribution?.author || (associated.find(item => item.link.isPrimary) ?? associated[0])?.book.autores.join(', ');
}
export function EntryBadges({ entry, palette }: { entry: PersonalEntry; palette: WoodPalette }) {
  const { t: { journey: j } } = useI18n();
  return <div className="flex flex-wrap gap-2 text-xs mt-2" style={{ color: palette.textSecondaryOnPaper }}>
    {entry.isFavorite && <span className="inline-flex items-center gap-1"><Heart size={13} fill="currentColor" aria-hidden="true" />{j.favorite}</span>}
    {entry.type === 'reflection' && entry.openQuestion && <span>{j.openQuestion}</span>}
    {entry.type === 'quote' && entry.homeEligible && <span>{j.homeEligible}</span>}
    {entry.tags.map(tag => <span key={tag} className="break-words">#{tag}</span>)}
  </div>;
}
/** The same full-record view is used by Journey, book-scoped Journey and the Home quote. */
export function PersonalEntryDetail({ entry, links, books, palette, onBack, onOpenBook, onEdit, onDelete, busy = false, error, children, service: providedService, catalogId = activeCatalogId(), onOpenEntry }: {
  entry: PersonalEntry; links: EntryBookLink[]; books: Book[]; palette: WoodPalette;
  onBack: () => void; onOpenBook: (book: Book) => void; onEdit?: () => void; onDelete?: () => void;
  busy?: boolean; error?: string; children?: ReactNode; service?: Partial<PersonalEntryService>; catalogId?: string; onOpenEntry?:(uuid:string)=>Promise<void>;
}) {
  const { t, locale } = useI18n(), j = t.journey;
  const service=useMemo(()=>providedService??new PersonalEntryService(),[providedService]);
  const [deriving,setDeriving]=useState(false),[closing,setClosing]=useState(false),[questionError,setQuestionError]=useState(false);
  const alive=useRef(true),mutation=useRef(false);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useEffect(()=>{setDeriving(false);setQuestionError(false);},[entry.uuid]);
  const closeQuestion=async()=>{
    if(mutation.current||!service.update||activeCatalogId()!==catalogId)return;
    mutation.current=true;setClosing(true);setQuestionError(false);
    try{await service.update(entry.uuid,{openQuestion:false});if(alive.current&&activeCatalogId()===catalogId)entriesChanged();}
    catch{if(alive.current&&activeCatalogId()===catalogId)setQuestionError(true);}
    finally{mutation.current=false;if(alive.current)setClosing(false);}
  };
  const blocked=busy||closing;
  const back=()=>{if(!blocked)onBack();};
  const date = (value: number) => new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const author = entry.type === 'quote' ? entryAuthor(entry, links, books) : undefined;
  const primary = entryBooks(links, books).find(item => item.link.isPrimary)?.book;
  return <JourneyDialog palette={palette} title={j[entry.type]} onCancel={back}>
    <p className="text-sm mb-2" style={{ color: palette.textSecondaryOnPaper }}>{j.created}: {date(entry.createdAt)}</p>
    {entry.updatedAt !== entry.createdAt && <p className="text-sm mb-4" style={{ color: palette.textSecondaryOnPaper }}>{j.updated}: {date(entry.updatedAt)}</p>}
    <div className={`whitespace-pre-wrap break-words leading-relaxed text-lg ${entry.type === 'quote' ? 'font-serif' : ''}`}>{entry.body}</div>
    {author && <p className="italic mt-4">{author}</p>}
    {entry.sourceAttribution?.work && <p className="mt-2 break-words">{entry.sourceAttribution.work}</p>}
    <EntryBadges entry={entry} palette={palette} />
    {entry.readingAnchor && <>
      <p className="text-sm mt-4 break-words">{formatEntryAnchor(entry.readingAnchor, j)}</p>
      <p className="text-xs mt-2">{j.anchorCaution}{primary ? ` · ${primary.titulo}` : ''}</p>
    </>}
    <div className="flex flex-col gap-1 mt-4">
      {entryBooks(links, books).map(({ book, link }) => <button key={link.uuid} disabled={blocked} className="min-h-11 underline text-left break-words" onClick={() => onOpenBook(book)}>{book.titulo}{link.isPrimary ? ` · ${j.primary}` : ''}</button>)}
    </div>
    {onOpenEntry&&(entry.type==='quote'||entry.type==='reflection')&&service.createInspiredReflection&&<button disabled={blocked} className="min-h-11 mt-4 px-3 py-2 rounded-lg border text-sm font-semibold" onClick={()=>setDeriving(true)}>{j.createReflectionFrom}</button>}
    {entry.type==='reflection'&&entry.openQuestion&&service.update&&onOpenEntry&&<button disabled={blocked} className="min-h-11 mt-2 px-3 py-2 underline text-sm" onClick={()=>void closeQuestion()}>{j.closeQuestion}</button>}
    {questionError&&<p role="alert" style={{color:palette.errorRustic}}>{j.questionCloseFailed}</p>}
    {onOpenEntry&&<EntryConnections key={entry.uuid} entry={entry} books={books} palette={palette} service={service} catalogId={catalogId} onOpenEntry={onOpenEntry} disabled={blocked}/>}
    {error && <p role="alert" className="my-3" style={{ color: palette.errorRustic }}>{error}</p>}
    <div className="flex flex-wrap gap-3 mt-6">
      {onEdit && <button disabled={blocked} className="min-h-11 px-4 rounded-lg font-bold" style={{ backgroundColor: palette.goldPrimary, color: palette.textOnGold }} onClick={onEdit}>{t.common.edit}</button>}
      {onDelete && <button disabled={blocked} className="min-h-11 px-4 border rounded-lg" style={{ borderColor: palette.paperBorder }} onClick={onDelete}>{t.common.delete}</button>}
      <button disabled={blocked} className="min-h-11 px-4 underline" onClick={back}>{t.common.back}</button>
    </div>
    {children}
    {deriving&&onOpenEntry&&<InspiredReflectionForm entry={entry} links={links} books={books} palette={palette} service={service} catalogId={catalogId} onClose={()=>setDeriving(false)} onCreated={onOpenEntry}/>}
  </JourneyDialog>;
}
