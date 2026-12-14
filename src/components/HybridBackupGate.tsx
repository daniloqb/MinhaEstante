import {lazy,Suspense,useEffect,useState,type ReactNode} from 'react';
import {Capacitor} from '@capacitor/core';
import {attachmentsDevBuild,attachmentsDevEnabled} from '../services/storage/digital/attachmentsDevGate';
import type {HybridBackupSectionProps} from './HybridBackupSection';
const Hybrid=attachmentsDevBuild?lazy(()=>import('./HybridBackupSection')):null;
export function HybridBackupGate({fallback,...props}:HybridBackupSectionProps&{fallback:ReactNode}){
 const[enabled,setEnabled]=useState<boolean>();
 const android=!!Hybrid&&Capacitor.getPlatform()==='android';
 useEffect(()=>{let alive=true;if(android)void attachmentsDevEnabled().then(value=>{if(alive)setEnabled(value);});return()=>{alive=false;};},[android]);
 if(!android||enabled===false)return <>{fallback}</>;
 return enabled&&Hybrid?<Suspense fallback={null}><Hybrid {...props}/></Suspense>:null;
}
