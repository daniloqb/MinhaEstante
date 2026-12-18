import {captureEpubAnnotation} from './annotation';
import ePub,{EpubCFI} from 'epubjs';
import {epubProgress,percentageTarget} from './progress';
import DOMPurify from 'dompurify';
import './reader.css';
import {createReaderOverlay,bindReadingTap} from './overlay';

const element=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const state:{cfi:string;chapter:string;percentage:number|null;sequence:number;error:string;appearance?:{font:number;lineHeight:number;theme:string}}={cfi:'',chapter:'',percentage:null,sequence:0,error:''};
(window as any).__readerState=state;
async function main(){
 const config=await (await fetch('../config.json',{cache:'no-store'})).json(),t=config.labels;
 element('title').textContent=config.title??'';
 element('back').setAttribute('aria-label',t.back);
 element('back').onclick=()=>{(window as any).__readerCloseRequested=true;};
 const overlay=createReaderOverlay(visible=>{for(const bar of document.querySelectorAll<HTMLElement>('.reader-chrome'))bar.hidden=!visible;});
 for(const bar of document.querySelectorAll<HTMLElement>('.reader-chrome')){
  bar.addEventListener('pointerdown',overlay.hold);
  for(const name of ['pointerup','pointercancel'])bar.addEventListener(name,overlay.release);
  for(const name of ['input','change','focusin','click'])bar.addEventListener(name,overlay.interact);
  bar.addEventListener('keydown',overlay.hold);bar.addEventListener('keyup',overlay.release);
 }
 bindReadingTap(document,()=>overlay.toggle());
 window.addEventListener('pagehide',()=>overlay.dispose(),{once:true});
 const jump=element<HTMLDialogElement>('jump');
 const base=new URL(config.bookUrl);
 if(base.origin!==location.origin||!base.pathname.endsWith('/book/'))throw Error('UNAVAILABLE');
 const book=ePub(config.bookUrl,{openAs:'directory',replacements:'none'});
 // Sanitize before any chapter is inserted into an iframe; its scripts remain sandboxed off as a second boundary.
 book.spine.hooks.content.register((doc:Document,section:any)=>{
  DOMPurify.sanitize(doc.documentElement,{IN_PLACE:true,WHOLE_DOCUMENT:true,
   FORBID_TAGS:['script','iframe','frame','frameset','object','embed','form','input','button','audio','video','meta','base'],FORBID_ATTR:['srcdoc','action','formaction','target']});
  const href=new URL(section.url,base);if(href.origin!==base.origin||!href.pathname.startsWith(base.pathname))throw Error('INVALID_PATH');
  const baseTag=doc.createElement('base');baseTag.setAttribute('href',href.href);doc.head.prepend(baseTag);
  const csp=doc.createElement('meta');csp.setAttribute('http-equiv','Content-Security-Policy');
  csp.setAttribute('content',"default-src 'none'; script-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; object-src 'none'; frame-src 'none'; base-uri 'self'; form-action 'none'");doc.head.prepend(csp);
  doc.querySelectorAll('a[href]').forEach(link=>{const url=new URL(link.getAttribute('href')!,href);if(url.origin!==base.origin||!url.pathname.startsWith(base.pathname))link.removeAttribute('href');});
 });
 await book.ready;
 const rendering={width:'100%',height:'100%',spread:'none',flow:'paginated',manager:'default',allowScriptedContent:false,allowPopups:false} as const;
 const rendition=book.renderTo(element('book'),rendering);
 let initial:string|undefined;
 if(config.initialCfi){try{const parsed=new EpubCFI(config.initialCfi);const section=book.spine.get(config.initialCfi);if(!section)throw Error();await section.load(book.load.bind(book));if(!parsed.toRange(section.document))throw Error();initial=config.initialCfi;}catch{initial=undefined;}}
 let preservedAnchor:string|null=initial||null;const cfi=new EpubCFI();
 rendition.hooks.content.register((contents:any)=>{contents.document.addEventListener('pointerdown',()=>{preservedAnchor=null;},{passive:true});bindReadingTap(contents.document,()=>overlay.toggle());});
 const flatten=(items:any[]):any[]=>items.flatMap(item=>[item,...flatten(item.subitems??[])]);
 const toc=flatten(book.navigation.toc);
 let annotationSequence=0;
 const annotationButton=element<HTMLButtonElement>('annotate');
 annotationButton.hidden=!config.annotationsEnabled;
 annotationButton.textContent='✎';annotationButton.setAttribute('aria-label',t.addAnnotation??'');annotationButton.title=t.addAnnotation??'';
 annotationButton.onclick=()=>{
  if((window as any).__readerAnnotationRequest)return;
  let current:unknown;try{current=rendition.currentLocation();}catch{/* Reading can still be loading. */}
  const captured=captureEpubAnnotation(current,toc);
  (window as any).__readerAnnotationRequest={...captured,sequence:++annotationSequence};overlay.pin(true);annotationButton.disabled=true;
 };
 (window as any).__readerAnnotationResume=()=>{
  (window as any).__readerAnnotationRequest=null;annotationButton.disabled=false;overlay.pin(false);annotationButton.focus();
 };
 const select=element<HTMLSelectElement>('contents');select.setAttribute('aria-label',t.contents);
 const placeholder=document.createElement('option');placeholder.textContent=t.contents;placeholder.value='';select.append(placeholder);
 for(const chapter of toc){const href=new URL(chapter.href,base);if(href.origin!==base.origin||!href.pathname.startsWith(base.pathname))continue;
  const option=document.createElement('option');option.value=chapter.href;option.textContent=chapter.label;select.append(option);}
 let indexReady=false,indexFailed=false;
 const jumpButton=element<HTMLButtonElement>('goTo'),progress=element('progress');
 const showProgress=()=>{
  const measured=indexReady&&state.cfi?epubProgress(book.locations as any,state.cfi):null;
  const percentage=measured?.percentage??null;
  if(state.percentage!==percentage){state.percentage=percentage;state.sequence++;}
  progress.textContent=measured?`${t.location} ${measured.location}/${measured.totalLocations} · ${Math.round(measured.percentage)}%`:indexReady||indexFailed?t.progressUnavailable:t.calculating;
  jumpButton.disabled=!indexReady;
 };
 rendition.on('relocated',(location:any)=>{
  if(!location?.start?.cfi)return;
  const href=location.start.href?.split('#')[0];const chapter=toc.find(item=>item.href.split('#')[0]===href);
  let confirmed=location.start.cfi;
  if(preservedAnchor){try{if(cfi.compare(preservedAnchor,location.start.cfi)<0||cfi.compare(preservedAnchor,location.end.cfi)>0)return;confirmed=preservedAnchor;}catch{preservedAnchor=null;}}
  const title=(chapter?.label??`${t.chapter} ${location.start.index+1}`).replace(/\s+/g,' ').trim().slice(0,500);
  if(state.cfi!==confirmed||state.chapter!==title)state.sequence++;
  state.cfi=confirmed;state.chapter=title;
  element('chapter').textContent=state.chapter;showProgress();
 });
 let queue=Promise.resolve();const act=(fn:()=>Promise<unknown>)=>{queue=queue.then(fn).then(()=>{}).catch(()=>{state.error='UNAVAILABLE';element('error').textContent=t.unavailable;});};
 element('previous').setAttribute('aria-label',t.previous);element('next').setAttribute('aria-label',t.next);
 const navigate=(fn:()=>Promise<unknown>)=>act(async()=>{preservedAnchor=null;return fn();});
 element('previous').onclick=()=>navigate(()=>rendition.prev());element('next').onclick=()=>navigate(()=>rendition.next());
 jumpButton.textContent=t.goTo;jumpButton.disabled=true;
 element('jumpTitle').textContent=t.goTo;element('jumpLabel').textContent=t.percentageLabel;
 element('jumpCancel').textContent=t.cancel;element('jumpGo').textContent=t.go;
 const jumpInput=element<HTMLInputElement>('jumpValue');
 jumpButton.onclick=()=>{if(!indexReady)return;jumpInput.value=String(Math.round(state.percentage??0));
  element('jumpPosition').textContent=progress.textContent;overlay.pin(true);jump.showModal();jumpInput.focus();jumpInput.select();};
 jump.addEventListener('close',()=>{overlay.pin(false);jumpButton.focus();});
 element('jumpCancel').onclick=()=>jump.close();
 element<HTMLFormElement>('jumpForm').onsubmit=event=>{event.preventDefault();
  let target:string|null=null;try{target=percentageTarget(book.locations as any,jumpInput.value);}catch{/* invalid index */}
  if(!target){jumpInput.setCustomValidity(`${t.range} 0 ${t.rangeAnd} 100`);jumpInput.reportValidity();return;}
  jumpInput.setCustomValidity('');jump.close();navigate(()=>rendition.display(target!));};
 jumpInput.oninput=()=>jumpInput.setCustomValidity('');
 select.onchange=()=>{if(select.value)navigate(()=>rendition.display(select.value));};
 element('settings').setAttribute('aria-label',t.font);element('settings').onclick=()=>{element('appearance').hidden=!element('appearance').hidden;};
 element('fontLabel').textContent=t.font;element('lineLabel').textContent=t.lineHeight;
 const theme=element<HTMLSelectElement>('theme');for(const option of [...theme.options])option.textContent=t[option.value];
 const font=element<HTMLInputElement>('font'),line=element<HTMLInputElement>('line');
 const chosen=config.appearance??{};font.value=String(Number.isFinite(chosen.font)&&chosen.font>=80&&chosen.font<=220?chosen.font:110);line.value=String(Number.isFinite(chosen.lineHeight)&&chosen.lineHeight>=1.2&&chosen.lineHeight<=2.2?chosen.lineHeight:1.6);theme.value=['light','dark','sepia'].includes(chosen.theme)?chosen.theme:'sepia';
 const themes={light:{background:'#ffffff',color:'#242424'},dark:{background:'#191919',color:'#eeeeee'},sepia:{background:'#f4eddf',color:'#33271e'}};
 for(const [name,colors] of Object.entries(themes))rendition.themes.register(name,{body:{'background-color':`${colors.background} !important`,color:`${colors.color} !important`},'p,li,div':{'line-height':'inherit !important'}});
 const appearance=async()=>{
  state.appearance={font:Number(font.value),lineHeight:Number(line.value),theme:theme.value};
  const anchor=state.cfi;preservedAnchor=anchor||preservedAnchor;rendition.themes.select(theme.value);rendition.themes.fontSize(`${font.value}%`);rendition.themes.override('line-height',line.value,true);
  const colors=themes[theme.value as keyof typeof themes];document.documentElement.style.setProperty('--paper',colors.background);document.documentElement.style.setProperty('--ink',colors.color);
  if(anchor)await rendition.display(anchor);
 };
 font.onchange=line.onchange=theme.onchange=()=>act(appearance);
 let viewport='';rendition.on('resized',(size:{width:number;height:number})=>{const next=`${size.width}:${size.height}`;if(next===viewport)return;viewport=next;if(state.cfi)act(async()=>{preservedAnchor=state.cfi;await rendition.display(preservedAnchor!);});});
 await appearance();
 overlay.show();
 try{await rendition.display(initial);}catch{preservedAnchor=null;await rendition.display();}
 showProgress();
 // Index once per opening, in epub.js's asynchronous section queue, after the first readable page.
 // No persistent index is needed for tracking: its percentage already lives in reading_tracking.
 void book.locations.generate(1600).then(()=>{
  indexReady=book.locations.length()>1;indexFailed=!indexReady;showProgress();
 }).catch(()=>{indexFailed=true;showProgress();});
}
main().catch(()=>{state.error='UNAVAILABLE';element('error').textContent='EPUB — unavailable';});
