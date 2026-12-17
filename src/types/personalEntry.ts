/** Personal content belongs to the database/catalog owning these rows, never to a global collection. */
export type PersonalEntryType = 'note' | 'quote' | 'reflection' | 'free';
export type EntryRelationType = 'inspired_by' | 'related';
export type ReadingAnchor =
  | { type: 'physical_page' | 'pdf_page' | 'audio_seconds'; value: number; chapter?: string }
  | { type: 'epub_cfi' | 'chapter_text'; value: string; chapter?: string };
export interface SourceAttribution { author?: string; work?: string }
export interface PersonalEntry {
  uuid: string;
  type: PersonalEntryType;
  body: string;
  createdAt: number;
  updatedAt: number;
  isFavorite: boolean;
  tags: string[];
  openQuestion: boolean;
  homeEligible: boolean;
  sourceAttribution: SourceAttribution | null;
  readingAnchor: ReadingAnchor | null;
}
export interface EntryBookLink {
  uuid: string; entryUuid: string; bookUuid: string; isPrimary: boolean; createdAt: number;
}
/** Directed: source inspired_by target. Related is also directed; no reverse edge is implicit. */
export interface EntryLink {
  uuid: string; sourceUuid: string; targetUuid: string; relation: EntryRelationType; createdAt: number;
}
export interface PersonalEntryData {
  entries: PersonalEntry[]; entryBooks: EntryBookLink[]; entryLinks: EntryLink[];
}
export interface EntryFilter {
  type?: PersonalEntryType; bookUuid?: string; tag?: string; from?: number; to?: number;
  isFavorite?: boolean; openQuestion?: boolean; homeEligible?: boolean; query?: string; author?: string;
}
export type CreatePersonalEntry = Pick<PersonalEntry, 'type' | 'body'> &
  Partial<Pick<PersonalEntry, 'isFavorite' | 'tags' | 'openQuestion' | 'homeEligible' | 'sourceAttribution' | 'readingAnchor'>>;
export type UpdatePersonalEntry = Partial<CreatePersonalEntry>;
