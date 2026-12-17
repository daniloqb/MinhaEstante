import type { EntryFilter, PersonalEntry } from '../../types/personalEntry';
import type { DbPersonalEntryRow, IDatabaseService } from './types';
import { JourneyError, requireJourney, validateEntry } from '../journey/validation';

export function entryFromRow(row: DbPersonalEntryRow): PersonalEntry {
  try {
    const value = { uuid: row.uuid, type: row.type, body: row.body, createdAt: row.created_at, updatedAt: row.updated_at,
      isFavorite: row.is_favorite === 1, tags: JSON.parse(row.tags_json), openQuestion: row.open_question === 1,
      homeEligible: row.home_eligible === 1, sourceAttribution: row.source_attribution_json === null ? null : JSON.parse(row.source_attribution_json),
      readingAnchor: row.reading_anchor_json === null ? null : JSON.parse(row.reading_anchor_json) };
    validateEntry(value); return value;
  } catch { throw new JourneyError('INVALID_ENTRY'); }
}
export function entryToRow(entry: PersonalEntry): DbPersonalEntryRow {
  validateEntry(entry);
  return { uuid: entry.uuid, type: entry.type, body: entry.body, created_at: entry.createdAt, updated_at: entry.updatedAt,
    is_favorite: Number(entry.isFavorite), tags_json: JSON.stringify(entry.tags), open_question: Number(entry.openQuestion),
    home_eligible: Number(entry.homeEligible), source_attribution_json: entry.sourceAttribution === null ? null : JSON.stringify(entry.sourceAttribution),
    reading_anchor_json: entry.readingAnchor === null ? null : JSON.stringify(entry.readingAnchor) };
}
export class PersonalEntryRepository {
  constructor(private readonly db: IDatabaseService) {}
  async get(uuid: string): Promise<PersonalEntry | null> {
    const rows = await this.db.query<DbPersonalEntryRow>('SELECT * FROM personal_entries WHERE uuid = ?;', [uuid]);
    return rows[0] ? entryFromRow(rows[0]) : null;
  }
  async list(filter: EntryFilter = {}): Promise<PersonalEntry[]> {
    const where: string[] = [], values: (string | number)[] = [];
    for (const [key, column] of [['type','type'],['isFavorite','is_favorite'],['openQuestion','open_question'],['homeEligible','home_eligible']] as const) {
      if (filter[key] !== undefined) { where.push(`${column} = ?`); values.push(typeof filter[key] === 'boolean' ? Number(filter[key]) : filter[key]); }
    }
    if (filter.from !== undefined) { where.push('created_at >= ?'); values.push(filter.from); }
    if (filter.to !== undefined) { where.push('created_at <= ?'); values.push(filter.to); }
    let entries = (await this.db.query<DbPersonalEntryRow>(`SELECT * FROM personal_entries${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC, uuid;`, values)).map(entryFromRow);
    if (filter.bookUuid !== undefined) {
      const links = await this.db.query<{entry_uuid:string}>('SELECT * FROM entry_books WHERE book_uuid = ?;', [filter.bookUuid]);
      const ids = new Set(links.map(r => r.entry_uuid)); entries = entries.filter(e => ids.has(e.uuid));
    }
    const query = filter.query?.normalize('NFC').toLocaleLowerCase('pt-BR');
    return entries.filter(e => (filter.author === undefined || e.sourceAttribution?.author === filter.author) && (filter.tag === undefined || e.tags.includes(filter.tag)) && (!query || e.body.normalize('NFC').toLocaleLowerCase('pt-BR').includes(query)));
  }
  async insert(entry: PersonalEntry): Promise<void> {
    const row = entryToRow(entry), columns = Object.keys(row);
    await this.db.execute(`INSERT INTO personal_entries (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')});`, Object.values(row));
  }
  async update(entry: PersonalEntry): Promise<void> {
    const previous = await this.get(entry.uuid); requireJourney(previous, 'ENTRY_NOT_FOUND');
    requireJourney(previous.createdAt === entry.createdAt && entry.updatedAt >= previous.updatedAt);
    const { uuid, ...row } = entryToRow(entry);
    await this.db.execute(`UPDATE personal_entries SET ${Object.keys(row).map(c => `${c} = ?`).join(', ')} WHERE uuid = ?;`, [...Object.values(row), uuid]);
  }
  async delete(uuid: string): Promise<boolean> {
    if (!await this.get(uuid)) return false;
    await this.db.execute('DELETE FROM personal_entries WHERE uuid = ?;', [uuid]); return true;
  }
}
