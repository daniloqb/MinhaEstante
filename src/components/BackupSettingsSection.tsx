import {HybridBackupGate} from './HybridBackupGate';
import type {Book} from '../types/book';
import type {WoodPalette} from '../theme/woodTheme';
import {useI18n} from '../i18n/I18nContext';
import {PaperCard} from './PaperCard';
import {backupPresentationMessages} from '../services/storage/backupV2/settings/presentationMessages';

const unavailable={
  'pt-BR':'Backup por pasta indisponível nesta plataforma.',
  'en-US':'Folder backup is unavailable on this platform.',
  'es-ES':'El respaldo por carpeta no está disponible en esta plataforma.',
  'fr-FR':'La sauvegarde par dossier est indisponible sur cette plateforme.',
  'de-DE':'Ordnersicherungen sind auf dieser Plattform nicht verfügbar.',
  'it-IT':'Il backup su cartella non è disponibile su questa piattaforma.',
};
/** One normal format. Historical codecs remain internal to existing catalog receipts. */
export function BackupSettingsSection(props:{palette:WoodPalette;books:Book[];disabled?:boolean;onLegacyRestore:()=>void;onBusyChange:(busy:boolean)=>void}) {
  const{locale}=useI18n(),t=backupPresentationMessages[locale];
  return <HybridBackupGate palette={props.palette} disabled={props.disabled} onBusyChange={props.onBusyChange}
    fallback={<PaperCard palette={props.palette} elevated className="flex flex-col gap-4">
      <h2 className="font-serif font-bold text-xl">{t.title}</h2>
      <div className="grid grid-cols-2 gap-3">{(['backup','restore'] as const).map(action=><button key={action} disabled className="min-h-11 border rounded-xl px-4 py-3 opacity-50">{t[action]}</button>)}</div>
      <p>{unavailable[locale]}</p><div id="backup-backup-panel" hidden/><div id="backup-restore-panel" hidden/>
    </PaperCard>}/>;
}
