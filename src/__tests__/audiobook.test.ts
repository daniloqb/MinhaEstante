import {afterEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {TransactionalSqliteTestDatabase} from './helpers/TransactionalSqliteTestDatabase';
import {BookAttachmentRepository} from '../services/database/bookAttachmentRepository';
import {ReaderPositionRepository} from '../services/database/readerPositionRepository';
import {ReadingTrackingService} from '../services/reader/ReadingTracking';
import {ReadingSessionRepository} from '../services/database/readingSessionRepository';
import {ReadingProgressRepository} from '../services/database/readingProgressRepository';
import {BookRepository} from '../services/database/bookRepository';
import {openAudiobook,type AudioBridge} from '../services/reader/audioAndroid';
import {formatAudioTime} from '../services/reader/audioTime';
import {audioMessages} from '../services/reader/audioMessages';
import {isValidReaderLocation} from '../types/digitalMedia';

// Execute the production native adapter's literal SQL on real desktop SQLite.
// This validates schema, positional parameters and rollback; it is not an Android/service test.
const native=readFileSync(new URL('../../android/app/src/audio/java/com/booknookapp/AudioPolicy.kt',import.meta.url),'utf8');
const sql=Object.fromEntries([...native.matchAll(/const val (INSERT_POSITION|UPDATE_POSITION|UPDATE_TRACKING)="""([^]*?)"""/g)].map(m=>[m[1],m[2]]));
const databases:TransactionalSqliteTestDatabase[]=[];
async function fixture(){
 const db=new TransactionalSqliteTestDatabase();databases.push(db);
 db.sql.prepare("INSERT INTO books (id,uuid,titulo,formato,data_cadastro,data_atualizacao) VALUES (1,'audio-book','Synthetic audio','fisico',1,1)").run();
 const attachment=await new BookAttachmentRepository(db).create({bookId:1,type:'audiobook',format:'m4b',filename:'synthetic.m4b',sizeBytes:100,storageProvider:'saf_document',storageReference:'owned-native-token',checksum:'a'.repeat(64)});
 const book=(await new BookRepository(db).getById(1))!;
 return{db,attachment,book,tracking:new ReadingTrackingService(db,()=> 'original')};
}
async function checkpoint(db:TransactionalSqliteTestDatabase,id:string,current:number,total:number|null,tracked:boolean,fail=false){
 const now=Date.now();
 return db.runInTransaction(async tx=>{
  await tx!.execute(sql.INSERT_POSITION,['synthetic-position',id,String(current),now]);
  await tx!.execute(sql.UPDATE_POSITION,[String(current),now,id]);
  if(tracked)await tx!.execute(sql.UPDATE_TRACKING,[current,total,null,now,1,id]);
  if(fail)throw Error('Synthetic interrupted write');
 });
}
afterEach(async()=>{for(const db of databases.splice(0))await db.close();});
describe('Audiobook contract: native SQL on desktop SQLite and bridge double',()=>{
 it('saves audio_seconds without creating tracking/history or modifying book/attachment',async()=>{
  const{db,attachment,book,tracking}=await fixture();
  await checkpoint(db,attachment.id,90.5,null,false);
  const position=await new ReaderPositionRepository(db).getByAttachmentId(attachment.id);
  expect(position).toMatchObject({locationType:'audio_seconds',location:'90.5'});expect(isValidReaderLocation(position!.locationType,position!.location)).toBe(true);
  expect(await tracking.list()).toEqual([]);expect(await new ReadingSessionRepository(db).getHistoryByBookId(1)).toEqual([]);
  expect(await new BookRepository(db).getById(1)).toEqual(book);expect(await new BookAttachmentRepository(db).getById(attachment.id)).toEqual(attachment);
 });
 it('updates only explicit audio tracking, reuses the saved position and preserves it when tracking stops',async()=>{
  const{db,attachment,book,tracking}=await fixture();await checkpoint(db,attachment.id,90,null,false);
  const row=await tracking.start(book,'audio',attachment.id);expect(row.currentValue).toBe(90);
  expect((await tracking.start(book,'audio',attachment.id)).id).toBe(row.id);
  await checkpoint(db,attachment.id,150,600,true);
  expect(await tracking.list()).toMatchObject([{currentValue:150,totalValue:600}]);
  expect(await new ReadingSessionRepository(db).getHistoryByBookId(1)).toHaveLength(0);
  await tracking.stop(row.id);expect(await tracking.list()).toEqual([]);
  expect((await new ReaderPositionRepository(db).getByAttachmentId(attachment.id))?.location).toBe('150');
  const events=await new ReadingSessionRepository(db).getHistoryByBookId(1);expect(events).toHaveLength(1);expect(events[0].status).toBe('completed');
  expect(await new ReadingProgressRepository(db).getBySessionId(events[0].id)).toMatchObject({unit:'seconds',currentValue:150,totalValue:600,source:'reader_device'});
  expect(await new BookRepository(db).getById(1)).toEqual(book);expect(await new BookAttachmentRepository(db).getById(attachment.id)).toEqual(attachment);
 });
 it('keeps the confirmed checkpoint on rollback, including tracking, and keeps one stable position identity',async()=>{
  const{db,attachment,book,tracking}=await fixture();await tracking.start(book,'audio',attachment.id);
  await checkpoint(db,attachment.id,30,300,true);
  const position=await new ReaderPositionRepository(db).getByAttachmentId(attachment.id),before=await tracking.list();
  await expect(checkpoint(db,attachment.id,90,300,true,true)).rejects.toThrow('Synthetic interrupted write');
  expect(await new ReaderPositionRepository(db).getByAttachmentId(attachment.id)).toEqual(position);expect(await tracking.list()).toEqual(before);
  await checkpoint(db,attachment.id,45,300,true);expect((await new ReaderPositionRepository(db).getByAttachmentId(attachment.id))?.id).toBe(position!.id);
 });
 it('does not change physical tracking or another catalog; replacement invalidation stays effective',async()=>{
  const{db,attachment,book,tracking}=await fixture(),other=await fixture();await tracking.start(book,'fisico',null,20,200);
  const before=await tracking.list();await checkpoint(db,attachment.id,90,600,true);expect(await tracking.list()).toEqual(before);
  expect(await new ReaderPositionRepository(other.db).getByAttachmentId(other.attachment.id)).toBeNull();
  await new BookAttachmentRepository(db).delete(attachment.id);expect(await new ReaderPositionRepository(db).getByAttachmentId(attachment.id)).toBeNull();
  await expect(checkpoint(db,attachment.id,100,600,false)).rejects.toThrow();
 });
 it('keeps manual audio updates manual even after a player checkpoint',async()=>{
  const{db,attachment,book,tracking}=await fixture();const row=await tracking.start(book,'audio',attachment.id);await checkpoint(db,attachment.id,40,200,true);
  await tracking.update(row.id,40,200);const events=await new ReadingSessionRepository(db).getHistoryByBookId(1);
  expect(await new ReadingProgressRepository(db).getBySessionId(events[0].id)).toMatchObject({source:'manual',unit:'seconds'});
 });
 it('sends only logical book/catalog/attachment identities to the native player',async()=>{
  const open=vi.fn(async(_request:Parameters<AudioBridge['open']>[0])=>({active:true})),bridge={open} as unknown as AudioBridge;
  await openAudiobook({catalogId:'original',bookId:1,bookUuid:'synthetic-book',attachmentId:'synthetic-audio'},bridge);
  expect(open).toHaveBeenCalledWith({bookId:1,bookUuid:'synthetic-book',attachmentId:'synthetic-audio',interaction:'user-initiated'});
  await openAudiobook({catalogId:'catalog-B',bookId:1,bookUuid:'synthetic-book',attachmentId:'synthetic-audio'},bridge);
  expect(open.mock.calls[1][0]).toMatchObject({catalogId:'catalog-B'});
  for(const args of open.mock.calls)for(const key of ['uri','path','storageReference'])expect(args[0]).not.toHaveProperty(key);
 });
 it('formats known/unknown time and supplies complete labels in all supported languages',()=>{
  expect(formatAudioTime(9000)).toBe('2:30:00');expect(formatAudioTime(65.9)).toBe('1:05');expect(formatAudioTime(null)).toBe('—');
  for(const locale of ['pt-BR','en-US','es-ES','fr-FR','de-DE','it-IT'] as const)for(const text of Object.values(audioMessages(locale)))expect(text.length).toBeGreaterThan(0);
 });
});
