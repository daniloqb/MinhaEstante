import { AndroidSafStorageProvider } from '../storage/digital/android/AndroidSafStorageProvider';
import { AndroidSafPlugin, isAndroidSafAvailable, type AndroidSafBridge, type AndroidManagedStorageBridge } from '../storage/digital/android/bridge';
import { activeCatalogId, emptyCatalogOrigin } from './activeCatalog';
import { storageFailure } from '../storage/digital/errors';

/** Bind once per process. Native authority resolves selection, database, journal and SAF root.
 * The caller can never redirect this provider by passing another catalog or a physical path.
 */
export function scopedCatalogStorageBridge(native: AndroidSafBridge & AndroidManagedStorageBridge, catalogId: string) {
  return new Proxy(native, { get(target, key: keyof typeof native) {
    if (key === 'addListener') return target.addListener.bind(target);
    const method = target[key];
    if (typeof method !== 'function') return method;
    return (request: object = {}) => (method as (request: object) => unknown).call(target, {...request, catalogId});
  } });
}
export class RestoredSafStorageProvider extends AndroidSafStorageProvider {
  constructor(native = AndroidSafPlugin, available = isAndroidSafAvailable, catalogId = activeCatalogId()) {
    super(scopedCatalogStorageBridge(native, catalogId), available);
  }
  override getCapabilities() {
    const caps = super.getCapabilities();
    return {...caps, available: {...caps.available, configure: emptyCatalogOrigin(), selectDirectory: emptyCatalogOrigin(), deleteManagedFiles: false}};
  }
  override async deleteManagedFile() { return storageFailure('UNSUPPORTED_OPERATION'); }
}
