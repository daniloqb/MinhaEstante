/** Process binding. Only the native DEV resolver can select a different catalog at startup.
 * A live process never retargets its repositories; switching persists then reloads the app.
 */
export const ORIGINAL_LIBRARY = 'original';
let catalogId = ORIGINAL_LIBRARY;
let emptyOrigin = false;
export function emptyCatalogOrigin() {return emptyOrigin;}
export function activeCatalogId() { return catalogId; }
export function bindStartupCatalog(id: string, kind?:string) {
  if (catalogId !== ORIGINAL_LIBRARY && catalogId !== id) throw new Error('CATALOG_ALREADY_BOUND');
  catalogId = id;emptyOrigin = kind==='empty';
}
export function restoredCatalogActive() { return catalogId !== ORIGINAL_LIBRARY; }
