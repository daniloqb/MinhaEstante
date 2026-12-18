import {lazy,Suspense} from 'react';
import type {WoodPalette} from '../theme/woodTheme';
const Empty=__ATTACHMENTS_DEV_BUILD__?lazy(()=>import('./LibraryEmptySection')):null;
export function LibraryEmptyGate(props:{palette:WoodPalette;disabled:boolean}) {return Empty?<Suspense fallback={null}><Empty {...props}/></Suspense>:null;}
