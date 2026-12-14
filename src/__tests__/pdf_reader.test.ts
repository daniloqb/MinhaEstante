import {ReadingTrackingService} from '../services/reader/ReadingTracking';
import {BookRepository} from '../services/database/bookRepository';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {TransactionalSqliteTestDatabase} from './helpers/TransactionalSqliteTestDatabase';
import {BookAttachmentRepository} from '../services/database/bookAttachmentRepository';
import {ReaderPositionRepository} from '../services/database/readerPositionRepository';
import {ReadingSessionRepository} from '../services/database/readingSessionRepository';
import {ReadingProgressRepository} from '../services/database/readingProgressRepository';
import {PdfReading,reconcilePdfSessions} from '../services/reader/PdfReading';
import {openPdfReading,type PdfReaderBridge,type ReaderEvent} from '../services/reader/android';

const files:string[]=[],dbs:TransactionalSqliteTestDatabase[]=[];
const database=(path?:string)=>{const db=new TransactionalSqliteTestDatabase(path);dbs.push(db);return db;};
const bookUuid='synthetic-pdf-book',readerId='00000000-0000-4000-8000-000000000001';
async function fixture(db=database()) {
  db.sql.prepare("INSERT INTO books (id,uuid,titulo,data_cadastro,data_atualizacao) VALUES (1,?,'PDF sintético',1,1)").run(bookUuid);
  db.sql.prepare("INSERT INTO books (id,uuid,titulo,data_cadastro,data_atualizacao) VALUES (2,'other-book','Outro',1,1)").run();
  const attachment=await new BookAttachmentRepository(db).create({bookId:1,type:'ebook',format:'pdf',filename:'synthetic.pdf',sizeBytes:100,
    storageProvider:'saf_document',storageReference:'native-owned-token',checksum:'0'.repeat(64)});
  return {db,attachment};
}
const identity=(catalogId='original')=>({catalogId,bookId:1,bookUuid});
const model=(db:TransactionalSqliteTestDatabase,catalog=()=> 'original')=>new PdfReading(db,catalog,identity(catalog()));
const snapshot=(db:TransactionalSqliteTestDatabase)=>['books','book_attachments','reader_positions','reading_sessions','reading_progress'].map(t=>db.sql.prepare(`SELECT * FROM ${t} ORDER BY id`).all());
function fakeViewer(scenario:(emit:(kind:ReaderEvent['kind'],page?:number)=>Promise<void>,request:Parameters<PdfReaderBridge['open']>[0])=>Promise<{page:number;total:number}>) {
  let listener:(e:ReaderEvent)=>void=()=>{};
  const bridge:PdfReaderBridge={
    addListener:async(_name,fn)=>{listener=fn;return {remove:async()=>{listener=()=>{};}};},
    open:vi.fn(request=>scenario(async(kind,page=1)=>{
      await listener({readerId:request.readerId,kind,page,total:12});
    },request)),savingState:vi.fn(async()=>{}),close:vi.fn(async()=>{}),
  };
  return bridge;
}
const options=(db:TransactionalSqliteTestDatabase,bridge:PdfReaderBridge,catalog=()=> 'original')=>({db,bridge,catalog,bookId:1,bookUuid,readerId,labels:{},colors:{}});
afterEach(async()=>{vi.useRealTimers();for(const db of dbs.splice(0))await db.close();for(const f of files.splice(0))rmSync(f,{recursive:true,force:true});});

describe('PDF reader: desktop SQLite and native-viewer double (not SAF/device)',()=>{
  it('opens only the selected book PDF by logical identities; opening/last page never starts tracking or changes the book',async()=>{
    const {db,attachment}=await fixture(),before=snapshot(db)[0];
    const viewer=fakeViewer(async(emit,request)=>{
      expect(request).toMatchObject({bookId:1,bookUuid,attachmentId:attachment.id,initialPage:1});
      for(const key of ['uri','storageReference','path'])expect(request).not.toHaveProperty(key);
      expect(request.catalogId).toBeUndefined();
      await emit('ready');await emit('position',12);return {page:12,total:12};
    });
    await openPdfReading(options(db,viewer));
    expect(snapshot(db)[0]).toEqual(before);
    expect(await new ReadingSessionRepository(db).getHistoryByBookId(1)).toEqual([]);
    expect(await new ReaderPositionRepository(db).getByAttachmentId(attachment.id)).toMatchObject({locationType:'pdf_page',location:'12'});
  });
  it('checkpoints while scrolling, resumes after database reopen and respects attachment replacement invalidation',async()=>{
    const directory=mkdtempSync(join(tmpdir(),'minhaestante-pdf-'));files.push(directory);
    const path=join(directory,'synthetic.sqlite'),{db,attachment}=await fixture(database(path));
    vi.useFakeTimers();
    const viewer=fakeViewer(async emit=>{
      await emit('ready');await emit('position',2);
      await vi.advanceTimersByTimeAsync(1999);
      expect(await new ReaderPositionRepository(db).getByAttachmentId(attachment.id)).toMatchObject({location:'1'});
      await emit('position',4);await vi.advanceTimersByTimeAsync(1);
      expect(await new ReaderPositionRepository(db).getByAttachmentId(attachment.id)).toMatchObject({location:'4'});
      return {page:4,total:12};
    });
    await openPdfReading(options(db,viewer));
    vi.useRealTimers();
    const reopened=database(path),second=model(reopened);
    expect((await second.load()).initialPage).toBe(4);
    second.visit(9,12);await second.finish();
    expect((await model(db).load()).initialPage).toBe(9);
    db.sql.prepare('UPDATE book_attachments SET storage_reference=?,updated_at=updated_at+1 WHERE id=?').run('replacement-token',attachment.id);
    db.sql.prepare('DELETE FROM reader_positions WHERE attachment_id=?').run(attachment.id);
    await second.finish();
    expect(await new ReaderPositionRepository(db).getByAttachmentId(attachment.id)).toBeNull();
  });
  it('reports unavailable/invalid native document without changing attachment, position, sessions or books',async()=>{
    const {db}=await fixture(),before=snapshot(db);
    const viewer=fakeViewer(async()=>{throw Error('UNAVAILABLE');});
    await expect(openPdfReading(options(db,viewer))).rejects.toThrow('UNAVAILABLE');
    expect(snapshot(db)).toEqual(before);
    const wrongBook=new PdfReading(db,()=> 'original',{...identity(),bookUuid:'wrong-uuid'});
    await expect(wrongBook.load()).rejects.toThrow('unavailable');
    const cancelled=new AbortController();cancelled.abort();
    await expect(openPdfReading({...options(db,viewer),signal:cancelled.signal})).rejects.toThrow('unavailable');
    expect(viewer.open).toHaveBeenCalledTimes(1);
    expect(snapshot(db)).toEqual(before);
  });
  it('pins catalog identity and refuses late writes after catalog changes; another catalog stays untouched',async()=>{
    const a=await fixture(),b=await fixture(),beforeB=snapshot(b.db);let catalog='catalog-a';
    const reading=model(a.db,()=>catalog);await reading.load();reading.visit(6,12);
    catalog='catalog-b';
    await expect(reading.checkpoint()).rejects.toThrow('catalog');
    expect(snapshot(b.db)).toEqual(beforeB);expect(snapshot(a.db)[2]).toEqual([]);
    const viewer=fakeViewer(async(emit,request)=>{expect(request.catalogId).toBe('catalog-b');await emit('ready',3);return {page:3,total:12};});
    await openPdfReading(options(b.db,viewer,()=>catalog));
    expect(snapshot(a.db)[2]).toEqual([]);
    expect(snapshot(b.db)[2]).toHaveLength(1);
  });
  it('updates only explicit durable tracking and reconciles historical reader segments without creating new active sessions',async()=>{
    const {db,attachment}=await fixture(),sessions=new ReadingSessionRepository(db),progress=new ReadingProgressRepository(db);
    const service=new ReadingTrackingService(db,()=> 'original');
    await service.start((await new BookRepository(db).getById(1))!,'pdf',attachment.id);
    const viewer=fakeViewer(async emit=>{
      await emit('ready',2);expect(await sessions.getActiveSession(1)).toBeNull();
      await emit('position',5);await emit('pause',5);
      expect((await service.list())[0]).toMatchObject({format:'pdf',currentValue:5,totalValue:12});
      return {page:7,total:12};
    });
    await openPdfReading(options(db,viewer));
    expect((await service.list())[0]).toMatchObject({currentValue:7});
    expect(await sessions.getHistoryByBookId(1)).toHaveLength(0);
    const old=await sessions.create({bookId:1});
    const checkpoint=await progress.saveProgress({sessionId:old.id,unit:'pages',currentValue:8,totalValue:12,source:'reader_device'});
    await reconcilePdfSessions(db,[1]);await reconcilePdfSessions(db,[1]);
    expect(await sessions.getById(old.id)).toMatchObject({status:'completed',completedAt:checkpoint.updatedAt});
    expect(await sessions.getHistoryByBookId(1)).toHaveLength(1);
    expect(await sessions.getActiveSession(1)).toBeNull();
    await service.stop((await service.list())[0].id);
    expect(await service.list()).toEqual([]);
    expect(await sessions.getById(old.id)).toMatchObject({status:'completed'});
    expect(await new ReaderPositionRepository(db).getByAttachmentId(attachment.id)).toMatchObject({location:'7'});
  });
});
