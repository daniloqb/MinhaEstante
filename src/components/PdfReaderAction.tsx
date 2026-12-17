import {useContextualEntry} from './journey/ContextualEntryProvider';
import {navigationMessages} from '../services/reader/navigationMessages';
import {BookActionButton} from './BookActionButton';
import {useEffect,useRef,useState} from 'react';
import {BookOpen} from 'lucide-react';
import type {Book} from '../types/book';
import type {WoodPalette} from '../theme/woodTheme';
import {useI18n} from '../i18n/I18nContext';
import {BookAttachmentRepository} from '../services/database/bookAttachmentRepository';
import {DatabaseService} from '../services/database/databaseService';
import {activeCatalogId} from '../services/library/activeCatalog';
import {PdfReadingError} from '../services/reader/PdfReading';
import {openPdfReading} from '../services/reader/android';
import {pdfMessages} from '../services/reader/messages';

export default function PdfReaderAction({book,palette,onClosed,revision,autoOpen=false}:{book:Book;palette:WoodPalette;onClosed:()=>void;revision:number;autoOpen?:boolean}) {
  const {locale,t:translations}=useI18n(),journey=useContextualEntry(),t=pdfMessages(locale);
  const [available,setAvailable]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const automatic=useRef(false);
  const session=useRef<string|undefined>(undefined),alive=useRef(true);
  const abort=useRef<AbortController|undefined>(undefined);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;abort.current?.abort();};},[]);
  useEffect(()=>{let mounted=true;
    const refresh=()=>{void new BookAttachmentRepository().getByBookId(book.id).then(rows=>{if(mounted)setAvailable(rows.some(a=>a.type==='ebook'&&a.format==='pdf'));}).catch(()=>{});};
    refresh();return()=>{mounted=false;};
  },[book.id,revision]);
  async function open() {
    if(session.current||!book.uuid)return;
    const id=crypto.randomUUID();session.current=id;setBusy(true);setError('');
    const cancellation=new AbortController();abort.current=cancellation;
    const db=DatabaseService.getInstance(),catalogId=activeCatalogId();let release:(()=>void)|undefined;
    try {
      release=db.beginLibraryInteraction();
      await openPdfReading({db,catalog:activeCatalogId,bookId:book.id,bookUuid:book.uuid,readerId:id,labels:{...t,addAnnotation:translations.journey.addAnnotation,...navigationMessages(locale)},
        colors:{paperSurface:palette.paperSurface,textOnPaper:palette.textOnPaper},signal:cancellation.signal,...(journey ? {onAnnotation:async anchor=>{await journey.createEntry({catalogId,bookId:book.id,bookUuid:book.uuid!,source:'pdf',readingAnchor:anchor});}} : {})});
    } catch(e) {if(alive.current)setError(e instanceof PdfReadingError&&e.code==='save'?t.saveError:t.unavailable);}
    finally{release?.();session.current=undefined;abort.current=undefined;if(alive.current){setBusy(false);onClosed();}}
  }
  useEffect(()=>{if(autoOpen&&available&&!automatic.current){automatic.current=true;void open();}},[available,autoOpen]);
  if(!available)return null;
  return <div className="font-sans flex flex-col gap-2">
    <BookActionButton palette={palette} disabled={busy} onClick={()=>void open()}><BookOpen size={20}/>{busy?t.loading:t.open}</BookActionButton>
    {error&&<p role="alert" style={{color:palette.textOnPaper}}>{error}</p>}
  </div>;
}
