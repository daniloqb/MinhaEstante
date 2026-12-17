import type { EntryLink } from '../../types/personalEntry';
import type { DbEntryLinkRow, IDatabaseService } from './types';
import { assertNoInspirationCycles, requireJourney, validDate, validUuid } from '../journey/validation';
export function entryLinkFromRow(r: DbEntryLinkRow): EntryLink {
  return { uuid:r.uuid, sourceUuid:r.source_uuid, targetUuid:r.target_uuid, relation:r.relation as EntryLink['relation'], createdAt:r.created_at };
}
export class EntryLinkRepository {
  constructor(private readonly db: IDatabaseService) {}
  async list(entryUuid?: string): Promise<EntryLink[]> {
    const links = (await this.db.query<DbEntryLinkRow>('SELECT * FROM entry_links ORDER BY uuid;')).map(entryLinkFromRow);
    return entryUuid === undefined ? links : links.filter(l => l.sourceUuid === entryUuid || l.targetUuid === entryUuid);
  }
  async insert(link: EntryLink): Promise<void> {
    requireJourney(validUuid(link.uuid) && validUuid(link.sourceUuid) && validUuid(link.targetUuid) && validDate(link.createdAt) && ['inspired_by','related'].includes(link.relation));
    requireJourney(link.sourceUuid !== link.targetUuid, 'INVALID_REFERENCE');
    for (const uuid of [link.sourceUuid,link.targetUuid]) requireJourney((await this.db.query('SELECT * FROM personal_entries WHERE uuid = ?;', [uuid])).length === 1, 'INVALID_REFERENCE');
    const existing = await this.list();
    requireJourney(!existing.some(l => l.sourceUuid === link.sourceUuid && l.targetUuid === link.targetUuid && l.relation === link.relation), 'DUPLICATE_LINK');
    assertNoInspirationCycles([...existing,link]);
    await this.db.execute('INSERT INTO entry_links (uuid, source_uuid, target_uuid, relation, created_at) VALUES (?, ?, ?, ?, ?);',
      [link.uuid,link.sourceUuid,link.targetUuid,link.relation,link.createdAt]);
  }
  async remove(uuid: string): Promise<void> { await this.db.execute('DELETE FROM entry_links WHERE uuid = ?;', [uuid]); }
}
