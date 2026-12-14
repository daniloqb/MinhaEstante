import { BlobReader, ZipWriter } from '@zip.js/zip.js';
import type { BackupReadingData, BackupV2Manifest } from '../../services/storage/backupV2/contracts';
import type { Book } from '../../types/book';
import type { CatalogSnapshot } from '../../services/storage/backupV2/export/types';
import type { BackupV2RestoreCapabilities } from '../../services/storage/backupV2/restore/contracts';
import { WEB_RESTORE_LIMITS } from '../../services/storage/backupV2/restore/contracts';
import { digestBlob } from '../../services/storage/backupV2/export/prepare';
import { syntheticProofInput } from '../../services/storage/backupV2/experimental/syntheticDataset';

export const emptyCatalog = (): CatalogSnapshot => ({ books: [], attachments: [], positions: [], sessions: [], progress: [] });
export const restoreCapabilities = (): BackupV2RestoreCapabilities => ({ platform: 'web', randomAccess: true, incrementalSha256: true,
  destinationAccessible: true, stagingSupported: true, maxEntryBytes: WEB_RESTORE_LIMITS.maxEntryBytes, maxTotalBytes: WEB_RESTORE_LIMITS.maxTotalBytes,
  cacheRequired: false, privateAvailableBytes: 1024 ** 3, destinationAvailableBytes: 1024 ** 3 });
export async function syntheticRestoreFixture(padding = 0, options = { includeEbooks: true, includeAudiobooks: true }) {
  const input = await syntheticProofInput(padding, options), payloads = new Map<string, Blob>();
  for (const source of input.sources) payloads.set(source.archivePath, await new Response(await source.open()).blob());
  const books = JSON.parse(await payloads.get('books.json')!.text()) as Book[];
  const reading = JSON.parse(await payloads.get('reading.json')!.text()) as { -readonly [P in keyof BackupReadingData]: NonNullable<BackupReadingData[P]> extends readonly (infer R)[] ? R[] : never };
  const manifest = structuredClone(input.manifest) as { -readonly [P in keyof BackupV2Manifest]: BackupV2Manifest[P] };
  const refresh = async () => {
    payloads.set('books.json', new Blob([JSON.stringify(books)])); payloads.set('reading.json', new Blob([JSON.stringify(reading)]));
    for (const file of [manifest.bibliography, manifest.reading, ...manifest.covers, ...manifest.media.filter(m => m.state === 'included')]) {
      const blob = payloads.get(file.archivePath!)!;
      Object.assign(file, { sizeBytes: blob.size, sha256: await digestBlob(blob) });
    }
    payloads.set('manifest.json', new Blob([JSON.stringify(manifest)]));
  };
  const zip = async (forceZip64 = false, level: 0 | 1 = 0) => { await refresh(); return zipFixtureEntries([...payloads], forceZip64, level); };
  const target = (): CatalogSnapshot => ({ books: structuredClone(books),
    attachments: manifest.media.map(m => ({ id: m.id, bookId: books.find(b => b.uuid === m.bookUuid)!.id, type: m.type, format: m.format,
      filename: m.filename, sizeBytes: m.sizeBytes!, checksum: m.sha256, storageProvider: 'web_digital', storageReference: `synthetic-${m.id}`, createdAt: m.createdAt, updatedAt: m.updatedAt })),
    positions: structuredClone(reading.readerPositions), sessions: reading.sessions.map(({ bookUuid, ...s }) => ({ ...s, bookId: books.find(b => b.uuid === bookUuid)!.id })),
    progress: structuredClone(reading.progress) });
  return { books, reading, manifest, payloads, refresh, zip, target };
}
export async function zipFixtureEntries(entries: readonly (readonly [string, Blob])[], zip64 = false, level: 0 | 1 | 9 = 0) {
  const chunks: Uint8Array[] = [];
  const writer = new ZipWriter(new WritableStream<Uint8Array>({ write(chunk) { chunks.push(chunk); } }), { useWebWorkers: false, bufferedWrite: false });
  for (const [name, bytes] of entries) await writer.add(name, new BlobReader(bytes), { level, zip64, useWebWorkers: false, bufferedWrite: false });
  await writer.close(); return new Blob(chunks as BlobPart[]);
}
/** Byte mutation is restricted to synthetic ZIP fixtures; no extraction or personal input. */
export async function mutateZip(blob: Blob, mutation: (bytes: Uint8Array, records: { central: number; local: number; name: string }[]) => void) {
  const bytes = new Uint8Array(await blob.arrayBuffer()), v = new DataView(bytes.buffer), records = [];
  const end=bytes.length-22, count=v.getUint16(end+10,true); let p=v.getUint32(end+16,true);
  for (let index=0; index<count; index++) {
    if(v.getUint32(p,true)!==0x02014b50)throw Error('Synthetic central directory required');
    const length = v.getUint16(p+28,true), name = new TextDecoder().decode(bytes.subarray(p+46,p+46+length));
    records.push({ central: p, local: v.getUint32(p+42,true), name });
    p += 46 + length + v.getUint16(p+30,true) + v.getUint16(p+32,true);
  }
  mutation(bytes, records); return new Blob([bytes]);
}
