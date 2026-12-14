import type {CatalogSnapshot} from '../../services/storage/backupV2/export/types';
import type {DigitalBackupOptions} from '../../services/storage/backupV2/contracts';
import {canonical} from '../../services/storage/backupV2/export/prepare';

export interface FileObservation {
  bookUuid: string; kind: 'cover' | 'media'; type?: string; format: string;
  sizeBytes: number; sha256: string; readback: 'verified' | 'unavailable'; decoded?: boolean;
}
export interface SemanticInventory {
  version: 1; counts: {books: number; covers: number; attachments: number; positions: number; sessions: number; progress: number};
  data: {books: unknown[]; covers: unknown[]; attachments: unknown[]; positions: unknown[]; sessions: unknown[]};
  readbackComplete: boolean; visualComplete: boolean; errors: string[];
}
const sorted = (rows: unknown[]) => rows.sort((a, b) => canonical(a).localeCompare(canonical(b)));
const slot = (uuid: string, type: string) => `${uuid}:${type}`;
/** Test-only semantic projection. No I/O, database writes, plan validation or authorization. */
export function semanticInventory(catalog: CatalogSnapshot, observations: readonly FileObservation[]): SemanticInventory {
  const errors: string[] = [], books = new Map(catalog.books.map(b => [b.id, b.uuid ?? '']));
  if (books.size !== catalog.books.length || new Set(books.values()).size !== books.size || [...books.values()].some(x => !x)) errors.push('BOOK_IDENTITY');
  const attachments = new Map<string, string>(), slots = new Set<string>();
  for (const a of catalog.attachments) {
    const uuid = books.get(a.bookId); if (!uuid) errors.push('ATTACHMENT_PARENT');
    const key = slot(uuid ?? '', a.type); if (slots.has(key) || attachments.has(a.id)) errors.push('ATTACHMENT_SLOT');
    slots.add(key); attachments.set(a.id, key);
  }
  const observed = (uuid: string, kind: string, type?: string) => observations.filter(o => o.bookUuid === uuid && o.kind === kind && o.type === type);
  let readbackComplete = true, visualComplete = true;
  const file = (uuid: string, kind: 'cover' | 'media', type?: string) => {
    const entries = observed(uuid, kind, type), o = entries[0];
    if (entries.length !== 1 || o?.readback !== 'verified' || !Number.isSafeInteger(o.sizeBytes) || o.sizeBytes <= 0 || !/^[a-f0-9]{64}$/.test(o.sha256)) readbackComplete = false;
    if (kind === 'cover' && o?.decoded !== true) visualComplete = false;
    return o ? {format: o.format, sizeBytes: o.sizeBytes, sha256: o.sha256} : null;
  };
  const bookData = catalog.books.map(({id: _id, capaLocalPath: _path, ...b}) => ({...b, formatos: [...b.formatos ?? []].sort(), hasLocalCover: !!_path}));
  const coverData = catalog.books.filter(b => b.capaLocalPath).map(b => ({bookUuid: b.uuid, file: file(b.uuid!, 'cover')}));
  const attachmentData = catalog.attachments.map(({id: _id, bookId, storageProvider: _provider, storageReference: _reference, mimeType: _mime, ...a}) => {
    const uuid = books.get(bookId) ?? '', evidence = file(uuid, 'media', a.type);
    if (evidence && (evidence.sha256 !== a.checksum || evidence.sizeBytes !== a.sizeBytes || evidence.format !== a.format)) errors.push('MEDIA_METADATA_BYTES');
    return {...a, bookUuid: uuid, file: evidence};
  });
  const positionData = catalog.positions.map(({id: _id, attachmentId, ...p}) => {
    if (!attachments.has(attachmentId)) errors.push('POSITION_PARENT');
    return {...p, attachment: attachments.get(attachmentId)};
  });
  const sessions = new Set(catalog.sessions.map(s => s.id));
  if (sessions.size !== catalog.sessions.length) errors.push('SESSION_IDENTITY');
  if (catalog.progress.some(p => !sessions.has(p.sessionId))) errors.push('PROGRESS_PARENT');
  const sessionData = catalog.sessions.map(({id, bookId, ...s}) => {
    if (!books.has(bookId)) errors.push('SESSION_PARENT');
    return {...s, bookUuid: books.get(bookId), progress: sorted(catalog.progress.filter(p => p.sessionId === id).map(({id: _id, sessionId: _session, ...p}) => p))};
  });
  return {version: 1, counts: {books: catalog.books.length, covers: coverData.length, attachments: attachmentData.length,
    positions: positionData.length, sessions: sessionData.length, progress: catalog.progress.length},
    data: {books: sorted(bookData), covers: sorted(coverData), attachments: sorted(attachmentData), positions: sorted(positionData), sessions: sorted(sessionData)},
    readbackComplete, visualComplete, errors};
}
export function compareInventories(expected: SemanticInventory, actual: SemanticInventory) {
  const differences: string[] = (Object.keys(expected.data) as (keyof SemanticInventory['data'])[]).filter(key => canonical(expected.data[key]) !== canonical(actual.data[key]));
  if (canonical(expected.counts) !== canonical(actual.counts)) differences.push('counts');
  const semanticMatch = differences.length === 0 && !expected.errors.length && !actual.errors.length;
  const status = expected.errors.length || actual.errors.length ? 'failed' : differences.length ? 'divergent'
    : !expected.readbackComplete || !actual.readbackComplete ? 'unavailable'
    : !expected.visualComplete || !actual.visualComplete ? 'partial' : 'equivalent';
  return {status, semanticMatch, differences, counts: actual.counts};
}
export function selectedCatalog(catalog: CatalogSnapshot, options: DigitalBackupOptions): CatalogSnapshot {
  const attachments = catalog.attachments.filter(a => a.type === 'ebook' ? options.includeEbooks : options.includeAudiobooks);
  const ids = new Set(attachments.map(a => a.id));
  return {...catalog, attachments, positions: catalog.positions.filter(p => ids.has(p.attachmentId))};
}
