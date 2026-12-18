import {useEffect, useMemo, useState, type ComponentProps} from 'react';
import BackupExportSection from './BackupExportSection';
import {composeActiveSettingsBackup} from '../services/storage/backupV2/settings/source';

export default function ActiveLibraryBackupSection(props:ComponentProps<typeof BackupExportSection>) {
  const source=useMemo(()=>composeActiveSettingsBackup(),[]);
  const [summary,setSummary]=useState<Awaited<ReturnType<typeof source.summary>>>();
  useEffect(()=>{let live=true;void source.summary().then(value=>{if(live)setSummary(value);}).catch(()=>{if(live)setSummary(undefined);});return()=>{live=false;};},[source,props.bookCount]);
  return <BackupExportSection {...props} exporterFactory={source.exporterFactory} recoveryFactory={source.recoveryFactory} legacyExport={source.legacyExport}
    bookCount={summary?.books??props.bookCount} coverCount={summary?.covers??props.coverCount} attachmentCounts={summary&&{ebooks:summary.ebooks,audio:summary.audio}}/>;
}
