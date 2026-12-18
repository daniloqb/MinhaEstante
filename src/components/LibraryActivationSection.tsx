import {LibraryManagementConfirm} from './LibraryManagementConfirm';
import {managementMessages,managementError} from '../services/library/managementMessages';
import {useEffect,useRef,useState} from 'react';
import type {WoodPalette} from '../theme/woodTheme';
import {useI18n} from '../i18n/I18nContext';
import {BookCoverView} from './BookCoverView';
import {deleteInactiveLibrary,previewLibraryDeletion,type LibraryDeletion,activateLibrary,libraryActivationAvailable,listLibraries,previewLibrary,type LibraryPreview,type LibrarySummary} from '../services/library/androidLibrary';
import {backupPresentationMessages} from '../services/storage/backupV2/settings/presentationMessages';
import {libraryError,libraryMessages} from '../services/library/messages';

type Registry=Awaited<ReturnType<typeof listLibraries>>;
function Confirm({palette,onCancel,onConfirm,name}:{palette:WoodPalette;name:string;onCancel:()=>void;onConfirm:()=>void}) {
  const{locale}=useI18n(),t=libraryMessages[locale],dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const opener=document.activeElement;dialog.current?.showModal();return()=>{dialog.current?.close();if(opener instanceof HTMLElement&&opener.isConnected)opener.focus();};},[]);
  return <dialog ref={dialog} aria-modal="true" aria-labelledby="library-confirm-title" aria-describedby="library-confirm-notice" onCancel={e=>{e.preventDefault();onCancel();}}
    className="m-auto max-w-lg w-[calc(100%-2rem)] rounded-xl p-5 border shadow-xl backdrop:bg-black/60" style={{backgroundColor:palette.paperSurface,color:palette.textOnPaper}}>
    <h3 id="library-confirm-title" className="font-serif text-xl font-bold">{backupPresentationMessages[locale].use}</h3><p className="my-3 font-semibold">{name}</p><p id="library-confirm-notice" className="my-4">{t.notice}</p>
    <div className="flex flex-wrap gap-3"><button autoFocus type="button" className="min-h-11 border rounded-lg px-4" onClick={onCancel}>{t.cancel}</button><button data-testid="library-confirm" type="button" className="min-h-11 rounded-lg px-4 font-bold" style={{backgroundColor:palette.goldPrimary,color:palette.textOnGold}} onClick={onConfirm}>{t.confirm}</button></div>
  </dialog>;
}
export default function LibraryActivationSection({palette,disabled,targetId,resultOnly=false,onBusyChange,secondary=false}:{palette:WoodPalette;disabled:boolean;targetId?:string;resultOnly?:boolean;onBusyChange?:(busy:boolean)=>void;secondary?:boolean}) {
  const{locale}=useI18n(),t=libraryMessages[locale],ui=backupPresentationMessages[locale],m=managementMessages[locale];
  const[registry,setRegistry]=useState<Registry>(),[preview,setPreview]=useState<LibraryPreview>(),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState(false),[switching,setSwitching]=useState(false),[error,setError]=useState<string>();
  const[deleting,setDeleting]=useState<{proof:LibraryDeletion;row:LibrarySummary}>(),[deleted,setDeleted]=useState<number>();
  const request=useRef(0),inFlight=useRef(false);
  const enabled=libraryActivationAvailable();
  useEffect(()=>{if(!enabled)return;let alive=true;void listLibraries().then(r=>{if(alive)setRegistry(r);}).catch(e=>{if(alive)setError(libraryError(e,locale));});return()=>{alive=false;request.current++;};},[enabled,locale]);
  const name=(row:Pick<LibrarySummary,'id'|'kind'>)=>row.kind==='original'?t.original:row.kind==='empty'?`${m.emptyName} ${1+(registry?.catalogs.filter(x=>x.kind==='empty').sort((a,b)=>(a.restoredAt??0)-(b.restoredAt??0)).findIndex(x=>x.id===row.id)??0)}`:`${t.restored} ${1 + (registry?.catalogs.filter(x=>x.kind==='restored').sort((a,b)=>(a.restoredAt??0)-(b.restoredAt??0)||a.id.localeCompare(b.id)).findIndex(x=>x.id===row.id)??0)}`;
  useEffect(()=>{onBusyChange?.(busy||switching);return()=>onBusyChange?.(false);},[busy,switching,onBusyChange]);
  async function refresh(){if(disabled||inFlight.current)return;inFlight.current=true;setBusy(true);setError(undefined);setPreview(undefined);setConfirm(false);request.current++;
    try{setRegistry(await listLibraries());}catch(e){setError(libraryError(e,locale));}finally{inFlight.current=false;setBusy(false);}}
  async function view(id:string,use=false){if(disabled||inFlight.current)return;inFlight.current=true;const revision=++request.current;setBusy(true);setPreview(undefined);setError(undefined);setConfirm(false);
    try{const result=await previewLibrary(id);if(revision===request.current){setPreview(result);setConfirm(use);}}catch(e){if(revision===request.current)setError(libraryError(e,locale));}finally{inFlight.current=false;if(revision===request.current)setBusy(false);}}
  async function activate(){if(!registry||!preview||disabled||inFlight.current)return;inFlight.current=true;setConfirm(false);setSwitching(true);setError(undefined);
    try{await activateLibrary(preview,registry.selection,undefined,t.switching);}catch(e){if(e instanceof Error&&e.message==='LIBRARY_SWITCH_REOPEN_REQUIRED')return;setSwitching(false);setPreview(undefined);setError(libraryError(e,locale));inFlight.current=false;}}
  async function requestDelete(row:LibrarySummary){if(disabled||inFlight.current)return;inFlight.current=true;setBusy(true);setError(undefined);setDeleted(undefined);setPreview(undefined);setConfirm(false);
    try{const proof=await previewLibraryDeletion(row.id);setDeleting({proof,row});}catch(e){setError(managementError(e,locale));}finally{inFlight.current=false;setBusy(false);}}
  async function remove(){if(!registry||!deleting||disabled||inFlight.current)return;inFlight.current=true;setBusy(true);const proof=deleting.proof;setDeleting(undefined);setError(undefined);
    try{const result=await deleteInactiveLibrary(proof,registry.selection);setPreview(undefined);setRegistry(await listLibraries());setDeleted(result.bytesRemoved);}catch(e){setError(managementError(e,locale));}finally{inFlight.current=false;setBusy(false);}}
  if(!enabled)return null;
  const Root=secondary?'details':'section';
  return <Root data-library-activation className="font-sans text-sm flex flex-col gap-3" aria-busy={busy||switching} onToggle={event=>{if(secondary&&event.target===event.currentTarget&&event.currentTarget instanceof HTMLDetailsElement&&event.currentTarget.open)void refresh();}}>
      {secondary&&<summary className="min-h-11 py-3 cursor-pointer font-semibold">{ui.libraries}</summary>}
      {resultOnly&&targetId?<div className="flex flex-wrap gap-3">
        <button data-testid="library-result-view" type="button" className="min-h-11 border rounded-xl px-4 py-3" disabled={disabled||busy||!registry} onClick={()=>void view(targetId)}>{ui.view}</button>
        <button data-testid="library-result-use" type="button" className="min-h-11 rounded-xl px-4 py-3 font-semibold" style={{backgroundColor:palette.goldPrimary,color:palette.textOnGold}} disabled={disabled||busy||!registry||targetId===registry.selection.active} onClick={()=>void view(targetId,true)}>{ui.use}</button>
      </div>:<>
        {registry&&<>
          <p data-testid="active-library"><strong>{t.active}: </strong>{name({id:registry.selection.active,kind:registry.catalogs.find(x=>x.id===registry.selection.active)?.kind??'restored'})} · {t.books}: {registry.catalogs.find(r=>r.id===registry.selection.active)?.books??'—'}</p>
          {registry.selection.previous&&registry.catalogs.some(x=>x.id===registry.selection.previous)&&<button data-testid="library-previous" type="button" className="min-h-11 border rounded-lg px-3 text-left" disabled={disabled||busy} onClick={()=>void view(registry.selection.previous!,true)}>{t.previous}</button>}
          <ul className="flex flex-col gap-3">{registry.catalogs.map(row=><li key={row.id} className="border rounded-lg p-3 flex flex-col gap-2">
            <p className="font-semibold">{name(row)}{row.id===registry.selection.active?` · ${t.active}`:''}</p>
            <p>{t.books}: {row.books??'—'}</p>
            {row.restoredAt&&<p>{t.restoredAt}: {new Date(row.restoredAt).toLocaleString(locale)}</p>}
            {!row.available&&<p>{t.unavailable}</p>}
            <div className="flex flex-wrap gap-2">
              <button data-testid={`library-view-${row.id}`} type="button" className="min-h-11 border rounded-lg px-3" disabled={disabled||busy||!row.available} onClick={()=>void view(row.id)}>{t.view}</button>
              {row.available&&row.id!==registry.selection.active&&<button data-testid={`library-use-${row.id}`} type="button" className="min-h-11 border rounded-lg px-3" disabled={disabled||busy||!row.available} onClick={()=>void view(row.id,true)}>{ui.use}</button>}
              {row.available&&row.kind!=='original'&&row.id!==registry.selection.active&&<button data-testid={`library-delete-${row.id}`} type="button" className="min-h-11 border rounded-lg px-3" disabled={disabled||busy} onClick={()=>void requestDelete(row)}>{m.remove}</button>}
            </div>
            {row.kind==='original'?<p className="text-xs">{m.protected}</p>:row.id===registry.selection.active?<p className="text-xs">{m.active}</p>:!row.available?<p className="text-xs">{m.unavailable}</p>:null}
          </li>)}</ul>
        </>}
        <button type="button" className="min-h-11 border rounded-lg px-3 self-start" disabled={disabled||busy} onClick={()=>void refresh()}>{t.refresh}</button>
      </>}
      {preview&&<div data-testid="library-preview" className="border rounded-lg p-3 flex flex-col gap-3">
        <h3 className="font-bold">{name(preview.summary)}</h3><p>{t.books}: {preview.summary.books} · {preview.summary.integrity==='legacy-checked'?t.legacy:t.verified}</p>
        {preview.summary.kind!=='original'&&<><p>{t.positions}: {preview.positions} · {t.sessions}: {preview.sessions} · {t.progress}: {preview.progress}</p>
          <ul className="flex flex-col gap-3 max-h-96 overflow-auto" aria-label={ui.viewAll}>{preview.books.map(book=><li key={book.uuid} className="flex gap-3 items-center">
            <BookCoverView palette={palette} title={book.titulo} book={book} className="w-10 h-14 shrink-0"/>
            <div><p>{book.titulo}</p><p>{book.autores.join(', ')}</p>{preview.media?.filter(row=>row.bookId===book.id).map(row=><p key={row.type}>{row.format.toUpperCase()} · {row.sizeBytes.toLocaleString(locale)} B</p>)}</div>
          </li>)}</ul></>}
        {preview.summary.id!==registry?.selection.active&&<button data-testid="library-activate" type="button" className="min-h-11 rounded-lg px-4 py-3 font-semibold" style={{backgroundColor:palette.goldPrimary,color:palette.textOnGold}} disabled={disabled||busy} onClick={()=>setConfirm(true)}>{ui.use}</button>}
      </div>}
      {error&&<p role="alert">{error}</p>}{deleted!==undefined&&<p role="status">{m.deleted} {deleted.toLocaleString(locale)} B</p>}
      {deleting&&<LibraryManagementConfirm palette={palette} title={m.deleteTitle} notice={m.deleteNotice} name={`${name(deleting.row)} · ${t.books}: ${deleting.row.books??'—'}`} cancel={m.cancel} confirm={m.remove} onCancel={()=>setDeleting(undefined)} onConfirm={()=>void remove()}/>}
    {confirm&&<Confirm palette={palette} name={preview?name(preview.summary):ui.use} onCancel={()=>setConfirm(false)} onConfirm={()=>void activate()}/>}
    {switching&&<div role="alertdialog" aria-modal="true" aria-label={t.title} className="fixed inset-0 z-[100] p-8 flex items-center justify-center bg-black/80"><p className="rounded-xl p-6 max-w-md" style={{backgroundColor:palette.paperSurface,color:palette.textOnPaper}}>{t.switching}</p></div>}
  </Root>;
}
