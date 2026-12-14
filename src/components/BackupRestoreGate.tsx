import {lazy,Suspense,useEffect,useState} from 'react';
import type {ReactNode} from 'react';
import type {WoodPalette} from '../theme/woodTheme';
import {attachmentsDevEnabled} from '../services/storage/digital/attachmentsDevGate';
const DevelopmentRestore=(import.meta.env.DEV||__ATTACHMENTS_DEV_BUILD__)?lazy(()=>import('./BackupRestoreSection')):null;
export function BackupRestoreGate(props:{palette:WoodPalette;fallback:ReactNode;disabled?:boolean;onLegacyFile:(file:File)=>void;onBusyChange:(busy:boolean)=>void;onAvailable:(available:boolean)=>void}) {
  const[enabled,setEnabled]=useState(false);
  useEffect(()=>{let alive=true;if(DevelopmentRestore)void attachmentsDevEnabled().then(value=>{if(alive)setEnabled(value);});return()=>{alive=false;};},[]);
  return enabled&&DevelopmentRestore?<Suspense fallback={props.fallback}><DevelopmentRestore {...props}/></Suspense>:props.fallback;
}
