import { Capacitor } from '@capacitor/core';
import { DatabaseService } from '../../services/database/databaseService';
import { WebPersistentDatabaseAdapter } from '../../services/database/webPersistentDatabaseAdapter';
import { BookRepository } from '../../services/database/bookRepository';
import { IndexedDbStore } from '../../services/storage/web/IndexedDbStore';
import { BrowserOpfsFiles } from '../../services/storage/digital/web/OpfsFiles';
import { WebOpfsStorageProvider } from '../../services/storage/digital/web/WebOpfsStorageProvider';
import { getPlatformDigitalLibrary } from '../../services/storage/digital/platform';
import { attachmentsDevEnabled } from '../../services/storage/digital/attachmentsDevGate';
import { BackupV2RestorePlanner } from '../../services/storage/backupV2/restore/BackupV2RestorePlanner';
import { RestoreCatalogRepository } from '../../services/storage/backupV2/restore/catalog';
import { restoreCatalogDigest } from '../../services/storage/backupV2/restore/digest';
import { readRestoreCapabilities } from '../../services/storage/backupV2/restore/runtime';
import { inspectWebRestoreZip } from '../../services/storage/backupV2/restore/web/WebRestoreInspector';
import { canonical, digestBlob } from '../../services/storage/backupV2/export/prepare';
import type { RestoreInspectionOptions } from '../../services/storage/backupV2/restore/contracts';
import type { IDatabaseService } from '../../services/database/types';

/** Isolated harness only. Creating fixtures is separate from the baseline/analysis interval. No executor. */
async function main() {
  if (!await attachmentsDevEnabled()) throw Error('DEV required');
  const native = Capacitor.isNativePlatform();
  // Diagnostic identity only, on an exclusive test origin; never a portable token or user-library setting.
  const existing = native ? null : localStorage.getItem('restore-synthetic-43a-run');
  const runId = existing && /^[a-f0-9-]{36}$/.test(existing) ? existing : crypto.randomUUID();
  if(!native && !existing)localStorage.setItem('restore-synthetic-43a-run',runId);
  const records = native ? undefined : new IndexedDbStore(`minhaestante-restore-synthetic-${runId}`);
  const db: IDatabaseService = native ? DatabaseService.getInstance() : new WebPersistentDatabaseAdapter(records);
  await db.initialize();
  const catalog = native ? RestoreCatalogRepository.fromInitializedService(db as DatabaseService,[0,1,2].map(i=>`backup-export-42b-book-${i}`)) : new RestoreCatalogRepository(db);
  if (native && (await catalog.read()).books.some(b=>b.observacoes!=='backup-export-synthetic-4.2B')) throw Error('Known synthetic catalog required');
  const files = native ? undefined : new BrowserOpfsFiles(navigator.storage,`restore-synthetic-${runId}`);
  const provider = native ? undefined : new WebOpfsStorageProvider({records,files});
  const inspect = async (source: Blob | string, options: RestoreInspectionOptions) => typeof source === 'string'
    ? (await import('../../services/storage/backupV2/restore/android/NativeRestoreInspector')).inspectNativeRestoreZip(source,options)
    : inspectWebRestoreZip(source,options);
  const planner = new BackupV2RestorePlanner({catalog,inspect,capabilities:()=>readRestoreCapabilities(provider)});
  let source: Blob | string | undefined, stop = new AbortController();
  const status = document.querySelector('#result')!;
  const show = (value:unknown) => {status.textContent=JSON.stringify(value,null,2);};
  const snapshot = async () => {
    const c=await catalog.read(), domain=records ? await records.get('domain') : null;
    const inventory=files ? await files.inventory() : null;
    const configuration=provider ? await provider.getConfiguration() : (await getPlatformDigitalLibrary());
    return canonical({catalogDigest:await restoreCatalogDigest(c),revision:c.domainRevision,domain,inventory,
      configuration:provider?configuration:null});
  };
  const api = {
    async selectNative() {
      const {NativeRestoreInspection,unwrapRestoreNative}=await import('../../services/storage/backupV2/restore/android/NativeRestoreInspector');
      source=unwrapRestoreNative(await NativeRestoreInspection.selectSource({interaction:'user-initiated'})).sourceToken;return {selected:true};
    },
    async analyze(complete=true) {
      if(!source)throw Error('Select a synthetic ZIP');stop=new AbortController();const before=await snapshot();
      const result=await planner.analyze(source,`plan-${crypto.randomUUID()}`,{complete,signal:stop.signal});
      const after=await snapshot();if(before!==after)throw Error('Read-only snapshot changed');
      return {validation:result.inspection.validation,format:result.inspection.format,counts:result.plan.counts,conflicts:result.plan.conflicts.map(c=>c.kind),
        blockers:result.plan.blockers,executable:result.plan.executable,unchanged:true,sourceDigest:result.plan.source?.sha256};
    },
    cancel(){stop.abort();return {requested:true};},
    async cancelNative() {
      if(!source)throw Error('Select a synthetic ZIP');const before=await snapshot(),controller=new AbortController();
      const pending=inspect(source,{signal:controller.signal});setTimeout(()=>controller.abort(),10);
      const result=await pending;return {validation:result.validation,issues:result.issues,unchanged:before===await snapshot()};
    },
    async proof() {
      if(native)throw Error('Installed Web PWA proof only');
      const dir=await (await navigator.storage.getDirectory()).getDirectoryHandle(`restore-received-fixtures-${runId}`);
      const file=await (await dir.getFileHandle('web-small.zip')).getFile(),before=await snapshot();
      const result=await planner.analyze(file,`plan-${crypto.randomUUID()}`);
      return {snapshot:await snapshot(),verified:result.inspection.validation,preserved:before===await snapshot(),standalone:matchMedia('(display-mode: standalone)').matches,offline:!navigator.onLine};
    },
    async webMatrix() {
      if(native || !provider || !files || !records)throw Error('Web-only isolated synthetic matrix');
      // Explicit fixture preparation, before every read-only snapshot boundary. Never uses application namespaces.
      const configured=await provider.interaction.requestConfiguration({interaction:'user-initiated'});
      if(configured.status!=='success')throw Error('Synthetic provider unavailable');
      const root=await (await navigator.storage.getDirectory()).getDirectoryHandle(`restore-received-fixtures-${runId}`,{create:true});
      const names=['web-small.zip','web-zip64.zip','web-streaming.zip'], received:File[]=[];
      for(const name of names) {
        const response=await fetch(`/__restore_fixture/${name}`);if(!response.ok || !response.body)throw Error('Synthetic fixture unavailable');
        const handle=await root.getFileHandle(name,{create:true}), writable=await handle.createWritable();await response.body.pipeTo(writable);received.push(await handle.getFile());
      }
      const report:Record<string,unknown>={checks:0,passed:0,failures:[] as string[]};
      const check=(name:string,ok:boolean)=>{report.checks=Number(report.checks)+1;if(ok)report.passed=Number(report.passed)+1;else(report.failures as string[]).push(name);};
      let ticks=0;const timer=setInterval(()=>ticks++,10);
      try {
        for(let index=0;index<received.length;index++) {
          const before=await snapshot(),digest=await digestBlob(received[index]);
          const preliminary=await planner.inspect(received[index],{complete:false});check('preliminary-unverified',preliminary.validation==='not-verified');
          const result=await planner.analyze(received[index],`plan-${crypto.randomUUID()}`);
          check(`verified-${names[index]}`,result.inspection.validation==='verified');check('empty-library-eligible',result.plan.readiness==='eligible-for-future-empty-library-executor');
          check('not-executable',result.plan.executable===false);check('catalog-opfs-unchanged',before===await snapshot());
          check('source-unchanged',digest===await digestBlob(await (await root.getFileHandle(names[index])).getFile()));
        }
        const before=await snapshot(),controller=new AbortController();const pending=planner.inspect(received[2],{signal:controller.signal});setTimeout(()=>controller.abort(),10);
        check('cancelled',(await pending).validation==='cancelled');check('cancel-preserves-data',before===await snapshot());
        const invalid=await planner.inspect(new Blob(['invalid ZIP']));check('invalid-zip',invalid.validation==='failed');check('invalid-preserves-data',before===await snapshot());
        const analyzed=await planner.analyze(received[0],`plan-${crypto.randomUUID()}`);
        const revalidated=await planner.revalidate(analyzed.plan,received[0]);check('revalidate-current',revalidated.current);
        const changed=await planner.revalidate(analyzed.plan,received[1]);check('replacement-stale',!changed.current);
        // A deliberate synthetic fixture change is outside the analysis interval.
        await new BookRepository(db).insert({...analyzed.inspection.books[0],capaLocalPath:null,observacoes:'restore-synthetic-43a'});
        check('catalog-stale',!(await planner.revalidate(analyzed.plan,received[0])).current);
        const withBook=await snapshot(),conflicted=await planner.analyze(received[0],`plan-${crypto.randomUUID()}`,{mode:'merge'});
        check('uuid-conflict',conflicted.plan.conflicts.some(c=>c.kind==='book-different'));check('merge-blocked',conflicted.plan.readiness==='blocked'&&!conflicted.plan.executable);
        check('conflict-preserves-domain',withBook===await snapshot());
        for(const mode of ['merge','replace-explicit'] as const)check(`policy-${mode}`,(await planner.analyze(received[0],`plan-${crypto.randomUUID()}`,{mode})).plan.executable===false);
        check('worker-responsive',ticks>5);
      }finally{clearInterval(timer);}
      return {...report,workerTicks:ticks,standalone:matchMedia('(display-mode: standalone)').matches,platform:native?'android':'web'};
    },
  };
  (window as unknown as {restorePlanningTest:typeof api}).restorePlanningTest=api;
  const input=document.querySelector<HTMLInputElement>('#source')!,select=document.querySelector<HTMLButtonElement>('#select-native')!;
  input.hidden=native;select.hidden=!native;input.onchange=()=>{source=input.files?.[0];show({selected:!!source});};
  select.onclick=()=>void api.selectNative().then(show).catch(()=>show({error:'selection-failed'}));
  document.querySelector<HTMLButtonElement>('#analyze')!.onclick=()=>void api.analyze().then(show).catch(()=>show({error:'analysis-failed'}));
  document.querySelector<HTMLButtonElement>('#preliminary')!.onclick=()=>void api.analyze(false).then(show).catch(()=>show({error:'inspection-failed'}));
  document.querySelector<HTMLButtonElement>('#cancel')!.onclick=()=>show(api.cancel());
  show({ready:true,native,syntheticCatalogOnly:true,executor:false});
}
void main().catch(()=>{document.querySelector('#result')!.textContent='Diagnóstico indisponível: ambiente DEV e catálogo sintético existentes são necessários.';});
