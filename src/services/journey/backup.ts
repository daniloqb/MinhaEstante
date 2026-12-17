import type { PersonalEntryData } from '../../types/personalEntry';
import type { IDatabaseService } from '../database/types';
import { RestoreImportContext } from '../database/restoreImportContext';
import { PersonalEntryRepository } from '../database/personalEntryRepository';
import { EntryBookRepository } from '../database/entryBookRepository';
import { EntryLinkRepository } from '../database/entryLinkRepository';
import { validatePersonalEntryData } from './validation';

/** Read-only compatibility with a v2 catalog before its controlled activation/migration. */
export async function readPersonalEntryData(db: IDatabaseService): Promise<PersonalEntryData> {
  if (!(await db.query<{name:string}>("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'personal_entries';")).length)
    return {entries:[],entryBooks:[],entryLinks:[]};
  const data = {entries:await new PersonalEntryRepository(db).list(),entryBooks:await new EntryBookRepository(db).list(),entryLinks:await new EntryLinkRepository(db).list()};
  const books = await db.query<{uuid:string}>('SELECT * FROM books;');
  validatePersonalEntryData(data,books.map(b => b.uuid)); return data;
}
/** The caller's existing restore transaction commits this data and the receipt together. */
export async function restorePersonalEntryData(db: IDatabaseService, data: PersonalEntryData, scope: RestoreImportContext): Promise<void> {
  RestoreImportContext.assert(scope,db);
  const books = await db.query<{uuid:string}>('SELECT * FROM books;');
  validatePersonalEntryData(data,books.map(b => b.uuid));
  for (const entry of data.entries) await new PersonalEntryRepository(db).insert(entry);
  for (const link of data.entryBooks) await new EntryBookRepository(db).insert(link);
  for (const link of data.entryLinks) await new EntryLinkRepository(db).insert(link);
}
