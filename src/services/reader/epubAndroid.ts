import { listenForAnnotations, epubAnnotation, type OnReaderAnnotation, type ReaderAnnotationBridge } from './annotations';
import {registerPlugin,type PluginListenerHandle} from '@capacitor/core';
import type {IDatabaseService} from '../database/types';
import {EpubReading,type EpubLocation} from './EpubReading';
export interface EpubReaderBridge {
  open(options:{readerId:string;catalogId?:string;bookId:number;bookUuid:string;attachmentId:string;initialCfi:string|null;labels:Record<string,string>;annotationsEnabled?:boolean}):Promise<EpubLocation|null>;
  close(options:{readerId:string}):Promise<void>;
  savingState?(options:{readerId:string;failed:boolean}):Promise<void>;
  addListener(name:'epubLocation',listener:(event:EpubLocation&{readerId:string;paused?:boolean})=>void):Promise<PluginListenerHandle>;
}
export const EpubReader=registerPlugin<EpubReaderBridge & ReaderAnnotationBridge>('EpubReader');
export class EpubSaveError extends Error {constructor(){super('SAVE_FAILED');}}
export async function openEpubReading(options:{db:IDatabaseService;catalog:()=>string;bookId:number;bookUuid:string;labels:Record<string,string>;bridge?:EpubReaderBridge;signal?:AbortSignal;onAnnotation?:OnReaderAnnotation;annotationBridge?:ReaderAnnotationBridge}) {
  const bridge=options.bridge??EpubReader,catalogId=options.catalog(),readerId=crypto.randomUUID();
  const model=new EpubReading(options.db,options.catalog,{catalogId,bookId:options.bookId,bookUuid:options.bookUuid});
  const loaded=await model.load();let queue=Promise.resolve(),timer:ReturnType<typeof setTimeout>|undefined,error:unknown,closing=false,confirmed=false,finished=false;
  const ack=(failed:boolean)=>bridge.savingState?.({readerId,failed}).catch(()=>{});
  const flush=async()=>{try{await model.checkpoint();error=undefined;await ack(false);}catch{throw new EpubSaveError();}};
  const enqueue=(fn:()=>Promise<void>)=>{queue=queue.then(fn).catch(async e=>{error=e;await ack(true);});return queue;};
  const cancelTimer=()=>{if(timer!==undefined){clearTimeout(timer);timer=undefined;}};
  const listener=await bridge.addListener('epubLocation',e=>{
    if(e.readerId!==readerId||closing)return;
    void enqueue(async()=>{
      model.visit(e);confirmed=true;
      if(e.paused){cancelTimer();await flush();}
      else if(timer===undefined)timer=setTimeout(()=>{timer=undefined;if(!closing)void enqueue(flush);},2000);
    });
  });
  let annotationListener: { remove: () => Promise<void> } | undefined;
  const abort=()=>{void bridge.close({readerId}).catch(()=>{});};options.signal?.addEventListener('abort',abort,{once:true});
  try {
    annotationListener = options.onAnnotation ? await listenForAnnotations(options.annotationBridge ?? EpubReader, readerId, options.catalog, catalogId, epubAnnotation, options.onAnnotation) : undefined;
    if(options.signal?.aborted)throw Error('CANCELLED');
    const last=await bridge.open({readerId,...(catalogId==='original'?{}:{catalogId}),bookId:options.bookId,bookUuid:options.bookUuid,
      attachmentId:loaded.attachment.id,initialCfi:loaded.initialCfi,labels:options.labels,...(options.onAnnotation ? {annotationsEnabled:true} : {})});
    closing=true;cancelTimer();await queue;
    if(last){model.visit(last);confirmed=true;}
    await flush();finished=true;if(error)throw error;
  }finally{closing=true;cancelTimer();options.signal?.removeEventListener('abort',abort);await queue;try{if(confirmed&&!finished)await flush();}finally{await listener.remove();await annotationListener?.remove();}}
}
