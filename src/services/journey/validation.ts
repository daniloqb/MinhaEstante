import type { PersonalEntry, PersonalEntryData, ReadingAnchor } from '../../types/personalEntry';

export class JourneyError extends Error {
  constructor(code: 'INVALID_ENTRY' | 'INVALID_REFERENCE' | 'ENTRY_NOT_FOUND' | 'DUPLICATE_LINK' | 'RELATION_CYCLE') { super(code); }
}
export function requireJourney(ok: unknown, code: ConstructorParameters<typeof JourneyError>[0] = 'INVALID_ENTRY'): asserts ok {
  if (!ok) throw new JourneyError(code);
}
export function validUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
}
export function validDate(value: unknown): value is number { return Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= 8640000000000000; }
function object(value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value); }
function keys(value: object, allowed: string[]) { requireJourney(Object.keys(value).every(k => allowed.includes(k))); }
function text(value: unknown): value is string { return typeof value === 'string' && value.trim().length > 0 && !value.includes('\0'); }
export function validateAnchor(value: unknown): asserts value is ReadingAnchor | null {
  if (value === null) return;
  requireJourney(object(value)); keys(value, ['type', 'value', 'chapter']);
  requireJourney(value.chapter === undefined || text(value.chapter));
  if (value.type === 'physical_page' || value.type === 'pdf_page') requireJourney(Number.isSafeInteger(value.value) && Number(value.value) >= 1);
  else if (value.type === 'audio_seconds') requireJourney(typeof value.value === 'number' && Number.isFinite(value.value) && value.value >= 0);
  else if (value.type === 'epub_cfi') requireJourney(text(value.value) && /^epubcfi\(.+\)$/.test(value.value));
  else requireJourney(value.type === 'chapter_text' && text(value.value));
}
export function validateEntry(value: unknown): asserts value is PersonalEntry {
  requireJourney(object(value));
  keys(value, ['uuid','type','body','createdAt','updatedAt','isFavorite','tags','openQuestion','homeEligible','sourceAttribution','readingAnchor']);
  requireJourney(validUuid(value.uuid) && ['note','quote','reflection','free'].includes(String(value.type)) && text(value.body));
  requireJourney(validDate(value.createdAt) && validDate(value.updatedAt) && value.updatedAt >= value.createdAt);
  requireJourney(typeof value.isFavorite === 'boolean' && typeof value.openQuestion === 'boolean' && typeof value.homeEligible === 'boolean');
  requireJourney((value.type === 'reflection' || !value.openQuestion) && (value.type === 'quote' || !value.homeEligible));
  requireJourney(Array.isArray(value.tags) && value.tags.every(text) && new Set(value.tags).size === value.tags.length);
  if (value.sourceAttribution !== null) {
    requireJourney(value.type === 'quote' && object(value.sourceAttribution));
    keys(value.sourceAttribution, ['author','work']);
    requireJourney(Object.keys(value.sourceAttribution).length > 0 && Object.values(value.sourceAttribution).every(text));
  }
  validateAnchor(value.readingAnchor);
}
/** A DAG only for inspired_by. Ordinary related ideas may form cycles. */
export function assertNoInspirationCycles(links: PersonalEntryData['entryLinks']) {
  const graph = new Map<string, string[]>();
  for (const link of links) if (link.relation === 'inspired_by') graph.set(link.sourceUuid, [...(graph.get(link.sourceUuid) ?? []), link.targetUuid]);
  const done = new Set<string>(), visiting = new Set<string>();
  // Iterative traversal also accepts long, valid chains without overflowing the JS stack.
  for (const start of graph.keys()) {
    const stack: [string, boolean][] = [[start, false]];
    while (stack.length) {
      const [id, closing] = stack.pop()!;
      if (closing) { visiting.delete(id); done.add(id); continue; }
      if (done.has(id)) continue;
      requireJourney(!visiting.has(id), 'RELATION_CYCLE'); visiting.add(id); stack.push([id, true]);
      for (const next of graph.get(id) ?? []) stack.push([next, false]);
    }
  }
}
/** Portable backups and Web snapshots use the same validation; local row IDs never enter this contract. */
export function validatePersonalEntryData(value: unknown, bookUuids: readonly string[]): asserts value is PersonalEntryData {
  requireJourney(object(value)); keys(value, ['entries','entryBooks','entryLinks']);
  requireJourney(Array.isArray(value.entries) && Array.isArray(value.entryBooks) && Array.isArray(value.entryLinks));
  const entries = value.entries; entries.forEach(validateEntry);
  const uuids = new Set(entries.map(e => e.uuid)); requireJourney(uuids.size === entries.length);
  const bookLinks = new Set<string>(), primary = new Set<string>(), ids = new Set<string>();
  for (const link of value.entryBooks) {
    requireJourney(object(link)); keys(link, ['uuid','entryUuid','bookUuid','isPrimary','createdAt']);
    requireJourney(validUuid(link.uuid) && validUuid(link.entryUuid) && typeof link.bookUuid === 'string' && link.bookUuid.length > 0 && validDate(link.createdAt) && typeof link.isPrimary === 'boolean');
    requireJourney(uuids.has(link.entryUuid) && bookUuids.filter(id => id === link.bookUuid).length === 1, 'INVALID_REFERENCE');
    const key = `${link.entryUuid}:${link.bookUuid}`;
    requireJourney(!ids.has(link.uuid) && !bookLinks.has(key) && (!link.isPrimary || !primary.has(link.entryUuid)), 'DUPLICATE_LINK');
    ids.add(link.uuid); bookLinks.add(key); if (link.isPrimary) primary.add(link.entryUuid);
  }
  ids.clear(); const relations = new Set<string>();
  for (const link of value.entryLinks) {
    requireJourney(object(link)); keys(link, ['uuid','sourceUuid','targetUuid','relation','createdAt']);
    requireJourney(validUuid(link.uuid) && validUuid(link.sourceUuid) && validUuid(link.targetUuid) && validDate(link.createdAt) && ['inspired_by','related'].includes(String(link.relation)));
    requireJourney(uuids.has(link.sourceUuid) && uuids.has(link.targetUuid) && link.sourceUuid !== link.targetUuid, 'INVALID_REFERENCE');
    const key = `${link.sourceUuid}:${link.targetUuid}:${link.relation}`;
    requireJourney(!ids.has(link.uuid) && !relations.has(key), 'DUPLICATE_LINK'); ids.add(link.uuid); relations.add(key);
  }
  assertNoInspirationCycles(value.entryLinks as unknown as PersonalEntryData['entryLinks']);
}
