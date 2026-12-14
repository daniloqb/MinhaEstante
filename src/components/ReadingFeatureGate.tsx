import {lazy,Suspense,useEffect,useState} from 'react';
import {Capacitor} from '@capacitor/core';
import {attachmentsDevBuild,attachmentsDevEnabled} from '../services/storage/digital/attachmentsDevGate';
import type {ReadingAreaProps} from './ReadingArea';
const Reading=attachmentsDevBuild?lazy(()=>import('./ReadingArea')):null;
export function ReadingFeatureGate(props:ReadingAreaProps){
 const[enabled,setEnabled]=useState(false);
 useEffect(()=>{let alive=true;if(Reading&&Capacitor.getPlatform()==='android')void attachmentsDevEnabled().then(value=>{if(alive)setEnabled(value);});return()=>{alive=false;};},[]);
 return enabled&&Reading?<Suspense fallback={null}><Reading {...props}/></Suspense>:null;
}
