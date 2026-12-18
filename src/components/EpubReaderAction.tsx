import {useContextualEntry} from './journey/ContextualEntryProvider';
import {navigationMessages} from '../services/reader/navigationMessages';
import {BookActionButton} from './BookActionButton';
import {useEffect,useRef,useState} from 'react';
import {Capacitor} from '@capacitor/core';
import type {Book} from '../types/book';
import type {WoodPalette} from '../theme/woodTheme';
import {useI18n} from '../i18n/I18nContext';
import {BookAttachmentRepository} from '../services/database/bookAttachmentRepository';
import {DatabaseService} from '../services/database/databaseService';
import {activeCatalogId} from '../services/library/activeCatalog';
import {openEpubReading,EpubSaveError} from '../services/reader/epubAndroid';
import {pdfMessages} from '../services/reader/messages';
import {trackingMessages} from '../services/reader/trackingMessages';
export default function EpubReaderAction({book,palette,onClosed,revision=0,autoOpen=false}:{book:Book;palette:WoodPalette;onClosed:()=>void;revision?:number;autoOpen?:boolean}){
 const{locale,t:translations}=useI18n(),journey=useContextualEntry(),t=trackingMessages(locale);const[available,setAvailable]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const active=useRef(false),alive=useRef(true),abort=useRef<AbortController|undefined>(undefined),automatic=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;abort.current?.abort();};},[]);
 useEffect(()=>{let mounted=true;void new BookAttachmentRepository().getByBookId(book.id).then(a=>{if(mounted)setAvailable(a.some(r=>r.format==='epub'&&r.type==='ebook'));});return()=>{mounted=false;};},[book.id,revision]);
 async function open(){if(active.current||!book.uuid)return;active.current=true;setBusy(true);setError('');const controller=new AbortController();abort.current=controller;const db=DatabaseService.getInstance(),catalogId=activeCatalogId();let release:(()=>void)|undefined;
  try{release=db.beginLibraryInteraction();await openEpubReading({db,catalog:activeCatalogId,bookId:book.id,bookUuid:book.uuid,labels:{...t,addAnnotation:translations.journey.addAnnotation,...navigationMessages(locale),saveError:pdfMessages(locale).saveError},signal:controller.signal,...(journey ? {onAnnotation:async anchor=>{await journey.createEntry({catalogId,bookId:book.id,bookUuid:book.uuid!,source:'epub',readingAnchor:anchor});}} : {})});}
  catch(e){if(alive.current)setError(e instanceof EpubSaveError?pdfMessages(locale).saveError:String(e).includes('DRM')?t.drm:t.unavailable);}
  finally{release?.();active.current=false;abort.current=undefined;if(alive.current){setBusy(false);onClosed();}}
 }
 useEffect(()=>{if(autoOpen&&available&&!automatic.current){automatic.current=true;void open();}},[available,autoOpen]);
 if(!available||!Capacitor.isPluginAvailable('EpubReader'))return null;
 return <div className="flex flex-col gap-2"><BookActionButton palette={palette} disabled={busy} onClick={()=>void open()}>{busy?'…':t.openEpub}</BookActionButton>{error&&<p role="alert">{error}</p>}</div>;
}
