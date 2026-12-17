/** Additive v3 migration. Catalog ownership is the existing physical database boundary. */
export const V3_MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS personal_entries (
 uuid TEXT PRIMARY KEY NOT NULL,
 type TEXT NOT NULL CHECK(type IN ('note','quote','reflection','free')),
 body TEXT NOT NULL CHECK(length(trim(body)) > 0),
 created_at INTEGER NOT NULL CHECK(created_at >= 0),
 updated_at INTEGER NOT NULL CHECK(updated_at >= created_at),
 is_favorite INTEGER NOT NULL DEFAULT 0 CHECK(is_favorite IN (0,1)),
 tags_json TEXT NOT NULL DEFAULT '[]',
 open_question INTEGER NOT NULL DEFAULT 0 CHECK(open_question IN (0,1) AND (type = 'reflection' OR open_question = 0)),
 home_eligible INTEGER NOT NULL DEFAULT 0 CHECK(home_eligible IN (0,1) AND (type = 'quote' OR home_eligible = 0)),
 source_attribution_json TEXT CHECK(type = 'quote' OR source_attribution_json IS NULL),
 reading_anchor_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_personal_entries_date ON personal_entries(created_at DESC, uuid);
CREATE INDEX IF NOT EXISTS idx_personal_entries_type_date ON personal_entries(type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_personal_entries_favorite ON personal_entries(is_favorite, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_books_id_uuid ON books(id, uuid);
CREATE TABLE IF NOT EXISTS entry_books (
 uuid TEXT PRIMARY KEY NOT NULL,
 entry_uuid TEXT NOT NULL REFERENCES personal_entries(uuid) ON DELETE CASCADE,
 book_id INTEGER NOT NULL,
 book_uuid TEXT NOT NULL,
 is_primary INTEGER NOT NULL DEFAULT 0 CHECK(is_primary IN (0,1)),
 created_at INTEGER NOT NULL CHECK(created_at >= 0),
 FOREIGN KEY (book_id, book_uuid) REFERENCES books(id, uuid) ON DELETE CASCADE,
 UNIQUE(entry_uuid, book_uuid)
);
CREATE INDEX IF NOT EXISTS idx_entry_books_book ON entry_books(book_uuid, entry_uuid);
CREATE UNIQUE INDEX IF NOT EXISTS idx_entry_books_primary ON entry_books(entry_uuid) WHERE is_primary = 1;
CREATE TABLE IF NOT EXISTS entry_links (
 uuid TEXT PRIMARY KEY NOT NULL,
 source_uuid TEXT NOT NULL REFERENCES personal_entries(uuid) ON DELETE CASCADE,
 target_uuid TEXT NOT NULL REFERENCES personal_entries(uuid) ON DELETE CASCADE,
 relation TEXT NOT NULL CHECK(relation IN ('inspired_by','related')),
 created_at INTEGER NOT NULL CHECK(created_at >= 0),
 CHECK(source_uuid <> target_uuid),
 UNIQUE(source_uuid, target_uuid, relation)
);
CREATE INDEX IF NOT EXISTS idx_entry_links_target ON entry_links(target_uuid, relation);
`;
