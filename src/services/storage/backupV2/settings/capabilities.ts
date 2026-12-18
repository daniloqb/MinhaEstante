import type {PreparedExport} from '../export/types';
import {restoreContent} from '../restore/contracts';
import type {BackupV2RestoreInspection} from '../restore/contracts';
import {ANDROID_BACKUP_CAPACITY} from '../android/capacity';

export interface RestoreCapacity {maxBytes: number; maxFiles: number; maxZipBytes?: number}
export const boundedAndroidRestoreCapacity: Readonly<RestoreCapacity> = ANDROID_BACKUP_CAPACITY;
/** An early presentation guard only; inspector/planner/executor still enforce every native limit. */
export function exceedsRestoreCapacity(inspection: BackupV2RestoreInspection, capacity: RestoreCapacity) {
  const content = restoreContent(inspection);
  const zipLimit = capacity.maxZipBytes ?? capacity.maxBytes;
  return (inspection.source?.sizeBytes ?? 0) > zipLimit || !!content && (
    content.fileCount > capacity.maxFiles ||
    content.files.reduce((sum, row) => sum + row.sizeBytes, 0) > capacity.maxBytes);
}

/** Known composition ceilings are checked before asking the user for a destination. */
export function exceedsExportCapacity(plan: PreparedExport, capacity: {maxBytes: number; maxFiles?: number}) {
  return plan.totalBytes > capacity.maxBytes || capacity.maxFiles !== undefined && plan.payloads.length+1 > capacity.maxFiles;
}
