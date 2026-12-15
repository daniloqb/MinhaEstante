/** Mirrors BackupCapacity.kt. Streaming policy ceilings; provider quota is checked separately. */
export const ANDROID_BACKUP_CAPACITY = Object.freeze({
  maxBytes: 101 * 1024 ** 2,
  maxZipBytes: 104 * 1024 ** 2,
  maxFiles: 1024,
});
export const ANDROID_LIBRARY_PACKAGES = ['com.booknookapp', 'com.booknookapp.dev', 'com.booknookapp.homolog'] as const;
export const isAndroidLibraryPackage = (id: string) => ANDROID_LIBRARY_PACKAGES.some(value => value === id);
