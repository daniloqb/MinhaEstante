import {useEffect, useMemo, useState, type ReactNode} from 'react';
import {useI18n} from '../i18n/I18nContext';
import type {WoodPalette} from '../theme/woodTheme';
import {createSettingsRestore, isolatedRestoreAvailable, settingsRestoreStatus, settingsTargetKey} from '../services/storage/backupV2/settings/android';
import {boundedAndroidRestoreCapacity} from '../services/storage/backupV2/settings/capabilities';
import {backupPresentationMessages} from '../services/storage/backupV2/settings/presentationMessages';
import BackupRestoreFlow from './BackupRestoreFlow';
import LibraryActivationSection from './LibraryActivationSection';

/** Android composition only. Product presentation receives ports, never synthetic fixtures. */
export default function BackupRestoreSection({palette,fallback,disabled=false,onBusyChange,onAvailable}: {
  palette:WoodPalette; fallback:ReactNode; disabled?:boolean; onLegacyFile?:(file:File)=>void;
  onBusyChange:(busy:boolean)=>void; onAvailable:(available:boolean)=>void;
}) {
  const {locale}=useI18n(),t=backupPresentationMessages[locale];
  const [available,setAvailable]=useState<boolean>(),[generation,setGeneration]=useState(0),[resume,setResume]=useState<string>();
  const [target,setTarget]=useState<string>();
  const [failure,setFailure]=useState(false),[activationBusy,setActivationBusy]=useState(false),[restoreBusy,setRestoreBusy]=useState(false);
  useEffect(()=>{onBusyChange(restoreBusy||activationBusy);return()=>onBusyChange(false);},[restoreBusy,activationBusy,onBusyChange]);
  useEffect(()=>{let live=true;void (async()=>{
    const enabled=await isolatedRestoreAvailable();
    if(!live)return;
    if(enabled) {
      // Native journals across all owned catalogs are authoritative; storage is only a UI hint.
      try {
        const state=await settingsRestoreStatus();
        const pending=state.pending[0];
        if(live&&pending){setResume(pending.targetId);setTarget(pending.targetId);}
        if(live&&state.active)setFailure(true);
      }catch {if(live)setFailure(true);}
    }
    if(live){setAvailable(enabled);onAvailable(enabled);}
  })();return()=>{live=false;};},[onAvailable]);
  const session=useMemo(()=>createSettingsRestore(resume,setTarget),[resume,generation]);
  if(available!==true)return <>{fallback}{available===false&&<p role="status">{t.restoreUnavailable}</p>}</>;
  return <div data-settings-restore className="flex flex-col gap-3">
    {failure&&<p role="alert">{t.pendingHint}</p>}
    <BackupRestoreFlow key={`${resume??'new'}-${generation}`} adapter={session.adapter} palette={palette} disabled={disabled||activationBusy} onBusyChange={setRestoreBusy}
      capacity={boundedAndroidRestoreCapacity}
      resultActions={target&&<LibraryActivationSection palette={palette} disabled={disabled||restoreBusy} targetId={target} resultOnly onBusyChange={setActivationBusy}/>}
      onNewRestore={()=>{setResume(undefined);setTarget(undefined);setFailure(false);localStorage.removeItem(settingsTargetKey);setGeneration(n=>n+1);}}/>
  </div>;
}
