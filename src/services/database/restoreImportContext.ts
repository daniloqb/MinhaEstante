import type { IDatabaseService } from './types';

/** Lifetime-bound permission for metadata-only restore imports. Owns the short transaction. */
export class RestoreImportContext {
  private static readonly activeScopes = new WeakSet<RestoreImportContext>();
  private constructor(readonly db: IDatabaseService) { RestoreImportContext.activeScopes.add(this); }
  static assert(scope: RestoreImportContext, db: IDatabaseService) {
    if (!import.meta.env.DEV && !__ATTACHMENTS_DEV_BUILD__) throw new Error('DEV restore only');
    if (!this.activeScopes.has(scope) || scope.db !== db) throw new Error('Restore import requires its active transaction');
  }
  assert(db: IDatabaseService) {
    RestoreImportContext.assert(this, db);
  }
  static async run<T>(db: IDatabaseService, work: (scope: RestoreImportContext) => Promise<T>) {
    if (!import.meta.env.DEV && !__ATTACHMENTS_DEV_BUILD__) throw new Error('DEV restore only');
    const run = db.runIsolatedInTransaction ?? db.runInTransaction;
    return run.call(db, async tx => {
      if (!tx) throw new Error('Isolated transaction context required');
      const scope = new RestoreImportContext(tx);
      try { return await work(scope); } finally { this.activeScopes.delete(scope); }
    }) as Promise<T>;
  }
  /** Used by adapters that already own a private CAS transaction. Never accepts the global service. */
  static async inPrivateSnapshot<T>(tx: IDatabaseService, work: (scope: RestoreImportContext) => Promise<T>) {
    if (!import.meta.env.DEV && !__ATTACHMENTS_DEV_BUILD__) throw new Error('DEV restore only');
    const { WebInMemoryDatabaseAdapter } = await import('./databaseService');
    if (!(tx instanceof WebInMemoryDatabaseAdapter)) throw new Error('Private CAS snapshot required');
    const scope = new RestoreImportContext(tx);
    try { return await work(scope); } finally { this.activeScopes.delete(scope); }
  }
}
