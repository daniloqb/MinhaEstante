import type {IDatabaseService} from '../../database/types';
import type {BackupPortableAttachment} from '../backupV2/contracts';
import type {ReaderPosition} from '../../../types/digitalMedia';

/** Metadata only. Never an available attachment or a storage reference; retains positions when bytes were opted out. */
export interface OmittedMedia {id:string;bookId:number;attachment:BackupPortableAttachment;position:ReaderPosition|null}
export const OMITTED_MEDIA_SCHEMA=`CREATE TABLE IF NOT EXISTS backup_omitted_media (
 id TEXT PRIMARY KEY NOT NULL,
 book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
 portable_json TEXT NOT NULL
);`;
export async function readOmittedMedia(db:IDatabaseService):Promise<OmittedMedia[]> {
 if(!(await db.query<{name:string}>("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'backup_omitted_media';")).some(r=>r.name==='backup_omitted_media'))return [];
 return (await db.query('SELECT * FROM backup_omitted_media ORDER BY id;')).map((r:any)=>({id:r.id,bookId:r.book_id,...JSON.parse(r.portable_json)}));
}
export async function insertOmittedMedia(db:IDatabaseService,r:OmittedMedia){
 await db.execute(OMITTED_MEDIA_SCHEMA);
 await db.execute('INSERT INTO backup_omitted_media (id,book_id,portable_json) VALUES (?,?,?);',[r.id,r.bookId,JSON.stringify({attachment:r.attachment,position:r.position})]);
}
