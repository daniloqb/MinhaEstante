import {lazy,Suspense} from 'react';
import type {WoodPalette} from '../theme/woodTheme';
const Libraries=__ATTACHMENTS_DEV_BUILD__?lazy(()=>import('./LibraryActivationSection')):null;
export function LibraryActivationGate(props:{palette:WoodPalette;disabled:boolean;onBusyChange?:(busy:boolean)=>void;secondary?:boolean}) {
  return Libraries?<Suspense fallback={null}><Libraries {...props}/></Suspense>:null;
}
