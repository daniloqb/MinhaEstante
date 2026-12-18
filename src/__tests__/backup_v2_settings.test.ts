import {describe,expect,it,vi} from 'vitest';
import {exportLegacySettingsBackup,unresolvedExports} from '../services/storage/backupV2/export/runtime';
import {BackupService} from '../services/storage/backupService';
import {backupExportMessages} from '../services/storage/backupV2/i18n/messages';
import {NativeExportDestination} from '../services/storage/backupV2/android/NativeExportDestination';
import type {NativeExportBridge} from '../services/storage/backupV2/android/NativeExportDestination';
import {DatabaseService} from '../services/database/databaseService';
import {BookRepository} from '../services/database/bookRepository';
import {BackupV2RestoreFlowController} from '../dev/backupRestoreUi/BackupV2RestoreFlowController';
import {restoreUiRuntime} from './helpers/restoreUiRuntime';
import {TransactionalSqliteTestDatabase} from './helpers/TransactionalSqliteTestDatabase';

describe('4.5 Settings composition', () => {
  it('reuses v1 generation/delivery and describes delivery without claiming disk verification', async () => {
    const generated={fileName:'synthetic.zip',booksCount:3,coversCount:1,blob:new Blob(['synthetic'])};
    const generate=vi.spyOn(BackupService,'exportZipBackup').mockResolvedValue(generated);
    const deliver=vi.spyOn(BackupService,'deliverBackupFile').mockResolvedValue(true);
    try {const r=await exportLegacySettingsBackup();expect(generate).toHaveBeenCalledOnce();expect(deliver).toHaveBeenCalledWith(generated);
      expect(r).toMatchObject({fileName:'synthetic.zip',booksCount:3,sizeBytes:9,deliveryRequested:true});expect(r).not.toHaveProperty('verified');
    } finally {generate.mockRestore();deliver.mockRestore();}
  });
  it('does not revive stale JS mirrors or block a safely cancelled native picker', () => {
    const js=[{operationId:'finished',stage:'failed'},{operationId:'unknown',stage:'transferring'}];
    expect(unresolvedExports(js,[{operationId:'finished',stage:'completed',blocking:false},{operationId:'cancel',stage:'cancelled',blocking:false}]))
      .toEqual([{operationId:'unknown',stage:'transferring'}]);
  });
  it('preserves unresolved destinations and fails closed on older native evidence', () => {
    const pending=[{operationId:'partial',stage:'failed',blocking:true},{operationId:'old',stage:'cancelled'}];
    expect(unresolvedExports([],pending)).toEqual(pending);expect(unresolvedExports([{operationId:'web',stage:'failed'}])).toHaveLength(1);
  });
  it('reports DEV authorization expiry distinctly without changing the synthetic bridge contract', async () => {
    const native={confirm:async()=>({status:'error',code:'SESSION_EXPIRED'})} as unknown as NativeExportBridge;
    await expect(new NativeExportDestination('new',native,true).confirm()).rejects.toMatchObject({code:'SESSION_EXPIRED'});
    await expect(new NativeExportDestination('new',native).confirm()).rejects.toMatchObject({code:'CONFLICT'});
  });
  it('localizes pending, generated-only and verified outcomes in all six languages', () => {
    for(const text of Object.values(backupExportMessages)) {
      expect(text.legacyGenerated).not.toEqual(text.verified);expect(text.deliveryUnknown.length).toBeGreaterThan(20);
      expect(text.recoveryBlocked.length).toBeGreaterThan(20);expect(text.sessionExpired.length).toBeGreaterThan(20);
    }
  });
});

describe('4.6 Settings routing and isolated legacy composition',()=>{
  it('round trips v1 twice through SQLite without renewing source dates, including epoch zero',async()=>{
    const databases=Array.from({length:3},()=>new TransactionalSqliteTestDatabase());
    const [source,destination,again]=databases.map(db=>new BookRepository(db));
    try {
      await source.bulkInsert([0,1700000000000].map((date,i)=>({id:i+1,uuid:`legacy-date-${i}`,origem:'manual',titulo:'Synthetic dates',
        autores:[],generos:[],tenho_fisico:false,formato:'ebook',formatos:['ebook'],status_leitura:'nenhum',dataCadastro:date,dataAtualizacao:date})));
      const before=await source.getAll();
      for(const [from,to] of [[source,destination],[destination,again]]) {
        const zip=await BackupService.exportZipBackup(undefined,from);
        await BackupService.restoreFromZip(zip.blob!,'replace',undefined,{emptyRepository:to,coverNamespace:'dev-legacy-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'});
        expect(await to.getAll()).toEqual(before);
      }
      expect(await source.getAll()).toEqual(before);
    } finally {await Promise.all(databases.map(db=>db.close()));}
  });
  it('automatically inspects a selected ZIP while keeping authorization and execution explicit',async()=>{
    const r=await restoreUiRuntime();r.adapter.autoInspect=true;
    const flow=new BackupV2RestoreFlowController(r.adapter);await flow.select();
    expect(flow.getSnapshot().preliminary?.format).toBe('v2');expect(flow.getSnapshot().phase).toBe('preliminary');
    expect(flow.canExecute).toBe(false);expect(await r.journal.list()).toEqual([]);expect((await r.domain.read()).books).toHaveLength(0);
    r.adapter.connect=async()=>{};await flow.connect();
    expect(flow.getSnapshot().phase).toBe('preliminary');expect(flow.getSnapshot().preliminary?.format).toBe('v2');
  });
  it('shows the picker as pending and returns to an available state after system cancellation',async()=>{
    const r=await restoreUiRuntime();let cancel!:()=>void;
    r.adapter.select=()=>new Promise((_,reject)=>{cancel=()=>reject({code:'CANCELLED'});});
    const flow=new BackupV2RestoreFlowController(r.adapter),pending=flow.select();
    expect(flow.getSnapshot()).toMatchObject({phase:'selecting',busy:true,source:''});
    await vi.waitFor(()=>expect(cancel).toBeTypeOf('function'));cancel();await pending;
    expect(flow.getSnapshot()).toMatchObject({phase:'cancelled',busy:false,consent:false});
    expect(flow.getSnapshot().error).toBeUndefined();expect(await r.journal.list()).toEqual([]);
  });
  it('keeps an automatically identified v1 ZIP away from the v2 executor',async()=>{
    const r=await restoreUiRuntime();r.adapter.autoInspect=true;
    r.adapter.inspect=async()=>({format:'legacy',validation:'not-verified',source:null,manifest:null,reading:null,books:[],issues:[],verifiedEntries:[],zip64:false});
    const flow=new BackupV2RestoreFlowController(r.adapter);await flow.select();await flow.execute();
    expect(flow.getSnapshot().phase).toBe('blocked');expect(flow.canExecute).toBe(false);expect(await r.journal.list()).toEqual([]);
  });
  it('runs the original v1 serializer/importer with explicit empty repositories without changing the active repository',async()=>{
    const active=new BookRepository(DatabaseService.createTestInstance()),source=new BookRepository(DatabaseService.createTestInstance()),destination=new BookRepository(DatabaseService.createTestInstance());
    const book={origem:'manual' as const,titulo:'Synthetic isolated source',autores:[],generos:[],tenho_fisico:false,formato:'fisico' as const,formatos:['fisico' as const],status_leitura:'quero_ler' as const,dataCadastro:1,dataAtualizacao:2};
    await active.insert({...book,uuid:'active-synthetic',titulo:'Synthetic active preserved'});await source.insert({...book,uuid:'isolated-synthetic'});
    BackupService.setRepository(active);const before=await active.getAll(),clear=vi.spyOn(destination,'clearAll');
    try {const zip=await BackupService.exportZipBackup(undefined,source);await BackupService.restoreFromZip(zip.blob!,'replace',undefined,{emptyRepository:destination,coverNamespace:'dev-legacy-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'});
      expect((await destination.getAll()).map(b=>b.uuid)).toEqual(['isolated-synthetic']);expect(await active.getAll()).toEqual(before);expect(clear).not.toHaveBeenCalled();
      await expect(BackupService.restoreFromZip(zip.blob!,'replace',undefined,{emptyRepository:destination,coverNamespace:'dev-legacy-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'})).rejects.toThrow('ISOLATION_REQUIRED');
    }finally{clear.mockRestore();BackupService.setRepository(null);}
  });
});
