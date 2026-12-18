import {lazy,Suspense} from 'react';
import type {AudioPlayerProps} from './AudioPlayerAction';
const Audio=__AUDIOBOOK_DEV_BUILD__?lazy(()=>import('./AudioPlayerAction')):null;
export function AudioPlayerGate(props:AudioPlayerProps){return Audio?<Suspense fallback={null}><Audio {...props}/></Suspense>:null;}
