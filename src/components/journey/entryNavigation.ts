import { useCallback, useEffect, useRef, useState } from 'react';
import type { PersonalEntryService } from '../../services/journey/PersonalEntryService';
import type { EntryBookLink, PersonalEntry } from '../../types/personalEntry';
import { activeCatalogId } from '../../services/library/activeCatalog';
import { useContextualEntry } from './ContextualEntryProvider';

export interface EntryView { entry: PersonalEntry; links: EntryBookLink[] }
export interface EntryReturn { stack: string[]; presentation?: Record<string, string | boolean> }
export const bookEntryScope = (uuid: string) => `book:${uuid}`;
/** One dialog, UUID history capped at 64, and a process-local return to an associated book. */
export function useEntryNavigation(catalogId: string, service: Pick<PersonalEntryService, 'get' | 'listBooks'>, scope: string) {
  const context = useContextualEntry();
  const [initialReturn] = useState(() => context?.entryReturns.current.get(scope));
  const [detail, setDetail] = useState<EntryView | null>(null), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const stack = useRef<string[]>([]), revision = useRef(0), alive = useRef(true);
  const callbacks = useRef(context); callbacks.current = context;
  const clear = useCallback(() => { revision.current++; stack.current = []; setDetail(null); setFailed(false); setBusy(false); }, []);
  const load = useCallback(async (ids: string[], skipMissing = false) => {
    if (!alive.current || activeCatalogId() !== catalogId) return;
    const token = ++revision.current; setBusy(true); setFailed(false);
    try {
      while (ids.length) {
        const uuid = ids[ids.length - 1];
        const entry = await service.get(uuid);
        const links = entry ? await service.listBooks(uuid) : [];
        if (!alive.current || token !== revision.current || activeCatalogId() !== catalogId) return;
        if (entry) { stack.current = ids; setDetail({ entry, links }); return; }
        if (!skipMissing) { setFailed(true); return; }
        ids = ids.slice(0, -1);
      }
      stack.current = []; setDetail(null);
    } catch { if (alive.current && token === revision.current && activeCatalogId() === catalogId) setFailed(true); }
    finally { if (alive.current && token === revision.current) setBusy(false); }
  }, [catalogId, service]);
  useEffect(() => {
    alive.current = true;
    if (initialReturn) { callbacks.current?.entryReturns.current.delete(scope); void load(initialReturn.stack, true); }
    const changed = () => { if (stack.current.length) void load([...stack.current], true); };
    window.addEventListener('personal-entries-changed', changed);
    return () => { alive.current = false; revision.current++; window.removeEventListener('personal-entries-changed', changed); };
  }, [initialReturn, load, scope]);
  const setRoot = (value: EntryView | null) => {
    revision.current++; setFailed(false); setBusy(false); stack.current = value ? [value.entry.uuid] : []; setDetail(value);
  };
  const open = async (uuid: string) => {
    if (activeCatalogId() !== catalogId || !alive.current) return;
    if (stack.current.at(-1) === uuid) return;
    const ids = [...stack.current, uuid];
    // Preserve chronological Back even through a legitimate related cycle, plus the root context.
    if (ids.length > 64) ids.splice(1, ids.length - 64);
    await load(ids);
  };
  const back = () => { if (stack.current.length > 1) void load(stack.current.slice(0, -1), true); else clear(); };
  const rememberBook = (presentation?: EntryReturn['presentation']) => {
    if (activeCatalogId() === catalogId && stack.current.length) callbacks.current?.entryReturns.current.set(scope, { stack:[...stack.current], presentation });
  };
  return { detail, setRoot, clear, open, back, rememberBook, busy, failed, initialReturn, rootUuid: () => stack.current[0] };
}
