import type {IDatabaseService,DbPersonalEntryRow,DbEntryBookRow,DbEntryLinkRow} from '../../../database/types';
import {entryFromRow,entryToRow} from '../../../database/personalEntryRepository';
import {entryBookFromRow} from '../../../database/entryBookRepository';
import {entryLinkFromRow} from '../../../database/entryLinkRepository';
import {JourneyFingerprint,demandJourney,validateJourneyRecord} from './codec';
import type {JourneyRecord,JourneySummary} from './contracts';

/** Keep each SQLite cursor result small even when one text value exceeds Android's CursorWindow. */
async function personalText(db:IDatabaseService,uuid:string,column:'body'|'tags_json'|'source_attribution_json'|'reading_anchor_json'):Promise<string|null> {
  const guard=await db.query<{invalid:number|null}>(`SELECT instr(${column}, char(0)) AS invalid FROM personal_entries WHERE uuid = ?;`,[uuid]);
  demandJourney(guard.length===1&&(guard[0].invalid===0||guard[0].invalid===null),'INVALID_REFERENCE');
  const chunks:string[]=[];let offset=1;
  while(true){
    const rows=await db.query<{value:string|null}>(`SELECT substr(${column}, ?, ?) AS value FROM personal_entries WHERE uuid = ?;`,[offset,32768,uuid]);
    demandJourney(rows.length===1,'INVALID_REFERENCE');const value=rows[0].value;
    if(value===null)return null;demandJourney(typeof value==='string','INVALID_REFERENCE');if(!value)return chunks.join('');
    chunks.push(value);let points=0;for(const _point of value)points++;demandJourney(points>0);if(points<32768)return chunks.join('');offset+=points;
  }
}
/** Keyset cursor: one record at a time, including a reflection larger than the partition target. */
export async function* journeyRows(db:IDatabaseService):AsyncGenerator<JourneyRecord> {
  if(!(await db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'personal_entries';")).length)return;
  for(const [table,kind,map] of [['personal_entries','entries',entryFromRow],['entry_books','entryBooks',entryBookFromRow],['entry_links','entryLinks',entryLinkFromRow]] as const){
    let after='';
    const columns=kind==='entries'?'uuid, type, created_at, updated_at, is_favorite, open_question, home_eligible':'*';
    while(true){const rows=await db.query<DbPersonalEntryRow&DbEntryBookRow&DbEntryLinkRow>(`SELECT ${columns} FROM ${table} WHERE uuid > ? ORDER BY uuid LIMIT 1;`,[after]);if(!rows.length)break;
      demandJourney(rows.length===1&&rows[0].uuid>after,'INVALID_REFERENCE');after=rows[0].uuid;
      if(kind==='entries'){
        for(const column of ['body','tags_json','source_attribution_json','reading_anchor_json'] as const){
          const value=await personalText(db,after,column);if(column==='body'||column==='tags_json')demandJourney(value!==null,'INVALID_REFERENCE');rows[0][column]=value!;
        }
      }
      yield {kind,value:map(rows[0])} as JourneyRecord;
    }
  }
}
export async function journeyCounts(db:IDatabaseService) {
  if(!(await db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'personal_entries';")).length)return {entries:0,entryBooks:0,entryLinks:0};
  const counts={entries:0,entryBooks:0,entryLinks:0};
  for(const [table,kind] of [['personal_entries','entries'],['entry_books','entryBooks'],['entry_links','entryLinks']] as const){
    const rows=await db.query<{count:number}>(`SELECT COUNT(*) as count FROM ${table};`);demandJourney(rows.length===1&&Number.isSafeInteger(rows[0].count)&&rows[0].count>=0,'INVALID_REFERENCE');counts[kind]=rows[0].count;
  }
  return counts;
}
export async function journeySummary(db:IDatabaseService):Promise<JourneySummary> {
  const fingerprint=new JourneyFingerprint();for await(const row of journeyRows(db))fingerprint.add(row);return fingerprint.finish();
}
/** Called in the existing restore transaction. SQLite/row interpreter own uniqueness and reference constraints. */
export async function insertJourneyRow(db:IDatabaseService,row:JourneyRecord) {
  validateJourneyRecord(row);const r=row.value;
  if(row.kind==='entries'){
    const value=entryToRow(row.value),cols=Object.keys(value);
    await db.execute(`INSERT INTO personal_entries (${cols.join(', ')}) VALUES (${cols.map(()=>'?').join(', ')});`,Object.values(value));
  }else if(row.kind==='entryBooks'){
    const link=row.value,books=await db.query<{id:number}>('SELECT * FROM books WHERE uuid = ?;',[link.bookUuid]);demandJourney(books.length===1,'INVALID_REFERENCE');
    await db.execute('INSERT INTO entry_books (uuid, entry_uuid, book_id, book_uuid, is_primary, created_at) VALUES (?, ?, ?, ?, ?, ?);',[link.uuid,link.entryUuid,books[0].id,link.bookUuid,Number(link.isPrimary),link.createdAt]);
  }else{
    const link=row.value;
    if(link.relation==='inspired_by'){
      const cycles=await db.query(`WITH RECURSIVE ancestors(uuid) AS (SELECT ? UNION SELECT target_uuid FROM entry_links JOIN ancestors ON source_uuid = ancestors.uuid WHERE relation = 'inspired_by') SELECT uuid FROM ancestors WHERE uuid = ? LIMIT 1;`,[link.targetUuid,link.sourceUuid]);
      demandJourney(cycles.length===0,'INVALID_REFERENCE');
    }
    await db.execute('INSERT INTO entry_links (uuid, source_uuid, target_uuid, relation, created_at) VALUES (?, ?, ?, ?, ?);',[r.uuid,link.sourceUuid,link.targetUuid,link.relation,r.createdAt]);
  }
}
