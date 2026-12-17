import {validateJourneyDescriptor} from '../../backupHybrid/journey/codec';
import {HYBRID_LIMITS,type PreparedHybrid} from '../../backupHybrid/contracts';
import type { Book } from '../../../../types/book';
import type { BackupArchiveFile, BackupMediaEntry, BackupReadingData, DigitalBackupOptions } from '../contracts';
import { backupMediaPath, validateBackupReadingData, validateBackupV2Manifest, validateHybridManifest, hybridMediaPath } from '../validation';
import { planBackupExport, portableBackupAttachment } from '../planning';
import { IncrementalSha256 } from '../../digital/web/sha256';
import { checkCancelled, ExportFailure } from './types';
import type { CatalogSnapshot, ExportPayload, PreparedExport, ExportCover } from './types';

/** Measured media ceilings plus 1 MiB budget for the integrated catalog/reading/cover metadata. */
export const WEB_EXPORT_MAX_BYTES = 129 * 1024 ** 2;
export const ANDROID_EXPORT_MAX_BYTES = 101 * 1024 ** 2;
export const WEB_EXPORT_MAX_ENTRY_BYTES = 134218405;
export const ANDROID_EXPORT_MAX_ENTRY_BYTES = 104858276;
export const EXPORT_JSON_MAX_BYTES = 1024 * 1024;
function immutable<T>(value: T): T {
  if (value && typeof value === 'object' && !(value instanceof Blob)) {
    Object.values(value).forEach(immutable); Object.freeze(value);
  }
  return value;
}
export async function digestBlob(blob: Blob, signal?: AbortSignal): Promise<string> {
  const sha = new IncrementalSha256();
  for (let offset = 0; offset < blob.size; offset += 65536) { checkCancelled(signal); sha.update(new Uint8Array(await blob.slice(offset, offset + 65536).arrayBuffer())); }
  return sha.hex();
}
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  return JSON.stringify(value);
}
export async function snapshotDigest(value: CatalogSnapshot) {
  const {domainRevision:_revision,...catalog} = value as CatalogSnapshot & {domainRevision?:number};
  const identity = (row: {id?:string|number;uuid?:string}) => String(row.id ?? row.uuid);
  const ordered = Object.fromEntries(Object.entries(catalog).map(([key, rows]) => [key, Array.isArray(rows)?[...rows].sort((a, b) => identity(a).localeCompare(identity(b))):rows]));
  return digestBlob(new Blob([canonical(ordered)]));
}
async function payload(archivePath: string, blob: Blob, signal?: AbortSignal): Promise<ExportPayload> {
  if (blob.size > EXPORT_JSON_MAX_BYTES && archivePath.endsWith('.json')) throw new ExportFailure('LIMIT_EXCEEDED');
  return { archivePath, sizeBytes: blob.size, sha256: await digestBlob(blob, signal), blob };
}
export async function prepareExport(snapshot: CatalogSnapshot, options: DigitalBackupOptions, readCover: (book: Book) => Promise<ExportCover | null>,
  operationId: string, maxBytes = WEB_EXPORT_MAX_BYTES, signal?: AbortSignal): Promise<PreparedExport> {
  return preparePortableExport(snapshot,options,readCover,operationId,maxBytes,signal,false) as Promise<PreparedExport>;
}
export function prepareHybridExport(snapshot:CatalogSnapshot,options:DigitalBackupOptions,readCover:(book:Book)=>Promise<ExportCover|null>,operationId:string,signal?:AbortSignal):Promise<PreparedHybrid>{
 return preparePortableExport(snapshot,options,readCover,operationId,HYBRID_LIMITS.maxTotalBytes,signal,true) as Promise<PreparedHybrid>;
}
async function preparePortableExport(snapshot:CatalogSnapshot,options:DigitalBackupOptions,readCover:(book:Book)=>Promise<ExportCover|null>,operationId:string,maxBytes:number,signal:AbortSignal|undefined,hybrid:boolean):Promise<PreparedExport|PreparedHybrid>{
  checkCancelled(signal);
  snapshot = structuredClone(snapshot);
  const uuids = snapshot.books.map(book => book.uuid ?? '');
  const byId = new Map(snapshot.books.map(book => [book.id, book.uuid!]));
  const planned = planBackupExport({ bookUuids: uuids, coversCount: 0, options, hybrid, attachments: snapshot.attachments.map(row => ({
    attachment: portableBackupAttachment(byId.get(row.bookId) ?? '', row), availability: 'accessible',
  })) });
  if (!planned.valid) throw new ExportFailure(planned.issues[0].code);
  if (!hybrid && planned.value.format !== 'v2') throw new ExportFailure('CAPABILITY_UNAVAILABLE');
  const media: BackupMediaEntry[] = snapshot.attachments.map(row => {
    const portable = portableBackupAttachment(byId.get(row.bookId)!, row), selected = row.type === 'ebook' ? options.includeEbooks : options.includeAudiobooks;
    if (!selected) return { ...portable, state: 'omitted', reason: 'category-not-selected' };
    if (!Number.isSafeInteger(row.sizeBytes) || row.sizeBytes <= 0 || !/^[a-f0-9]{64}$/.test(row.checksum ?? '')) throw new ExportFailure('MEDIA_UNAVAILABLE', { attachmentId: row.id, filename: row.filename });
    if (row.sizeBytes > (hybrid ? HYBRID_LIMITS.maxEntryBytes : maxBytes === ANDROID_EXPORT_MAX_BYTES ? ANDROID_EXPORT_MAX_ENTRY_BYTES : WEB_EXPORT_MAX_ENTRY_BYTES)) throw new ExportFailure('LIMIT_EXCEEDED');
    return { ...portable, sizeBytes: row.sizeBytes, sha256: row.checksum!, state: 'included', archivePath: hybrid ? hybridMediaPath(row.id,row.type,row.format,row.checksum!) : backupMediaPath(row.id, row.type, row.format) };
  });
  if(hybrid)for(const row of snapshot.omittedMedia??[]) {
    if(!media.some(m=>m.bookUuid===row.attachment.bookUuid&&m.type===row.attachment.type)) {
      if(row.attachment.type==='ebook'?options.includeEbooks:options.includeAudiobooks)throw new ExportFailure('MEDIA_UNAVAILABLE');
      media.push({...row.attachment,state:'omitted',reason:'category-not-selected'});
    }
  }
  const included = new Set(media.filter(row => row.state === 'included').map(row => row.id));
  const mediaBytes = media.reduce((sum, row) => sum + (row.state === 'included' ? row.sizeBytes : 0), 0);
  if (!Number.isSafeInteger(mediaBytes) || mediaBytes > maxBytes) throw new ExportFailure('LIMIT_EXCEEDED');
  // This extension is carried only by v3. The legacy v2 codec must never claim to back up this content.
  if (!hybrid && (snapshot.entries?.length || snapshot.entryBooks?.length || snapshot.entryLinks?.length)) throw new ExportFailure('CAPABILITY_UNAVAILABLE');
  const reading: BackupReadingData = {
    ...(snapshot.entries?.length || snapshot.entryBooks?.length || snapshot.entryLinks?.length ? {journey:{entries:snapshot.entries ?? [],entryBooks:snapshot.entryBooks ?? [],entryLinks:snapshot.entryLinks ?? []}} : {}),
    readerPositions: hybrid ? [...snapshot.positions,...(snapshot.omittedMedia??[]).flatMap(r=>r.position&&media.some(m=>m.id===r.id)?[r.position]:[])] : snapshot.positions.filter(row => included.has(row.attachmentId)),
    sessions: snapshot.sessions.map(({ bookId, ...row }) => ({ ...row, bookUuid: byId.get(bookId) ?? '' })),
    progress: snapshot.progress,
    ...(snapshot.tracking?.length?{tracking:snapshot.tracking.map(({bookId,...row})=>({...row,attachmentId:hybrid&&!row.attachmentId&&row.format!=='fisico'?(snapshot.omittedMedia??[]).find(m=>m.bookId===bookId&&(row.format==='audio'?m.attachment.type==='audiobook':m.attachment.format===row.format))?.id??null:row.attachmentId,bookUuid:byId.get(bookId)??''}))}:{}),
  };
  const covers: ExportPayload[] = [], books: Book[] = []; let coverBytes = 0;
  for (const book of snapshot.books) {
    checkCancelled(signal);
    const bytes = await readCover(book);
    let path: string | null = null;
    if (bytes) {
      if (!Number.isSafeInteger(bytes.size) || bytes.size <= 0 || bytes.size > 2 * 1024 ** 2) throw new ExportFailure('LIMIT_EXCEEDED');
      coverBytes += bytes.size;
      if (mediaBytes + coverBytes > maxBytes) throw new ExportFailure('LIMIT_EXCEEDED');
      if (!(bytes instanceof Blob)) {
        if (bytes.kind !== 'native-cover' || bytes.bookUuid !== book.uuid || !['png','jpg','webp'].includes(bytes.format)
          || !/^[a-f0-9]{64}$/.test(bytes.sha256)) throw new ExportFailure('INTEGRITY_MISMATCH');
        path = `covers/${book.uuid}.${bytes.format}`;
        covers.push({archivePath: path, sizeBytes: bytes.size, sha256: bytes.sha256, nativeCover: {bookUuid: bytes.bookUuid}});
      } else {
      const header = new Uint8Array(await bytes.slice(0, 12).arrayBuffer());
      const ext = header[0] === 137 && header[1] === 80 ? 'png' : header[0] === 255 && header[1] === 216 ? 'jpg'
        : header[0] === 82 && header[8] === 87 ? 'webp' : null;
      if (!ext) throw new ExportFailure('INTEGRITY_MISMATCH');
      path = `covers/${book.uuid}.${ext}`; covers.push(await payload(path, bytes, signal));
      }
    }
    // Never export a platform display URI or embedded image alongside its archive payload.
    books.push({ ...book, capaLocalPath: path, capaUrl: book.capaUrl?.startsWith('https://') ? book.capaUrl : null });
  }
  const bibliography = await payload('books.json', new Blob([JSON.stringify(books)]), signal);
  const readingFile = await payload('reading.json', new Blob([JSON.stringify(reading)]), signal);
  const descriptor = ({ archivePath, sizeBytes, sha256 }: BackupArchiveFile) => ({ archivePath, sizeBytes, sha256 });
  const manifest = { format: 'minhaestante-backup' as const, ...(hybrid ? {formatVersion:3 as const} : {backupVersion:2 as const}), backupId: operationId, createdAt: new Date().toISOString(), options: { ...options },
    counts: { books: books.length, covers: covers.length, eligibleMedia: media.length, includedMedia: included.size, omittedMedia: media.length - included.size, unavailableMedia: 0 },
    bibliography: { ...descriptor(bibliography), archivePath: 'books.json' as const }, reading: { ...descriptor(readingFile), archivePath: 'reading.json' as const },
    covers: covers.map(descriptor), media, acknowledgedOmissions: [] };
  const valid = hybrid ? validateHybridManifest(manifest,uuids,HYBRID_LIMITS) : validateBackupV2Manifest(manifest, uuids), validReading = validateBackupReadingData(reading, manifest as import('../contracts').PortableBackupManifest, uuids,hybrid?HYBRID_LIMITS:undefined);
  if (!valid.valid) throw new ExportFailure(valid.issues[0].code);
  if (!validReading.valid) throw new ExportFailure(validReading.issues[0].code);
  const payloads: ExportPayload[] = [bibliography, readingFile, ...covers, ...media.flatMap(row => row.state === 'included'
    ? [{ archivePath: row.archivePath, sizeBytes: row.sizeBytes, sha256: row.sha256, managed: snapshot.attachments.find(value => value.id === row.id)! }] : [])];
  const totalBytes = payloads.reduce((sum, row) => sum + row.sizeBytes, new Blob([JSON.stringify(manifest)]).size);
  if (totalBytes > maxBytes || payloads.length + 1 > (hybrid ? HYBRID_LIMITS.maxEntries : 10000)) throw new ExportFailure('LIMIT_EXCEEDED');
  if(hybrid && [bibliography,readingFile,...covers].reduce((n,f)=>n+f.sizeBytes,0)>ANDROID_EXPORT_MAX_BYTES)throw new ExportFailure('LIMIT_EXCEEDED');
  return immutable({ manifest, plan: { ...planned.value, coversCount: covers.length }, payloads, snapshotDigest: await snapshotDigest(snapshot), totalBytes }) as PreparedExport|PreparedHybrid;
}

/** V4 keeps Jornada outside the bounded catalog ZIP. The descriptor is an opaque native/streaming snapshot. */
export async function prepareScalableHybridExport(snapshot:CatalogSnapshot,journey:import('../../backupHybrid/journey/contracts').JourneyDescriptor,options:DigitalBackupOptions,readCover:(book:Book)=>Promise<ExportCover|null>,operationId:string,signal?:AbortSignal):Promise<PreparedHybrid>{
  validateJourneyDescriptor(journey);
  if(snapshot.entries?.length||snapshot.entryBooks?.length||snapshot.entryLinks?.length)throw new ExportFailure('INVALID_REFERENCE');
  const legacy=await prepareHybridExport(snapshot,options,readCover,operationId,signal);
  const manifest={...legacy.manifest,formatVersion:4 as const,journey};
  const valid=validateHybridManifest(manifest,snapshot.books.map(b=>b.uuid!),HYBRID_LIMITS);
  if(!valid.valid)throw new ExportFailure(valid.issues[0].code);
  return immutable({...legacy,manifest,totalBytes:legacy.totalBytes+journey.totalBytes+new Blob([JSON.stringify(manifest)]).size-new Blob([JSON.stringify(legacy.manifest)]).size});
}
