import type { RestoreCatalogSnapshot } from './catalog';
import { snapshotDigest } from '../export/prepare';

export async function restoreCatalogDigest(snapshot: RestoreCatalogSnapshot) {
  const { domainRevision: _revision, ...catalog } = snapshot; return snapshotDigest(catalog);
}
