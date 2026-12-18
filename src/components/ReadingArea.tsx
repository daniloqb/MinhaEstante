import {useEffect,useMemo,useRef,useState} from 'react';
import type {Book} from '../types/book';
import type {BookAttachment,ReaderPosition} from '../types/digitalMedia';
import type {WoodPalette} from '../theme/woodTheme';
import {useI18n} from '../i18n/I18nContext';
import {DatabaseService} from '../services/database/databaseService';
import {BookAttachmentRepository} from '../services/database/bookAttachmentRepository';
import {ReaderPositionRepository} from '../services/database/readerPositionRepository';
import {ReadingTrackingService,type ReadingTracking,type TrackedFormat} from '../services/reader/ReadingTracking';
import {trackingMessages,formatTrackingPercentage} from '../services/reader/trackingMessages';
import {activeCatalogId} from '../services/library/activeCatalog';
import {BookCoverView} from './BookCoverView';
import {PaperCard} from './PaperCard';
import {BookCarousel} from './home/BookCarousel';
import PdfReaderAction from './PdfReaderAction';
import EpubReaderAction from './EpubReaderAction';
import {AudioPlayerGate} from './AudioPlayerGate';
import {formatAudioTime} from '../services/reader/audioTime';
import {audioMessages} from '../services/reader/audioMessages';
import {BookActionButton} from './BookActionButton';
import {PdfReaderGate} from './PdfReaderGate';
import {ShelfTabButton} from './ShelfTabButton';

export interface ReadingAreaProps {mode:'actions'|'detail'|'screen'|'home'|'navigation';palette:WoodPalette;book?:Book;books?:Book[];revision?:number;onSelectBook?:(book:Book)=>void;onNavigate?:()=>void;onChanged?:()=>void}
type Choice={format:TrackedFormat;attachmentId:string|null;filename:string|null};
type Editor={kind:'start'|'update'|'stop';book:Book;row?:ReadingTracking};
export default function ReadingArea({mode,palette,book,books=[],revision=0,onSelectBook,onNavigate,onChanged}:ReadingAreaProps){
 const{locale}=useI18n(),t=trackingMessages(locale);
 const service=useMemo(()=>new ReadingTrackingService(DatabaseService.getInstance(),activeCatalogId),[]);
 const[rows,setRows]=useState<ReadingTracking[]>([]),[attachments,setAttachments]=useState<BookAttachment[]>([]),[positions,setPositions]=useState<ReaderPosition[]>([]);
 const[eligible,setEligible]=useState(false);
 const[refresh,setRefresh]=useState(0),[error,setError]=useState(''),[editor,setEditor]=useState<Editor>(),[choices,setChoices]=useState<Choice[]>([]),[selection,setSelection]=useState('0');
 const[current,setCurrent]=useState(''),[total,setTotal]=useState(''),[busy,setBusy]=useState(false),[picker,setPicker]=useState(false),[query,setQuery]=useState(''),[opened,setOpened]=useState<{book:Book;format:'pdf'|'epub'|'audio'}>();
 useEffect(()=>{let valid=true;if(mode==='actions'&&book)void service.formats(book).then(values=>{if(valid)setEligible(values.length>0);}).catch(()=>{});return()=>{valid=false;};},[mode,book,revision,refresh,service]);
 const dialog=useRef<HTMLDialogElement>(null),pickerDialog=useRef<HTMLDialogElement>(null),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{const changed=()=>setRefresh(n=>n+1);window.addEventListener('reading-tracking-changed',changed);return()=>window.removeEventListener('reading-tracking-changed',changed);},[]);
 useEffect(()=>{let valid=true;void service.list().then(async values=>{
  const ids=[...new Set(values.map(r=>r.bookId))];
  const media=(await Promise.all(ids.map(id=>new BookAttachmentRepository().getByBookId(id)))).flat();
  const saved=(await Promise.all(media.map(a=>new ReaderPositionRepository().getByAttachmentId(a.id)))).filter((p):p is ReaderPosition=>!!p);
  if(valid){setRows(values);setAttachments(media);setPositions(saved);}
 }).catch(()=>{if(valid)setError(t.error);});return()=>{valid=false;};},[service,refresh,revision]);
 useEffect(()=>{if(editor)dialog.current?.showModal();},[editor]);
 useEffect(()=>{if(picker)pickerDialog.current?.showModal();},[picker]);
 function changed(){window.dispatchEvent(new Event('reading-tracking-changed'));onChanged?.();}
 async function edit(selected:Book,kind:Editor['kind'],row?:ReadingTracking){
  setError('');try{const available=await service.formats(selected);if(!alive.current)return;setChoices(available);
   const index=available.findIndex(c=>c.format===row?.format&&c.attachmentId===row?.attachmentId);setSelection(String(Math.max(0,index)));
   setCurrent(row?.currentValue==null?'':String(row.currentValue));const format=row?.format??available[Math.max(0,index)]?.format;setTotal(row?.totalValue!=null?String(row.totalValue):format==='fisico'&&Number.isSafeInteger(selected.paginas)&&selected.paginas!>0?String(selected.paginas):'');
   setPicker(false);setEditor({kind,book:selected,row});
  }catch{setError(t.error);}
 }
 async function save(){if(!editor)return;setBusy(true);setError('');let release:(()=>void)|undefined;
  try{release=DatabaseService.getInstance().beginLibraryInteraction();const value=current.trim()===''?null:Number(current),maximum=total.trim()===''?null:Number(total);
   if(editor.kind==='stop')await service.stop(editor.row!.id);
   else if(editor.kind==='update'){if(value===null)throw Error();await service.update(editor.row!.id,value,maximum);}
   else{const choice=choices[Number(selection)];if(!choice)throw Error();await service.start(editor.book,choice.format,choice.attachmentId,
    choice.format==='fisico'||choice.format==='audio'?value:null,choice.format==='fisico'||choice.format==='audio'?maximum:null);}
   if(alive.current){setEditor(undefined);changed();}
  }catch{if(alive.current)setError(t.error);}finally{release?.();if(alive.current)setBusy(false);}
 }
 const buttonStyle={backgroundColor:palette.goldPrimary,color:palette.textOnGold};
 const buttonClass='min-h-11 rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50';
 const allBooks=book?[book]:books;
 const tracked=rows.flatMap(row=>{const selected=allBooks.find(b=>b.id===row.bookId);return selected?[{row,book:selected}]:[];});
 function card(row:ReadingTracking,selected:Book){
  const attachment=attachments.find(a=>a.id===row.attachmentId&&a.bookId===row.bookId);
  const position=positions.find(p=>p.attachmentId===attachment?.id);
  const percentage=row.currentValue!=null&&row.totalValue&&row.totalValue>0?Math.min(100,row.currentValue/row.totalValue*100):null;
  const percentageLabel=percentage===null?'':formatTrackingPercentage(percentage,locale);
  const formatLabel=row.format==='fisico'?t.physical:row.format==='audio'?t.audio:t[row.format];
  const numeric=row.currentValue==null?'':row.format==='epub'?(percentage===null?'':`${percentageLabel}%`):row.format==='audio'?`${formatAudioTime(row.currentValue)}${row.totalValue!=null?` / ${formatAudioTime(row.totalValue)}`:''}`:`${t.current} ${row.currentValue}${row.totalValue!=null?` / ${row.totalValue}`:''}`.trim();
  return <PaperCard key={row.id} palette={palette} className={mode==='home'?'w-72 shrink-0 snap-start':'w-full'}>
   <div className="flex gap-3"><BookCoverView palette={palette} book={selected} title={selected.titulo} author={selected.autores[0]} coverUrl={selected.capaUrl} width={64} height={96} onClick={()=>onSelectBook?.(selected)}/>
    <div className="min-w-0 flex-1"><h3 className="font-serif font-bold text-lg line-clamp-2">{selected.titulo}</h3><p className="text-sm truncate">{selected.autores.join(', ')}</p><p className="text-xs mt-2">{formatLabel}</p></div></div>
   <div className="text-sm mt-3 space-y-1">{attachment&&<p className="truncate">{attachment.filename}</p>}
    {row.chapter&&<p>{row.chapter}</p>}{numeric&&<p>{numeric}{percentage!==null&&row.format!=='epub'?` — ${percentageLabel}%`:''}</p>}
    {!numeric&&position&&<p>{row.format==='pdf'?`${t.current} ${position.location}`:row.format==='audio'?`${t.seconds} ${position.location}`:t.position}</p>}
    {percentage!==null&&<progress className="w-full h-1.5 accent-amber-700" max={100} value={percentage} aria-label={`${percentageLabel}%`}/>}
    {row.format!=='fisico'&&!attachment&&<p>{t.missing}</p>}
   </div><div className="flex flex-wrap gap-2 mt-3">
    {(row.format==='pdf'||row.format==='epub')&&attachment&&<button className={buttonClass} style={buttonStyle} onClick={()=>setOpened({book:selected,format:row.format as 'pdf'|'epub'})}>{t.continue}</button>}
    {__AUDIOBOOK_DEV_BUILD__&&row.format==='audio'&&attachment&&<button className={buttonClass} style={buttonStyle} onClick={()=>setOpened({book:selected,format:'audio'})}>{audioMessages(locale).continue}</button>}
    {(row.format==='fisico'||row.format==='audio')&&<button className={buttonClass} style={buttonStyle} onClick={()=>void edit(selected,'update',row)}>{t.update}</button>}
    {onSelectBook&&<button className={buttonClass} onClick={()=>onSelectBook(selected)}>{t.details}</button>}
    <button className={buttonClass} onClick={()=>void edit(selected,'stop',row)}>{t.stop}</button>
   </div></PaperCard>;
 }
 if(mode==='home'&&!tracked.length)return null;
 if(mode==='navigation')return <ShelfTabButton palette={palette} onClick={onNavigate} label={t.reading} count={rows.length}/>;
 const closeReader=()=>{setOpened(undefined);changed();};
 const active=book?rows.find(r=>r.bookId===book.id):undefined;
 const selectedChoice=choices[Number(selection)];
 const editingFormat=editor?.kind==='start'?selectedChoice?.format:editor?.row?.format;
 if(mode==='actions'&&!eligible&&!error&&!editor)return null;
 return <section className={mode==='screen'?'w-full max-w-3xl mx-auto px-4 py-5 pb-28 space-y-4 font-sans':'space-y-3 font-sans'}>
  {mode!=='detail'&&mode!=='actions'&&<div className="flex justify-between items-center gap-2" style={{color:palette.textOnWood}}><h2 className="font-serif text-xl font-bold">{mode==='home'?t.continueTitle:t.reading}</h2>
   <button className={buttonClass} onClick={()=>mode==='home'?onNavigate?.():setPicker(true)}>{mode==='home'?t.reading:t.add}</button></div>}
  {mode==='actions'&&book&&eligible&&<PaperCard palette={palette}><div data-book-actions className="flex flex-col gap-3">
   <BookActionButton palette={palette} onClick={()=>void edit(book,'start',active)}>{active?t.change:t.start}</BookActionButton>
   <EpubReaderAction book={book} palette={palette} revision={revision} onClosed={changed}/>
   <PdfReaderGate book={book} palette={palette} revision={revision} onClosed={changed}/>
   <AudioPlayerGate book={book} palette={palette} revision={revision} onClosed={changed}/>
  </div></PaperCard>}
  {mode==='screen'&&!tracked.length&&<PaperCard palette={palette}><p>{t.empty}</p><button className={`${buttonClass} mt-3`} style={buttonStyle} onClick={()=>setPicker(true)}>{t.add}</button></PaperCard>}
  {mode==='home'&&!!tracked.length?<BookCarousel palette={palette}>{tracked.map(({row,book:selected})=>card(row,selected))}</BookCarousel>:mode!=='home'&&mode!=='actions'&&tracked.map(({row,book:selected})=>card(row,selected))}
  {error&&!editor&&<p role="alert" style={{color:palette.textOnWood}}>{error}</p>}
  {opened&&(opened.format==='pdf'?<PdfReaderAction key={`pdf:${opened.book.id}`} book={opened.book} palette={palette} revision={refresh} autoOpen onClosed={closeReader}/>:opened.format==='audio'?<AudioPlayerGate key={`audio:${opened.book.id}`} book={opened.book} palette={palette} autoOpen onClosed={closeReader}/>:<EpubReaderAction key={`epub:${opened.book.id}`} book={opened.book} palette={palette} autoOpen onClosed={closeReader}/>)}
  {picker&&<dialog ref={pickerDialog} onCancel={()=>setPicker(false)} onClose={()=>setPicker(false)} className="rounded-xl p-5 w-[min(92vw,36rem)] max-h-[85vh] overflow-auto" style={{backgroundColor:palette.paperSurface,color:palette.textOnPaper}}>
   <h2 className="font-serif text-xl font-bold mb-3">{t.choose}</h2><input aria-label={t.query} placeholder={t.query} value={query} onChange={e=>setQuery(e.target.value)} className="w-full border rounded p-3 mb-3"/>
   <div className="space-y-2">{books.filter(b=>`${b.titulo} ${b.autores.join(' ')}`.toLocaleLowerCase(locale).includes(query.toLocaleLowerCase(locale))).map(b=><button key={b.id} className="min-h-11 block w-full text-left rounded border p-3" onClick={()=>void edit(b,'start',rows.find(r=>r.bookId===b.id))}>{b.titulo}<span className="block text-xs">{b.autores.join(', ')}</span></button>)}</div>
   <button className={`${buttonClass} mt-3`} onClick={()=>setPicker(false)}>{t.cancel}</button></dialog>}
  {editor&&<dialog ref={dialog} onCancel={e=>{if(busy)e.preventDefault();else setEditor(undefined);}} onClose={()=>{if(!busy)setEditor(undefined);}} className="rounded-xl p-5 w-[min(92vw,32rem)] max-h-[85vh] overflow-auto" style={{backgroundColor:palette.paperSurface,color:palette.textOnPaper}}>
   <form onSubmit={e=>{e.preventDefault();void save();}} className="space-y-4"><h2 className="font-serif text-xl font-bold">{editor.kind==='stop'?t.stop:editor.kind==='update'?t.update:active?t.change:t.start}</h2><p>{editor.book.titulo}</p>
    {editor.kind==='stop'?<p>{t.stopConfirm}</p>:<>
     {editor.kind==='start'&&<label className="block">{t.change}<select value={selection} onChange={e=>{setSelection(e.target.value);setCurrent('');setTotal(choices[Number(e.target.value)]?.format==='fisico'&&Number.isSafeInteger(editor.book.paginas)&&editor.book.paginas!>0?String(editor.book.paginas):'');}} className="block w-full border rounded p-3 mt-1">{choices.map((choice,index)=><option key={index} value={index}>{choice.format==='fisico'?t.physical:choice.format==='audio'?t.audio:t[choice.format]}{choice.filename?` · ${choice.filename}`:''}</option>)}</select></label>}
     {(editor.kind==='update'||(selectedChoice?.format==='fisico'||selectedChoice?.format==='audio')&&!(editor.row?.format===selectedChoice?.format&&editor.row?.attachmentId===selectedChoice?.attachmentId))&&<><label className="block">{editingFormat==='audio'?t.seconds:t.current}<input type="number" min="0" step={editingFormat==='audio'?'any':'1'} value={current} onChange={e=>setCurrent(e.target.value)} className="block w-full border rounded p-3 mt-1"/></label>
      <label className="block">{editingFormat==='audio'?t.totalSeconds:t.total}<input type="number" min={editingFormat==='audio'?0.001:1} step={editingFormat==='audio'?'any':'1'} placeholder={t.unknown} value={total} onChange={e=>setTotal(e.target.value)} className="block w-full border rounded p-3 mt-1"/></label></>}
    </>}{error&&<p role="alert">{error}</p>}<div className="flex gap-2 justify-end"><button type="button" disabled={busy} className={buttonClass} onClick={()=>setEditor(undefined)}>{t.cancel}</button><button disabled={busy||editor.kind==='start'&&!choices.length} className={buttonClass} style={buttonStyle}>{editor.kind==='stop'?t.stop:t.save}</button></div>
   </form></dialog>}
 </section>;
}
