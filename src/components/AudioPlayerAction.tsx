import {useEffect,useRef,useState} from 'react';
import {App} from '@capacitor/app';
import type {Book} from '../types/book';
import type {WoodPalette} from '../theme/woodTheme';
import {useI18n} from '../i18n/I18nContext';
import {BookAttachmentRepository} from '../services/database/bookAttachmentRepository';
import {DatabaseService} from '../services/database/databaseService';
import {activeCatalogId} from '../services/library/activeCatalog';
import {Audiobook,audioAvailable,openAudiobook,formatAudioTime,AUDIO_SPEEDS,type AudioState,type AudioBridge} from '../services/reader/audioAndroid';
import {audioMessages} from '../services/reader/audioMessages';
import {BookCoverView} from './BookCoverView';
export interface AudioPlayerProps {book?:Book;palette:WoodPalette;revision?:number;autoOpen?:boolean;onClosed?:()=>void}
export default function AudioPlayerAction({book,palette,revision=0,autoOpen=false,onClosed}:AudioPlayerProps){
 const{locale}=useI18n(),t=audioMessages(locale);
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
 async function close(){if(busy)return;if(state.active&&!await command('checkpoint'))return;setVisible(false);onClosed?.();changed();}
 useEffect(()=>{if(autoOpen&&enabled&&attachment&&!automatic.current){automatic.current=true;void open();}},[autoOpen,enabled,attachment]);
 if(!book||!attachment)return null;
 const button='min-h-11 rounded-lg px-3 py-2 border font-semibold disabled:opacity-50';
 const progress=drag??state.position??0;
 return <div className="space-y-2"><button type="button" disabled={!enabled||busy} className={button} style={{backgroundColor:palette.goldPrimary,color:palette.textOnGold}} onClick={()=>void open()}>{busy||enabled===undefined?t.loading:t.open}</button>{enabled===false&&<p>{t.unavailable}</p>}{error&&!visible&&<p role="alert">{error}</p>}
 {visible&&<dialog ref={dialog} aria-label={t.open} onCancel={event=>{event.preventDefault();void close();}} className="m-auto rounded-xl p-5 w-[min(94vw,34rem)] max-h-[90vh] overflow-auto backdrop:bg-black/70" style={{backgroundColor:palette.paperSurface,color:palette.textOnPaper}}>
  <div className="flex gap-4"><BookCoverView palette={palette} book={book} title={book.titulo} width={80} height={120}/><div><h2 className="font-serif text-xl font-bold">{book.titulo}</h2><p>{book.autores.join(', ')}</p></div></div>
  <p className="mt-4 tabular-nums">{formatAudioTime(progress)} / {state.duration==null?t.unknown:formatAudioTime(state.duration)}</p>
  <input aria-label={t.progress} className="w-full my-3" type="range" min="0" max={state.duration??Math.max(state.position??0,1)} step="0.1" disabled={busy||!state.ready||state.duration==null} value={progress}
   aria-valuetext={formatAudioTime(progress)} onChange={e=>setDrag(Number(e.target.value))} onPointerCancel={()=>setDrag(undefined)} onBlur={()=>{if(drag!==undefined){setDrag(undefined);void command('seek',drag);}}} onPointerUp={e=>{const target=Number(e.currentTarget.value);setDrag(undefined);void command('seek',target);}} onKeyUp={e=>{if(['ArrowLeft','ArrowRight','Home','End','PageUp','PageDown'].includes(e.key)){setDrag(undefined);void command('seek',Number(e.currentTarget.value));}}}/>
  <div className="flex flex-wrap gap-2"><button className={button} disabled={busy||!state.ready} onClick={()=>void command('back')}>{t.back}</button><button className={button} disabled={busy||!state.ready||!!state.error} onClick={()=>void command(state.playing?'pause':'play')}>{state.playing?t.pause:t.play}</button><button className={button} disabled={busy||!state.ready} onClick={()=>void command('forward')}>{t.forward}</button></div>
  <div className="flex flex-wrap gap-3 mt-4"><label>{t.speed}<select className="block border rounded p-2" disabled={busy} value={state.speed??1} onChange={e=>void command('speed',Number(e.target.value))}>{AUDIO_SPEEDS.map(v=><option key={v} value={v}>{v.toLocaleString(locale)}×</option>)}</select></label>
  <label>{t.sleep}<select className="block border rounded p-2" disabled={busy} value={state.sleepMinutes?Math.min(...[15,30,45,60].filter(v=>v>=state.sleepMinutes!)):0} onChange={e=>void command('sleep',Number(e.target.value))}>{[0,15,30,45,60].map(v=><option key={v} value={v}>{v?`${v} min`:t.off}</option>)}</select></label></div>
  {!!state.chapters?.length&&<details className="mt-4"><summary>{t.chapters}</summary><ul>{state.chapters.map(chapter=><li key={chapter.start}><button className={`${button} w-full text-left my-1`} disabled={busy} onClick={()=>void command('seek',chapter.start)}>{chapter.title||formatAudioTime(chapter.start)} · {formatAudioTime(chapter.start)}</button></li>)}</ul></details>}
  {(error||state.error)&&<p role="alert" className="my-3">{error||message(state.error!)}</p>}
  <div className="flex flex-wrap gap-2 mt-5"><button className={button} disabled={busy} onClick={()=>void close()}>{t.close}</button><button className={button} disabled={busy||!state.active} onClick={()=>void command('stop').then(ok=>{if(ok){setVisible(false);onClosed?.();}})}>{t.stop}</button></div>
 </dialog>}</div>;
}
