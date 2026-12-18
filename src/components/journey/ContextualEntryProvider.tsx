import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { Book } from '../../types/book';
import type { WoodPalette } from '../../theme/woodTheme';
import type { EntryContext } from '../../services/journey/context';
import { entriesChanged } from '../../services/journey/context';
import { activeCatalogId } from '../../services/library/activeCatalog';
import { DatabaseService } from '../../services/database/databaseService';
import { PersonalEntryService } from '../../services/journey/PersonalEntryService';
import type { EntryReturn } from './entryNavigation';
import { PersonalEntryForm } from './PersonalEntryForm';

type Result = 'saved' | 'cancelled';
const Context = createContext<{ createEntry: (context: EntryContext) => Promise<Result>; books: Book[]; entryReturns: RefObject<Map<string, EntryReturn>> } | null>(null);
export const useContextualEntry = () => useContext(Context);

/** One form above the existing UI; native readers wait for its committed unmount before resuming. */
export function ContextualEntryProvider({ palette, books, children }: { palette: WoodPalette; books: Book[]; children: ReactNode }) {
  const entryReturns = useRef(new Map<string, EntryReturn>());
  const [draft, setDraft] = useState<EntryContext | null>(null);
  const active = useRef<{ resolve: (value: Result) => void; release: () => void } | null>(null);
  const completion = useRef<Result | null>(null);
  const alive = useRef(true);
  const currentBooks = useRef(books); currentBooks.current = books;
  useEffect(() => { alive.current = true; return () => { alive.current = false; active.current?.release(); active.current?.resolve('cancelled'); active.current = null; }; }, []);
  useEffect(() => {
    if (!draft && active.current && completion.current) {
      const current = active.current; active.current = null;
      current.release(); current.resolve(completion.current); completion.current = null;
    }
  }, [draft]);
  const createEntry = useCallback(async (request: EntryContext): Promise<Result> => {
    if (!alive.current || active.current || request.catalogId !== activeCatalogId() || !currentBooks.current.some(book => book.id === request.bookId && book.uuid === request.bookUuid)) throw new Error('CONTEXT_CHANGED');
    const release = DatabaseService.getInstance().beginLibraryInteraction();
    return new Promise(resolve => { active.current = { resolve, release }; setDraft(structuredClone(request)); });
  }, []);
  const finish = (result: Result) => { completion.current = result; setDraft(null); };
  return <Context.Provider value={{ createEntry, books, entryReturns }}>
    {children}
    {draft && <PersonalEntryForm palette={palette} books={books} entry={null} links={[]} defaultType="note" initialContext={draft}
      onCancel={() => finish('cancelled')} onSave={async (input, bookUuids, primary) => {
        if (!alive.current || activeCatalogId() !== draft.catalogId) throw new Error('CONTEXT_CHANGED');
        await new PersonalEntryService().saveWithBooks(null, input, bookUuids, primary, { bookId: draft.bookId, bookUuid: draft.bookUuid });
        if (!alive.current || activeCatalogId() !== draft.catalogId) return;
        entriesChanged(); finish('saved');
      }} />}
  </Context.Provider>;
}
