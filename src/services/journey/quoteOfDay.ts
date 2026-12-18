import type { PersonalEntry } from '../../types/personalEntry';
import { validateEntry, validUuid } from './validation';

interface RotationState { version: 1; day: string; selectedUuid: string | null; seen: string[]; round: number }
type MetadataStorage = Pick<Storage, 'getItem' | 'setItem'>;
export const quoteRotationKey = (catalogId: string) => `minha_estante_quote_day_v1:${encodeURIComponent(catalogId)}`;
export function localCivilDay(date = new Date()): string {
  return `${date.getFullYear().toString().padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function isEligibleQuote(entry: PersonalEntry): boolean {
  try { validateEntry(entry); return entry.type === 'quote' && entry.homeEligible; } catch { return false; }
}
function hash(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return value >>> 0;
}
function readState(raw: string | null): RotationState | null {
  try {
    const value = JSON.parse(raw ?? 'null');
    if (value?.version !== 1 || typeof value.day !== 'string' || !/^\d{4,}-\d{2}-\d{2}$/.test(value.day)
      || value.selectedUuid !== null && !validUuid(value.selectedUuid) || !Array.isArray(value.seen)
      || !value.seen.every(validUuid) || new Set(value.seen).size !== value.seen.length || !Number.isSafeInteger(value.round) || value.round < 0) return null;
    return { version: 1, day: value.day, selectedUuid: value.selectedUuid, seen: value.seen, round: value.round };
  } catch { return null; }
}
/** Presentation preference only: UUIDs, civil date and current cycle. Text remains exclusively in the catalog. */
export class QuoteOfDayRotation {
  private memory = new Map<string, RotationState>();
  constructor(private readonly storage?: MetadataStorage) {}
  choose(catalogId: string, entries: readonly PersonalEntry[], date = new Date()): PersonalEntry | null {
    const key = quoteRotationKey(catalogId), day = localCivilDay(date);
    let previous = this.memory.get(key);
    try { previous = readState((this.storage ?? localStorage).getItem(key)) ?? previous; } catch { /* Keep this process's metadata if storage is denied. */ }
    const state: RotationState = previous ? { ...previous, seen: [...previous.seen] } : { version: 1, day, selectedUuid: null, seen: [], round: hash(day) };
    const eligible = new Map(entries.filter(isEligibleQuote).map(entry => [entry.uuid, entry]));
    let selected = state.selectedUuid && state.day === day ? eligible.get(state.selectedUuid) : undefined;
    if (!selected && eligible.size) {
      let candidates = [...eligible.keys()].filter(uuid => !state.seen.includes(uuid));
      if (!candidates.length) { state.seen = []; state.round = (state.round + 1) >>> 0; candidates = [...eligible.keys()]; }
      // Avoid repeating the last item at a cycle boundary if another choice exists.
      if (candidates.length > 1) candidates = candidates.filter(uuid => uuid !== state.selectedUuid);
      candidates.sort((a, b) => hash(`${catalogId}:${state.round}:${a}`) - hash(`${catalogId}:${state.round}:${b}`) || a.localeCompare(b));
      selected = eligible.get(candidates[0]);
    }
    state.day = day; state.selectedUuid = selected?.uuid ?? null;
    if (selected && !state.seen.includes(selected.uuid)) state.seen.push(selected.uuid);
    this.memory.set(key, state);
    if (JSON.stringify(state) !== JSON.stringify(previous)) {
      try { (this.storage ?? localStorage).setItem(key, JSON.stringify(state)); } catch { /* Quotes stay usable without persisting presentation metadata. */ }
    }
    return selected ?? null;
  }
}
export const quoteOfDayRotation = new QuoteOfDayRotation();
