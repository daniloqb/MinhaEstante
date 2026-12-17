import { afterEach, describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BlobReader, BlobWriter, ZipReader } from '@zip.js/zip.js';
import { PersonalEntryService } from '../services/journey/PersonalEntryService';
import { validateEntry, validatePersonalEntryData } from '../services/journey/validation';
import { readPersonalEntryData } from '../services/journey/backup';
import { entryToRow } from '../services/database/personalEntryRepository';
import { BookRepository } from '../services/database/bookRepository';
import { INITIAL_SCHEMA_SQL, V2_MIGRATION_SQL, NativeSQLiteDatabaseAdapter, WebInMemoryDatabaseAdapter } from '../services/database/databaseService';
import { WebPersistentDatabaseAdapter } from '../services/database/webPersistentDatabaseAdapter';
import type { IDatabaseService } from '../services/database/types';
import { TransactionalSqliteTestDatabase } from './helpers/TransactionalSqliteTestDatabase';
import { TestRecords, testLocks } from './helpers/OpfsTestBackend';
import { zipFixtureEntries, restoreCapabilities } from './helpers/syntheticRestoreBackup';
import { BackupCatalogRepository } from '../services/storage/backupV2/export/catalog';
import { canonical, digestBlob, prepareHybridExport, prepareExport } from '../services/storage/backupV2/export/prepare';
import { BackupV2RestorePlanner } from '../services/storage/backupV2/restore/BackupV2RestorePlanner';
import { BackupV2RestoreExecutor } from '../services/storage/backupV2/restore/execution/BackupV2RestoreExecutor';
import { SqlRestoreDomain, WebRestoreDomain, ISOLATED_RESTORE_MARKER_SCHEMA } from '../services/storage/backupV2/restore/execution/domain';
import { RestoreJournal } from '../services/storage/backupV2/restore/execution/journal';
import { completionTuple, HYBRID_LIMITS, type BackupCompletion } from '../services/storage/backupHybrid/contracts';
import { validateHybridEvidence, type HybridEvidence } from '../services/storage/backupHybrid/validation';
import { validateBackupReadingData } from '../services/storage/backupV2/validation';
import type { CatalogSnapshot } from '../services/storage/backupV2/export/types';

const cleanup: (() => unknown | Promise<unknown>)[] = [];
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close(); });
const syntheticBook = () => ({ titulo:'Obra sintética', uuid:crypto.randomUUID(), origem:'manual' as const, autores:['Autoria sintética'], generos:[],
  formato:'fisico' as const, formatos:['fisico','ebook'] as ('fisico'|'ebook')[], tenho_fisico:false, status_leitura:'lido' as const, nota:8, dataCadastro:10, dataAtualizacao:20 });
function backend(kind: 'SQLite' | 'Web CAS') {
  const records = new TestRecords();
  const db = kind === 'SQLite' ? new TransactionalSqliteTestDatabase() : new WebPersistentDatabaseAdapter(records,testLocks());
  cleanup.push(() => db.close());
  return { db, records, service:new PersonalEntryService(db), books:new BookRepository(db) };
}
function snapshotPort(db: IDatabaseService): IDatabaseService {
  return {initialize:db.initialize.bind(db),execute:db.execute.bind(db),query:db.query.bind(db),close:db.close.bind(db),runInTransaction:db.runInTransaction.bind(db),
    readInSnapshot:fn => db.readInSnapshot ? db.readInSnapshot(fn) : db.runInTransaction(tx => fn(tx!))};
}
async function populate(db: IDatabaseService) {
  const service = new PersonalEntryService(db), books = new BookRepository(db);
  const first = await books.insert({...syntheticBook(),id:101}), second = await books.insert({...syntheticBook(),id:205,titulo:'Outra obra sintética'});
  const quote = await service.create({type:'quote',body:'“Acentuação, 漢字, 🌳”\n'.repeat(1500),isFavorite:true,tags:['ideias','ação'],
    sourceAttribution:{author:'Autoria escrita',work:'Obra escrita'},readingAnchor:{type:'epub_cfi',value:'epubcfi(/6/2)',chapter:'Introdução'},homeEligible:true},[first.uuid!,second.uuid!]);
  const reflection = await service.create({type:'reflection',body:'Minha pergunta sintética?',openQuestion:true},[second.uuid!]);
  await service.create({type:'note',body:'Conceito sintético',readingAnchor:{type:'physical_page',value:2}});
  await service.create({type:'free',body:'Diário sem livro'});
  await service.makePrimary(quote.uuid,second.uuid!);
  await service.connect(reflection.uuid,quote.uuid,'inspired_by');
  await service.connect(quote.uuid,reflection.uuid,'related');
  return {first,second,quote,reflection};
}

describe.each(['SQLite','Web CAS'] as const)('2.1.1 personal entries — %s', kind => {
  it('filters book records before returning bodies and reads only the selected connection endpoints', async () => {
    const t = backend(kind), {first,second,quote,reflection} = await populate(t.db);
    const queries: {sql:string;rows:number}[] = [];
    const query = t.db.query.bind(t.db);
    t.db.query = async <T,>(sql:string, params:any[] = []) => { const rows = await query<T>(sql,params); queries.push({sql,rows:rows.length}); return rows; };
    expect(await t.service.list({type:'quote',isFavorite:true,from:0,to:Date.now(),bookUuid:first.uuid,tag:'ação',query:'漢字'})).toEqual([quote]);
    if (kind === 'SQLite') expect(queries.filter(q => q.sql.startsWith('SELECT * FROM personal_entries')).map(q=>q.rows)).toEqual([1]);
    expect(await t.service.list({bookUuid:crypto.randomUUID()})).toEqual([]);
    expect(await t.service.list({bookUuid:second.uuid,openQuestion:true})).toEqual([reflection]);
    const unrelated = await t.service.create({type:'note',body:'Outra ideia'});
    await t.service.connect(unrelated.uuid,reflection.uuid,'related');
    const all = await t.service.listConnections(); queries.length = 0;
    expect(await t.service.listConnections(quote.uuid)).toEqual(all.filter(link=>link.sourceUuid===quote.uuid||link.targetUuid===quote.uuid));
    if (kind === 'SQLite') expect(queries.filter(q=>q.sql.includes('FROM entry_links')).map(q=>q.rows)).toEqual([1,1]);
  });
  it('preserves four types, long Unicode, metadata and filters without changing reading/ownership', async () => {
    const t = backend(kind), {first,second,quote} = await populate(t.db);
    expect(await t.service.get(quote.uuid)).toEqual(quote);
    expect(await t.service.list()).toHaveLength(4);
    expect(await t.service.list({bookUuid:second.uuid})).toHaveLength(2);
    expect(await t.service.list({type:'quote',isFavorite:true,author:'Autoria escrita',tag:'ação',from:quote.createdAt,to:quote.createdAt,query:'漢字'})).toEqual([quote]);
    expect(await t.service.list({openQuestion:true})).toHaveLength(1);
    expect(await t.service.eligibleQuotes()).toEqual([quote]);
    expect(await t.service.countByBook(first.uuid!)).toBe(1);
    expect((await t.service.listBooks(quote.uuid)).find(l=>l.isPrimary)?.bookUuid).toBe(second.uuid);
    expect(await t.books.getById(first.id)).toMatchObject(first);
    const edited = await t.service.update(quote.uuid,{body:'Texto editado\ncom acento: reflexão',isFavorite:false});
    expect(edited.createdAt).toBe(quote.createdAt); expect(edited.updatedAt).toBeGreaterThanOrEqual(quote.updatedAt);
    expect((await t.service.get(quote.uuid))?.body).toBe(edited.body);
  });
  it('removes links/books without deleting text; deleting an entry cascades only its connections', async () => {
    const t = backend(kind), {first,second,quote,reflection} = await populate(t.db);
    await expect(t.db.execute('UPDATE books SET uuid = ? WHERE id = ?;', [crypto.randomUUID(),first.id])).rejects.toThrow();
    expect((await t.books.getById(first.id))?.uuid).toBe(first.uuid);
    await t.service.unlinkBook(quote.uuid,first.uuid!);
    expect(await t.service.get(quote.uuid)).toEqual(quote);
    await t.books.delete(second.id);
    expect(await t.service.listBooks(quote.uuid)).toEqual([]);
    expect(await t.service.get(reflection.uuid)).not.toBeNull();
    expect(await t.service.listConnections(quote.uuid)).toHaveLength(2);
    const [link] = await t.service.listConnections(quote.uuid); await t.service.disconnect(link.uuid);
    expect(await t.service.listConnections(quote.uuid)).toHaveLength(1);
    expect(await t.service.delete(quote.uuid)).toBe(true); expect(await t.service.delete(quote.uuid)).toBe(false);
    expect(await t.service.listConnections(reflection.uuid)).toEqual([]);
    expect(await t.service.get(reflection.uuid)).not.toBeNull();
  });
  it('rejects invalid fields, self-links, duplicate links and inspiration cycles atomically', async () => {
    const t = backend(kind), first = await t.books.insert(syntheticBook());
    for (const input of [{type:'free',body:' '},{type:'free',body:'x',homeEligible:true},{type:'quote',body:'x',openQuestion:true},
      {type:'note',body:'x',sourceAttribution:{author:'A'}},{type:'bad',body:'x'}, {type:'quote',body:'x',readingAnchor:{type:'pdf_page',value:0}}]) {
      await expect(t.service.create(input as never)).rejects.toThrow('INVALID_ENTRY');
    }
    expect(await t.service.list()).toEqual([]);
    await expect(t.service.create({type:'note',body:'x'},[first.uuid!,first.uuid!])).rejects.toThrow();
    expect(await t.service.list()).toEqual([]);
    const a = await t.service.create({type:'reflection',body:'A'}), b = await t.service.create({type:'reflection',body:'B'}), c = await t.service.create({type:'reflection',body:'C'});
    await expect(t.service.connect(a.uuid,a.uuid,'related')).rejects.toThrow('INVALID_REFERENCE');
    await t.service.connect(a.uuid,b.uuid,'inspired_by'); await t.service.connect(b.uuid,c.uuid,'inspired_by');
    await expect(t.service.connect(a.uuid,b.uuid,'inspired_by')).rejects.toThrow('DUPLICATE_LINK');
    await expect(t.service.connect(c.uuid,a.uuid,'inspired_by')).rejects.toThrow('RELATION_CYCLE');
    await t.service.connect(c.uuid,a.uuid,'related');
    expect(await t.service.listConnections()).toHaveLength(3);
    await expect(t.service.update(a.uuid,{uuid:b.uuid} as never)).rejects.toThrow('INVALID_ENTRY');
    await expect(t.service.get('invalid')).rejects.toThrow('INVALID_ENTRY');
  });
  it('keeps separate catalogs, including identical local IDs, without cross-links or foreign mutations', async () => {
    const a = backend(kind), b = backend(kind), aBook = await a.books.insert(syntheticBook()), bBook = await b.books.insert(syntheticBook());
    expect(aBook.id).toBe(bBook.id);
    const entryA = await a.service.create({type:'quote',body:'Biblioteca A'}), entryB = await b.service.create({type:'free',body:'Biblioteca B'});
    const before = await readPersonalEntryData(a.db);
    expect(await b.service.get(entryA.uuid)).toBeNull();
    await expect(b.service.linkBook(entryB.uuid,aBook.uuid!)).rejects.toThrow('INVALID_REFERENCE');
    await expect(b.service.connect(entryB.uuid,entryA.uuid,'related')).rejects.toThrow('INVALID_REFERENCE');
    expect(await readPersonalEntryData(a.db)).toEqual(before);
    expect(await b.service.list()).toEqual([entryB]); expect(entryA.homeEligible).toBe(false);
  });
  it('rolls back a coordinated create when a later book does not exist', async () => {
    const t = backend(kind), book = await t.books.insert(syntheticBook());
    await expect(t.service.create({type:'note',body:'Nenhuma gravação parcial'},[book.uuid!,crypto.randomUUID()])).rejects.toThrow('INVALID_REFERENCE');
    expect(await readPersonalEntryData(t.db)).toEqual({entries:[],entryBooks:[],entryLinks:[]});
  });
});

it('reopens actual desktop SQLite on disk with entries, primary links and relations intact', async () => {
  const dir = mkdtempSync(join(tmpdir(),'booknook-journey-')); cleanup.push(() => rmSync(dir,{recursive:true,force:true}));
  const file = join(dir,'synthetic.db'), first = new TransactionalSqliteTestDatabase(file);
  await populate(first); const before = await readPersonalEntryData(first); await first.close();
  const reopened = new TransactionalSqliteTestDatabase(file); cleanup.push(() => reopened.close());
  expect(await readPersonalEntryData(reopened)).toEqual(before);
});
it('reopens Web adapter revisions and rejects a failed durable commit without partial rows', async () => {
  const t = backend('Web CAS'); await populate(t.db); const before = await readPersonalEntryData(t.db);
  const reopened = new WebPersistentDatabaseAdapter(t.records,testLocks()); expect(await readPersonalEntryData(reopened)).toEqual(before);
  t.records.failCommit = true;
  await expect(new PersonalEntryService(reopened).create({type:'free',body:'Falha sintética'})).rejects.toThrow();
  expect(await readPersonalEntryData(reopened)).toEqual(before);
});
it('loads a pre-2.1 Web snapshot without discarding books, migrating its revision on the next write', async () => {
  const memory = new WebInMemoryDatabaseAdapter(); await memory.initialize(); const book = await new BookRepository(memory).insert(syntheticBook());
  const old = memory.exportSnapshot(); old.migrations = old.migrations.filter(([version])=>version!==3); delete old.journey;
  const records = new TestRecords(); records.data.set('domain',{version:1,revision:1,value:old});
  const db = new WebPersistentDatabaseAdapter(records,testLocks()), service = new PersonalEntryService(db);
  expect(await service.list()).toEqual([]); await service.create({type:'free',body:'Nova entrada'});
  expect(await new BookRepository(db).getById(book.id)).toMatchObject(book);
  expect(records.data.get('domain').value.migrations.some(([v]:[number,number])=>v===3)).toBe(true);
});

/** Real SQLite engine behind the plugin connection shape; this does not claim Android validation. */
function nativeFixture(fail = false) {
  const sql = new DatabaseSync(':memory:'); cleanup.push(() => sql.close());
  sql.exec(`PRAGMA foreign_keys=ON;${INITIAL_SCHEMA_SQL}${V2_MIGRATION_SQL}INSERT INTO schema_migrations VALUES(1,10),(2,20);PRAGMA user_version=2;`);
  let active = false;
  const connection = {
    query:async (statement:string,params:any[] = []) => ({values:sql.prepare(statement).all(...params)}),
    run:async (statement:string,params:any[],transaction:boolean) => { expect(transaction).toBe(false); const r = sql.prepare(statement).run(...params); return {changes:{changes:Number(r.changes)}}; },
    execute:async (statement:string,transaction:boolean) => { expect(transaction).toBe(false); if(fail && statement.includes('personal_entries')) { sql.exec(statement.slice(0,statement.indexOf('CREATE TABLE IF NOT EXISTS entry_books'))); throw Error('Synthetic DDL failure'); } sql.exec(statement); return {}; },
    beginTransaction:async()=>{sql.exec('BEGIN');active=true;},commitTransaction:async()=>{sql.exec('COMMIT');active=false;},
    isTransactionActive:async()=>({result:active}),rollbackTransaction:async()=>{sql.exec('ROLLBACK');active=false;},
  };
  return {sql,adapter:NativeSQLiteDatabaseAdapter.fromIsolatedConnection(connection as never)};
}
it('migrates v2 additively and idempotently, retaining book UUID, ownership, formats and reading history', async () => {
  const t = nativeFixture(), book = await new BookRepository(t.adapter).insert(syntheticBook());
  t.sql.prepare("INSERT INTO reading_sessions(id,book_id,status,started_at,updated_at) VALUES(?,?,'active',1,2)").run('synthetic-session',book.id);
  const before = t.sql.prepare('SELECT * FROM books').all();
  await Promise.all([t.adapter.migratePersonalEntries(),t.adapter.migratePersonalEntries()]);
  expect(t.sql.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((r:any)=>r.version)).toEqual([1,2,3]);
  expect(t.sql.prepare('PRAGMA user_version').get()).toMatchObject({user_version:3});
  expect(t.sql.prepare('SELECT * FROM books').all()).toEqual(before);
  expect(t.sql.prepare('SELECT * FROM reading_sessions').all()).toHaveLength(1);
  await new PersonalEntryService(t.adapter).create({type:'note',body:'Migração preservada'},[book.uuid!]);
  expect(t.sql.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
});
it('rolls back a failed native migration without marking version 3 or recreating v2', async () => {
  const t = nativeFixture(true); await expect(t.adapter.migratePersonalEntries()).rejects.toThrow('Synthetic DDL failure');
  expect(t.sql.prepare('SELECT version FROM schema_migrations').all()).toHaveLength(2);
  expect(t.sql.prepare("SELECT name FROM sqlite_master WHERE name='personal_entries'").all()).toEqual([]);
  expect(t.sql.prepare('PRAGMA user_version').get()).toMatchObject({user_version:2});
});
it('enforces raw SQLite constraints and removes book references while preserving thoughts', async () => {
  const t = backend('SQLite');
  await expect(t.db.execute("INSERT INTO personal_entries(uuid,type,body,created_at,updated_at,home_eligible) VALUES(?, 'free', 'x', 2, 1, 1)",[crypto.randomUUID()])).rejects.toThrow();
  const book = await t.books.insert(syntheticBook()), entry = await t.service.create({type:'note',body:'Persistir'});
  await expect(t.db.execute('INSERT INTO entry_books(uuid,entry_uuid,book_id,book_uuid,created_at) VALUES(?,?,?,?,?)',[crypto.randomUUID(),entry.uuid,book.id,'foreign-uuid',1])).rejects.toThrow();
  const row = entryToRow(entry); row.uuid = crypto.randomUUID(); row.open_question = 1;
  await expect(t.db.execute(`INSERT INTO personal_entries(${Object.keys(row).join(',')}) VALUES(${Object.keys(row).map(()=>'?').join(',')})`,Object.values(row))).rejects.toThrow();
});

async function archive(snapshot: CatalogSnapshot) {
  const prepared = await prepareHybridExport(snapshot,{includeEbooks:false,includeAudiobooks:false},async()=>null,crypto.randomUUID());
  const zip = await zipFixtureEntries([['manifest.json',new Blob([JSON.stringify(prepared.manifest)])],...prepared.payloads.map(p=>[p.archivePath,p.blob!] as const)]);
  const reader = new ZipReader(new BlobReader(zip),{useWebWorkers:false,checkSignature:true});
  const json:Record<string,string> = {}, inventory:HybridEvidence['zip']['inventory'][number][] = [], entries:HybridEvidence['zip']['entries'][number][] = [];
  try { for (const entry of await reader.getEntries()) {
    if (entry.directory || !entry.getData) throw Error('Unexpected ZIP directory');
    const blob = await entry.getData(new BlobWriter(),{useWebWorkers:false,checkSignature:true}); json[entry.filename] = await blob.text();
    inventory.push({rawPath:entry.filename,kind:'file',uncompressedBytes:blob.size,compressedBytes:entry.compressedSize,encrypted:false,compression:entry.compressionMethod===0?'store':'deflate'});
    entries.push({archivePath:entry.filename,sizeBytes:blob.size,sha256:await digestBlob(blob),crcVerified:true,payloadSignatureVerified:true,head:[...new Uint8Array(await blob.slice(0,65536).arrayBuffer())],tail:[...new Uint8Array(await blob.slice(-1024).arrayBuffer())]});
  } } finally { await reader.close(); }
  const source = {sizeBytes:zip.size,sha256:await digestBlob(zip)};
  const completion:BackupCompletion = {format:'minhaestante-backup',formatVersion:3,backupId:prepared.manifest.backupId,createdAt:prepared.manifest.createdAt,
    data:{relativePath:'dados.zip',...source},files:[],setSha256:''};
  completion.setSha256 = await digestBlob(new Blob([completionTuple(completion)]));
  const evidence:HybridEvidence = {zip:{source,zip64:false,json,inventory,entries,complete:true},completion,external:[],markerVerified:true};
  return {prepared,evidence,inspection:await validateHybridEvidence(evidence)};
}
async function restore(kind:'SQLite'|'Web CAS', evidence:HybridEvidence, fail = false) {
  const t = backend(kind);
  if (t.db instanceof TransactionalSqliteTestDatabase) t.db.sql.exec(ISOLATED_RESTORE_MARKER_SCHEMA);
  const domain = t.db instanceof TransactionalSqliteTestDatabase ? new SqlRestoreDomain(t.db) : new WebRestoreDomain(t.db);
  const records = new TestRecords(), journal = new RestoreJournal(records);
  const planner = new BackupV2RestorePlanner({catalog:{read:()=>domain.read()},inspect:validateHybridEvidence,capabilities:async()=>({...restoreCapabilities(),maxEntryBytes:HYBRID_LIMITS.maxEntryBytes,maxTotalBytes:HYBRID_LIMITS.maxTotalBytes})});
  const executor = new BackupV2RestoreExecutor({planner,domain,lock:testLocks(),assertIsolatedDev:async()=>{},
    staging:{stage:async()=>{throw Error('Unexpected media');},verify:async()=>{},reconcile:async()=>{}},
    checkpoint:async point=>{if(fail&&point==='commit-before-marker')throw Error('Synthetic pre-commit failure');}},journal);
  const {plan} = await planner.analyze(evidence,crypto.randomUUID());
  const result = await executor.execute(await executor.authorize(evidence,plan,{intent:'restore-synthetic-empty-library'}));
  return {...t,domain,result};
}
for (const kind of ['SQLite','Web CAS'] as const) describe(`v3 personal backup — ${kind}`,()=>{
  it('restores/reexports UUIDs, metadata, multiple book links and directed relations using the real v3 codec/executor',async()=>{
    const source = backend('SQLite'); await populate(source.db);
    const before = await new BackupCatalogRepository(snapshotPort(source.db)).read(), backup = await archive(before);
    const t = await restore(kind,backup.evidence); expect(t.result.state).toBe('RECONCILED');
    const after = await t.domain.read();
    expect(after.books.every(book=>!before.books.some(original=>original.id===book.id))).toBe(true);
    const restoredData=await readPersonalEntryData(t.db);
    for (const key of ['entries','entryBooks','entryLinks'] as const) expect(canonical(restoredData[key])).toBe(canonical(before[key]));
    const reexport = await archive({...after,...restoredData});
    expect(reexport.inspection.reading?.journey).toEqual(backup.inspection.reading?.journey);
    expect(await readPersonalEntryData(source.db)).toEqual({entries:before.entries,entryBooks:before.entryBooks,entryLinks:before.entryLinks});
    if (t.db instanceof TransactionalSqliteTestDatabase) expect(t.db.sql.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });
  it('restores an older v3 without journey as empty, preserving compatibility',async()=>{
    const t = await restore(kind,(await archive({books:[],attachments:[],positions:[],sessions:[],progress:[]})).evidence);
    expect(t.result.state).toBe('RECONCILED'); expect(await t.service.list()).toEqual([]);
  });
  it('does not commit personal rows or a receipt when the coordinated restore fails',async()=>{
    const source = backend('SQLite'); await populate(source.db);
    const t = await restore(kind,(await archive(await new BackupCatalogRepository(snapshotPort(source.db)).read())).evidence,true);
    expect(t.result.state).not.toBe('RECONCILED'); expect(await t.service.list()).toEqual([]);
    expect((await t.domain.read()).books).toEqual([]); expect(await t.domain.marker(t.result.operationId)).toBeUndefined();
  });
});
it('rejects forged cross-catalog/duplicate backup references and non-v3 export without leaking content',async()=>{
  const t = backend('SQLite'); await populate(t.db);
  const snapshot = await new BackupCatalogRepository(snapshotPort(t.db)).read(), backup = await archive(snapshot);
  const reading = structuredClone(backup.inspection.reading!); reading.journey!.entryBooks[0].bookUuid = 'foreign-catalog';
  expect(validateBackupReadingData(reading,backup.prepared.manifest,snapshot.books.map(b=>b.uuid!)).valid).toBe(false);
  const data = await readPersonalEntryData(t.db); data.entryLinks.push({...data.entryLinks[0],uuid:crypto.randomUUID()});
  expect(()=>validatePersonalEntryData(data,snapshot.books.map(b=>b.uuid!))).toThrow('DUPLICATE_LINK');
  await expect(prepareExport(snapshot,{includeEbooks:false,includeAudiobooks:false},async()=>null,crypto.randomUUID())).rejects.toThrow('CAPABILITY_UNAVAILABLE');
  const entry = (await t.service.list())[0]; expect(()=>validateEntry({...entry,updatedAt:entry.createdAt-1})).toThrow('INVALID_ENTRY');
});

it('rejects corrupted personal snapshots before replacing any live catalog rows', async () => {
  const memory = new WebInMemoryDatabaseAdapter(); await memory.initialize(); await populate(memory);
  const before = memory.exportSnapshot(), corrupt = structuredClone(before);
  corrupt.books[0][1].titulo = 'Must not replace current rows';
  corrupt.journey!.entry_books[0][1].book_uuid = 'foreign-catalog';
  expect(() => memory.restoreSnapshot(corrupt)).toThrow('RECOVERY_REQUIRED');
  expect(memory.exportSnapshot()).toEqual(before);
});
it('blocks restoring into a catalog containing only a personal diary and detects personal edits in the backup digest', async () => {
  const t = backend('SQLite'), domain = new SqlRestoreDomain(t.db);
  const backup = await archive({books:[],attachments:[],positions:[],sessions:[],progress:[]});
  const planner = new BackupV2RestorePlanner({catalog:{read:()=>domain.read()},inspect:validateHybridEvidence,capabilities:async()=>restoreCapabilities()});
  const entry = await t.service.create({type:'free',body:'Diário sintético sem obra'});
  expect((await planner.analyze(backup.evidence,'occupied-personal-diary')).plan.blockers).toContainEqual({code:'TARGET_NOT_EMPTY',at:'plan.target'});
  const before = await archive(await domain.read());
  await t.service.update(entry.uuid,{body:'Diário sintético alterado'});
  expect((await archive(await domain.read())).prepared.snapshotDigest).not.toBe(before.prepared.snapshotDigest);
});
it('keeps the old embedded v3 codec bounds independent of the scalable v4 exporter', async () => {
  const t = backend('SQLite'), entry = await t.service.create({type:'free',body:'é'.repeat(600000)});
  await expect(archive(await new BackupCatalogRepository(snapshotPort(t.db)).read())).rejects.toThrow('LIMIT_EXCEEDED');
  expect(await t.service.get(entry.uuid)).toEqual(entry);
});
