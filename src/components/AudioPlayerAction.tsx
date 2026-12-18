import {useContextualEntry} from './journey/ContextualEntryProvider';
import {captureAudioAnnotation} from '../services/reader/annotations';
import {useEffect,useRef,useState} from 'react';
import {App} from '@capacitor/app';
import type {Book} from '../types/book';
import type {WoodPalette} from '../theme/woodTheme';
import {useI18n} from '../i18n/I18nContext';
import {BookAttachmentRepository} from '../services/database/bookAttachmentRepository';
import {DatabaseService} from '../services/database/databaseService';
import {activeCatalogId} from '../services/library/activeCatalog';
import {Audiobook,audioAvailable,openAudiobook,type AudioState,type AudioBridge} from '../services/reader/audioAndroid';
import {audioMessages} from '../services/reader/audioMessages';
import {BookActionButton} from './BookActionButton';
import {AudioPlayerView} from './AudioPlayerView';
import {Headphones} from 'lucide-react';
export interface AudioPlayerProps {book?:Book;palette:WoodPalette;revision?:number;autoOpen?:boolean;onClosed?:()=>void}
export default function AudioPlayerAction({book,palette,revision=0,autoOpen=false,onClosed}:AudioPlayerProps){
 const{locale}=useI18n(),journey=useContextualEntry(),t=audioMessages(locale);
 const[enabled,setEnabled]=useState<boolean>(),[attachment,setAttachment]=useState<string>(),[state,setState]=useState<AudioState>({active:false});
 const[visible,setVisible]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[drag,setDrag]=useState<number>();
 const dialog=useRef<HTMLDialogElement>(null),alive=useRef(true),automatic=useRef(false),inFlight=useRef(false),confirmed=useRef(0);
 const changed=()=>window.dispatchEvent(new Event('reading-tracking-changed'));
 useEffect(()=>{alive.current=true;let remove:(()=>void)|undefined;
  void audioAvailable().then(async available=>{if(!alive.current)return;setEnabled(available);if(!available)return;
   const listener=await Audiobook.addListener('audioState',value=>{if(!alive.current)return;setState(value);if(value.error)setError(message(value.error));if(value.confirmedAt&&value.confirmedAt!==confirmed.current){confirmed.current=value.confirmedAt;changed();}});
   const app=await App.addListener('appStateChange',event=>{if(event.isActive)changed();});
   remove=()=>{void listener.remove();void app.remove();};if(!alive.current)remove();
  });return()=>{alive.current=false;remove?.();};
 },[]);
 useEffect(()=>{let valid=true;setAttachment(undefined);if(book)void new BookAttachmentRepository().getByBookId(book.id).then(rows=>{if(valid)setAttachment(rows.find(a=>a.type==='audiobook'&&['mp3','m4a','m4b'].includes(a.format))?.id);}).catch(()=>{});return()=>{valid=false;};},[book?.id,revision]);
 useEffect(()=>{if(!visible)return;dialog.current?.showModal();let valid=true;const timer=setInterval(()=>{void Audiobook.status().then(value=>{if(valid)setState(value);}).catch(()=>{if(valid)setError(t.unavailable);});},1000);return()=>{valid=false;clearInterval(timer);};},[visible,t.unavailable]);
 const message=(code:string)=>code.includes('SAVE_FAILED')?t.saveError:code.includes('DRM')?t.drm:t.unavailable;
 async function open(){if(!enabled||!book?.uuid||!attachment||inFlight.current)return;inFlight.current=true;setBusy(true);setError('');let release:(()=>void)|undefined;
  try{release=DatabaseService.getInstance().beginLibraryInteraction();const value=await openAudiobook({catalogId:activeCatalogId(),bookId:book.id,bookUuid:book.uuid,attachmentId:attachment});if(alive.current){setState(value);setVisible(true);}}
  catch(e){if(alive.current)setError(message(String(e)));}finally{release?.();inFlight.current=false;if(alive.current)setBusy(false);}}
 async function command(action:Parameters<AudioBridge['control']>[0]['action'],value?:number){if(!state.attachmentId||!state.catalogId||inFlight.current)return false;inFlight.current=true;setBusy(true);setError('');
  try{const next=await Audiobook.control({catalogId:state.catalogId,attachmentId:state.attachmentId,action,...(value===undefined?{}:{value})});if(alive.current)setState(next);changed();return true;}
  catch(e){if(alive.current)setError(message(String(e)));return false;}finally{inFlight.current=false;if(alive.current)setBusy(false);}}
 async function annotate(){
  if(!journey||!book?.uuid||!attachment||inFlight.current)return;
  inFlight.current=true;setBusy(true);setError('');
  try{const catalogId=activeCatalogId();const anchor=await captureAudioAnnotation(Audiobook,{catalogId,bookId:book.id,bookUuid:book.uuid,attachmentId:attachment},activeCatalogId);
   await journey.createEntry({catalogId,bookId:book.id,bookUuid:book.uuid,source:'audio',readingAnchor:anchor});
  }catch{if(alive.current)setError(t.unavailable);}finally{inFlight.current=false;if(alive.current)setBusy(false);}
 }
 async function close(){if(busy)return;if(state.active&&!await command('checkpoint'))return;setVisible(false);onClosed?.();changed();}
 useEffect(()=>{if(autoOpen&&enabled&&attachment&&!automatic.current){automatic.current=true;void open();}},[autoOpen,enabled,attachment]);
 if(!book||!attachment)return null;
 const progress=drag??state.position??0;
 return <div className="space-y-2"><BookActionButton palette={palette} disabled={!enabled||busy} onClick={()=>void open()}><Headphones size={20}/>{busy||enabled===undefined?t.loading:t.open}</BookActionButton>{enabled===false&&<p>{t.unavailable}</p>}{error&&!visible&&<p role="alert">{error}</p>}
 {visible&&<dialog ref={dialog} aria-label={t.open} onCancel={event=>{event.preventDefault();void close();}} className="m-auto rounded-xl p-5 w-[min(94vw,34rem)] max-h-[90vh] overflow-auto backdrop:bg-black/70" style={{backgroundColor:palette.paperSurface,color:palette.textOnPaper}}>
  <AudioPlayerView book={book} palette={palette} locale={locale} state={state} busy={busy} progress={progress} error={error||(state.error?message(state.error):'')}
   onAnnotate={journey?()=>void annotate():undefined} onDrag={setDrag} onSeek={value=>{if(drag!==undefined){setDrag(undefined);void command('seek',value);}}} command={command} onClose={()=>void close()}
   onStop={()=>void command('stop').then(ok=>{if(ok){setVisible(false);onClosed?.();}})}/>

 </dialog>}</div>;
}
