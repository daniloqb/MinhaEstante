import {activeCatalogId, restoredCatalogActive} from '../../../library/activeCatalog';
import {NativeLibraries, libraryValue} from '../../../library/androidLibrary';
import {DatabaseService} from '../../../database/databaseService';
import {BackupCatalogRepository} from '../export/catalog';
import {createBackupExporter, exportLegacySettingsBackup} from '../export/runtime';
import {activeExportRecovery} from '../android/ExportRecovery';
import {createSettingsRestore} from './android';
import {ExportFailure} from '../export/types';

/** DEV composition, lazy-loaded by the gate. Neither the UI nor the public build
 * selects native paths or knows synthetic identities. A rejected source has no fallback. */
export function composeActiveSettingsBackup() {
  const id=activeCatalogId();
  const session=restoredCatalogActive()?createSettingsRestore(id,()=>{}):undefined;
  const assertSelected=()=>{if(activeCatalogId()!==id)throw new ExportFailure('CONFLICT');};
  return {
    async exporterFactory() {assertSelected();const exporter=await (session?session.exporter():createBackupExporter());assertSelected();return exporter;},
    recoveryFactory:session?session.recovery:activeExportRecovery,
    async legacyExport() {
      assertSelected();
      if(session)libraryValue(await NativeLibraries.preview({id}));
      const result=await exportLegacySettingsBackup();assertSelected();return result;
    },
    async summary() {
      assertSelected();const catalog=await new BackupCatalogRepository(DatabaseService.getInstance()).read();assertSelected();
      return {books:catalog.books.length, covers:catalog.books.filter(book=>book.capaLocalPath||book.capaUrl?.startsWith('data:image/')).length,
        ebooks:catalog.attachments.filter(row=>row.type==='ebook').length,audio:catalog.attachments.filter(row=>row.type==='audiobook').length};
    },
  };
}
