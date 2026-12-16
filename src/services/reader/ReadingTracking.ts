import type {IDatabaseService} from '../database/types';
import {BookRepository} from '../database/bookRepository';
import {BookAttachmentRepository} from '../database/bookAttachmentRepository';
import {ReadingSessionRepository} from '../database/readingSessionRepository';
import {ReadingProgressRepository} from '../database/readingProgressRepository';
import {ReaderPositionRepository} from '../database/readerPositionRepository';
import type {Book} from '../../types/book';
import {getBookFormats} from '../../types/book';

export type TrackedFormat='fisico'|'pdf'|'epub'|'audio';
export interface ReadingTracking {
  id:string;bookId:number;format:TrackedFormat;attachmentId:string|null;
  currentValue:number|null;totalValue:number|null;chapter:string|null;createdAt:number;updatedAt:number;
}
/** Additive, feature-scoped schema extension. No rewrite/backfill, user_version change or change to legacy migrations. */
export const READING_TRACKING_SCHEMA=`CREATE TABLE IF NOT EXISTS reading_tracking (
  id TEXT PRIMARY KEY NOT NULL,
  book_id INTEGER NOT NULL UNIQUE REFERENCES books(id) ON DELETE CASCADE,
  format TEXT NOT NULL CHECK(format IN ('fisico','pdf','epub','audio')),
  attachment_id TEXT REFERENCES book_attachments(id) ON DELETE SET NULL,
  current_value REAL,
  total_value REAL,
  chapter TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK(current_value IS NULL OR current_value >= 0),
  CHECK(total_value IS NULL OR total_value > 0),
  CHECK(current_value IS NULL OR total_value IS NULL OR current_value <= total_value)
);`;
export async function trackingExists(db:IDatabaseService) {
  return (await db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'reading_tracking';")).length>0;
}
export function trackingRow(r:any):ReadingTracking {
  return {id:String(r.id),bookId:Number(r.book_id),format:r.format,attachmentId:r.attachment_id??null,
    currentValue:r.current_value==null?null:Number(r.current_value),totalValue:r.total_value==null?null:Number(r.total_value),
    chapter:r.chapter??null,createdAt:Number(r.created_at),updatedAt:Number(r.updated_at)};
}
export async function readTrackings(db:IDatabaseService):Promise<ReadingTracking[]> {
  if(!await trackingExists(db))return [];
  return (await db.query('SELECT * FROM reading_tracking ORDER BY updated_at DESC;')).map(trackingRow);
}
export async function insertTracking(db:IDatabaseService,r:ReadingTracking) {
  await db.execute(READING_TRACKING_SCHEMA);
  await db.execute(`INSERT INTO reading_tracking (id,book_id,format,attachment_id,current_value,total_value,chapter,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?);`,[r.id,r.bookId,r.format,r.attachmentId,r.currentValue,r.totalValue,r.chapter,r.createdAt,r.updatedAt]);
}
export async function readerTrackingCheckpoint(db:IDatabaseService,bookId:number,attachmentId:string,format:'pdf'|'epub',current:number|null,total:number|null,chapter:string|null=null) {
  if(!await trackingExists(db))return;
  // An index still being prepared is not a new zero/unknown checkpoint. Keep the last measured value.
  if(format==='epub'&&current===null){
    await db.execute('UPDATE reading_tracking SET chapter=?,updated_at=? WHERE book_id=? AND attachment_id=? AND format=?;',
      [chapter,Date.now(),bookId,attachmentId,format]);return;
  }
  await db.execute(`UPDATE reading_tracking SET current_value=?,total_value=?,chapter=?,updated_at=? WHERE book_id=? AND attachment_id=? AND format=?;`,
    [current,total,chapter,Date.now(),bookId,attachmentId,format]);
}
export function validateTrackedProgress(format:TrackedFormat,current:number|null,total:number|null) {
  if(current!==null&&(!Number.isFinite(current)||current<0||format==='fisico'&&!Number.isSafeInteger(current)))throw Error('INVALID_PROGRESS');
  if(total!==null&&(!Number.isFinite(total)||total<=0||format==='fisico'&&!Number.isSafeInteger(total)))throw Error('INVALID_PROGRESS');
  if(current!==null&&total!==null&&current>total)throw Error('INVALID_PROGRESS');
}
export class ReadingTrackingService {
  constructor(private db:IDatabaseService,private catalog:()=>string,private expectedCatalog=catalog()){}
  private assertCatalog(){if(this.catalog()!==this.expectedCatalog)throw Error('CATALOG_CHANGED');}
  private async transaction<T>(work:(tx:IDatabaseService)=>Promise<T>):Promise<T> {
    this.assertCatalog();
    const run=this.db.runIsolatedInTransaction??this.db.runInTransaction;
    return run.call(this.db,async tx=>{this.assertCatalog();if(!tx)throw Error('TRANSACTION_UNAVAILABLE');return work(tx);}) as Promise<T>;
  }
  async list(){this.assertCatalog();return readTrackings(this.db);}
  private async record(tx:IDatabaseService,row:ReadingTracking,manual=false) {
    const position=!manual&&row.format==='audio'&&row.attachmentId?await new ReaderPositionRepository(tx).getByAttachmentId(row.attachmentId):null;
    const audioCheckpoint=position?.locationType==='audio_seconds'&&position.updatedAt===row.updatedAt&&Number(position.location)===row.currentValue;
    const session=await new ReadingSessionRepository(tx).recordCompleted(row.bookId);
    if(row.currentValue!==null)await new ReadingProgressRepository(tx).saveProgress({sessionId:session.id,
      unit:row.format==='audio'?'seconds':row.format==='epub'?'percentage':'pages',currentValue:row.currentValue,totalValue:row.totalValue,
      source:row.format==='fisico'||row.format==='audio'&&!audioCheckpoint?'manual':'reader_device'});
  }
  async formats(book:Book) {
    this.assertCatalog();
    const attachments=await new BookAttachmentRepository(this.db).getByBookId(book.id);
    return [
      ...(getBookFormats(book).includes('fisico')?[{format:'fisico' as const,attachmentId:null,filename:null}]:[]),
      ...attachments.map(a=>({format:(a.type==='audiobook'?'audio':a.format) as TrackedFormat,attachmentId:a.id,filename:a.filename})),
    ];
  }
  async start(book:Book,format:TrackedFormat,attachmentId:string|null,current:number|null=null,total:number|null=null) {
    validateTrackedProgress(format,current,total);
    return this.transaction(async tx=>{
      const actual=await new BookRepository(tx).getById(book.id);
      if(!actual||actual.uuid!==book.uuid)throw Error('BOOK_CHANGED');
      const formats=await new ReadingTrackingService(tx,this.catalog,this.expectedCatalog).formats(actual);
      if(!formats.some(f=>f.format===format&&f.attachmentId===attachmentId))throw Error('FORMAT_UNAVAILABLE');
      const existing=(await readTrackings(tx)).find(r=>r.bookId===book.id);
      if(existing&&existing.format===format&&existing.attachmentId===attachmentId)return existing;
      if(format==='audio'&&attachmentId&&current===null) {
        const position=await new ReaderPositionRepository(tx).getByAttachmentId(attachmentId);
        const seconds=position?.locationType==='audio_seconds'?Number(position.location):NaN;
        if(Number.isFinite(seconds)&&seconds>=0&&(total===null||seconds<=total))current=seconds;
      }
      const now=Date.now();
      const row:ReadingTracking={id:crypto.randomUUID(),bookId:book.id,format,attachmentId,currentValue:current,totalValue:total,chapter:null,createdAt:now,updatedAt:now};
      // Switching the selected format preserves digital positions and historical sessions.
      if(existing){await this.record(tx,existing);await tx.execute('DELETE FROM reading_tracking WHERE book_id=?;',[book.id]);}
      await insertTracking(tx,row);return row;
    });
  }
  async update(id:string,current:number,total:number|null) {
    await this.transaction(async tx=>{
      const row=(await readTrackings(tx)).find(r=>r.id===id);if(!row)throw Error('TRACKING_CHANGED');
      if(row.format!=='fisico'&&row.format!=='audio')throw Error('MANUAL_UNAVAILABLE');
      validateTrackedProgress(row.format,current,total);
      await tx.execute('UPDATE reading_tracking SET current_value=?,total_value=?,updated_at=? WHERE id=?;',[current,total,Date.now(),id]);
      // A manual update is a completed event, not a session that stays active for weeks.
      await this.record(tx,{...row,currentValue:current,totalValue:total},true);
    });
  }
  async stop(id:string){await this.transaction(async tx=>{const row=(await readTrackings(tx)).find(r=>r.id===id);if(row){await this.record(tx,row);await tx.execute('DELETE FROM reading_tracking WHERE id=?;',[id]);}});}
}
