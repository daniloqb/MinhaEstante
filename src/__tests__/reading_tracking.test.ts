import {afterEach,describe,it,expect} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {TransactionalSqliteTestDatabase} from './helpers/TransactionalSqliteTestDatabase';
import {BookRepository} from '../services/database/bookRepository';
import {BookAttachmentRepository} from '../services/database/bookAttachmentRepository';
import {ReaderPositionRepository} from '../services/database/readerPositionRepository';
import {ReadingSessionRepository} from '../services/database/readingSessionRepository';
import {ReadingTrackingService,readTrackings} from '../services/reader/ReadingTracking';
import {formatTrackingPercentage} from '../services/reader/trackingMessages';
import {EpubReading} from '../services/reader/EpubReading';
import {openEpubReading,type EpubReaderBridge} from '../services/reader/epubAndroid';

const dbs:TransactionalSqliteTestDatabase[]=[],folders:string[]=[];
async function fixture(path?:string){const db=new TransactionalSqliteTestDatabase(path);dbs.push(db);
 db.sql.prepare("INSERT INTO books (id,uuid,titulo,paginas,formatos_json,status_leitura,data_cadastro,data_atualizacao) VALUES (1,'tracking-book','Livro sintetico',200,'[\"fisico\",\"ebook\"]','quero_ler',1,1)").run();
 return {db,book:(await new BookRepository(db).getById(1))!,service:new ReadingTrackingService(db,()=> 'catalog-a')};
}
afterEach(async()=>{for(const db of dbs.splice(0))await db.close();for(const dir of folders.splice(0))rmSync(dir,{recursive:true,force:true});});
describe('5.1B durable tracking: real desktop SQLite; not native device validation',()=>{
 it('physical tracking is unique, validates progress and persists without any attachment or active technical session',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'minhaestante-tracking-'));folders.push(dir);const path=join(dir,'test.sqlite');const{db,book,service}=await fixture(path);
  db.failCommit=true;await expect(service.start(book,'fisico',null)).rejects.toThrow('Synthetic commit failure');
  expect(db.sql.prepare("SELECT name FROM sqlite_master WHERE name='reading_tracking'").all()).toHaveLength(0);db.failCommit=false;
  const row=await service.start(book,'fisico',null);
  expect(()=>db.sql.prepare("INSERT INTO reading_tracking SELECT 'duplicate',book_id,format,attachment_id,current_value,total_value,chapter,created_at,updated_at FROM reading_tracking").run()).toThrow('UNIQUE');
  expect((await service.start(book,'fisico',null)).id).toBe(row.id);
  await service.update(row.id,25,200);const initial=(await service.list())[0];
  expect(formatTrackingPercentage(initial.currentValue!/initial.totalValue!*100,'pt-BR')).toBe('12,5');
  await service.update(row.id,80,200);const advanced=(await service.list())[0];
  expect(formatTrackingPercentage(advanced.currentValue!/advanced.totalValue!*100,'pt-BR')).toBe('40');
  await service.update(row.id,84,200);expect((await service.list())[0]).toMatchObject({currentValue:84,totalValue:200});
  await expect(service.update(row.id,-1,200)).rejects.toThrow();await expect(service.update(row.id,1.5,200)).rejects.toThrow();await expect(service.update(row.id,201,200)).rejects.toThrow();
  const reopened=new TransactionalSqliteTestDatabase(path);dbs.push(reopened);expect((await readTrackings(reopened))[0].currentValue).toBe(84);
  expect(await new BookAttachmentRepository(db).getByBookId(1)).toEqual([]);expect(await new ReadingSessionRepository(db).getActiveSession(1)).toBeNull();
  expect((await new BookRepository(db).getById(1))!.status_leitura).toBe('quero_ler');
  await service.update(row.id,90,null);expect((await service.list())[0].totalValue).toBeNull();
  const audio=await new BookAttachmentRepository(db).create({bookId:1,type:'audiobook',format:'mp3',filename:'test.mp3',sizeBytes:1,storageProvider:'saf_document',storageReference:'audio-owned'});
  const listening=await service.start(book,'audio',audio.id);await service.update(listening.id,90.5,null);
  expect((await service.list())[0]).toMatchObject({format:'audio',currentValue:90.5,totalValue:null});
 });
 it('switching and stopping preserve book, files, independent positions and completed history',async()=>{
  const{db,book,service}=await fixture();const row=await service.start(book,'fisico',null);await service.update(row.id,20,200);
  const attachment=await new BookAttachmentRepository(db).create({bookId:1,type:'ebook',format:'epub',filename:'synthetic.epub',sizeBytes:123,storageProvider:'saf_document',storageReference:'opaque-owned'});
  await new ReaderPositionRepository(db).savePosition({attachmentId:attachment.id,locationType:'epub_cfi',location:'epubcfi(/6/2!/4/2/1:5)'});
  const tracked=await service.start(book,'epub',attachment.id);expect(await service.list()).toHaveLength(1);expect(tracked.format).toBe('epub');
  await service.stop(tracked.id);expect(await service.list()).toEqual([]);
  expect(await new BookRepository(db).getById(1)).toEqual(book);expect(await new BookAttachmentRepository(db).getById(attachment.id)).toEqual(attachment);
  expect((await new ReaderPositionRepository(db).getByAttachmentId(attachment.id))!.location).toContain('epubcfi(');
  expect(await new ReadingSessionRepository(db).getHistoryByBookId(1)).toHaveLength(3);
 });
 it('EPUB opens and checkpoints without tracking, resumes CFI, and updates only an explicitly tracked book',async()=>{
  const{db,book,service}=await fixture();const attachment=await new BookAttachmentRepository(db).create({bookId:1,type:'ebook',format:'epub',filename:'test.epub',sizeBytes:123,storageProvider:'saf_document',storageReference:'owned'});
  const identity={catalogId:'catalog-a',bookId:1,bookUuid:book.uuid!};const model=new EpubReading(db,()=> 'catalog-a',identity);
  expect((await model.load()).initialCfi).toBeNull();model.visit({cfi:'epubcfi(/6/2!/4/2/1:5)',chapter:'Capitulo 1',percentage:null});await model.checkpoint();
  expect(await service.list()).toEqual([]);expect(await new ReadingSessionRepository(db).getHistoryByBookId(1)).toEqual([]);
  const reopened=new EpubReading(db,()=> 'catalog-a',identity);expect((await reopened.load()).initialCfi).toBe('epubcfi(/6/2!/4/2/1:5)');
  await service.start(book,'epub',attachment.id);reopened.visit({cfi:'epubcfi(/6/4!/4/2/1:9)',chapter:'Capitulo 2',percentage:null});await reopened.checkpoint();
  expect((await service.list())[0]).toMatchObject({chapter:'Capitulo 2',currentValue:null,totalValue:null});
  db.sql.prepare('UPDATE book_attachments SET storage_reference=?,updated_at=updated_at+1 WHERE id=?').run('replacement',attachment.id);
  db.sql.prepare('DELETE FROM reader_positions WHERE attachment_id=?').run(attachment.id);
  await expect(reopened.checkpoint()).rejects.toThrow('ATTACHMENT_CHANGED');expect(await new ReaderPositionRepository(db).getByAttachmentId(attachment.id)).toBeNull();
 });
 it('catalog changes reject both tracking mutations and late EPUB writes',async()=>{
  const{db,book}=await fixture();let catalog='catalog-a';const service=new ReadingTrackingService(db,()=>catalog);
  const attachment=await new BookAttachmentRepository(db).create({bookId:1,type:'ebook',format:'epub',filename:'test.epub',sizeBytes:1,storageProvider:'saf_document',storageReference:'owned'});
  const model=new EpubReading(db,()=>catalog,{catalogId:catalog,bookId:1,bookUuid:book.uuid!});await model.load();model.visit({cfi:'epubcfi(/6/2!/4/2)',chapter:'Test',percentage:null});
  catalog='catalog-b';await expect(service.start(book,'fisico',null)).rejects.toThrow('CATALOG_CHANGED');await expect(model.checkpoint()).rejects.toThrow('CATALOG_CHANGED');
  expect(await readTrackings(db)).toEqual([]);expect(await new ReaderPositionRepository(db).getByAttachmentId(attachment.id)).toBeNull();
 });
 it('EPUB bridge receives logical identities only and flushes the last confirmed CFI on close',async()=>{
  const{db,book}=await fixture();await new BookAttachmentRepository(db).create({bookId:1,type:'ebook',format:'epub',filename:'test.epub',sizeBytes:1,storageProvider:'saf_document',storageReference:'private-token'});
  let listener:Parameters<EpubReaderBridge['addListener']>[1]=()=>{};
  const location={cfi:'epubcfi(/6/2!/4/2/1:7)',chapter:'Synthetic chapter',percentage:null};
  const bridge:EpubReaderBridge={addListener:async(_name,fn)=>{listener=fn;return {remove:async()=>{}};},close:async()=>{},open:async request=>{
   for(const field of ['uri','path','storageReference'])expect(request).not.toHaveProperty(field);
   listener({...location,readerId:request.readerId});return location;
  }};
  await openEpubReading({db,catalog:()=> 'catalog-a',bookId:1,bookUuid:book.uuid!,labels:{},bridge});
  expect((await new ReaderPositionRepository(db).getByAttachmentId((await new BookAttachmentRepository(db).getByBookId(1))[0].id))!.location).toBe(location.cfi);
  expect(await readTrackings(db)).toEqual([]);
 });
 it('persists measured EPUB progress with CFI atomically and retains it while indexing again',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'minhaestante-56-tracking-'));folders.push(dir);const path=join(dir,'test.sqlite');
  const{db,book,service}=await fixture(path);
  const attachment=await new BookAttachmentRepository(db).create({bookId:1,type:'ebook',format:'epub',filename:'test.epub',sizeBytes:123,storageProvider:'saf_document',storageReference:'owned'});
  const model=new EpubReading(db,()=> 'catalog-a',{catalogId:'catalog-a',bookId:1,bookUuid:book.uuid!});await model.load();
  await service.start(book,'epub',attachment.id);
  const cfi='epubcfi(/6/4!/4/2/1:25)';model.visit({cfi,chapter:'Chapter 2',percentage:42.5});await model.checkpoint();
  const reopened=new TransactionalSqliteTestDatabase(path);dbs.push(reopened);
  expect((await readTrackings(reopened))[0]).toMatchObject({currentValue:42.5,totalValue:100,chapter:'Chapter 2'});
  expect((await new ReaderPositionRepository(reopened).getByAttachmentId(attachment.id))?.location).toBe(cfi);
  model.visit({cfi,chapter:'Chapter 2',percentage:null});await model.checkpoint();
  expect((await service.list())[0].currentValue).toBe(42.5);
  // The existing tracking model follows visited position (PDF too), not a high-water mark.
  model.visit({cfi:'epubcfi(/6/2!/4/2/1:5)',chapter:'Chapter 1',percentage:10});await model.checkpoint();
  expect((await service.list())[0].currentValue).toBe(10);
  db.failCommit=true;model.visit({cfi,chapter:'Chapter 2',percentage:90});await expect(model.checkpoint()).rejects.toThrow();db.failCommit=false;
  expect((await service.list())[0].currentValue).toBe(10);
  expect((await new ReaderPositionRepository(db).getByAttachmentId(attachment.id))?.location).toBe('epubcfi(/6/2!/4/2/1:5)');
  expect((await new BookRepository(db).getById(1))?.status_leitura).toBe('quero_ler');
  await service.stop((await service.list())[0].id);expect(await new ReadingSessionRepository(db).getHistoryByBookId(1)).toHaveLength(1);
 });

});
