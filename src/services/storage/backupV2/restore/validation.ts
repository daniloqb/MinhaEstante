import type { Book } from '../../../../types/book';
import { VALID_BOOK_FORMATS } from '../../../../types/book';
import type { BackupArchiveEntry, BackupIssue, BackupValidationResult } from '../contracts';
import { backupManifestFiles, identifyBackupManifest, isSafeBackupPath, isBackupLogicalId, validateBackupArchiveEntries, validateBackupFileIntegrity,
  validateBackupReadingData, validateBackupV2Manifest } from '../validation';
import type { BackupV2RestoreInspection, RestoreEntryEvidence, RestoreInspectionEvidence, RestoreLimits } from './contracts';

export class RestoreFailure extends Error {
  constructor(readonly code: BackupIssue['code'], readonly at = 'restore') { super(code); }
}
export function requireRestore(condition: unknown, code: BackupIssue['code'], at: string): asserts condition {
  if (!condition) throw new RestoreFailure(code, at);
}
export function requireValid<T>(result: BackupValidationResult<T>): T {
  if (!result.valid) throw new RestoreFailure(result.issues[0].code, result.issues[0].at);
  return result.value;
}
export function checkRestoreCancelled(signal?: AbortSignal) { requireRestore(!signal?.aborted, 'CANCELLED', 'inspection'); }
const bookKeys = ['id','uuid','origem','idExterno','titulo','subtitulo','autores','editora','anoPublicacao','paginas','isbn10','isbn13',
  'generos','descricao','capaUrl','capaLocalPath','formato','formatos','tenho_fisico','status_leitura','emprestimo','status','mesLeitura','anoLeitura',
  'nota','observacoes','dataCadastro','dataAtualizacao'];
function record(value: unknown, at: string): Record<string, unknown> {
  requireRestore(!!value && typeof value === 'object' && !Array.isArray(value), 'INVALID_MANIFEST', at);
  return value as Record<string, unknown>;
}
function knownKeys(row: Record<string, unknown>, allowed: readonly string[], at: string) {
  for (const key of Object.keys(row)) requireRestore(allowed.includes(key), /storage|uri|token|provider|permission|path|reference/i.test(key)
    ? 'NON_PORTABLE_FIELD' : 'INVALID_MANIFEST', at);
}
function text(value: unknown, at: string, nonempty = false) {
  requireRestore(typeof value === 'string' && value.length <= 100_000 && (!nonempty || value.trim().length > 0)
    && !/[\u0000\ud800-\udfff]/u.test(value), 'INVALID_MANIFEST', at);
}
function integer(value: unknown, at: string, min = 0, max = Number.MAX_SAFE_INTEGER) {
  requireRestore(typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max, 'INVALID_MANIFEST', at);
}
function date(value: unknown, at: string) {
  requireRestore(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value, 'INVALID_MANIFEST', at);
}
/** Validates the actual Book projection. No normalization, UUID generation or legacy migration. */
export function validateRestoreBooks(value: unknown, limits: RestoreLimits): readonly Book[] {
  requireRestore(Array.isArray(value), 'INVALID_MANIFEST', 'books');
  requireRestore(value.length <= limits.maxEntries, 'LIMIT_EXCEEDED', 'books');
  const ids = new Set<number>(), uuids = new Set<string>();
  for (const raw of value) {
    const b = record(raw, 'books'); knownKeys(b, bookKeys, 'books.fields');
    requireRestore(isBackupLogicalId(b.uuid), 'INVALID_REFERENCE', 'books.uuid'); integer(b.id, 'books.id', 1);
    requireRestore(!ids.has(b.id as number) && !uuids.has(b.uuid), 'DUPLICATE_ENTRY', 'books.identity');
    ids.add(b.id as number); uuids.add(b.uuid);
    text(b.titulo, 'books.titulo', true);
    requireRestore(['google','openlibrary','brasilapi','inventaire','isbndb','manual','local'].includes(b.origem as string), 'INVALID_MANIFEST', 'books.origem');
    for (const key of ['autores','generos']) {
      requireRestore(Array.isArray(b[key]) && b[key].length <= 1000, 'INVALID_MANIFEST', `books.${key}`);
      for (const item of b[key] as unknown[]) text(item, `books.${key}`, true);
    }
    requireRestore(typeof b.tenho_fisico === 'boolean', 'INVALID_MANIFEST', 'books.tenho_fisico');
    requireRestore(['nenhum','lido','quero_ler','lendo','abandonado'].includes(b.status_leitura as string), 'INVALID_MANIFEST', 'books.status_leitura');
    if (b.formato !== undefined) requireRestore(VALID_BOOK_FORMATS.includes(b.formato as never), 'INVALID_MANIFEST', 'books.formato');
    if (b.formatos !== undefined) requireRestore(Array.isArray(b.formatos) && b.formatos.length >= 1 && b.formatos.length <= 3
      && new Set(b.formatos).size === b.formatos.length && b.formatos.every(f => VALID_BOOK_FORMATS.includes(f))
      && (b.formato === undefined || b.formatos.includes(b.formato)), 'INVALID_MANIFEST', 'books.formatos');
    requireRestore(b.formato !== undefined || b.formatos !== undefined, 'INVALID_MANIFEST', 'books.formato');
    for (const key of ['idExterno','subtitulo','editora','isbn10','isbn13','descricao','observacoes','status']) if (b[key] != null) text(b[key], `books.${key}`);
    for (const key of ['dataCadastro','dataAtualizacao']) integer(b[key], `books.${key}`);
    requireRestore((b.dataAtualizacao as number) >= (b.dataCadastro as number), 'INVALID_MANIFEST', 'books.dates');
    for (const key of ['anoPublicacao','paginas','anoLeitura']) if (b[key] != null) integer(b[key], `books.${key}`);
    if (b.mesLeitura != null) integer(b.mesLeitura, 'books.mesLeitura', 1, 12);
    if (b.nota != null) requireRestore(typeof b.nota === 'number' && Number.isFinite(b.nota) && b.nota >= 0 && b.nota <= 10, 'INVALID_MANIFEST', 'books.nota');
    if (b.capaLocalPath != null) requireRestore(typeof b.capaLocalPath === 'string' && /^covers\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,180}\.(jpg|jpeg|png|webp)$/.test(b.capaLocalPath), 'NON_PORTABLE_FIELD', 'books.capaLocalPath');
    if (b.capaUrl != null) {
      text(b.capaUrl, 'books.capaUrl');
      let url: URL; try { url = new URL(b.capaUrl as string); } catch { throw new RestoreFailure('NON_PORTABLE_FIELD', 'books.capaUrl'); }
      requireRestore(url.protocol === 'https:' && !url.username && !url.password, 'NON_PORTABLE_FIELD', 'books.capaUrl');
    }
    if (b.emprestimo != null) {
      const loan = record(b.emprestimo, 'books.emprestimo');
      knownKeys(loan, ['nomePessoa','emailPessoa','dataEmprestimo','dataDevolucao','dataDevolucaoEfetiva','devolvido','observacoes'], 'books.emprestimo');
      text(loan.nomePessoa, 'books.emprestimo.nomePessoa', true);
      for (const key of ['dataEmprestimo','dataDevolucao']) date(loan[key], `books.emprestimo.${key}`);
      if (loan.dataDevolucaoEfetiva != null) date(loan.dataDevolucaoEfetiva, 'books.emprestimo.dataDevolucaoEfetiva');
      if (loan.devolvido !== undefined) requireRestore(typeof loan.devolvido === 'boolean', 'INVALID_MANIFEST', 'books.emprestimo.devolvido');
      for (const key of ['emailPessoa','observacoes']) if (loan[key] != null) text(loan[key], `books.emprestimo.${key}`);
    }
  }
  return value as Book[];
}
export function parseRestoreJson(textValue: string, limits: RestoreLimits): unknown {
  requireRestore(typeof textValue === 'string' && new TextEncoder().encode(textValue).length <= limits.maxJsonBytes, 'LIMIT_EXCEEDED', 'json');
  try {
    // JSON.parse alone silently discards duplicate object keys. Reject that ambiguity, including escaped aliases.
    const stack: { object: boolean; key: boolean; keys: Set<string> }[] = [];
    for (let i=0;i<textValue.length;i++) {
      const c=textValue[i],top=stack.at(-1);
      if(c==='"') {
        let end=i+1;for(;end<textValue.length;end++){if(textValue[end]==='\\')end++;else if(textValue[end]==='"')break;}
        if(top?.object && top.key){const key=JSON.parse(textValue.slice(i,end+1)) as string;requireRestore(!top.keys.has(key),'INVALID_MANIFEST','json.duplicateKey');top.keys.add(key);}
        i=end;
      } else if(c==='{' || c==='[') { requireRestore(stack.length<32,'LIMIT_EXCEEDED','json.depth');stack.push({object:c==='{',key:true,keys:new Set()}); }
      else if(c==='}' || c===']')stack.pop();
      else if(c===':' && top?.object)top.key=false;
      else if(c===',' && top?.object)top.key=true;
    }
    return JSON.parse(textValue);
  } catch(error) { if(error instanceof RestoreFailure)throw error;throw new RestoreFailure('INVALID_MANIFEST', 'json'); }
}
/** Same bounded basic signatures as the existing Web provider. No playback, DRM or full parser certification. */
export function validateRestorePayloadSignature(path: string, evidence: RestoreEntryEvidence) {
  const h = Uint8Array.from(evidence.head), t = Uint8Array.from(evidence.tail);
  const ascii = new TextDecoder('latin1').decode(h), tail = new TextDecoder('latin1').decode(t);
  const ext = path.split('.').pop(); let valid = true;
  if (path.startsWith('covers/')) {
    if (ext === 'png') valid = h.length >= 8 && [137,80,78,71,13,10,26,10].every((b,i) => h[i] === b);
    else if (ext === 'jpg' || ext === 'jpeg') valid = h[0] === 255 && h[1] === 216 && h[2] === 255;
    else if (ext === 'webp') valid = ascii.startsWith('RIFF') && ascii.slice(8,12) === 'WEBP';
    else valid = false;
  } else if (path.startsWith('media/')) {
    if (ext === 'pdf') valid = ascii.startsWith('%PDF-') && tail.includes('%%EOF');
    else if (ext === 'epub') {
      valid = false;
      if (h.length >= 58) {
        const v = new DataView(h.buffer), name = v.getUint16(26,true), start = 30 + name + v.getUint16(28,true);
        valid = v.getUint32(0,true) === 0x04034b50 && v.getUint16(8,true) === 0
          && ascii.slice(30,30+name) === 'mimetype' && ascii.slice(start,start+20) === 'application/epub+zip';
      }
    } else if (ext === 'mp3') valid = ascii.startsWith('ID3') || h[0] === 255 && (h[1] & 0xe0) === 0xe0;
    else if (ext === 'm4a' || ext === 'm4b') valid = ascii.slice(4,8) === 'ftyp' && /M4A |M4B |isom|mp42/.test(ascii.slice(8,64));
    else valid = false;
  }
  requireRestore(valid, 'UNSUPPORTED_ENTRY', 'payload.signature');
}
export function failedRestoreInspection(error: unknown, signal?: AbortSignal): BackupV2RestoreInspection {
  const code = signal?.aborted ? 'CANCELLED' : error instanceof RestoreFailure ? error.code : 'ARCHIVE_INVALID';
  return { format: 'unknown', validation: code === 'CANCELLED' ? 'cancelled' : code === 'UNSUPPORTED_VERSION' || code === 'UNSUPPORTED_ENTRY' ? 'incompatible' : 'failed',
    source: null, zip64: false, manifest: null, books: [], reading: null, issues: [{ code, at: error instanceof RestoreFailure ? error.at : 'archive' }], verifiedEntries: [] };
}
/** Shared by native and Worker inspectors. All observations remain untrusted until this validation completes. */
export function validateRestoreEvidence(e: RestoreInspectionEvidence, limits: RestoreLimits): BackupV2RestoreInspection {
  requireRestore(Number.isSafeInteger(e.source.sizeBytes) && e.source.sizeBytes > 0 && e.source.sizeBytes <= limits.maxZipBytes
    && /^[a-f0-9]{64}$/.test(e.source.sha256), 'INVALID_REFERENCE', 'source');
  const kind = requireValid(identifyBackupManifest(parseRestoreJson(e.json['manifest.json'], limits)));
  if (kind === 'legacy') return { format: 'legacy', validation: 'incompatible', source: e.source, zip64: e.zip64,
    manifest: null, books: [], reading: null, issues: [], verifiedEntries: [], legacyFlow: 'BackupService.restoreFromZip' };
  const books = validateRestoreBooks(parseRestoreJson(e.json['books.json'], limits), limits), uuids = books.map(b => b.uuid!);
  const manifest = requireValid(validateBackupV2Manifest(parseRestoreJson(e.json['manifest.json'], limits), uuids, limits));
  requireValid(validateBackupArchiveEntries(manifest, e.inventory, limits));
  const covers = new Set(manifest.covers.map(c => c.archivePath)), used = new Set(books.flatMap(b => b.capaLocalPath ? [b.capaLocalPath] : []));
  requireRestore(covers.size === used.size && [...used].every(path => covers.has(path)), 'INVALID_REFERENCE', 'covers.binding');
  const reading = requireValid(validateBackupReadingData(parseRestoreJson(e.json['reading.json'], limits), manifest, uuids, limits));
  for (const session of reading.sessions) {
    requireRestore(session.updatedAt >= session.startedAt && (session.completedAt == null || session.completedAt >= session.startedAt)
      && (session.abandonedAt == null || session.abandonedAt >= session.startedAt), 'INVALID_MANIFEST', 'sessions.dates');
  }
  const verified = [];
  if (e.complete) {
    const actual = new Map(e.entries.map(entry => [entry.archivePath, entry]));
    requireRestore(actual.size === e.entries.length && actual.size === backupManifestFiles(manifest).length + 1, 'DUPLICATE_ENTRY', 'evidence');
    requireRestore(actual.get('manifest.json')?.crcVerified, 'INTEGRITY_MISMATCH', 'manifest.crc');
    for (const expected of backupManifestFiles(manifest)) {
      const entry = actual.get(expected.archivePath); requireRestore(entry && entry.crcVerified, 'INTEGRITY_MISMATCH', 'entry.crc');
      requireValid(validateBackupFileIntegrity(expected, { archivePath: entry.archivePath, sizeBytes: entry.sizeBytes, checksum: { algorithm: 'sha256', value: entry.sha256 } }));
      requireRestore(entry.payloadSignatureVerified, 'UNSUPPORTED_ENTRY', 'payload.signature'); verified.push({ ...expected });
    }
  }
  return { format: 'v2', validation: e.complete ? 'verified' : 'not-verified', source: e.source, zip64: e.zip64,
    manifest, books, reading, issues: [], verifiedEntries: verified };
}

/** Shared policy also applied to native central-directory observations before domain validation. */
export function validateRestoreInventory(inventory: readonly BackupArchiveEntry[], limits: RestoreLimits) {
  requireRestore(inventory.length <= limits.maxEntries, 'LIMIT_EXCEEDED', 'archive.entries');
  const names = new Set<string>(); let total = 0;
  for (const entry of inventory) {
    const path = entry.kind === 'directory' ? entry.rawPath.slice(0,-1) : entry.rawPath;
    requireRestore(isSafeBackupPath(path, limits.maxPathDepth), 'INVALID_PATH', 'archive.path');
    const key = path.toLowerCase(); requireRestore(!names.has(key), 'DUPLICATE_ENTRY', 'archive.entries'); names.add(key);
    requireRestore(entry.kind === 'file' || entry.kind === 'directory', 'UNSUPPORTED_ENTRY', 'archive.kind');
    requireRestore(!entry.encrypted && entry.compression !== 'unsupported', 'UNSUPPORTED_ENTRY', 'archive.encoding');
    requireRestore(Number.isSafeInteger(entry.uncompressedBytes) && entry.uncompressedBytes >= 0
      && Number.isSafeInteger(entry.compressedBytes) && entry.compressedBytes >= 0, 'INVALID_SIZE', 'archive.size');
    requireRestore(entry.uncompressedBytes <= limits.maxEntryBytes
      && entry.uncompressedBytes / Math.max(1, entry.compressedBytes) <= limits.maxExpansionRatio, 'LIMIT_EXCEEDED', 'archive.expansion');
    if (entry.kind === 'directory') requireRestore(['covers/','media/','media/ebooks/','media/audiobooks/'].includes(entry.rawPath)
      && entry.uncompressedBytes === 0 && entry.compressedBytes === 0, 'UNEXPECTED_ENTRY', 'archive.directory');
    total += entry.uncompressedBytes;
    requireRestore(Number.isSafeInteger(total) && total <= limits.maxTotalBytes, 'LIMIT_EXCEEDED', 'archive.totalBytes');
  }
}
