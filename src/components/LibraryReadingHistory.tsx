import {useEffect,useState} from 'react';
import type {WoodPalette} from '../theme/woodTheme';
import {useI18n} from '../i18n/I18nContext';
import {PaperCard} from './PaperCard';
import {DatabaseService} from '../services/database/databaseService';
import {BookAttachmentRepository} from '../services/database/bookAttachmentRepository';
import {ReaderPositionRepository} from '../services/database/readerPositionRepository';
import {ReadingSessionRepository} from '../services/database/readingSessionRepository';
import {ReadingProgressRepository} from '../services/database/readingProgressRepository';
import {libraryMessages} from '../services/library/messages';
import type {ReaderPosition,ReadingSession,ReadingProgress} from '../types/digitalMedia';
export default function LibraryReadingHistory({bookId,palette}:{bookId:number;palette:WoodPalette}) {
  const{locale}=useI18n(),t=libraryMessages[locale];
  const[rows,setRows]=useState<{positions:(ReaderPosition&{filename:string})[];sessions:(ReadingSession&{progress:ReadingProgress|null})[]}>(),[failed,setFailed]=useState(false);
  useEffect(()=>{let alive=true;setRows(undefined);setFailed(false);
    void DatabaseService.getInstance().readInSnapshot(async db=>{
      const attachments=await new BookAttachmentRepository(db).getByBookId(bookId);
      const positions=(await Promise.all(attachments.map(async a=>{const p=await new ReaderPositionRepository(db).getByAttachmentId(a.id);return p?{...p,filename:a.filename}:null;}))).filter(p=>p!==null);
      const history=await new ReadingSessionRepository(db).getHistoryByBookId(bookId);
      const sessions=await Promise.all(history.map(async s=>({...s,progress:await new ReadingProgressRepository(db).getBySessionId(s.id)})));
      return{positions,sessions};
    }).then(r=>{if(alive)setRows(r);}).catch(()=>{if(alive)setFailed(true);});return()=>{alive=false;};
  },[bookId]);
  return <PaperCard palette={palette} elevated className="flex flex-col gap-3 font-sans text-sm">
    <h2 className="font-serif text-xl font-bold">{t.history}</h2><p>{t.mediaLimit}</p>
    {failed&&<p role="alert">{t.unavailable}</p>}
    {rows&&<><h3 className="font-bold">{t.positions}</h3>{!rows.positions.length&&<p>{t.empty}</p>}
      {rows.positions.map(p=><p key={p.id}>{p.filename} · {t.position}: {p.location} · {new Date(p.updatedAt).toLocaleString(locale)}</p>)}
      <h3 className="font-bold">{t.sessions}</h3>{!rows.sessions.length&&<p>{t.empty}</p>}
      {rows.sessions.map(s=><div key={s.id} className="border rounded-lg p-3"><p>{s.status==='active'?t.activeSession:s.status==='completed'?t.completed:t.abandoned} · {new Date(s.startedAt).toLocaleString(locale)}</p>
        {s.progress&&<p>{t.progress}: {s.progress.currentValue}{s.progress.totalValue!=null?` / ${s.progress.totalValue}`:''} {t[s.progress.unit]}</p>}
      </div>)}
    </>}
  </PaperCard>;
}
