import {Capacitor,registerPlugin,type PluginListenerHandle} from '@capacitor/core';
export {formatAudioTime} from './audioTime';
export interface AudioState {
  active:boolean;catalogId?:string;bookId?:number;attachmentId?:string;playing?:boolean;ready?:boolean;
  position?:number;duration?:number|null;speed?:number;confirmedPosition?:number;confirmedAt?:number;error?:string|null;
  chapters?:{start:number;title:string}[];sleepMinutes?:number;
}
export interface AudioIdentity {catalogId:string;bookId:number;bookUuid:string;attachmentId:string}
export interface AudioBridge {
  available():Promise<{enabled:boolean}>;
  open(request:Omit<AudioIdentity,'catalogId'>&{catalogId?:string;interaction:'user-initiated'}):Promise<AudioState>;
  status():Promise<AudioState>;
  control(request:Pick<AudioIdentity,'catalogId'|'attachmentId'>&{action:'play'|'pause'|'back'|'forward'|'seek'|'speed'|'sleep'|'stop'|'checkpoint';value?:number}):Promise<AudioState>;
  addListener(name:'audioState',listener:(state:AudioState)=>void):Promise<PluginListenerHandle>;
}
export const Audiobook=registerPlugin<AudioBridge>('Audiobook');
export const AUDIO_SPEEDS=[.75,1,1.25,1.5,1.75,2] as const;
export async function audioAvailable(bridge=Audiobook) {
  if(Capacitor.getPlatform()!=='android'||!Capacitor.isPluginAvailable('Audiobook'))return false;
  try{return(await bridge.available()).enabled===true;}catch{return false;}
}
/** Logical identity only. Native validates catalog, file revision and managed ownership. */
export function openAudiobook(identity:AudioIdentity,bridge=Audiobook) {
  return bridge.open({bookId:identity.bookId,bookUuid:identity.bookUuid,attachmentId:identity.attachmentId,
    ...(identity.catalogId==='original'?{}:{catalogId:identity.catalogId}),interaction:'user-initiated'});
}
