import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it, vi} from 'vitest';
import JSZip from 'jszip';
import type {LocaleId} from '../i18n/types';
import {DarkWalnutPalette} from '../theme/woodTheme';
import {backupPresentationMessages} from '../services/storage/backupV2/settings/presentationMessages';
import {boundedAndroidRestoreCapacity, exceedsRestoreCapacity, exceedsExportCapacity} from '../services/storage/backupV2/settings/capabilities';
import {prepareExport} from '../services/storage/backupV2/export/prepare';
import {BackupService} from '../services/storage/backupService';
import {BackupV2RestoreFlowController,safeRestoreError} from '../services/storage/backupV2/settings/RestoreFlowController';
import {unwrapRestoreNative} from '../services/storage/backupV2/restore/android/NativeRestoreInspector';
import {failedRestoreInspection} from '../services/storage/backupV2/restore/validation';
import {restoreUiRuntime} from './helpers/restoreUiRuntime';
import BackupRestoreFlow from '../components/BackupRestoreFlow';
import {BackupSettingsSection} from '../components/BackupSettingsSection';
let locale:LocaleId='pt-BR';
vi.mock('../i18n/I18nContext',()=>({useI18n:()=>({locale})}));

// These are presentation/service regressions with synthetic storage, not native SAF evidence.
describe('5.0A product presentation and safe routing',()=>{
  it('distinguishes a refused inspection cache from a real pending restore without leaking native details',async()=>{
    let inspection;
    try{unwrapRestoreNative({status:'error',code:'INSPECTION_CACHE_UNTRUSTED'});}
    catch(error){inspection=failedRestoreInspection(error);}
    expect(inspection).toMatchObject({format:'unknown',validation:'failed',issues:[{code:'INSPECTION_CACHE_UNTRUSTED'}]});
    expect(safeRestoreError(inspection!.issues[0])).toBe('inspection');
    expect(safeRestoreError({code:'RECOVERY_REQUIRED'})).toBe('recovery');
    expect(Object.values(backupPresentationMessages).every(t=>t.inspectionUnavailable&&t.inspectionUnavailable!==t.pendingHint)).toBe(true);
    const runtime=await restoreUiRuntime(),operations=vi.spyOn(runtime.adapter,'operations');
    runtime.adapter.retireInspectionCache=async()=>{throw {code:'RECOVERY_REQUIRED'};};
    const flow=new BackupV2RestoreFlowController(runtime.adapter);await flow.retireInspectionCache();
    expect(operations).toHaveBeenCalledOnce();expect(flow.getSnapshot().error).toBe('recovery');
    expect((await runtime.domain.read()).books).toHaveLength(0);

  });
  it.each(Object.keys(backupPresentationMessages) as LocaleId[])('keeps the initial screen brief and translated in %s',language=>{
    locale=language;
    const html=renderToStaticMarkup(<BackupSettingsSection palette={DarkWalnutPalette} books={[]} onLegacyRestore={()=>{}} onBusyChange={()=>{}}/>);
    expect(html).toContain(backupPresentationMessages[language].title);
    expect(html).toContain(`>${backupPresentationMessages[language].backup}</button>`);
    expect(html).toContain(`>${backupPresentationMessages[language].restore}</button>`);
    expect(html).toContain('id="backup-backup-panel" hidden=""');
    expect(html).toContain('id="backup-restore-panel" hidden=""');
    expect(html).not.toMatch(/SHA-256|OWNERSHIP_MISMATCH|NEEDS_REVIEW|content:\/\//);
  });
  it('selects and completely inspects v2 without executing, then uses the existing empty-target executor',async()=>{
    locale='pt-BR';const runtime=await restoreUiRuntime();runtime.adapter.autoInspect=true;
    const flow=new BackupV2RestoreFlowController(runtime.adapter);await flow.refresh();await flow.select();
    expect(flow.getSnapshot().preliminary?.format).toBe('v2');expect(await runtime.journal.list()).toEqual([]);
    const html=renderToStaticMarkup(<BackupRestoreFlow adapter={runtime.adapter} palette={DarkWalnutPalette} onBusyChange={()=>{}}/>);
    expect(html).toContain('Selecionar arquivo');expect(html).not.toContain('DEV ·');
    await flow.verify();expect(flow.getSnapshot().analysis?.inspection.validation).toBe('verified');
    await flow.execute();expect((await runtime.domain.read()).books).toHaveLength(0);
    flow.setConsent(true);await flow.execute();
    expect(flow.getSnapshot().library?.integrity).toBe('verified');expect(flow.getSnapshot().record?.state).toBe('RECONCILED');
    expect((await runtime.journal.list())).toHaveLength(1);
  });
  it('counts metadata entries in the real Android limit before offering execution',async()=>{
    const runtime=await restoreUiRuntime(),inspection=await runtime.adapter.inspect(()=>{});
    expect(exceedsRestoreCapacity(inspection,boundedAndroidRestoreCapacity)).toBe(false);
    expect(exceedsRestoreCapacity({...inspection,source:{sizeBytes:104*1024**2+1,sha256:'a'.repeat(64)}},boundedAndroidRestoreCapacity)).toBe(true);
    const covers=Array.from({length:1022},(_,i)=>({archivePath:`covers/${i}.png`,sizeBytes:1,sha256:'a'.repeat(64)}));
    expect(exceedsRestoreCapacity({...inspection,manifest:{...runtime.fixture.manifest,covers,media:[]}},boundedAndroidRestoreCapacity)).toBe(true);
  });
  it('rejects an export that exceeds the connected variant before requesting a destination',async()=>{
    const runtime=await restoreUiRuntime();
    const plan=await prepareExport({books:runtime.fixture.books,attachments:[],positions:[],sessions:[],progress:[]},{includeEbooks:true,includeAudiobooks:false},async()=>null,'backup-capacity');
    expect(exceedsExportCapacity(plan,{maxBytes:8*1024**2,maxFiles:16})).toBe(false);
    expect(exceedsExportCapacity(plan,{maxBytes:8*1024**2,maxFiles:2})).toBe(true);
    expect(exceedsExportCapacity(plan,{maxBytes:plan.totalBytes-1})).toBe(true);
  });
  it.each([
    {backupVersion:2,format:'minhaestante-backup',version:1,appId:'com.booknookapp'},
    {version:7,appId:'com.booknookapp'},
  ])('refuses digital or unknown versions before the legacy importer reads books: %j',async manifest=>{
    const zip=new JSZip();zip.file('manifest.json',JSON.stringify(manifest));zip.file('books.json','[]');
    await expect(BackupService.validateAndExtractZip(await zip.generateAsync({type:'uint8array'}))).rejects.toThrow('UNSUPPORTED_VERSION');
  });
  it('retains the pending recovery path instead of executing another restore',async()=>{
    const runtime=await restoreUiRuntime(async point=>{if(point==='after-intent')throw {code:'IO_FAILED'};});
    const flow=new BackupV2RestoreFlowController(runtime.adapter);await flow.refresh();await flow.select();await flow.inspect();await flow.verify();flow.setConsent(true);await flow.execute();
    expect(flow.getSnapshot().operations).toHaveLength(1);expect(flow.canExecute).toBe(false);
    expect((await runtime.domain.read()).books).toHaveLength(0);
    const previous=flow.getSnapshot().operations[0].operationId;await flow.recover(previous);
    expect((await runtime.journal.list())).toHaveLength(1);
  });
});
