import {activeCatalogId,restoredCatalogActive} from './activeCatalog';
/** Existing restored covers may stay on the same book. New physical references use this catalog's namespace. */
export function assertActiveCover(path?: string | null, previous?: string | null) {
  if (!restoredCatalogActive() || !path || path===previous) return;
  if (!new RegExp(`^covers/library-${activeCatalogId()}-cover_[a-zA-Z0-9_.-]+$`).test(path)) throw new Error('OWNERSHIP_MISMATCH');
}
