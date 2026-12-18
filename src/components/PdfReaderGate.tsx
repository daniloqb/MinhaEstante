import {lazy,Suspense,useEffect,useState} from 'react';
import {Capacitor} from '@capacitor/core';
import type {Book} from '../types/book';
import type {WoodPalette} from '../theme/woodTheme';
import {attachmentsDevBuild,attachmentsDevEnabled} from '../services/storage/digital/attachmentsDevGate';
const Reader=attachmentsDevBuild?lazy(()=>import('./PdfReaderAction')):null;
export function PdfReaderGate(props:{book:Book;palette:WoodPalette;onClosed:()=>void;revision:number}) {
  const [enabled,setEnabled]=useState(false);
  useEffect(()=>{let alive=true;
    if(Reader&&Capacitor.getPlatform()==='android'&&Capacitor.isPluginAvailable('PdfReader'))void attachmentsDevEnabled().then(v=>{if(alive)setEnabled(v);});
    return()=>{alive=false;};
  },[]);
  return enabled&&Reader?<Suspense fallback={null}><Reader {...props}/></Suspense>:null;
}
