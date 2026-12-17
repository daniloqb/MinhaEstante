import { useEffect, useRef, useState } from 'react';
import type { Book } from '../../types/book';
import type { EntryLink, PersonalEntry } from '../../types/personalEntry';
import type { PersonalEntryService } from '../../services/journey/PersonalEntryService';
import type { WoodPalette } from '../../theme/woodTheme';
import { activeCatalogId } from '../../services/library/activeCatalog';
import { entriesChanged } from '../../services/journey/context';
import { useI18n } from '../../i18n/I18nContext';
import { LibraryManagementConfirm } from '../LibraryManagementConfirm';
import { ConnectIdeaDialog, connectionError, type ConnectionErrorKey } from './ConnectIdeaDialog';

interface ConnectedIdea { link: EntryLink; entry: PersonalEntry; book: string }
export function EntryConnections({ entry, books, palette, service, catalogId, onOpenEntry, disabled = false }: {
  entry:PersonalEntry; books:Book[]; palette:WoodPalette; service:Partial<PersonalEntryService>; catalogId:string; onOpenEntry:(uuid:string)=>Promise<void>; disabled?:boolean;
}) {
  const {t}=useI18n(), j=t.journey;
  const [rows,setRows]=useState<ConnectedIdea[]>([]), [total,setTotal]=useState(0), [limit,setLimit]=useState(20);
  const [revision,setRevision]=useState(0), [loading,setLoading]=useState(true), [failed,setFailed]=useState(false), [picker,setPicker]=useState(false);
  const [removing,setRemoving]=useState<EntryLink|null>(null), [error,setError]=useState<ConnectionErrorKey|null>(null), [saving,setSaving]=useState(false);
  const alive=useRef(true), busy=useRef(false);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useEffect(()=>{setLimit(20);setPicker(false);setRemoving(null);setError(null);},[entry.uuid]);
  useEffect(()=>{const changed=()=>setRevision(value=>value+1);window.addEventListener('personal-entries-changed',changed);return()=>window.removeEventListener('personal-entries-changed',changed);},[]);
  useEffect(()=>{
    let current=true;setLoading(true);setFailed(false);setRows([]);
    if(!service.listConnections){setLoading(false);return;}
    void service.listConnections(entry.uuid).then(async links=>{
      const sorted=links.sort((a,b)=>b.createdAt-a.createdAt||a.uuid.localeCompare(b.uuid));
      const result=await Promise.all(sorted.slice(0,limit).map(async link=>{
        const other=link.sourceUuid===entry.uuid?link.targetUuid:link.sourceUuid;
        const related=await service.get?.(other);if(!related)return null;
        const linked=await service.listBooks?.(other)??[];const primary=linked.find(item=>item.isPrimary)??linked[0];
        return {link,entry:{...related,body:related.body.slice(0,260)},book:books.find(book=>book.uuid===primary?.bookUuid)?.titulo??''};
      }));
      if(current&&alive.current&&activeCatalogId()===catalogId){setRows(result.filter((item):item is ConnectedIdea=>item!==null));setTotal(sorted.length);setLoading(false);}
    }).catch(()=>{if(current&&alive.current&&activeCatalogId()===catalogId){setFailed(true);setLoading(false);}});
    return()=>{current=false;};
  },[entry.uuid,service,books,catalogId,limit,revision]);
  const remove=async()=>{
    if(!removing||busy.current||!service.disconnect||activeCatalogId()!==catalogId)return;
    busy.current=true;setSaving(true);setError(null);
    try{await service.disconnect(removing.uuid);if(alive.current&&activeCatalogId()===catalogId){setRemoving(null);entriesChanged();}}
    catch(reason){if(alive.current&&activeCatalogId()===catalogId)setError(connectionError(reason));}
    finally{busy.current=false;if(alive.current)setSaving(false);}
  };
  if(!service.listConnections)return null;
  const groups=[['inspiredBy',rows.filter(row=>row.link.relation==='inspired_by'&&row.link.sourceUuid===entry.uuid)],['inspiredOthers',rows.filter(row=>row.link.relation==='inspired_by'&&row.link.targetUuid===entry.uuid)],['relatedTo',rows.filter(row=>row.link.relation==='related')]] as const;
  return <section className="mt-5 pt-4 border-t" style={{borderColor:palette.paperBorder}} aria-label={j.connections}>
    <h3 className="font-serif font-bold text-xl mb-2">{j.connections}</h3>
    {loading&&<p role="status" className="text-sm">{t.common.loading}</p>}
    {failed&&<p role="alert" className="text-sm">{j.loadError}<button className="min-h-11 ml-2 underline" onClick={()=>setRevision(value=>value+1)}>{j.retry}</button></p>}
    {!loading&&!failed&&rows.length===0&&<p className="text-sm" style={{color:palette.textSecondaryOnPaper}}>{j.noConnections}</p>}
    {groups.map(([label,items])=>items.length>0&&<div key={label} className="mt-3"><h4 className="font-semibold text-sm mb-2">{j[label]}</h4><div className="flex flex-col gap-2">{items.map(row=><div key={row.link.uuid} className="rounded-lg border p-3" style={{borderColor:palette.paperBorder,backgroundColor:palette.paperSurfaceElevated}}>
      <button disabled={disabled||saving} className="w-full text-left" onClick={()=>void onOpenEntry(row.entry.uuid)} aria-label={`${j.openIdea} · ${j[row.entry.type]}`}><span className="text-xs font-semibold">{j[row.entry.type]}{row.link.relation==='related'?` · ${row.link.sourceUuid===entry.uuid?j.outgoingConnection:j.incomingConnection}`:''}</span><span className="block text-sm my-1 whitespace-pre-wrap break-words line-clamp-3">{row.entry.body}</span>{row.book&&<span className="block text-xs">{row.book}</span>}<span className="block text-sm underline min-h-11 pt-3">{j.openIdea}</span></button>
      {service.disconnect&&<button disabled={disabled||saving} className="min-h-11 text-xs underline" onClick={()=>{setError(null);setRemoving(row.link);}}>{j.removeConnection}</button>}
    </div>)}</div></div>)}
    {total>limit&&<button className="min-h-11 underline text-sm" onClick={()=>setLimit(value=>value+20)}>{j.loadMore}</button>}
    {service.connect&&service.list&&<button disabled={disabled||saving} className="min-h-11 mt-3 px-3 rounded-lg border font-semibold text-sm" onClick={()=>setPicker(true)}>{j.connectIdea}</button>}
    {picker&&<ConnectIdeaDialog entry={entry} books={books} palette={palette} service={service} catalogId={catalogId} onClose={()=>setPicker(false)}/>}
    {removing&&<LibraryManagementConfirm palette={palette} title={j.removeConnection} notice={`${j.removeConnectionNotice}${error?` ${j[error]}`:''}`} cancel={t.common.cancel} confirm={saving?j.saving:j.removeConnection} onCancel={()=>{if(!busy.current)setRemoving(null);}} onConfirm={()=>void remove()}/>}
  </section>;
}
