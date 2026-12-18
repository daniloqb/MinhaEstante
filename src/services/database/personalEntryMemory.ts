import type { DbBookRow, DbEntryBookRow, DbEntryLinkRow, DbPersonalEntryRow } from './types';
import { entryFromRow } from './personalEntryRepository';
import { entryBookFromRow } from './entryBookRepository';
import { entryLinkFromRow } from './entryLinkRepository';
import { requireJourney, validatePersonalEntryData } from '../journey/validation';

type Rows = { personal_entries: DbPersonalEntryRow; entry_books: DbEntryBookRow; entry_links: DbEntryLinkRow };
type Table = keyof Rows;
export type JourneyRowSnapshot = { [K in Table]: [string, Rows[K]][] };
const tables: Table[] = ['personal_entries','entry_books','entry_links'];
/** Extends the existing Web SQL interpreter; persistence still uses its single IndexedDB domain CAS. */
export class PersonalEntryMemoryTables {
  private rows: Record<Table, Map<string, any>> = {personal_entries:new Map(),entry_books:new Map(),entry_links:new Map()};
  constructor(private readonly books: () => DbBookRow[]) {}
  snapshot(): JourneyRowSnapshot | undefined {
    if (tables.every(t => this.rows[t].size === 0)) return undefined;
    return structuredClone(Object.fromEntries(tables.map(t => [t,[...this.rows[t]]]))) as JourneyRowSnapshot;
  }
  restore(value?: JourneyRowSnapshot) {
    if (value !== undefined) requireJourney(value && Object.keys(value).length === 3 && tables.every(t => Array.isArray(value[t]) && value[t].every(r => Array.isArray(r) && r.length === 2 && r[1] && r[0] === r[1].uuid) && new Set(value[t].map(r => r[0])).size === value[t].length));
    const previous = this.rows;
    this.rows = Object.fromEntries(tables.map(t => [t,new Map(value?.[t] as [string, any][] ?? [])])) as typeof this.rows;
    try { this.validate(); } catch (error) { this.rows = previous; throw error; }
  }
  private validate() {
    const entries = [...this.rows.personal_entries.values()];
    requireJourney(entries.every(r => [r.is_favorite,r.open_question,r.home_eligible].every(v => v === 0 || v === 1)));
    requireJourney([...this.rows.entry_books.values()].every(r => [0,1].includes(r.is_primary) && this.books().some(b => b.id === r.book_id && b.uuid === r.book_uuid)), 'INVALID_REFERENCE');
    validatePersonalEntryData({entries:entries.map(entryFromRow),entryBooks:[...this.rows.entry_books.values()].map(entryBookFromRow),entryLinks:[...this.rows.entry_links.values()].map(entryLinkFromRow)}, this.books().flatMap(b => b.uuid ? [b.uuid] : []));
  }
  private table(sql: string): Table | undefined {
    const match = sql.match(/^(?:INSERT INTO|UPDATE|DELETE FROM|SELECT [\s\S]+? FROM)\s+(personal_entries|entry_books|entry_links)\b/i);
    return match?.[1]?.toLowerCase() as Table | undefined;
  }
  private predicate(sql: string, params: any[]) {
    const where = sql.match(/\bWHERE ([\s\S]+?)(?: ORDER BY| LIMIT|;|$)/i)?.[1];
    if (!where) { requireJourney(params.length === 0); return (_row: any) => true; }
    // Same indexed book predicate as native SQLite, within the existing Web CAS snapshot.
    const bookClause = 'uuid IN (SELECT entry_uuid FROM entry_books WHERE book_uuid = ?)';
    const parts = where.split(/\s+AND\s+/i);
    const bookIndex = parts.findIndex(c => c.trim() === bookClause);
    let bookIds: Set<string> | undefined;
    if (bookIndex !== -1) {
      bookIds = new Set([...this.rows.entry_books.values()].filter(row => row.book_uuid === params[bookIndex]).map(row => row.entry_uuid));
      parts.splice(bookIndex, 1); params = params.filter((_,i) => i !== bookIndex);
    }
    const clauses = parts.map(c => c.trim().match(/^(\w+)\s*(=|>=|<=|>)\s*\?$/));
    requireJourney(clauses.every(Boolean) && clauses.length === params.length);
    return (row: any) => (!bookIds || bookIds.has(row.uuid)) && clauses.every((c,i) => c![2] === '=' ? row[c![1]] === params[i] : c![2] === '>=' ? row[c![1]] >= params[i] : c![2] === '>' ? row[c![1]] > params[i] : row[c![1]] <= params[i]);
  }
  query(sql: string, params: any[]): any[] | undefined {
    if (!/^SELECT /i.test(sql)) return;
    const table = this.table(sql); if (!table) return;
    const invalidText=sql.match(/^SELECT instr\((body|tags_json|source_attribution_json|reading_anchor_json), char\(0\)\) AS invalid FROM personal_entries WHERE uuid = \?;?$/i);
    if(invalidText){requireJourney(params.length===1);const row=this.rows.personal_entries.get(params[0]);if(!row)return [];const text=row[invalidText[1]];return [{invalid:text===null?null:typeof text==='string'?text.indexOf('\0')+1:-1}];}
    const substring=sql.match(/^SELECT substr\((body|tags_json|source_attribution_json|reading_anchor_json), \?, \?\) AS value FROM personal_entries WHERE uuid = \?;?$/i);
    if(substring){
      requireJourney(params.length===3&&Number.isSafeInteger(params[0])&&params[0]>=1&&Number.isSafeInteger(params[1])&&params[1]>0);
      const row=this.rows.personal_entries.get(params[2]);if(!row)return [];
      const text=row[substring[1]];if(text===null)return [{value:null}];requireJourney(typeof text==='string');
      let i=0,value='';for(const point of text){if(i>=params[0]-1+params[1])break;if(i++>=params[0]-1)value+=point;}return [{value}];
    }
    let rows = [...this.rows[table].values()].filter(this.predicate(sql,params));
    if (/COUNT\(\*\)/i.test(sql)) return [{count:rows.length}];
    if (/ORDER BY created_at DESC/i.test(sql)) rows.sort((a,b) => b.created_at-a.created_at || (a.uuid<b.uuid?-1:a.uuid>b.uuid?1:0));
    else rows.sort((a,b) => (a.uuid<b.uuid?-1:a.uuid>b.uuid?1:0));
    if (/LIMIT 1\b/i.test(sql)) rows = rows.slice(0,1);
    const projection=sql.match(/^SELECT ([a-z_, ]+) FROM/i)?.[1];
    if(projection){const names=projection.split(',').map(c=>c.trim());rows=rows.map(row=>Object.fromEntries(names.map(c=>[c,row[c]])));}
    return structuredClone(rows);
  }
  execute(sql: string, params: any[]): {changes:number} | undefined {
    const table = this.table(sql); if (!table || /^SELECT /i.test(sql)) return;
    const previous = this.snapshot(); let changes = 0;
    try {
      if (/^INSERT INTO/i.test(sql)) {
        const columns = sql.match(/\(([^)]+)\)\s*VALUES/i)?.[1].split(',').map(c => c.trim());
        requireJourney(columns && columns.length === params.length);
        const row = Object.fromEntries(columns.map((c,i) => [c,params[i]])); requireJourney(!this.rows[table].has(row.uuid), 'DUPLICATE_LINK');
        this.rows[table].set(row.uuid,row); changes = 1;
      } else if (/^UPDATE/i.test(sql)) {
        const columns = sql.match(/SET ([\s\S]+?) WHERE/i)?.[1].split(',').map(c => c.trim().split('=')[0].trim());
        requireJourney(columns);
        const matches = this.predicate(sql,params.slice(columns.length));
        for (const [uuid,row] of this.rows[table]) if (matches(row)) {
          this.rows[table].set(uuid,{...row,...Object.fromEntries(columns.map((c,i) => [c,params[i]]))}); changes++;
        }
      } else {
        requireJourney(/^DELETE FROM/i.test(sql)); const matches = this.predicate(sql,params);
        for (const [uuid,row] of this.rows[table]) if (matches(row)) {
          this.rows[table].delete(uuid); changes++;
          if (table === 'personal_entries') this.cascadeEntry(uuid);
        }
      }
      this.validate(); return {changes};
    } catch (error) { this.restore(previous); throw error; }
  }
  private cascadeEntry(uuid: string) {
    for (const [id,row] of this.rows.entry_books) if (row.entry_uuid === uuid) this.rows.entry_books.delete(id);
    for (const [id,row] of this.rows.entry_links) if (row.source_uuid === uuid || row.target_uuid === uuid) this.rows.entry_links.delete(id);
  }
  assertBookIdentity(id: number, uuid: string | null | undefined) {
    requireJourney(![...this.rows.entry_books.values()].some(row => row.book_id === id && row.book_uuid !== uuid), 'INVALID_REFERENCE');
  }
  deleteBook(id: number) { for (const [uuid,row] of this.rows.entry_books) if (row.book_id === id) this.rows.entry_books.delete(uuid); }
  clear() { for (const table of tables) this.rows[table].clear(); }
}
