import {JOURNEY_TRANSLATIONS} from '../i18n/journey';
import {Pause,Play,RotateCcw,RotateCw,Headphones,NotebookPen} from 'lucide-react';
import type {Book} from '../types/book';
import type {WoodPalette} from '../theme/woodTheme';
import type {LocaleId} from '../i18n/types';
import {AUDIO_SPEEDS,type AudioState,type AudioBridge} from '../services/reader/audioAndroid';
import {formatAudioTime} from '../services/reader/audioTime';
import {audioMessages} from '../services/reader/audioMessages';
import {BookCoverView} from './BookCoverView';

type Command=(action:Parameters<AudioBridge['control']>[0]['action'],value?:number)=>unknown;
export function AudioPlayerView({book,palette,locale,state,busy,progress,error,onDrag,onSeek,command,onClose,onStop,onAnnotate}:{
 book:Book;palette:WoodPalette;locale:LocaleId;state:AudioState;busy:boolean;progress:number;error:string;
 onDrag:(value:number|undefined)=>void;onSeek:(value:number)=>void;command:Command;onClose:()=>void;onStop:()=>void;onAnnotate?:()=>void;
}) {
 const t=audioMessages(locale);
 const button='min-h-11 rounded-lg px-3 py-2 border text-sm font-semibold disabled:opacity-50';
 const chapter=state.chapters?.filter(ch=>ch.start<=progress).at(-1);
 return <>
  <header className="flex flex-col items-center gap-4 text-center px-3 pt-2 pb-6">
   <span className="inline-flex items-center gap-2 text-xs font-semibold opacity-80"><Headphones size={16}/>{t.open}</span>
   <BookCoverView palette={palette} book={book} title={book.titulo} author={book.autores[0]} width="min(44vw, 176px)" height="min(66vw, 264px)" className="shadow-xl"/>
   <div className="max-w-full"><h2 className="font-serif text-2xl font-bold leading-tight break-words">{book.titulo}</h2><p className="mt-2 text-sm opacity-80">{book.autores.join(', ')}</p>
    {chapter?.title&&<p className="mt-2 text-xs opacity-75">{chapter.title}</p>}</div>
  </header>
  <section aria-label={t.progress} className="rounded-xl border p-4" style={{backgroundColor:palette.paperSurfaceElevated,borderColor:`${palette.woodBorder}40`}}>
   <input aria-label={t.progress} className="block w-full h-8 cursor-pointer" style={{accentColor:palette.goldPrimary}} type="range" min="0" max={state.duration??Math.max(state.position??0,1)} step="0.1" disabled={busy||!state.ready||state.duration==null} value={progress}
    aria-valuetext={formatAudioTime(progress)} onChange={e=>onDrag(Number(e.target.value))} onPointerCancel={()=>onDrag(undefined)} onBlur={e=>onSeek(Number(e.currentTarget.value))} onPointerUp={e=>onSeek(Number(e.currentTarget.value))} onKeyUp={e=>{if(['ArrowLeft','ArrowRight','Home','End','PageUp','PageDown'].includes(e.key))onSeek(Number(e.currentTarget.value));}}/>
   <div className="flex justify-between gap-3 text-xs tabular-nums opacity-80"><span>{formatAudioTime(progress)}</span><span>{state.duration==null?t.unknown:formatAudioTime(state.duration)}</span></div>
   <div className="flex items-center justify-center gap-6 py-5">
    <button type="button" aria-label={t.back} title={t.back} className="flex flex-col items-center justify-center min-h-12 min-w-12 gap-1 rounded-full disabled:opacity-50" disabled={busy||!state.ready} onClick={()=>command('back')}><RotateCcw size={24}/><span className="text-xs tabular-nums">15</span></button>
    <button type="button" aria-label={state.playing?t.pause:t.play} title={state.playing?t.pause:t.play} className="h-20 w-20 shrink-0 rounded-full flex items-center justify-center shadow-md disabled:opacity-50" style={{backgroundColor:palette.goldPrimary,color:palette.textOnGold}} disabled={busy||!state.ready||!!state.error} onClick={()=>command(state.playing?'pause':'play')}>{state.playing?<Pause size={32} fill="currentColor"/>:<Play size={32} fill="currentColor" className="ml-1"/>}</button>
    <button type="button" aria-label={t.forward} title={t.forward} className="flex flex-col items-center justify-center min-h-12 min-w-12 gap-1 rounded-full disabled:opacity-50" disabled={busy||!state.ready} onClick={()=>command('forward')}><RotateCw size={24}/><span className="text-xs tabular-nums">15</span></button>
   </div>
   <div className="grid grid-cols-2 gap-3 text-xs">
    <label className="min-w-0">{t.speed}<select className="block w-full min-h-11 mt-1 border rounded-lg p-2 text-sm" style={{backgroundColor:palette.paperSurface}} disabled={busy} value={state.speed??1} onChange={e=>command('speed',Number(e.target.value))}>{AUDIO_SPEEDS.map(v=><option key={v} value={v}>{v.toLocaleString(locale)}×</option>)}</select></label>
    <label className="min-w-0">{t.sleep}<select className="block w-full min-h-11 mt-1 border rounded-lg p-2 text-sm" style={{backgroundColor:palette.paperSurface}} disabled={busy} value={state.sleepMinutes?Math.min(...[15,30,45,60].filter(v=>v>=state.sleepMinutes!)):0} onChange={e=>command('sleep',Number(e.target.value))}>{[0,15,30,45,60].map(v=><option key={v} value={v}>{v?`${v} min`:t.off}</option>)}</select></label>
   </div>
  </section>
  {onAnnotate&&<button className={`${button} flex items-center justify-center gap-2 mt-4 w-full`} disabled={busy||!state.active} onClick={onAnnotate}><NotebookPen size={18}/>{JOURNEY_TRANSLATIONS[locale].addAnnotation}</button>}
  {!!state.chapters?.length&&<details className="mt-4"><summary className="min-h-11 py-3 cursor-pointer font-semibold text-sm">{t.chapters}</summary><ul>{state.chapters.map(ch=><li key={ch.start}><button className={`${button} w-full text-left my-1`} disabled={busy} onClick={()=>command('seek',ch.start)}>{ch.title||formatAudioTime(ch.start)} · {formatAudioTime(ch.start)}</button></li>)}</ul></details>}
  {error&&<p role="alert" className="my-3">{error}</p>}
  <footer className="flex flex-col gap-2 mt-4"><button className={button} disabled={busy} onClick={onClose}>{t.close}</button><button className={`${button} border-transparent opacity-80`} disabled={busy||!state.active} onClick={onStop}>{t.stop}</button></footer>
 </>;
}
