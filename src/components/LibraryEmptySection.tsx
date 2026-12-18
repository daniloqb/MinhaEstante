import {useRef,useState} from 'react';
import {useI18n} from '../i18n/I18nContext';
import type {WoodPalette} from '../theme/woodTheme';
import {PaperCard} from './PaperCard';
import {LibraryManagementConfirm} from './LibraryManagementConfirm';
import {libraryActivationAvailable,listLibraries,startEmptyLibrary} from '../services/library/androidLibrary';
import {managementMessages,managementError} from '../services/library/managementMessages';
export default function LibraryEmptySection({palette,disabled}:{palette:WoodPalette;disabled:boolean}) {
 const{locale}=useI18n(),t=managementMessages[locale];const[confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState<string>();const inFlight=useRef(false);
 if(!libraryActivationAvailable())return null;
 async function start(){if(disabled||inFlight.current)return;inFlight.current=true;setConfirm(false);setBusy(true);setError(undefined);
  try{const{selection}=await listLibraries();await startEmptyLibrary(selection);}catch(e){if(e instanceof Error&&e.message==='LIBRARY_SWITCH_REOPEN_REQUIRED')return;inFlight.current=false;setBusy(false);setError(managementError(e,locale));}}
 return <PaperCard palette={palette} elevated className="flex flex-col gap-3"><button type="button" disabled={disabled||busy} className="min-h-11 border rounded-xl p-3 font-semibold" onClick={()=>setConfirm(true)}>{t.start}</button><p className="text-sm">{t.notice}</p>{error&&<p role="alert">{error}</p>}
 {confirm&&<LibraryManagementConfirm palette={palette} title={t.start} notice={t.notice} cancel={t.cancel} confirm={t.confirm} onCancel={()=>setConfirm(false)} onConfirm={()=>void start()}/>}
 {busy&&<div role="alertdialog" aria-modal="true" className="fixed inset-0 z-[100] p-8 flex items-center justify-center bg-black/80"><p className="rounded-xl p-6" style={{backgroundColor:palette.paperSurface,color:palette.textOnPaper}}>{t.working}</p></div>}</PaperCard>;
}
