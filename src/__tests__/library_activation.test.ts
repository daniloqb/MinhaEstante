import {beforeEach,describe,expect,it,vi} from 'vitest';
const fake=vi.hoisted(()=>({selection:{version:1 as const,active:'original',generation:0,previous:undefined as string|undefined},db:undefined as any,bootstrap:vi.fn(),activate:vi.fn(),native:true,fail:false,databases:new Map<string,any>(),startEmpty:vi.fn(),close:vi.fn(),unknownDelete:false}));
vi.mock('@capacitor/core',async original=>{
  const actual=await original<typeof import('@capacitor/core')>();
  return{...actual,Capacitor:{...actual.Capacitor,isNativePlatform:()=>false,getPlatform:()=>fake.native?'android':'web',isPluginAvailable:()=>true},
    registerPlugin:(name:string)=>name==='LibraryActivation'?{
      bootstrap:async()=>{fake.bootstrap();return fake.fail?{status:'error',code:'INTEGRITY_MISMATCH'}:{status:'success',value:{selection:{...fake.selection},catalog:{id:fake.selection.active,kind:fake.selection.active===C?'empty':'restored'}}};},
      previewDeletion:async({id}:any)=>id==='original'||id===fake.selection.active?{status:'error',code:id==='original'?'LIBRARY_PROTECTED':'LIBRARY_ACTIVE'}:{status:'success',value:{id,revision:'checked-delete'}},
      deleteLibrary:async(request:any)=>{if(fake.unknownDelete)throw Error('Transport lost');
        if(request.id==='original'||request.id===fake.selection.active)return{status:'error',code:request.id==='original'?'LIBRARY_PROTECTED':'LIBRARY_ACTIVE'};
        if(request.expectedActive!==fake.selection.active||request.expectedGeneration!==fake.selection.generation)return{status:'error',code:'STALE_SELECTION'};
        fake.databases.delete(request.id);return{status:'success',value:{deleted:true,bytesRemoved:100}};},
      startEmpty:async(request:any)=>{fake.startEmpty(request);if(fake.fail)return{status:'error',code:'OPERATION_CONFLICT'};
        if(request.expectedActive!==fake.selection.active||request.expectedGeneration!==fake.selection.generation)return{status:'error',code:'STALE_SELECTION'};
        const empty=new fake.db.constructor();empty.migratePersonalEntries=async()=>{};await empty.initialize();fake.databases.set(C,empty);
        fake.selection={version:1,active:C,previous:fake.selection.active,generation:fake.selection.generation+1};return{status:'success',value:{selection:{...fake.selection}}};},
      activate:async(request:any)=>{fake.activate(request);if(fake.fail)return{status:'error',code:'OPERATION_CONFLICT'};
        if(request.expectedActive!==fake.selection.active||request.expectedGeneration!==fake.selection.generation)return{status:'error',code:'STALE_SELECTION'};
        fake.selection={version:1,active:request.id,previous:fake.selection.active,generation:fake.selection.generation+1};return{status:'success',value:{selection:{...fake.selection}}};},
    }:actual.registerPlugin(name)};
});
vi.mock('../services/storage/backupV2/restore/execution/android/runtime',()=>({createIsolatedAndroidRestore:async(id:string)=>({db:fake.databases.get(id)??fake.db,close:fake.close})}));
const C='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const B='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const book={origem:'manual' as const,titulo:'Synthetic B',autores:[],generos:[],formato:'fisico' as const,tenho_fisico:true,status_leitura:'nenhum' as const,dataCadastro:1,dataAtualizacao:1};
beforeEach(async()=>{vi.resetModules();vi.stubGlobal('__ATTACHMENTS_DEV_BUILD__',true);fake.selection={version:1,active:'original',generation:0,previous:undefined};fake.native=true;fake.fail=false;fake.databases.clear();fake.unknownDelete=false;vi.clearAllMocks();
  const{WebInMemoryDatabaseAdapter}=await import('../services/database/databaseService');fake.db=new WebInMemoryDatabaseAdapter();fake.db.migratePersonalEntries=async()=>{};await fake.db.initialize();
});
async function activate(id:string){const{activateLibrary}=await import('../services/library/androidLibrary');return activateLibrary({summary:{id,kind:id==='original'?'original':'restored',available:true,integrity:'verified',revision:'checked'},books:[],attachments:0,positions:0,sessions:0,progress:0},{...fake.selection},()=>{});}
describe('DEV library activation (simulated native bridge, real repositories)',()=>{
  it('releases the selected native runtime if its additive personal migration fails before binding',async()=>{
    fake.selection.active=B;fake.db.migratePersonalEntries=vi.fn().mockRejectedValue(new Error('SYNTHETIC_MIGRATION_FAILURE'));
    const {resolveStartupLibrary}=await import('../services/library/androidLibrary');
    await expect(resolveStartupLibrary()).rejects.toThrow('SYNTHETIC_MIGRATION_FAILURE');
    expect(fake.close).toHaveBeenCalledOnce();
    expect((await import('../services/library/activeCatalog')).activeCatalogId()).toBe('original');
    expect(fake.selection.active).toBe(B);
  });
  it('deletes only the confirmed inactive identity and resumes the active catalog after native acknowledgement',async()=>{
    fake.selection.active=B;fake.databases.set(C,{});
    const{bookRepository}=await import('../services/database/bookRepository');await bookRepository.insert({...book,titulo:'Active preserved'});
    const{previewLibraryDeletion,deleteInactiveLibrary}=await import('../services/library/androidLibrary');
    const proof=await previewLibraryDeletion(C);expect(await deleteInactiveLibrary(proof,{...fake.selection})).toMatchObject({deleted:true,bytesRemoved:100});
    expect(fake.databases.has(C)).toBe(false);expect((await bookRepository.getAll())[0].titulo).toBe('Active preserved');
    await expect(previewLibraryDeletion(B)).rejects.toThrow('LIBRARY_ACTIVE');await expect(previewLibraryDeletion('original')).rejects.toThrow('LIBRARY_PROTECTED');
    await expect(deleteInactiveLibrary({id:B,revision:'forged'},fake.selection)).rejects.toThrow('LIBRARY_ACTIVE');
    expect((await bookRepository.getAll())[0].titulo).toBe('Active preserved');
  });
  it('keeps writes fenced after an unknown deletion result until a cold bootstrap',async()=>{
    const{deleteInactiveLibrary}=await import('../services/library/androidLibrary');fake.unknownDelete=true;
    await expect(deleteInactiveLibrary({id:C,revision:'checked-delete'},fake.selection)).rejects.toThrow('LIBRARY_DELETE_INCOMPLETE');
    const{bookRepository}=await import('../services/database/bookRepository');await expect(bookRepository.insert(book)).rejects.toThrow('LIBRARY_SWITCH_IN_PROGRESS');
    vi.resetModules();const reopened=await import('../services/database/bookRepository');expect((await reopened.bookRepository.insert(book)).titulo).toBe(book.titulo);
  });
  it('starts empty, preserves the old domain and binds all repositories to the persisted empty selection after cold bootstrap',async()=>{
    fake.selection.active=B;
    const{bookRepository}=await import('../services/database/bookRepository');const previous=await bookRepository.insert({...book,titulo:'Preserved synthetic'});
    const before=fake.db.exportSnapshot();const{startEmptyLibrary}=await import('../services/library/androidLibrary');const reload=vi.fn();
    await startEmptyLibrary({...fake.selection},reload);expect(reload).toHaveBeenCalledOnce();expect(fake.selection.active).toBe(C);expect(fake.selection.previous).toBe(B);
    await expect(bookRepository.insert(book)).rejects.toThrow('LIBRARY_SWITCH_IN_PROGRESS');
    vi.resetModules();const current=await import('../services/database/bookRepository');expect(await current.bookRepository.getAll()).toEqual([]);
    const{bookAttachmentRepository}=await import('../services/database/bookAttachmentRepository');expect(await bookAttachmentRepository.getByBookId(previous.id)).toEqual([]);
    const{readingSessionRepository}=await import('../services/database/readingSessionRepository');expect(await readingSessionRepository.getHistoryByBookId(previous.id)).toEqual([]);
    const{ReadingTrackingService}=await import('../services/reader/ReadingTracking');expect(await new ReadingTrackingService((await import('../services/database/databaseService')).DatabaseService.getInstance(),()=>C).list()).toEqual([]);
    expect(fake.db.exportSnapshot()).toEqual(before);await expect((await import('../services/storage')).BookStorage.shouldImportLegacyCatalog()).resolves.toBe(false);
    const saved=await current.bookRepository.insert({...book,titulo:'New empty catalog book'});expect(saved.titulo).toBe('New empty catalog book');
    expect(fake.db.exportSnapshot()).toEqual(before);
    vi.resetModules();
    expect((await (await import('../services/database/bookRepository')).bookRepository.getAll()).map(x=>x.titulo)).toEqual(['New empty catalog book']);
    expect((await import('../services/library/activeCatalog')).activeCatalogId()).toBe(C);
    await activate(B);vi.resetModules();expect((await (await import('../services/database/bookRepository')).bookRepository.getAll()).map(x=>x.titulo)).toEqual(['Preserved synthetic']);
    await activate(C);vi.resetModules();
    expect((await (await import('../services/database/bookRepository')).bookRepository.getAll()).map(x=>x.titulo)).toEqual(['New empty catalog book']);
    expect((await import('../services/library/activeCatalog')).activeCatalogId()).toBe(C);
    expect(fake.db.exportSnapshot()).toEqual(before);
  });
  it('keeps the previous catalog writable when empty creation is rejected before selection commit',async()=>{
    const{startEmptyLibrary}=await import('../services/library/androidLibrary');fake.fail=true;
    await expect(startEmptyLibrary({...fake.selection},()=>{})).rejects.toThrow('OPERATION_CONFLICT');expect(fake.selection.active).toBe('original');fake.fail=false;
    expect((await (await import('../services/database/bookRepository')).bookRepository.insert(book)).titulo).toBe(book.titulo);
  });
  it('starts with original without opening a restored database',async()=>{
    const{DatabaseService}=await import('../services/database/databaseService');const db=DatabaseService.getInstance();await db.initialize();
    await db.execute('INSERT INTO books (titulo) VALUES (?);',['Synthetic A']);expect(await fake.db.query('SELECT * FROM books;')).toEqual([]);expect(fake.bootstrap).toHaveBeenCalledOnce();
  });
  it('binds books, covers, attachments and positions to B across reopen and returns to A without clearing B',async()=>{
    const{BookRepository}=await import('../services/database/bookRepository');const b=new BookRepository(fake.db);const saved=await b.insert({...book,capaLocalPath:`covers/library-${B}-cover_test.jpg`});
    const{BookAttachmentRepository}=await import('../services/database/bookAttachmentRepository');const{ReaderPositionRepository}=await import('../services/database/readerPositionRepository');
    const media=await new BookAttachmentRepository(fake.db).create({bookId:saved.id,type:'ebook',format:'epub',filename:'synthetic.epub',sizeBytes:4,storageProvider:'saf_document',storageReference:'synthetic-b',checksum:'a'.repeat(64)});
    await new ReaderPositionRepository(fake.db).savePosition({attachmentId:media.id,locationType:'epub_cfi',location:'epubcfi(/6/2)'});
    const before=fake.db.exportSnapshot();await activate(B);expect(fake.selection.active).toBe(B);
    vi.resetModules();const{bookRepository}=await import('../services/database/bookRepository');expect((await bookRepository.getAll())[0].capaLocalPath).toContain(`library-${B}`);
    const{bookAttachmentRepository}=await import('../services/database/bookAttachmentRepository');const{readerPositionRepository}=await import('../services/database/readerPositionRepository');
    expect(await bookAttachmentRepository.getByBookId(saved.id)).toHaveLength(1);expect((await readerPositionRepository.getByAttachmentId(media.id))?.location).toBe('epubcfi(/6/2)');
    await bookRepository.update({...saved,titulo:'Edited only in B'});const added=await bookRepository.insert({...book,titulo:'New B'});expect(added.id).not.toBe(saved.id);
    await activate('original');const after=fake.db.exportSnapshot();expect(after.attachments).toEqual(before.attachments);expect(after.positions).toEqual(before.positions);
    vi.resetModules();const original=await import('../services/database/bookRepository');expect(await original.bookRepository.getAll()).toEqual([]);expect((await b.getAll()).map(x=>x.titulo)).toEqual(expect.arrayContaining(['Edited only in B','New B']));
  });
  it('rejects an inconsistent persisted selection without falling back to original',async()=>{
    fake.selection.active=B;fake.fail=true;const{bookRepository}=await import('../services/database/bookRepository');
    await expect(bookRepository.getAll()).rejects.toThrow('INTEGRITY_MISMATCH');await expect(bookRepository.insert(book)).rejects.toThrow('INTEGRITY_MISMATCH');expect(fake.db.exportSnapshot().books).toHaveLength(0);
  });
  it('preserves selection on pre-commit failure and permits original writes again',async()=>{
    fake.fail=true;await expect(activate(B)).rejects.toThrow('OPERATION_CONFLICT');expect(fake.selection.active).toBe('original');fake.fail=false;
    const{bookRepository}=await import('../services/database/bookRepository');expect((await bookRepository.insert(book)).titulo).toBe(book.titulo);
  });
  it('rejects late async writes after durable selection and never writes into B',async()=>{
    const{bookRepository}=await import('../services/database/bookRepository');await bookRepository.initialize();
    let finish!:(value:typeof book)=>void;const delayed=new Promise<typeof book>(resolve=>{finish=resolve;}).then(value=>bookRepository.insert(value));
    await activate(B);finish(book);await expect(delayed).rejects.toThrow('LIBRARY_SWITCH_IN_PROGRESS');expect(fake.db.exportSnapshot().books).toHaveLength(0);
  });
  it('serializes accepted work before activation and rejects work submitted after the fence',async()=>{
    const{LibraryOperationFence}=await import('../services/library/LibraryOperationFence');const fence=new LibraryOperationFence();let done!:()=>void;
    const pending=fence.run(()=>new Promise<void>(resolve=>{done=resolve;}));let frozen=false;const freezing=fence.freeze().then(()=>{frozen=true;});
    await Promise.resolve();expect(frozen).toBe(false);await expect(fence.run(async()=>{})).rejects.toThrow('LIBRARY_SWITCH_IN_PROGRESS');done();await pending;await freezing;expect(frozen).toBe(true);
  });
  it('keeps a committed selection fenced if UI reload fails; next startup resolves persisted B',async()=>{
    const{activateLibrary}=await import('../services/library/androidLibrary');const{DatabaseService}=await import('../services/database/databaseService');const db=DatabaseService.getInstance();await db.initialize();
    await activateLibrary({summary:{id:B,kind:'restored',available:true,integrity:'verified',revision:'checked'},books:[],attachments:0,positions:0,sessions:0,progress:0},{...fake.selection},()=>{throw Error('Reload failed');});
    expect(fake.selection.active).toBe(B);await expect(db.execute('DELETE FROM books')).rejects.toThrow('LIBRARY_SWITCH_IN_PROGRESS');
    vi.resetModules();const next=await import('../services/database/databaseService');await next.DatabaseService.getInstance().initialize();expect((await import('../services/library/activeCatalog')).activeCatalogId()).toBe(B);
  });
  it('exports selected books through v1 and prevents the original v2 writer from handling B',async()=>{
    fake.selection.active=B;const{bookRepository}=await import('../services/database/bookRepository');await bookRepository.insert({...book,uuid:'synthetic-selected-b'});
    const{BackupService}=await import('../services/storage/backupService');const result=await BackupService.exportZipBackup();const extracted=await BackupService.validateAndExtractZip(result.blob!);expect(extracted.books.map(x=>x.uuid)).toEqual(['synthetic-selected-b']);
    const{createBackupExporter}=await import('../services/storage/backupV2/export/runtime');await expect(createBackupExporter()).rejects.toMatchObject({code:'CAPABILITY_UNAVAILABLE'});
  });
  it('rejects cross-catalog physical cover references and never imports the legacy fallback into B',async()=>{
    fake.selection.active=B;const{bookRepository}=await import('../services/database/bookRepository');await expect(bookRepository.insert({...book,capaLocalPath:'covers/original-personal.jpg'})).rejects.toThrow('OWNERSHIP_MISMATCH');
    const{BookStorage}=await import('../services/storage');expect(await BookStorage.shouldImportLegacyCatalog()).toBe(false);expect(fake.db.exportSnapshot().books).toHaveLength(0);
  });
  it('drains the complete cover update before committing the switch',async()=>{
    const{bookRepository}=await import('../services/database/bookRepository');const saved=await bookRepository.insert({...book,titulo:'A',capaLocalPath:'covers/synthetic-a-old.jpg'});
    const{DatabaseService}=await import('../services/database/databaseService');let source:any;
    await DatabaseService.getInstance().withLibraryOperation(async db=>{source=db;});
    const{CoverStorageService}=await import('../services/storage/coverStorageService');let finish!:(value:{relativePath:string;originalUrl:null})=>void;
    const save=vi.spyOn(CoverStorageService,'saveCover').mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
    const remove=vi.spyOn(CoverStorageService,'deleteCover').mockResolvedValue(true);
    try {
      const update=bookRepository.update({...saved,titulo:'Edited A',capaUrl:'data:image/jpeg;base64,synthetic'});
      await vi.waitFor(()=>expect(save).toHaveBeenCalledOnce());
      const switching=activate(B);await new Promise(resolve=>setTimeout(resolve,0));expect(fake.activate).not.toHaveBeenCalled();
      finish({relativePath:'covers/synthetic-a-new.jpg',originalUrl:null});await update;await switching;
      const stored=await source.query('SELECT * FROM books;');expect(stored[0].titulo).toBe('Edited A');expect(stored[0].capa_local_path).toBe('covers/synthetic-a-new.jpg');
      expect(fake.db.exportSnapshot().books).toHaveLength(0);expect(remove).toHaveBeenCalledOnce();
    } finally {save.mockRestore();remove.mockRestore();}
  });
  it('routes restored attachment calls to a captured catalog without falling back to the global journal',async()=>{
    fake.selection.active=B;
    const native={getConfiguration:vi.fn(),checkManagedAccess:vi.fn().mockResolvedValue({status:'error',error:{code:'INVALID_REFERENCE'}}),
      listOperations:vi.fn().mockResolvedValue({status:'success',value:{operations:[]}}),
      recoverImport:vi.fn().mockResolvedValue({status:'error',error:{code:'INVALID_REFERENCE'}})};
    const{RestoredSafStorageProvider}=await import('../services/library/RestoredSafStorageProvider');const provider=new RestoredSafStorageProvider(native as any,()=>true,B);
    const{managedFileReference}=await import('../services/storage/digital/validation');
    expect(await provider.checkAccess(managedFileReference('saf_document','token-a'))).toMatchObject({status:'error',error:{code:'INVALID_REFERENCE'}});
    expect(native.checkManagedAccess).toHaveBeenCalledWith({storageReference:'token-a',catalogId:B});
    expect(await provider.listOperations()).toEqual({status:'success',value:[]});
    expect(native.listOperations).toHaveBeenCalledWith({catalogId:B});
    expect(await provider.recoverImport('foreign-operation')).toMatchObject({status:'error',error:{code:'INVALID_REFERENCE'}});
    expect(native.recoverImport).toHaveBeenCalledWith({operationId:'foreign-operation',catalogId:B});
    expect(provider.getCapabilities().available).toMatchObject({selectFile:true,configure:false,deleteManagedFiles:false});
  });
  it('accepts completed restore snapshots without inventing an import intent, but rejects incomplete restore receipts',async()=>{
    const{storedFile}=await import('./helpers/DigitalStorageTestProvider');
    const stored=storedFile('saf_document','restored-file');
    const operation={operationId:stored.operationId,state:'COMPLETED',type:'ebook',format:stored.metadata.format,
      bytesProcessed:stored.metadata.sizeBytes,createdAt:1,updatedAt:1,stored};
    const listOperations=vi.fn().mockResolvedValue({status:'success',value:{operations:[operation]}});
    const{RestoredSafStorageProvider}=await import('../services/library/RestoredSafStorageProvider');
    const provider=new RestoredSafStorageProvider({listOperations} as any,()=>true,B);
    const result=await provider.listOperations();expect(result.status).toBe('success');
    if(result.status==='success')expect(result.value[0].linkContext).toBeUndefined();
    expect(await provider.recovery.listPendingImports()).toEqual({status:'success',value:[]});
    listOperations.mockResolvedValue({status:'success',value:{operations:[{...operation,state:'LINKING',
      linkContext:{attachmentId:'restored-attachment',bookId:1,type:'ebook',format:stored.metadata.format}}]}});
    expect(await provider.listOperations()).toMatchObject({status:'error',error:{code:'RECOVERY_REQUIRED'}});
  });
  it('rejects switching while an attachment picker or confirmation owns the fence',async()=>{
    const{LibraryOperationFence}=await import('../services/library/LibraryOperationFence');const fence=new LibraryOperationFence();
    const release=fence.hold();await expect(fence.freeze()).rejects.toThrow('OPERATION_CONFLICT');
    await expect(fence.run(async()=>42)).resolves.toBe(42);release();release();await fence.freeze();
    expect(()=>fence.hold()).toThrow('LIBRARY_SWITCH_IN_PROGRESS');
  });
  it('keeps activation resolution out of Web/PWA',async()=>{
    fake.native=false;const{DatabaseService}=await import('../services/database/databaseService');await DatabaseService.getInstance().initialize();expect(fake.bootstrap).not.toHaveBeenCalled();
  });
});
