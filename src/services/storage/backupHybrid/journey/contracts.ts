import type { PersonalEntry, EntryBookLink, EntryLink } from '../../../../types/personalEntry';
export const JOURNEY_KINDS = ['entries','entryBooks','entryLinks'] as const;
export type JourneyKind = typeof JOURNEY_KINDS[number];
export interface JourneySummary {
  entries:number; entryBooks:number; entryLinks:number; contentSha256:string;
}
export interface JourneyDescriptor extends JourneySummary {
  archivePath:'jornada/indice.jsonl'; sizeBytes:number; sha256:string; parts:number; totalBytes:number;
}
export interface JourneyPart {
  archivePath:string; kind:JourneyKind; records:number; sizeBytes:number; sha256:string;
}
export type JourneyRecord = {kind:'entries';value:PersonalEntry} | {kind:'entryBooks';value:EntryBookLink} | {kind:'entryLinks';value:EntryLink};
export interface JourneySink {
  write(bytes:Uint8Array):Promise<void>; close():Promise<void>; abort():Promise<void>;
}
/** The caller owns the exclusive directory and its cleanup. Paths are always validated by the codec. */
export interface JourneyFiles {
  create(path:string):Promise<JourneySink>;
  read(path:string):AsyncIterable<Uint8Array>;
}
export const JOURNEY_INDEX = 'jornada/indice.jsonl';
export function journeyPartPath(kind:JourneyKind, ordinal:number) {
  return `jornada/${({entries:'registros',entryBooks:'vinculos',entryLinks:'conexoes'})[kind]}-${String(ordinal).padStart(6,'0')}.jsonl`;
}
export function validPartPath(path:unknown):path is string {
  return typeof path==='string' && /^jornada\/(registros|vinculos|conexoes)-[0-9]{6,}\.jsonl$/.test(path);
}
