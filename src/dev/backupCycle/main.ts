import {createIsolatedWebRestore} from '../../services/storage/backupV2/restore/execution/runtime';
import {WebOpfsStorageProvider} from '../../services/storage/digital/web/WebOpfsStorageProvider';
import {DigitalFileStorageService} from '../../services/storage/digital/DigitalFileStorageService';
import {DigitalAttachmentCoordinator} from '../../services/storage/digital/DigitalAttachmentCoordinator';
import {BookRepository} from '../../services/database/bookRepository';
import {ReaderPositionRepository} from '../../services/database/readerPositionRepository';
import {ReadingSessionRepository} from '../../services/database/readingSessionRepository';
import {ReadingProgressRepository} from '../../services/database/readingProgressRepository';
import {BackupCatalogRepository} from '../../services/storage/backupV2/export/catalog';
import {BackupV2ExportCoordinator} from '../../services/storage/backupV2/export/BackupV2ExportCoordinator';
import {BackupExportJournal} from '../../services/storage/backupV2/export/journal';
import {WebExportDestination, exportBlobs, selectWebExportDestination} from '../../services/storage/backupV2/web/WebExportDestination';
import {digestBlob} from '../../services/storage/backupV2/export/prepare';
import {readExportCover} from '../../services/storage/backupV2/export/runtime';
import {CoverStorageService} from '../../services/storage/coverStorageService';
import {BackupService} from '../../services/storage/backupService';
import type {DigitalBackupOptions} from '../../services/storage/backupV2/contracts';
import type {StorageResult} from '../../services/storage/digital/contracts';
import {managedFileReference} from '../../services/storage/digital/validation';
import {referenceBooks, referenceCoverBase64, referenceMedia} from './reference';
import {semanticInventory, selectedCatalog, type FileObservation} from './semantic';

async function main() {
if (!__ATTACHMENTS_DEV_BUILD__ || !['localhost', '127.0.0.1'].includes(location.hostname)) throw Error('ISOLATED_DEV_REQUIRED');
const variant = new URL(location.href).searchParams.get('variant') === 'b' ? 'b' : 'a';
const key = `backup-cycle-synthetic-source${variant === 'b' ? '-b' : ''}`, id = localStorage.getItem(key) ?? crypto.randomUUID();
localStorage.setItem(key, id);
const runtime = await createIsolatedWebRestore(`restore-synthetic-43b-${id}`);
const provider = new WebOpfsStorageProvider({records: runtime.records, files: runtime.files});
const storage = new DigitalFileStorageService([provider], provider.id);
const links = new DigitalAttachmentCoordinator(runtime.db, storage, provider);
const catalog = new BackupCatalogRepository(runtime.db), books = new BookRepository(runtime.db);
const unwrap = <T,>(r: StorageResult<T>): T => {if (r.status !== 'success') throw Error(r.status === 'error' ? r.error.code : 'CANCELLED'); return r.value;};
if ((await catalog.read()).books.length === 0) {
  const rows = referenceBooks(variant);
  for (const [i, b] of rows.entries()) {await CoverStorageService.saveCoverDirect(b.capaLocalPath!, referenceCoverBase64(i)); await books.insert(b);}
  const media = await referenceMedia();
  for (const [format, bookIndex] of [['epub', 0], ['mp3', 0], ['pdf', 1]] as const) {
    const type = format === 'mp3' ? 'audiobook' : 'ebook', file = media.get(format)!;
    const imported = unwrap(await storage.importFile({operationId: crypto.randomUUID(), type, format, selected: provider.registerSource(file, file.name)}));
    const linked = unwrap(await links.applyChange({bookId: rows[bookIndex].id, expectedBookUuid: rows[bookIndex].uuid!, type, imported, intent: 'attach'}));
    await new ReaderPositionRepository(runtime.db).savePosition({attachmentId: linked.id,
      locationType: format === 'mp3' ? 'audio_seconds' : format === 'pdf' ? 'pdf_page' : 'epub_cfi',
      location: format === 'mp3' ? '12.5' : format === 'pdf' ? '1' : 'epubcfi(/6/2!/4/2)'});
  }
  const sessions = new ReadingSessionRepository(runtime.db), progress = new ReadingProgressRepository(runtime.db);
  for (const [index, book] of rows.entries()) {
    const s = await sessions.create({bookId: book.id, startedAt: 1767312000000 + index * 1000});
    if (index === 1) await sessions.complete(s.id, 1767400000000);
    if (index === 2) await sessions.abandon(s.id, 1767400000000);
    await progress.saveProgress({sessionId: s.id, unit: (['pages','percentage','seconds'] as const)[index],
      currentValue: [12,100,35][index], totalValue: [120,100,3600][index], source: index === 1 ? 'reader_device' : 'manual'});
  }
}
const coordinator = new BackupV2ExportCoordinator({catalog, readCover: readExportCover,
  validateMedia: async (plan, signal) => {await exportBlobs(plan, provider, signal);}, journal: new BackupExportJournal(runtime.records)});
const exports = new Map<string, Blob>();
async function inventory(options: DigitalBackupOptions = {includeEbooks: true, includeAudiobooks: true}) {
  const snapshot = selectedCatalog(await catalog.read(), options), observed: FileObservation[] = [];
  for (const b of snapshot.books) {
    if (!b.capaLocalPath) continue;
    const blob = await readExportCover(b); if (!blob) throw Error('COVER_UNAVAILABLE');
    const url = URL.createObjectURL(blob); let decoded = false;
    try {const img = new Image(); img.src = url; await img.decode(); decoded = img.naturalWidth > 0;} finally {URL.revokeObjectURL(url);}
    observed.push({bookUuid: b.uuid!, kind: 'cover', format: 'png', sizeBytes: blob.size, sha256: await digestBlob(blob), readback: 'verified', decoded});
  }
  for (const a of snapshot.attachments) {
    const blob = unwrap(await provider.openExportSource(managedFileReference(a.storageProvider, a.storageReference),
      {sizeBytes: a.sizeBytes, checksum: {algorithm: 'sha256', value: a.checksum!}}));
    observed.push({bookUuid: snapshot.books.find(b => b.id === a.bookId)!.uuid!, kind: 'media', type: a.type,
      format: a.format, sizeBytes: blob.size, sha256: await digestBlob(blob), readback: 'verified'});
  }
  return semanticInventory(snapshot, observed);
}
Object.assign(window, {backupCycle: {
  inventory, catalog: () => catalog.read(), sourceId: id,
  async export(options: DigitalBackupOptions, external = false) {
    if (!options.includeEbooks && !options.includeAudiobooks) {
      BackupService.setRepository(books);
      try {const legacy = await BackupService.exportZipBackup(); if (!legacy.blob) throw Error('ZIP_UNAVAILABLE'); exports.set('legacy', legacy.blob); return {version: 1, sizeBytes: legacy.blob.size, sha256: await digestBlob(legacy.blob), operationId: 'legacy'};}
      finally {BackupService.setRepository(null);}
    }
    const plan = await coordinator.prepare(options);
    const directory = await (await navigator.storage.getDirectory()).getDirectoryHandle(`cycle-export-${id}`, {create: true});
    const handle = await directory.getFileHandle(`${plan.manifest.backupId}.zip`, {create: true});
    const destination = external ? await selectWebExportDestination(provider) : new WebExportDestination(handle, provider, 'test-opfs');
    const report = await coordinator.export(plan, destination, new AbortController().signal);
    if (report.status !== 'verified') throw Error(`EXPORT_${report.error}`);
    if (!external) exports.set(report.operationId, await handle.getFile());
    return {version: 2, report, manifest: plan.manifest, expected: await inventory(options), sourceId: id};
  },
  async bytes(operationId: string) {
    const blob = exports.get(operationId); if (!blob || blob.size > 8 * 1024 ** 2) throw Error('BOUNDED_SYNTHETIC_EXPORT_REQUIRED');
    const bytes = new Uint8Array(await blob.arrayBuffer()); let binary = '';
    for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(binary);
  },
}});
document.getElementById('status')!.textContent = 'Origem sintética pronta';
const externalPrepare = document.getElementById('external-prepare') as HTMLButtonElement;
const externalSave = document.getElementById('external-save') as HTMLButtonElement;
let externalPlan: Awaited<ReturnType<typeof coordinator.prepare>> | undefined;
const message = (value: string) => {document.getElementById('status')!.textContent = value;};
const selectedOptions = () => ({includeEbooks: (document.getElementById('external-ebooks') as HTMLInputElement).checked,
  includeAudiobooks: (document.getElementById('external-audio') as HTMLInputElement).checked});
externalPrepare.disabled = false;
for (const id of ['external-ebooks','external-audio']) document.getElementById(id)!.onchange = () => {externalPlan=undefined;externalSave.disabled=true;};
externalPrepare.onclick = () => {
  externalPrepare.disabled=true; externalSave.disabled=true;
  void coordinator.prepare(selectedOptions()).then(plan => {externalPlan=plan;externalSave.disabled=false;message('Snapshot preparado; selecione o destino externo');})
    .catch(() => message('Selecione ao menos uma categoria; nenhuma seleção permanece no fluxo legado v1'))
    .finally(() => {externalPrepare.disabled=false;});
};
externalSave.onclick = () => {
  if (!externalPlan) return;
  const plan = externalPlan;
  // Real picker is invoked synchronously in this second user gesture, after preparation.
  const destination = selectWebExportDestination(provider);
  externalPrepare.disabled=true;externalSave.disabled=true;
  void destination.then(d => coordinator.export(plan,d,new AbortController().signal)).then(async report => {
    Object.assign(window,{externalExportEvidence:{report,manifest:plan.manifest,expected:await inventory(plan.manifest.options),sourceId:id}});
    message(report.status==='verified' ? `Arquivo externo fechado, reaberto e verificado. SHA-256: ${report.receipt!.zipSha256}` : 'Exportação externa sem integridade confirmada');
  }).catch(() => message('Seleção cancelada ou destino indisponível; sem sucesso confirmado'))
    .finally(() => {externalPlan=undefined;externalPrepare.disabled=false;});
};
}
void main().catch(() => {document.getElementById('status')!.textContent = 'Origem sintética indisponível';});
