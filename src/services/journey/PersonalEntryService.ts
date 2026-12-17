import type { CreatePersonalEntry, EntryFilter, EntryRelationType, PersonalEntry, UpdatePersonalEntry } from '../../types/personalEntry';
import { DatabaseService } from '../database/databaseService';
import type { IDatabaseService } from '../database/types';
import { PersonalEntryRepository } from '../database/personalEntryRepository';
import { EntryBookRepository } from '../database/entryBookRepository';
import { BookRepository } from '../database/bookRepository';
import { EntryLinkRepository } from '../database/entryLinkRepository';
import { requireJourney, validDate, validUuid } from './validation';

/** One instance stays bound to its database. Native library switching fences the facade and reloads. */
export class PersonalEntryService {
  constructor(private readonly db: IDatabaseService = DatabaseService.getInstance()) {}
  private async write<T>(work: (tx: IDatabaseService) => Promise<T>): Promise<T> {
    await this.db.initialize();
    const run = this.db.runIsolatedInTransaction ?? this.db.runInTransaction;
    return run.call(this.db, async tx => { requireJourney(tx, 'INVALID_REFERENCE'); return work(tx); }) as Promise<T>;
  }
  private async read<T>(work: (tx: IDatabaseService) => Promise<T>): Promise<T> {
    await this.db.initialize();
    return this.db.readInSnapshot ? this.db.readInSnapshot(work) : this.write(work);
  }
  async create(input: CreatePersonalEntry, bookUuids: readonly string[] = []): Promise<PersonalEntry> {
    return this.write(tx => this.createIn(tx, input, bookUuids));
  }
  private async createIn(tx: IDatabaseService, input: CreatePersonalEntry, bookUuids: readonly string[]): Promise<PersonalEntry> {
    const now = Date.now();
    const entry: PersonalEntry = { uuid:crypto.randomUUID(), type:input.type, body:input.body, createdAt:now, updatedAt:now,
      isFavorite:input.isFavorite ?? false, tags:input.tags ?? [], openQuestion:input.openQuestion ?? false, homeEligible:input.homeEligible ?? false,
      sourceAttribution:input.sourceAttribution ?? null, readingAnchor:input.readingAnchor ?? null };
    await new PersonalEntryRepository(tx).insert(entry);
    for (const bookUuid of bookUuids) await new EntryBookRepository(tx).insert({uuid:crypto.randomUUID(),entryUuid:entry.uuid,bookUuid,isPrimary:false,createdAt:now});
    return structuredClone(entry);
  }
  /** Explicit form save: content and manual book selection commit or roll back together. */
  async saveWithBooks(uuid: string | null, input: CreatePersonalEntry, bookUuids: readonly string[], primaryBookUuid: string | null, origin?: { bookId: number; bookUuid: string }): Promise<PersonalEntry> {
    requireJourney(Object.keys(input).every(key => ['type','body','isFavorite','tags','openQuestion','homeEligible','sourceAttribution','readingAnchor'].includes(key)));
    requireJourney(new Set(bookUuids).size === bookUuids.length && (primaryBookUuid === null || bookUuids.includes(primaryBookUuid)), 'INVALID_REFERENCE');
    if (uuid !== null) requireJourney(validUuid(uuid));
    return this.write(async tx => {
      if (origin) {
        requireJourney((await new BookRepository(tx).getById(origin.bookId))?.uuid === origin.bookUuid, 'INVALID_REFERENCE');
        if (input.readingAnchor) requireJourney(primaryBookUuid === origin.bookUuid && bookUuids.includes(origin.bookUuid), 'INVALID_REFERENCE');
      }
      const entry = uuid === null ? await this.createIn(tx, input, bookUuids) : await this.updateIn(tx, uuid, input);
      const books = new EntryBookRepository(tx);
      if (uuid !== null) {
        const previous = await books.list(uuid);
        // Reuse the existing repositories under this one transaction.
        for (const link of previous) if (!bookUuids.includes(link.bookUuid)) await books.remove(uuid, link.bookUuid);
        const retained = await books.list(uuid);
        for (const bookUuid of bookUuids) if (!retained.some(link => link.bookUuid === bookUuid)) {
          await books.insert({uuid:crypto.randomUUID(), entryUuid:uuid, bookUuid, isPrimary:false, createdAt:Date.now()});
        }
      }
      await books.makePrimary(entry.uuid, primaryBookUuid);
      return entry;
    });
  }
  /** A derived reflection and its directed inspiration link are one atomic operation. */
  async createInspiredReflection(targetUuid: string, input: CreatePersonalEntry, bookUuids: readonly string[] = [], primaryBookUuid: string | null = null): Promise<PersonalEntry> {
    requireJourney(validUuid(targetUuid) && input.type === 'reflection');
    requireJourney(new Set(bookUuids).size === bookUuids.length && (primaryBookUuid === null || bookUuids.includes(primaryBookUuid)), 'INVALID_REFERENCE');
    return this.write(async tx => {
      requireJourney(await new PersonalEntryRepository(tx).get(targetUuid), 'ENTRY_NOT_FOUND');
      const entry = await this.createIn(tx, input, bookUuids);
      await new EntryBookRepository(tx).makePrimary(entry.uuid, primaryBookUuid);
      await new EntryLinkRepository(tx).insert({ uuid:crypto.randomUUID(), sourceUuid:entry.uuid, targetUuid, relation:'inspired_by', createdAt:Date.now() });
      return entry;
    });
  }
  async get(uuid: string) { requireJourney(validUuid(uuid)); return this.read(tx => new PersonalEntryRepository(tx).get(uuid)); }
  async list(filter: EntryFilter = {}) {
    requireJourney(filter.type === undefined || ['note','quote','reflection','free'].includes(filter.type));
    requireJourney((filter.from === undefined || validDate(filter.from)) && (filter.to === undefined || validDate(filter.to)) && (filter.from === undefined || filter.to === undefined || filter.from <= filter.to));
    return this.read(tx => new PersonalEntryRepository(tx).list(filter));
  }
  async update(uuid: string, patch: UpdatePersonalEntry): Promise<PersonalEntry> {
    requireJourney(validUuid(uuid));
    requireJourney(Object.keys(patch).every(key => ['type','body','isFavorite','tags','openQuestion','homeEligible','sourceAttribution','readingAnchor'].includes(key)));
    return this.write(tx => this.updateIn(tx, uuid, patch));
  }
  private async updateIn(tx: IDatabaseService, uuid: string, patch: UpdatePersonalEntry): Promise<PersonalEntry> {
    const repo = new PersonalEntryRepository(tx), previous = await repo.get(uuid); requireJourney(previous, 'ENTRY_NOT_FOUND');
    const entry = { ...previous, ...patch, updatedAt:Math.max(Date.now(),previous.updatedAt) };
    await repo.update(entry); return structuredClone(entry);
  }
  async delete(uuid: string) { requireJourney(validUuid(uuid)); return this.write(tx => new PersonalEntryRepository(tx).delete(uuid)); }
  listBooks(uuid: string) { return this.read(tx => new EntryBookRepository(tx).list(uuid)); }
  linkBook(entryUuid: string, bookUuid: string, isPrimary = false) {
    return this.write(async tx => {
      const link = {uuid:crypto.randomUUID(),entryUuid,bookUuid,isPrimary,createdAt:Date.now()};
      await new EntryBookRepository(tx).insert(link); return link;
    });
  }
  unlinkBook(entryUuid: string, bookUuid: string) { return this.write(tx => new EntryBookRepository(tx).remove(entryUuid,bookUuid)); }
  makePrimary(entryUuid: string, bookUuid: string) { return this.write(tx => new EntryBookRepository(tx).makePrimary(entryUuid,bookUuid)); }
  listConnections(uuid?: string) { return this.read(tx => new EntryLinkRepository(tx).list(uuid)); }
  connect(sourceUuid: string, targetUuid: string, relation: EntryRelationType) {
    return this.write(async tx => {
      const link = {uuid:crypto.randomUUID(),sourceUuid,targetUuid,relation,createdAt:Date.now()};
      await new EntryLinkRepository(tx).insert(link); return link;
    });
  }
  disconnect(uuid: string) { return this.write(tx => new EntryLinkRepository(tx).remove(uuid)); }
  eligibleQuotes() { return this.list({type:'quote',homeEligible:true}); }
  async countByBook(bookUuid: string) { return (await this.list({bookUuid})).length; }
}
