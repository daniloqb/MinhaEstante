import {journeyCounts,insertJourneyRow} from '../../../backupHybrid/journey/database';
import {JourneyFingerprint,stableJson} from '../../../backupHybrid/journey/codec';
import type {JourneyRecord} from '../../../backupHybrid/journey/contracts';
import { restorePersonalEntryData } from '../../../../journey/backup';
import {insertOmittedMedia,readOmittedMedia} from '../../../backupHybrid/omitted';
import {insertTracking,readTrackings} from '../../../../reader/ReadingTracking';
import type { IDatabaseService } from '../../../../database/types';
import { WebPersistentDatabaseAdapter } from '../../../../database/webPersistentDatabaseAdapter';
import { RestoreImportContext } from '../../../../database/restoreImportContext';
import { BookRepository } from '../../../../database/bookRepository';
import { BookAttachmentRepository } from '../../../../database/bookAttachmentRepository';
import { ReaderPositionRepository } from '../../../../database/readerPositionRepository';
import { ReadingSessionRepository } from '../../../../database/readingSessionRepository';
import { ReadingProgressRepository } from '../../../../database/readingProgressRepository';
import { readCatalogInTransaction } from '../../export/catalog';
import { restoreCatalogDigest } from '../digest';
import type { RestoreCatalogSnapshot } from '../catalog';
import {restoreContent} from '../contracts';
import type { BackupV2RestoreInspection } from '../contracts';
import type { RestoreCommitReceipt, RestoreDomain, RestoreExecutionRecord, RestoreIdentities } from './contracts';
import { demand } from './contracts';
import { stagingDigest } from './receiptDigest';

/** Explicit prerequisite for an isolated SQL test database ONLY. Never run as an app migration. */
export const ISOLATED_RESTORE_MARKER_SCHEMA = `CREATE TABLE restore_commit_receipts (
  operation_id TEXT PRIMARY KEY NOT NULL, receipt_json TEXT NOT NULL
);`;
const tables = ['books','book_attachments','reader_positions','reading_sessions','reading_progress'] as const;
async function empty(tx: IDatabaseService) {
  for (const table of tables) {
    const rows = await tx.query<{count:number}>(`SELECT COUNT(*) as count FROM ${table};`);
    demand(rows.length===1 && Number(rows[0].count)===0,'TARGET_NOT_EMPTY');
  }
  demand(Object.values(await journeyCounts(tx)).every(n=>n===0),'TARGET_NOT_EMPTY');
  demand((await readTrackings(tx)).length===0 && (await readOmittedMedia(tx)).length===0,'TARGET_NOT_EMPTY');
}
async function snapshot(db: IDatabaseService): Promise<RestoreCatalogSnapshot> {
  const work = async (tx: IDatabaseService, revision?: number) => ({...await readCatalogInTransaction(tx,undefined,'summary'),...(revision===undefined?{}:{domainRevision:revision})});
  if (db.readInSnapshot) return db.readInSnapshot(work);
  return db.runInTransaction(async tx => { demand(tx,'TRANSACTION_UNAVAILABLE'); return work(tx); });
}
async function write(scope: RestoreImportContext, record: RestoreExecutionRecord, i: BackupV2RestoreInspection,
  checkpoint?: (point:string)=>Promise<void>, journeyReader?: (i:BackupV2RestoreInspection)=>AsyncIterable<JourneyRecord>): Promise<RestoreCommitReceipt> {
  const tx=scope.db;
  await checkpoint?.('commit-start');
  await empty(tx);
  demand(await restoreCatalogDigest(await readCatalogInTransaction(tx,undefined,'summary'))===record.targetDigest,'CATALOG_CHANGED');
  const content=restoreContent(i);
  demand(i.validation==='verified' && content && content.sourceVersion===(record.sourceVersion??2) && i.source?.sha256===record.source.sha256,'SOURCE_CHANGED');
  const identities: RestoreIdentities={books:{},attachments:{},positions:{},sessions:{},progress:{}};
  const allocated=new Set<string>();
  const localId=()=>{const id=crypto.randomUUID();demand(!allocated.has(id),'IDENTITY_COLLISION');allocated.add(id);return id;};
  const covers=new Map(record.receipts.filter(r=>r.intent.kind==='cover').map(r=>[r.intent.archivePath,r.coverReference]));
  const files=new Map(record.receipts.filter(r=>r.intent.kind==='media').map(r=>[r.intent.attachmentId,r]));
  demand(record.receipts.length===record.files.length && new Set(record.receipts.map(r=>r.intent.childId)).size===record.files.length,'INVALID_RECEIPT');
  for(const book of i.books) {
    demand(!book.capaLocalPath || covers.get(book.capaLocalPath),'INVALID_COVER');
    const saved=await new BookRepository(tx).importRestored({...book,capaLocalPath:book.capaLocalPath?covers.get(book.capaLocalPath)!:null},scope);
    Object.defineProperty(identities.books,book.uuid!,{value:saved.id,enumerable:true});
  }
  await checkpoint?.('commit-books');
  for(const media of content.media) if(media.state==='included') {
    const r=files.get(media.id),s=r?.stored;
    demand(s && s.integrity.sizeBytes===media.sizeBytes && s.integrity.checksum.value===media.sha256
      && s.metadata.format===media.format && s.file.kind==='managed','INVALID_RECEIPT');
    const id=localId();
    await new BookAttachmentRepository(tx).importRestored({id,bookId:identities.books[media.bookUuid],type:media.type,format:media.format,
      filename:media.filename,sizeBytes:media.sizeBytes,checksum:media.sha256,mimeType:s.metadata.mimeType,
      storageProvider:s.file.storageProvider,storageReference:s.file.storageReference,createdAt:media.createdAt,updatedAt:media.updatedAt},scope);
    Object.defineProperty(identities.attachments,media.id,{value:id,enumerable:true});
  }
  for(const row of content.reading.readerPositions) {
    const id=localId(),attachmentId=identities.attachments[row.attachmentId];
    if(content.sourceVersion>=3 && !attachmentId)continue;
    demand(attachmentId,'INVALID_REFERENCE');
    await new ReaderPositionRepository(tx).importRestored({...row,id,attachmentId},scope);
    Object.defineProperty(identities.positions,row.id,{value:id,enumerable:true});
  }
  if(content.sourceVersion>=3)for(const media of content.media)if(media.state==='omitted') {
    const {state:_state,reason:_reason,...attachment}=media;
    await insertOmittedMedia(tx,{id:media.id,bookId:identities.books[media.bookUuid],attachment,position:content.reading.readerPositions.find(p=>p.attachmentId===media.id)??null});
  }
  for(const {bookUuid,...row} of content.reading.sessions) {
    const id=localId();await new ReadingSessionRepository(tx).importRestored({...row,id,bookId:identities.books[bookUuid]},scope);
    Object.defineProperty(identities.sessions,row.id,{value:id,enumerable:true});
  }
  await checkpoint?.('commit-history');
  for(const row of content.reading.progress) {
    const id=localId(),sessionId=identities.sessions[row.sessionId];demand(sessionId,'INVALID_REFERENCE');
    await new ReadingProgressRepository(tx).importRestored({...row,id,sessionId},scope);
    Object.defineProperty(identities.progress,row.id,{value:id,enumerable:true});
  }
  for(const {bookUuid,...row} of content.reading.tracking??[]) {
    await insertTracking(tx,{...row,id:localId(),bookId:identities.books[bookUuid],attachmentId:row.attachmentId?identities.attachments[row.attachmentId]??null:null});
  }
  if (content.reading.journey) await restorePersonalEntryData(tx,content.reading.journey,scope);
  if(i.format==='hybrid'&&i.manifest&&'formatVersion' in i.manifest&&i.manifest.formatVersion===4){
    demand(journeyReader&&i.manifest.journey,'JOURNEY_SOURCE_REQUIRED');const fingerprint=new JourneyFingerprint();
    for await(const row of journeyReader(i)){await checkpoint?.('commit-journey');fingerprint.add(row);await insertJourneyRow(tx,row);}
    const j=i.manifest.journey;
    demand(stableJson(fingerprint.finish())===stableJson({entries:j.entries,entryBooks:j.entryBooks,entryLinks:j.entryLinks,contentSha256:j.contentSha256}),'JOURNEY_INCOMPLETE');
  }
  await checkpoint?.('commit-before-marker');
  const persisted=await readCatalogInTransaction(tx,undefined,'summary');
  demand(persisted.books.length===i.books.length && persisted.attachments.length===content.media.filter(m=>m.state==='included').length
    && persisted.positions.length===content.reading.readerPositions.filter(p=>content.sourceVersion<3||identities.attachments[p.attachmentId]).length && persisted.sessions.length===content.reading.sessions.length
    && persisted.progress.length===content.reading.progress.length && (persisted.tracking?.length??0)===(content.reading.tracking?.length??0),'DOMAIN_INCOMPLETE');
  if(i.format==='hybrid'&&i.manifest&&'journey' in i.manifest&&i.manifest.formatVersion===4){
    const j=i.manifest.journey!;
    demand(stableJson(persisted.journeySummary??new JourneyFingerprint().finish())===stableJson({entries:j.entries,entryBooks:j.entryBooks,entryLinks:j.entryLinks,contentSha256:j.contentSha256}),'JOURNEY_PERSISTENCE_MISMATCH');
    await checkpoint?.('commit-journey-verified');
  }
  if(content.sourceVersion<4)demand((persisted.journeySummary?.entries??0)===(content.reading.journey?.entries.length??0) && (persisted.journeySummary?.entryBooks??0)===(content.reading.journey?.entryBooks.length??0) && (persisted.journeySummary?.entryLinks??0)===(content.reading.journey?.entryLinks.length??0),'DOMAIN_INCOMPLETE');
  return {version:1,operationId:record.operationId,...(record.sourceVersion?{sourceVersion:record.sourceVersion}:{}),source:record.source,planDigest:record.planDigest,
    domainDigest:await restoreCatalogDigest(persisted),stagingDigest:await stagingDigest(record),identities};
}

export class WebRestoreDomain implements RestoreDomain {
  constructor(private readonly db: WebPersistentDatabaseAdapter, private readonly journeyReader?: (i:BackupV2RestoreInspection)=>AsyncIterable<JourneyRecord>) {}
  async assertAvailable() { /* The optional receipt travels inside the existing atomic snapshot. */ }
  read() { return snapshot(this.db); }
  async assertEmpty() { await this.db.readInSnapshot(empty); }
  marker(id:string) { return this.db.getRestoreReceipt<RestoreCommitReceipt>(id); }
  commit(r:RestoreExecutionRecord,i:BackupV2RestoreInspection,point?:(p:string)=>Promise<void>) {
    demand(r.targetRevision!==null,'REVISION_REQUIRED');
    return this.db.commitRestore(r.operationId,r.targetRevision,tx=>RestoreImportContext.inPrivateSnapshot(tx,scope=>write(scope,r,i,point,this.journeyReader)));
  }
}
/** No schema creation. Missing receipt support blocks BEFORE staging, especially on existing Android databases. */
export class SqlRestoreDomain implements RestoreDomain {
  constructor(private readonly db: IDatabaseService, private readonly journeyReader?: (i:BackupV2RestoreInspection)=>AsyncIterable<JourneyRecord>) {}
  async assertAvailable() {
    const rows=await this.db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'restore_commit_receipts';");
    demand(rows.length===1,'ATOMIC_MARKER_UNAVAILABLE');
    await this.db.query('SELECT operation_id, receipt_json FROM restore_commit_receipts LIMIT 0;');
  }
  read() { return snapshot(this.db); }
  async assertEmpty() { await this.db.runInTransaction(async tx=>{demand(tx,'TRANSACTION_UNAVAILABLE');await empty(tx);}); }
  async marker(id:string) {
    const rows=await this.db.query<{receipt_json:string}>('SELECT receipt_json FROM restore_commit_receipts WHERE operation_id = ?;',[id]);
    return rows[0]?JSON.parse(rows[0].receipt_json) as RestoreCommitReceipt:undefined;
  }
  commit(r:RestoreExecutionRecord,i:BackupV2RestoreInspection,point?:(p:string)=>Promise<void>) {
    return RestoreImportContext.run(this.db,async scope=>{
      const receipt=await write(scope,r,i,point,this.journeyReader);
      await scope.db.execute('INSERT INTO restore_commit_receipts (operation_id, receipt_json) VALUES (?, ?);',[r.operationId,JSON.stringify(receipt)]);
      return receipt;
    });
  }
}
