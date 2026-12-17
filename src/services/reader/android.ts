import { listenForAnnotations, pdfAnnotation, type OnReaderAnnotation, type ReaderAnnotationBridge } from './annotations';
import {registerPlugin,type PluginListenerHandle} from '@capacitor/core';
import type {IDatabaseService} from '../database/types';
import {PdfReading,PdfReadingError,reconcilePdfSessions} from './PdfReading';

export interface ReaderEvent {readerId:string;kind:'ready'|'position'|'pause';page:number;total:number}
export interface PdfReaderBridge {
  open(options:{readerId:string;catalogId?:string;bookId:number;bookUuid:string;attachmentId:string;initialPage:number;labels:Record<string,string>;colors:Record<string,string>;annotationsEnabled?:boolean}):Promise<{page:number;total:number}>;
  addListener(name:'readerEvent',listener:(event:ReaderEvent)=>void):Promise<PluginListenerHandle>;
  savingState(options:{readerId:string;failed:boolean}):Promise<void>;
  close(options:{readerId:string}):Promise<void>;
}
export const PdfReader=registerPlugin<PdfReaderBridge & ReaderAnnotationBridge>('PdfReader');

/** One serial queue owns the visited page and all SQLite work. A throttled checkpoint
 * survives continuous scrolling; normal close/background flush and finish the segment.
 * The caller holds the existing library interaction fence for the entire promise. */
export async function openPdfReading(options:{db:IDatabaseService;catalog:()=>string;bookId:number;bookUuid:string;
  readerId:string;labels:Record<string,string>;colors:Record<string,string>;bridge?:PdfReaderBridge;signal?:AbortSignal;onAnnotation?:OnReaderAnnotation;annotationBridge?:ReaderAnnotationBridge}) {
  const bridge=options.bridge??PdfReader,catalogId=options.catalog();
  const model=new PdfReading(options.db,options.catalog,{catalogId,bookId:options.bookId,bookUuid:options.bookUuid});
  const loaded=await model.load();
  if(options.signal?.aborted)throw new PdfReadingError('unavailable');
  let queue=Promise.resolve(),timer:ReturnType<typeof setTimeout>|undefined,ready=false,failed=false,closing=false,finished=false;
  const ack=()=>bridge.savingState({readerId:options.readerId,failed}).catch(()=>{});
  const enqueue=(work:()=>Promise<void>)=>{
    queue=queue.then(work).catch(async()=>{failed=true;await ack();});
    return queue;
  };
  const flush=async()=>{await model.checkpoint();failed=false;await ack();};
  const cancelTimer=()=>{if(timer!==undefined){clearTimeout(timer);timer=undefined;}};
  const listener=await bridge.addListener('readerEvent',event=>{
    if(event.readerId!==options.readerId||closing)return;
    return enqueue(async()=>{
      if(options.catalog()!==catalogId)throw new PdfReadingError('catalog');
      model.visit(event.page,event.total);
      if(event.kind==='ready') {
        await reconcilePdfSessions(options.db,[options.bookId]);ready=true;await flush();
      } else if(!ready)return;
      if(event.kind==='pause'){cancelTimer();await model.finish();failed=false;await ack();}
      else if(!closing&&timer===undefined)timer=setTimeout(()=>{timer=undefined;if(!closing)void enqueue(flush);},2000);
    });
  });
  let annotationListener: { remove: () => Promise<void> } | undefined;
  const abort=()=>{void bridge.close({readerId:options.readerId}).catch(()=>{});};
  options.signal?.addEventListener('abort',abort,{once:true});
  try {
    annotationListener = options.onAnnotation ? await listenForAnnotations(options.annotationBridge ?? PdfReader, options.readerId, options.catalog, catalogId, pdfAnnotation, options.onAnnotation) : undefined;
    if(options.signal?.aborted)throw new PdfReadingError('unavailable');
    const last=await bridge.open({readerId:options.readerId,...(catalogId==='original'?{}:{catalogId}),
      bookId:options.bookId,bookUuid:options.bookUuid,attachmentId:loaded.attachment.id,initialPage:loaded.initialPage,
      labels:options.labels,colors:options.colors,...(options.onAnnotation ? {annotationsEnabled:true} : {})});
    closing=true;cancelTimer();await queue;
    if(!ready)throw new PdfReadingError('unavailable');
    if(ready){model.visit(last.page,last.total);try{await model.finish();failed=false;finished=true;}catch{throw new PdfReadingError('save');}}
    if(failed)throw new PdfReadingError('save');
  } finally {
    closing=true;options.signal?.removeEventListener('abort',abort);cancelTimer();await queue;
    try{if(ready&&!finished)try{await model.finish();}catch{throw new PdfReadingError('save');}}finally{await listener.remove();await annotationListener?.remove();}
  }
}
