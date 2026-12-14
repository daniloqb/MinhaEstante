import {describe,expect,it} from 'vitest';
import {writeFileSync,mkdirSync} from 'node:fs';
import {restoreCapabilities} from './helpers/syntheticRestoreBackup';
import {representativeBackupFixture} from './helpers/representativeBackup';
import {syntheticPdfSource} from '../services/storage/backupV2/experimental/syntheticDataset';
import {ANDROID_BACKUP_CAPACITY} from '../services/storage/backupV2/android/capacity';
import {validateBoundedNativePlan} from '../services/storage/backupV2/restore/execution/android/runtime';
import {TestFiles,TestRecords,testLocks} from './helpers/OpfsTestBackend';
import {TransactionalSqliteTestDatabase} from './helpers/TransactionalSqliteTestDatabase';
import {WebOpfsStorageProvider} from '../services/storage/digital/web/WebOpfsStorageProvider';
import {DigitalFileStorageService} from '../services/storage/digital/DigitalFileStorageService';
import {DigitalAttachmentCoordinator} from '../services/storage/digital/DigitalAttachmentCoordinator';
import {BackupV2RestorePlanner} from '../services/storage/backupV2/restore/BackupV2RestorePlanner';
import {inspectRestoreZip} from '../services/storage/backupV2/restore/inspectZip';
import {BackupV2RestoreExecutor} from '../services/storage/backupV2/restore/execution/BackupV2RestoreExecutor';
import {RestoreJournal} from '../services/storage/backupV2/restore/execution/journal';
import {SqlRestoreDomain,ISOLATED_RESTORE_MARKER_SCHEMA} from '../services/storage/backupV2/restore/execution/domain';
import {WebRestoreStaging} from '../services/storage/backupV2/restore/execution/web';
import {BookRepository} from '../services/database/bookRepository';
import {ReaderPositionRepository} from '../services/database/readerPositionRepository';
import {ReadingProgressRepository} from '../services/database/readingProgressRepository';
import {BackupCatalogRepository} from '../services/storage/backupV2/export/catalog';
import {BackupV2ExportCoordinator} from '../services/storage/backupV2/export/BackupV2ExportCoordinator';
import {BackupExportJournal} from '../services/storage/backupV2/export/journal';
import {exportBlobs} from '../services/storage/backupV2/web/WebExportDestination';
import {boundedBlobStream,verifyBackupZip,writeBackupZip} from '../services/storage/backupV2/zip/streamingZip';
import {digestBlob} from '../services/storage/backupV2/export/prepare';
import type {ExportDestination} from '../services/storage/backupV2/export/types';
import {managedFileReference} from '../services/storage/digital/validation';
import type {StorageResult} from '../services/storage/digital/contracts';

const value=<T,>(r:StorageResult<T>):T=>{if(r.status!=='success')throw Error(JSON.stringify(r));return r.value;};
class StreamingTestFiles extends TestFiles {
  async writeStream(area:'staging'|'committed',token:string,source:ReadableStream<Uint8Array>,max:number,
    _signal?:AbortSignal,progress?:(n:number)=>Promise<void>) {
    const reader=source.getReader(),chunks:Uint8Array[]=[];let n=0;
    try {while(true){const next=await reader.read();if(next.done)break;n+=next.value.length;if(n>max)throw Error('budget');chunks.push(next.value);await progress?.(n);}}
    finally{reader.releaseLock();}
    await this.write(area,token,new Blob(chunks as BlobPart[]));
  }
}
async function target() {
  const db=new TransactionalSqliteTestDatabase();db.sql.exec(ISOLATED_RESTORE_MARKER_SCHEMA);
  const records=new TestRecords(),files=new StreamingTestFiles(),lock=testLocks(),domain=new SqlRestoreDomain(db);
  const provider=new WebOpfsStorageProvider({records,files,lock,available:()=>true,storage:{estimate:async()=>({quota:1024**3,usage:0})} as StorageManager});
  value(await provider.interaction.requestConfiguration({interaction:'user-initiated'}));
  const staging=new WebRestoreStaging(provider,files);
  const planner=new BackupV2RestorePlanner({catalog:{read:()=>domain.read()},inspect:inspectRestoreZip,capabilities:async()=>restoreCapabilities()});
  const executor=new BackupV2RestoreExecutor({planner,domain,staging,lock,assertIsolatedDev:async()=>{}},new RestoreJournal(records));
  return {db,records,files,domain,provider,staging,async restore(zip:Blob){
    const {plan}=await planner.analyze(zip,'mutable-library-test');
    const result=await executor.execute(await executor.authorize(zip,plan,{intent:'restore-synthetic-empty-library'}));
    expect(result.state).toBe('RECONCILED');return result;
  }};
}

describe('5.0B representative mutable B → actual ZIP → isolated C (desktop SQLite, simulated files; not Android)',()=>{
  it('exports new UUID, current covers/media/history, rollback and unlink, without modifying another catalog',async()=>{
    const fixture=await representativeBackupFixture(),B=await target(),D=await target(),A=await target();
    try {
      await new BookRepository(A.db).insert({...fixture.books[0],uuid:'foreign-A',titulo:'Synthetic untouched A',capaLocalPath:null});
      const original=await A.domain.read();
      const restore=await B.restore(await fixture.zip());const before=await B.domain.read(),books=new BookRepository(B.db);
      const added=await books.insert({...fixture.books[0],id:undefined,uuid:undefined,titulo:'New B after restore',capaLocalPath:null,capaUrl:null});
      expect(before.books.some(b=>b.uuid===added.uuid)).toBe(false);
      await books.update({...before.books[0],titulo:'Edited B',status_leitura:'lendo'});
      await new ReadingProgressRepository(B.db).saveProgress({...before.progress[0],currentValue:9});
      const service=new DigitalFileStorageService([B.provider],B.provider.id),links=new DigitalAttachmentCoordinator(B.db,service,B.provider);
      const importFile=async(id:string,format:'epub'|'pdf'|'mp3')=>{
        const media=fixture.manifest.media.find(m=>m.format===format && m.state==='included')!;
        if(media.state!=='included')throw Error('fixture');
        const blob=format==='pdf'?await new Response(await syntheticPdfSource(0).open()).blob():fixture.payloads.get(media.archivePath!)!;
        return value(await service.importFile({operationId:id,selected:B.provider.registerSource(blob,`new.${format}`),type:format==='mp3'?'audiobook':'ebook',format}));
      };
      const first=value(await links.applyChange({bookId:added.id,expectedBookUuid:added.uuid,type:'ebook',intent:'attach',imported:await importFile('new-epub','epub')}));
      value(await links.applyChange({bookId:added.id,type:'audiobook',intent:'attach',imported:await importFile('new-mp3','mp3')}));
      const positions=new ReaderPositionRepository(B.db);const position=await positions.savePosition({attachmentId:first.id,locationType:'epub_cfi',location:'epubcfi(/6/2)'});
      const replacement=await importFile('replace-pdf','pdf');B.db.failInsert=true;
      expect(await links.applyChange({bookId:added.id,type:'ebook',intent:'replace',expectedAttachmentId:first.id,positionDecision:'invalidate-current',imported:replacement})).toMatchObject({status:'error',error:{code:'LINK_PERSISTENCE_FAILED'}});
      expect(await positions.getByAttachmentId(first.id)).toEqual(position);
      expect(value(await B.provider.getOperation('replace-pdf')).state).toBe('LINKING');
      B.db.failInsert=false;value(await links.recover('replace-pdf'));
      expect(await positions.getByAttachmentId(first.id)).toBeNull();
      // Retain all old bytes, including an explicitly unlinked original attachment.
      const removed=before.attachments.find(a=>a.format==='epub')!;
      const retainedBefore=B.files.data.size;
      value(await links.detach({attachmentId:removed.id,intent:'detach-only',positionDecision:'remove-current'}));expect(B.files.data.size).toBe(retainedBefore);
      expect(await B.provider.checkAccess(managedFileReference(first.storageProvider,first.storageReference))).toMatchObject({status:'success'});
      const covers=new Map<string,Blob>();
      for(const receipt of restore.receipts)if(receipt.coverReference)covers.set(receipt.coverReference,await B.staging.readCover(receipt));
      // New 1x1 red RGBA PNG, generated with zlib and valid chunk CRCs.
      const coverBlob=new Blob([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,1,0,0,0,1,8,6,0,0,0,31,21,196,137,0,0,0,13,73,68,65,84,120,156,99,248,207,192,240,31,0,5,0,1,255,137,153,61,29,0,0,0,0,73,69,78,68,174,66,96,130])]);
      expect(await digestBlob(coverBlob)).not.toBe(await digestBlob([...covers.values()][0]));
      covers.set('covers/synthetic-current-B.png',coverBlob);
      const currentBook=(await books.getById(before.books[0].id))!;
      await books.update({...currentBook,capaLocalPath:'covers/synthetic-current-B.png'});
      const snapshot=await B.domain.read();
      const catalog=new BackupCatalogRepository({...B.db,initialize:async()=>{},query:B.db.query.bind(B.db),execute:B.db.execute.bind(B.db),
        close:()=>B.db.close(),runInTransaction:B.db.runInTransaction.bind(B.db),readInSnapshot:fn=>B.db.runInTransaction(()=>fn(B.db))});
      const coordinator=new BackupV2ExportCoordinator({catalog,journal:new BackupExportJournal(B.records),
        readCover:async b=>b.capaLocalPath?covers.get(b.capaLocalPath)!:null,validateMedia:async plan=>{await exportBlobs(plan,B.provider);},maxBytes:ANDROID_BACKUP_CAPACITY.maxBytes});
      const plan=await coordinator.prepare({includeEbooks:true,includeAudiobooks:true});let zip!:Blob;
      // Test sink reuses the production codec and verifies actual bytes; no second application exporter.
      const destination:ExportDestination={kind:'test-opfs',async execute(request){
        const payloads=await exportBlobs(request,B.provider),chunks:Uint8Array[]=[];
        await writeBackupZip({manifest:request.manifest,bookUuids:snapshot.books.map(b=>b.uuid!),sources:payloads.map(p=>({archivePath:p.archivePath,sizeBytes:p.sizeBytes,open:()=>boundedBlobStream(p.blob)}))},
          new WritableStream<Uint8Array>({write:chunk=>{chunks.push(chunk);}}),{level:0,beforeFinalize:request.revalidate});
        zip=new Blob(chunks as BlobPart[]);const verified=await verifyBackupZip(zip);
        return {status:'verified',destination:'test-opfs',outputBytes:zip.size,zipSha256:await digestBlob(zip),entries:verified.entries,durationMs:0};
      }};
      const report=await coordinator.export(plan,destination,new AbortController().signal);expect(report.status).toBe('verified');
      expect(zip.size).toBeGreaterThan(20*1024**2);expect(zip.size).toBeLessThan(30*1024**2);
      expect(report.receipt!.entries.length+1).toBeGreaterThan(16);
      const nativePlan=await new BackupV2RestorePlanner({catalog:{read:()=>D.domain.read()},inspect:inspectRestoreZip,
        capabilities:async()=>({...restoreCapabilities(),platform:'android',cacheRequired:true,destinationAvailableBytes:null})}).analyze(zip,'homologation-capacity');
      validateBoundedNativePlan(nativePlan.plan,nativePlan.inspection);
      const restored=await D.restore(zip),actual=await D.domain.read();
      expect(actual.books.map(b=>b.uuid).sort()).toEqual(snapshot.books.map(b=>b.uuid).sort());expect(actual.books).toHaveLength(9);
      for(const b of snapshot.books)expect(actual.books.find(row=>row.uuid===b.uuid)).toMatchObject({titulo:b.titulo,status_leitura:b.status_leitura,tenho_fisico:b.tenho_fisico,formatos:b.formatos});
      expect(actual.attachments.map(a=>[a.format,a.checksum,a.sizeBytes]).sort()).toEqual(snapshot.attachments.map(a=>[a.format,a.checksum,a.sizeBytes]).sort());
      expect(actual.positions.map(p=>p.location)).toEqual(snapshot.positions.map(p=>p.location));
      expect(actual.progress.map(p=>p.currentValue)).toEqual(snapshot.progress.map(p=>p.currentValue));expect(actual.sessions).toHaveLength(snapshot.sessions.length);
      for(const receipt of restored.receipts)await D.staging.verify(receipt);
      const restoredCover=restored.receipts.find(r=>r.intent.kind==='cover')!;
      expect(await digestBlob(await D.staging.readCover(restoredCover))).toBe(await digestBlob(coverBlob));
      expect(await A.domain.read()).toEqual(original);expect(await B.domain.read()).toEqual(snapshot);
      expect(actual.books.some(b=>b.uuid==='foreign-A')).toBe(false);
      // Only synthetic artifacts; useful for independent review, never a personal backup.
      const dir='/tmp/minhaestante50b-automated';mkdirSync(dir,{recursive:true});writeFileSync(`${dir}/B-current-v2.zip`,Buffer.from(await zip.arrayBuffer()));
      writeFileSync(`${dir}/evidence.json`,JSON.stringify({environment:'desktop SQLite + simulated files; not Android',zipSha256:report.receipt!.zipSha256,outputBytes:zip.size,entries:report.receipt!.entries,books:actual.books.map(b=>b.uuid),restoreState:restored.state,originalPreserved:true},null,2));
    } finally {await Promise.all([A.db.close(),B.db.close(),D.db.close()]);}
  },240_000);
});
