import { BlobReader, ZipReader, configure } from '@zip.js/zip.js';
import type { Entry } from '@zip.js/zip.js';
import { IncrementalSha256 } from '../../digital/web/sha256';
import { digestBlob } from '../export/prepare';
import { checkBackupArchiveEnvelope, ZIP_CHUNK_BYTES } from '../zip/streamingZip';
import { isSafeBackupPath, validateBackupProcessingBudget } from '../validation';
import type { BackupArchiveEntry } from '../contracts';
import { WEB_RESTORE_LIMITS } from './contracts';
import type { BackupV2RestoreInspection, RestoreEntryEvidence, RestoreInspectionEvidence, RestoreInspectionOptions } from './contracts';
import { checkRestoreCancelled, failedRestoreInspection, parseRestoreJson, requireRestore, requireValid, RestoreFailure, validateRestoreEvidence, validateRestorePayloadSignature, validateRestoreInventory } from './validation';
import { identifyBackupManifest } from '../validation';

/** Call in a Worker in browsers. No filesystem extraction, provider writes or database dependency. */
export async function inspectRestoreZip(blob: Blob, options: RestoreInspectionOptions = {}, limits = WEB_RESTORE_LIMITS): Promise<BackupV2RestoreInspection> {
  let reader: ZipReader<Blob> | undefined;
  try {
    const start = performance.now(), check = () => {
      checkRestoreCancelled(options.signal);
      requireRestore(performance.now() - start <= limits.maxProcessingMs, 'LIMIT_EXCEEDED', 'processing.time');
    };
    check();
    requireRestore(Object.values(limits).every(n => Number.isSafeInteger(n) && n > 0), 'LIMIT_EXCEEDED', 'limits');
    requireRestore(blob.size > 0 && blob.size <= limits.maxZipBytes, 'LIMIT_EXCEEDED', 'source.size');
    const envelope = await checkBackupArchiveEnvelope(blob, limits); check();
    // Preserve raw names/types BEFORE zip.js applies Unicode/Unix extra fields or rejects duplicate names.
    // Central metadata is bounded independently of media and can never exceed 2 MiB in this DEV reader.
    const central = new Uint8Array(await blob.slice(envelope.centralOffset, envelope.centralOffset + envelope.centralBytes).arrayBuffer());
    const cv = new DataView(central.buffer), rawNames = new Set<string>(); let cursor = 0;
    for (let index = 0; index < envelope.entryCount; index++) {
      check(); requireRestore(cursor + 46 <= central.length && cv.getUint32(cursor,true) === 0x02014b50, 'ARCHIVE_INVALID', 'archive.centralDirectory');
      const nameLength = cv.getUint16(cursor+28,true), extra = cv.getUint16(cursor+30,true), comment = cv.getUint16(cursor+32,true);
      requireRestore(cursor+46+nameLength+extra+comment <= central.length, 'ARCHIVE_INVALID', 'archive.centralDirectory');
      const raw = new TextDecoder('utf-8', { fatal:true }).decode(central.subarray(cursor+46,cursor+46+nameLength));
      const key = raw.replace(/\/$/,'').toLowerCase(); requireRestore(!rawNames.has(key), 'DUPLICATE_ENTRY', 'archive.entries'); rawNames.add(key);
      requireRestore(isSafeBackupPath(raw.endsWith('/') ? raw.slice(0,-1) : raw,limits.maxPathDepth), 'INVALID_PATH', 'archive.path');
      const attr = cv.getUint32(cursor+38,true), kind = (attr >>> 16) & 0xf000;
      requireRestore((kind === 0 || kind === (raw.endsWith('/') ? 0x4000 : 0x8000)) && (attr & 0x440) === 0
        && ((attr & 0x10) === 0 || raw.endsWith('/')), 'UNSUPPORTED_ENTRY', 'archive.kind');
      cursor += 46+nameLength+extra+comment;
    }
    requireRestore(cursor === central.length, 'ARCHIVE_INVALID', 'archive.centralDirectory');
    configure({ chunkSize: ZIP_CHUNK_BYTES, useWebWorkers: false, maxWorkers: 1 });
    reader = new ZipReader(new BlobReader(blob), { useWebWorkers: false, strictness: 'strict', filenameValidation: 'strict', checkSignature: true });
    const entries: Entry[] = [], inventory: BackupArchiveEntry[] = [];
    for await (const entry of reader.getEntriesGenerator()) {
      check(); requireRestore(entries.length < limits.maxEntries, 'LIMIT_EXCEEDED', 'archive.entries');
      const raw = new TextDecoder('utf-8', { fatal: true }).decode(entry.rawFilename);
      requireRestore(raw === entry.filename, 'INVALID_PATH', 'archive.rawPath');
      entries.push(entry);
      inventory.push({ rawPath: raw, kind: entry.symlink ? 'symlink' : entry.directory ? 'directory'
        : entry.unixMode && (entry.unixMode & 0xf000) !== 0x8000 ? 'special' : 'file',
      uncompressedBytes: entry.uncompressedSize, compressedBytes: entry.compressedSize, encrypted: entry.encrypted,
      compression: entry.compressionMethod === 0 ? 'store' : entry.compressionMethod === 8 ? 'deflate' : 'unsupported' });
    }
    requireRestore(entries.length === envelope.entryCount, 'ARCHIVE_INVALID', 'archive.centralDirectory');
    validateRestoreInventory(inventory, limits);
    const source = { sizeBytes: blob.size, sha256: await digestBlob(blob, options.signal) }; check();
    let total = 0, files = 0, lastProgress = 0;
    const json: Record<string, string> = {}, evidence = new Map<string, RestoreEntryEvidence>();
    const read = async (path: string, asJson = false) => {
      if (evidence.has(path)) return;
      const entry = entries.find(entry => entry.filename === path);
      requireRestore(entry && !entry.directory && entry.getData, 'MISSING_ENTRY', 'archive.entries');
      const bound = asJson ? Math.min(limits.maxJsonBytes, limits.maxManifestBytes) : path.startsWith('covers/') ? limits.maxCoverBytes : limits.maxEntryBytes;
      requireRestore(entry.uncompressedSize <= bound, 'LIMIT_EXCEEDED', 'entry.size');
      const sha = new IncrementalSha256(), chunks: Uint8Array[] = []; let size = 0;
      let head = new Uint8Array(0), tail = new Uint8Array(0);
      await entry.getData(new WritableStream<Uint8Array>({ write(chunk) {
        check(); size += chunk.length; total += chunk.length;
        requireRestore(chunk.length <= 256 * 1024 && size <= bound && size <= entry.uncompressedSize, 'LIMIT_EXCEEDED', 'entry.bytes');
        requireValid(validateBackupProcessingBudget({ entryBytes: size, totalBytes: total, compressedBytes: entry.compressedSize,
          elapsedMs: Math.ceil(performance.now() - start) }, limits));
        sha.update(chunk);
        if (head.length < 65536) { const next = new Uint8Array(Math.min(65536, head.length + chunk.length)); next.set(head); next.set(chunk.subarray(0,next.length-head.length), head.length); head = next; }
        const nextTail = new Uint8Array(Math.min(1024, tail.length + chunk.length));
        if (chunk.length >= nextTail.length) nextTail.set(chunk.subarray(chunk.length-nextTail.length));
        else { nextTail.set(tail.subarray(tail.length-(nextTail.length-chunk.length))); nextTail.set(chunk, nextTail.length-chunk.length); }
        tail = nextTail;
        if (asJson) chunks.push(chunk.slice());
        const now = performance.now(); if (now - lastProgress >= 100) { lastProgress = now; options.onProgress?.({ state: 'verifying', bytes: total, files, totalFiles: entries.length }); }
      } }), { signal: options.signal, checkSignature: true, strictness: 'strict', checkOverlappingEntry: true, useWebWorkers: false });
      requireRestore(size === entry.uncompressedSize, 'INTEGRITY_MISMATCH', 'entry.size');
      if (asJson) {
        const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
        json[path] = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      }
      // Retain only the small signature prefix; EPUB extra fields are bounded by their uint16 length.
      const observed = { archivePath: path, sizeBytes: size, sha256: sha.hex(), crcVerified: true, payloadSignatureVerified: false, head: [...head], tail: [...tail] };
      validateRestorePayloadSignature(path, observed);
      evidence.set(path, { ...observed, payloadSignatureVerified: true, head: [], tail: [] }); files++; check();
    };
    await read('manifest.json', true);
    const kind = requireValid(identifyBackupManifest(parseRestoreJson(json['manifest.json'], limits)));
    const observations = (complete: boolean): RestoreInspectionEvidence => ({ source, zip64: envelope.zip64, inventory, json, entries: [...evidence.values()], complete });
    if (kind === 'legacy') return validateRestoreEvidence(observations(false), limits);
    await read('books.json', true); await read('reading.json', true);
    // Reject missing/extra/conflicting entries and invalid references BEFORE inflating any media.
    const preliminary = validateRestoreEvidence(observations(false), limits);
    if (options.complete !== false) {
      for (const entry of entries) if (!entry.directory) await read(entry.filename);
      check(); requireRestore(await digestBlob(blob, options.signal) === source.sha256, 'INTEGRITY_MISMATCH', 'source.changed'); check();
      const result = validateRestoreEvidence(observations(true), limits);
      options.onProgress?.({ state: 'verified', bytes: total, files, totalFiles: entries.length }); return result;
    }
    return preliminary;
  } catch (error) {
    // zip.js rejects bad CRC/local headers/central directory using fixed errors; never report provider strings.
    if (error instanceof Error && /invalid signature|invalid uncompressed size|invalid crc32/i.test(error.message)) error = new RestoreFailure('INTEGRITY_MISMATCH', 'entry.integrity');
    return failedRestoreInspection(error, options.signal);
  } finally { await reader?.close().catch(() => undefined); }
}
