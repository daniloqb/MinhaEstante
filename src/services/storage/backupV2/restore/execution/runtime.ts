import {IndexedDbStore,browserExclusiveLock} from '../../../web/IndexedDbStore';
import {BrowserOpfsFiles} from '../../../digital/web/OpfsFiles';
import {WebOpfsStorageProvider} from '../../../digital/web/WebOpfsStorageProvider';
import {WebPersistentDatabaseAdapter} from '../../../../database/webPersistentDatabaseAdapter';
import {RestoreCatalogRepository} from '../catalog';
import {BackupV2RestorePlanner} from '../BackupV2RestorePlanner';
import {inspectRestoreZip} from '../inspectZip';
import {readRestoreCapabilities} from '../runtime';
import {WebRestoreDomain} from './domain';
import {WebRestoreStaging} from './web';
import {RestoreJournal} from './journal';
import {BackupV2RestoreExecutor} from './BackupV2RestoreExecutor';
import {demand} from './contracts';
import {inspectRestoredLibrary} from './inspection';

/** Only an explicit synthetic namespace and opt-in DEV bundle can compose an executor.
 * Call from a DedicatedWorker: ZIP parsing, media SHA/copy/readback stay off the UI thread.
 */
export async function createIsolatedWebRestore(name:string,checkpoint?:(point:string)=>Promise<void>) {
  const assertIsolatedDev=async()=>{
    demand(__ATTACHMENTS_DEV_BUILD__ && ['127.0.0.1','localhost'].includes(globalThis.location?.hostname)
      && /^restore-synthetic-43b-[a-f0-9-]{36}$/.test(name),'ISOLATED_DEV_REQUIRED');
  };
  await assertIsolatedDev();
  const records=new IndexedDbStore(`minhaestante-${name}`),files=new BrowserOpfsFiles(navigator.storage,name);
  const provider=new WebOpfsStorageProvider({records,files});
  const config=await provider.getConfiguration();demand(config.status==='success','PROVIDER_UNAVAILABLE');
  if(config.value.state==='not-configured') {
    const initialized=await provider.interaction.requestConfiguration({interaction:'user-initiated'});
    demand(initialized.status==='success','PROVIDER_UNAVAILABLE');
  }
  const db=new WebPersistentDatabaseAdapter(records),domain=new WebRestoreDomain(db),staging=new WebRestoreStaging(provider,files),journal=new RestoreJournal(records);
  const planner=new BackupV2RestorePlanner({catalog:new RestoreCatalogRepository(db),inspect:inspectRestoreZip,capabilities:()=>readRestoreCapabilities(provider)});
  const executor=new BackupV2RestoreExecutor({assertIsolatedDev,planner,domain,staging,lock:browserExclusiveLock,checkpoint},journal);
  const inspectLibrary=()=>browserExclusiveLock('backup-restore-execution',()=>inspectRestoredLibrary({domain,journal,
    verify:r=>staging.verify(r),readCover:r=>staging.readCover(r)}));
  return {db,domain,staging,journal,planner,executor,files,records,inspectLibrary};
}
