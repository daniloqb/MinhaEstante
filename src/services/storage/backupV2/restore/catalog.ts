import type { IDatabaseService } from '../../../database/types';
import type { DatabaseService } from '../../../database/databaseService';
import { BackupCatalogRepository } from '../export/catalog';
import type { CatalogSnapshot } from '../export/types';

export type RestoreCatalogSnapshot = CatalogSnapshot & { readonly domainRevision?: number };
/** Reuses the short, coherent repository walk. Revision is captured from THAT SAME IndexedDB snapshot. */
export class RestoreCatalogRepository {
  constructor(private readonly db: IDatabaseService, private readonly syntheticUuids?: readonly string[]) {}
  static fromInitializedService(db: DatabaseService, syntheticUuids?: readonly string[]) {
    const unexpected = async (): Promise<never> => { throw new Error('Read snapshot only'); };
    const readPort: IDatabaseService = { initialize: async () => {}, query: unexpected, execute: unexpected, runInTransaction: unexpected,
      close: unexpected, readInSnapshot: fn => db.readInitializedSnapshot(fn) };
    return new RestoreCatalogRepository(readPort,syntheticUuids);
  }
  async read(signal?: AbortSignal): Promise<RestoreCatalogSnapshot> {
    let domainRevision: number | undefined;
    const catalog = await new BackupCatalogRepository(this.db,this.syntheticUuids,revision => { domainRevision = revision; }).read(signal);
    return { ...catalog, ...(domainRevision === undefined ? {} : { domainRevision }) };
  }
}
