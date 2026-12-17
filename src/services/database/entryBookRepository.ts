import type { EntryBookLink } from '../../types/personalEntry';
import type { DbEntryBookRow, IDatabaseService } from './types';
import { requireJourney, validDate, validUuid } from '../journey/validation';
export function entryBookFromRow(r: DbEntryBookRow): EntryBookLink {
  return { uuid:r.uuid, entryUuid:r.entry_uuid, bookUuid:r.book_uuid, isPrimary:r.is_primary === 1, createdAt:r.created_at };
}
export class EntryBookRepository {
  constructor(private readonly db: IDatabaseService) {}
  async list(entryUuid?: string): Promise<EntryBookLink[]> {
    return (await this.db.query<DbEntryBookRow>(`SELECT * FROM entry_books${entryUuid === undefined ? '' : ' WHERE entry_uuid = ?'} ORDER BY uuid;`, entryUuid === undefined ? [] : [entryUuid])).map(entryBookFromRow);
  }
  async insert(link: EntryBookLink): Promise<void> {
    requireJourney(validUuid(link.uuid) && validUuid(link.entryUuid) && validDate(link.createdAt) && typeof link.isPrimary === 'boolean');
    // UUIDs of pre-2.1 books may use a historical, non-RFC identity. Never rewrite them.
    const books = await this.db.query<{id:number}>('SELECT * FROM books WHERE uuid = ?;', [link.bookUuid]);
    requireJourney(books.length === 1, 'INVALID_REFERENCE');
    requireJourney((await this.db.query('SELECT * FROM personal_entries WHERE uuid = ?;', [link.entryUuid])).length === 1, 'INVALID_REFERENCE');
    const existing = await this.list(link.entryUuid);
    requireJourney(!existing.some(l => l.bookUuid === link.bookUuid || link.isPrimary && l.isPrimary), 'DUPLICATE_LINK');
    await this.db.execute('INSERT INTO entry_books (uuid, entry_uuid, book_id, book_uuid, is_primary, created_at) VALUES (?, ?, ?, ?, ?, ?);',
      [link.uuid,link.entryUuid,books[0].id,link.bookUuid,Number(link.isPrimary),link.createdAt]);
  }
  async remove(entryUuid: string, bookUuid: string): Promise<void> {
    await this.db.execute('DELETE FROM entry_books WHERE entry_uuid = ? AND book_uuid = ?;', [entryUuid,bookUuid]);
  }
  async makePrimary(entryUuid: string, bookUuid: string | null): Promise<void> {
    const links = await this.list(entryUuid); requireJourney(bookUuid === null || links.some(l => l.bookUuid === bookUuid), 'INVALID_REFERENCE');
    for (const link of links.filter(l => l.isPrimary)) await this.db.execute('UPDATE entry_books SET is_primary = ? WHERE uuid = ?;', [0,link.uuid]);
    if (bookUuid === null) return;
    const chosen = links.find(l => l.bookUuid === bookUuid)!;
    await this.db.execute('UPDATE entry_books SET is_primary = ? WHERE uuid = ?;', [1,chosen.uuid]);
  }
}
