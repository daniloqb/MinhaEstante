import {lazy,Suspense,useEffect,useState} from 'react';
import type {WoodPalette} from '../theme/woodTheme';
import {restoredCatalogActive} from '../services/library/activeCatalog';
import {attachmentsDevEnabled} from '../services/storage/digital/attachmentsDevGate';
const History=__ATTACHMENTS_DEV_BUILD__?lazy(()=>import('./LibraryReadingHistory')):null;
export function LibraryReadingHistoryGate(props:{bookId:number;palette:WoodPalette}) {
  const [enabled,setEnabled]=useState(restoredCatalogActive());
  useEffect(()=>{let alive=true;if(History)void attachmentsDevEnabled().then(v=>{if(alive)setEnabled(v);});return()=>{alive=false;};},[]);
  return History&&enabled?<Suspense fallback={null}><History {...props}/></Suspense>:null;
}
