import { Capacitor } from '@capacitor/core';
import { DatabaseService } from '../../../database/databaseService';
import { RestoreCatalogRepository } from './catalog';
import { attachmentsDevEnabled } from '../../digital/attachmentsDevGate';
import { getPlatformDigitalLibrary } from '../../digital/platform';
import { ANDROID_RESTORE_LIMITS, WEB_RESTORE_LIMITS } from './contracts';
import type { BackupV2RestoreCapabilities } from './contracts';
import { BackupV2RestorePlanner } from './BackupV2RestorePlanner';
import { requireRestore } from './validation';
import type { IDigitalStorageProvider } from '../../digital/contracts';

/** Called only by the opt-in DEV entry, after normal host database initialization.
 * No storage initialization/recovery/configuration request or journal write is performed here.
 */
export async function readRestoreCapabilities(provider?: IDigitalStorageProvider): Promise<BackupV2RestoreCapabilities> {
    const native = Capacitor.isNativePlatform(), limits = native ? ANDROID_RESTORE_LIMITS : WEB_RESTORE_LIMITS;
    let p = provider;
    if (!p) { const result = await getPlatformDigitalLibrary(); if (result.status === 'success') p = result.value.provider; }
    let accessible = false, staging = false;
    if (p) {
      const config = await p.getConfiguration(), caps = p.getCapabilities();
      accessible = config.status === 'success' && config.value.state === 'configured' && config.value.permission === 'granted';
      staging = caps.available.importFile && caps.available.sha256;
    }
    let privateAvailableBytes: number | null = null, destinationAvailableBytes: number | null = null, randomAccess = !native && typeof Worker !== 'undefined';
    if (native) {
      const { NativeRestoreInspection, unwrapRestoreNative } = await import('./android/NativeRestoreInspector');
      const observation = unwrapRestoreNative(await NativeRestoreInspection.capabilities());
      randomAccess = observation.enabled; privateAvailableBytes = observation.temporaryAvailableBytes;
      // SAF exposes no guaranteed portable free-space query. Unknown external space remains a blocker.
    } else {
      try {
        const estimate = await navigator.storage.estimate();
        if (estimate.quota !== undefined && estimate.usage !== undefined) privateAvailableBytes = destinationAvailableBytes = Math.max(0,estimate.quota-estimate.usage);
      } catch { /* unknown is explicit, never an invented capacity */ }
    }
    return { platform: native ? 'android' : 'web', randomAccess, incrementalSha256: randomAccess,
      destinationAccessible: accessible, stagingSupported: staging, cacheRequired: native,
      maxEntryBytes: limits.maxEntryBytes, maxTotalBytes: limits.maxTotalBytes, privateAvailableBytes, destinationAvailableBytes };
}
export async function createRestorePlanner() {
  requireRestore(await attachmentsDevEnabled(), 'CAPABILITY_UNAVAILABLE', 'development');
  const catalog = RestoreCatalogRepository.fromInitializedService(DatabaseService.getInstance()), capabilities = () => readRestoreCapabilities();
  if (Capacitor.isNativePlatform()) {
    const { inspectNativeRestoreZip, NativeRestoreInspection, unwrapRestoreNative } = await import('./android/NativeRestoreInspector');
    return { platform: 'android' as const, planner: new BackupV2RestorePlanner({ catalog, capabilities, inspect: inspectNativeRestoreZip }),
      select: () => NativeRestoreInspection.selectSource({ interaction: 'user-initiated' }).then(unwrapRestoreNative) };
  }
  const { inspectWebRestoreZip } = await import('./web/WebRestoreInspector');
  return { platform: 'web' as const, planner: new BackupV2RestorePlanner({ catalog, capabilities, inspect: inspectWebRestoreZip }) };
}
