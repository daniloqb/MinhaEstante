import {useEffect,useRef} from 'react';
import type {WoodPalette} from '../theme/woodTheme';
export function LibraryManagementConfirm({palette,title,notice,name,cancel,confirm,onCancel,onConfirm}:{palette:WoodPalette;title:string;notice:string;name?:string;cancel:string;confirm:string;onCancel:()=>void;onConfirm:()=>void}) {
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const opener=document.activeElement;ref.current?.showModal();return()=>{ref.current?.close();if(opener instanceof HTMLElement&&opener.isConnected)opener.focus();};},[]);
 return <dialog ref={ref} aria-modal="true" aria-labelledby="management-title" aria-describedby="management-notice" onCancel={e=>{e.preventDefault();onCancel();}} className="m-auto max-w-lg w-[calc(100%-2rem)] rounded-xl p-5 border shadow-xl backdrop:bg-black/60" style={{backgroundColor:palette.paperSurface,color:palette.textOnPaper}}>
 <h3 id="management-title" className="font-serif text-xl font-bold">{title}</h3>{name&&<p className="my-3 font-semibold">{name}</p>}<p id="management-notice" className="my-4">{notice}</p><div className="flex gap-3"><button autoFocus className="min-h-11 border rounded-lg px-4" onClick={onCancel}>{cancel}</button><button className="min-h-11 rounded-lg px-4 font-bold" style={{backgroundColor:palette.goldPrimary,color:palette.textOnGold}} onClick={onConfirm}>{confirm}</button></div></dialog>;
}
