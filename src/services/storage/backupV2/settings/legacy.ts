import {BackupService} from '../../backupService';

export interface LegacyExportReport {fileName: string; booksCount: number; coversCount: number; sizeBytes: number; createdAt: string; deliveryRequested: boolean}
/** Original v1 serializer and delivery. A delivery request is never disk readback evidence. */
export async function exportLegacySettingsBackup(onProgress?: (current: number, total: number) => void): Promise<LegacyExportReport> {
  const backup = await BackupService.exportZipBackup((_step,current,total) => onProgress?.(current,total));
  const deliveryRequested = await BackupService.deliverBackupFile(backup);
  return {fileName:backup.fileName,booksCount:backup.booksCount,coversCount:backup.coversCount,sizeBytes:backup.blob?.size ?? 0,createdAt:new Date().toISOString(),deliveryRequested};
}

