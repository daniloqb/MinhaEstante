import {migrateLegacyBooks} from '../../../storage';
import {IncrementalSha256} from '../../digital/web/sha256';
import {identifyBackupManifest} from '../validation';
import type {BackupArchiveFile} from '../contracts';
import type {BackupV2RestoreInspection, RestoreInspectionEvidence, RestoreLimits} from './contracts';
import {parseRestoreJson, requireRestore, requireValid, validateRestoreBooks, validateRestoreInventory} from './validation';

function legacyUuid(source: string, index: number) {
  const sha = new IncrementalSha256(); sha.update(new TextEncoder().encode(`legacy:${source}:${index}`));
  const h = sha.hex();
  return `${h.slice(0,8)}-${h.slice(8,12)}-8${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;
}

/** Bounded, metadata-only normalization for the isolated executor. Public legacy imports keep their existing path.
 * Missing identities/dates are stable across inspection/revalidation; no title/ISBN deduplication.
 */
export function validateIsolatedLegacyEvidence(e: RestoreInspectionEvidence, limits: RestoreLimits): BackupV2RestoreInspection {
  validateRestoreInventory(e.inventory, limits);
  const rawManifest = parseRestoreJson(e.json['manifest.json'], limits) as Record<string, unknown>;
  requireRestore(requireValid(identifyBackupManifest(rawManifest)) === 'legacy', 'UNSUPPORTED_VERSION', 'legacy.format');
  requireRestore(Number.isSafeInteger(e.source.sizeBytes) && e.source.sizeBytes > 0 && e.source.sizeBytes <= limits.maxZipBytes
    && /^[a-f0-9]{64}$/.test(e.source.sha256), 'INVALID_REFERENCE', 'source');
  const raw = parseRestoreJson(e.json['books.json'], limits);
  requireRestore(Array.isArray(raw) && raw.length <= limits.maxEntries, 'INVALID_MANIFEST', 'legacy.books');
  const stamp = typeof rawManifest.createdAt === 'string' ? Date.parse(rawManifest.createdAt) : NaN;
  const fallback = Number.isSafeInteger(stamp) && stamp >= 0 ? stamp : 0;
  const seeded = raw.map((row, index) => {
    requireRestore(row && typeof row === 'object' && !Array.isArray(row), 'INVALID_MANIFEST', 'legacy.book');
    return {...row, id: index + 1, uuid: row.uuid || legacyUuid(e.source.sha256, index),
      dataCadastro: row.dataCadastro ?? fallback, dataAtualizacao: row.dataAtualizacao ?? row.dataCadastro ?? fallback};
  });
  const books = migrateLegacyBooks(seeded, false).map((book, index) => ({...book,
    // Legacy normalization accepts numeric strings; preserve fractional and zero ratings as well.
    nota: seeded[index].nota == null ? null : Number(seeded[index].nota),
    formato: book.formatos?.includes(book.formato!) ? book.formato : book.formatos![0],
    // Old exports sometimes repeated the local cover path in the display URL.
    // The archive binding below must still resolve; the executor assigns the new managed path.
    capaUrl: book.capaLocalPath && (book.capaUrl === book.capaLocalPath || book.capaUrl?.startsWith('data:')) ? null : book.capaUrl,
  }));
  validateRestoreBooks(books, limits);
  const used = new Set(books.flatMap(b => b.capaLocalPath ? [b.capaLocalPath] : []));
  const entries = e.inventory.filter(f => f.kind === 'file');
  requireRestore(entries.some(f => f.rawPath === 'books.json'), 'MISSING_ENTRY', 'legacy.books');
  for (const f of entries) {
    requireRestore(f.rawPath === 'manifest.json' || f.rawPath === 'books.json'
      || /^covers\/[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(png|jpg|jpeg|webp)$/.test(f.rawPath), 'UNEXPECTED_ENTRY', 'legacy.entries');
    if (f.rawPath.startsWith('covers/')) requireRestore(f.uncompressedBytes > 0 && f.uncompressedBytes <= limits.maxCoverBytes, 'LIMIT_EXCEEDED', 'legacy.cover');
  }
  requireRestore([...used].every(path => entries.some(f => f.rawPath === path)), 'MISSING_ENTRY', 'legacy.cover');
  const observations = new Map(e.entries.map(f => [f.archivePath, f]));
  const files: BackupArchiveFile[] = entries.map(f => {
    const actual = observations.get(f.rawPath);
    if (e.complete) requireRestore(actual && actual.crcVerified && actual.payloadSignatureVerified
      && actual.sizeBytes === f.uncompressedBytes && /^[a-f0-9]{64}$/.test(actual.sha256), 'INTEGRITY_MISMATCH', 'legacy.entry');
    if (e.complete && (f.rawPath === 'manifest.json' || f.rawPath === 'books.json')) {
      const bytes = new TextEncoder().encode(e.json[f.rawPath]);
      const sha = new IncrementalSha256(); sha.update(bytes);
      requireRestore(bytes.length === actual!.sizeBytes && sha.hex() === actual!.sha256, 'INTEGRITY_MISMATCH', 'legacy.json');
    }
    return {archivePath: f.rawPath, sizeBytes: f.uncompressedBytes, sha256: actual?.sha256 ?? ''};
  });
  if (e.complete) requireRestore(observations.size === e.entries.length && observations.size === entries.length, 'INVALID_REFERENCE', 'legacy.evidence');
  return {format: 'legacy', validation: e.complete ? 'verified' : 'not-verified', source: e.source, zip64: e.zip64,
    manifest: null, books, reading: null, issues: [], verifiedEntries: e.complete ? files : [],
    legacyContent: {backupId: `legacy-${e.source.sha256}`, createdAt: new Date(fallback).toISOString(), files,
      covers: files.filter(f => used.has(f.archivePath))}};
}
