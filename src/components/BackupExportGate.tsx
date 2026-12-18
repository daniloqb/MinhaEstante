import { lazy, Suspense, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { attachmentsDevEnabled } from '../services/storage/digital/attachmentsDevGate';
import type { WoodPalette } from '../theme/woodTheme';
// Keep the compile-time condition at the import site so Vite excludes the Worker before bundling assets.
const DevelopmentExport = (import.meta.env.DEV || __ATTACHMENTS_DEV_BUILD__) ? lazy(() => import('./ActiveLibraryBackupSection')) : null;
export function BackupExportGate({fallback = null, ...props}: {palette: WoodPalette; legacyExport?: () => Promise<void>; fallback?: ReactNode; bookCount?: number; coverCount?: number; disabled?: boolean; onBusyChange?: (busy: boolean) => void; restoreAvailable?: boolean}) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => { let alive = true; if (DevelopmentExport) void attachmentsDevEnabled().then(value => { if (alive) setEnabled(value); }); return () => { alive = false; }; }, []);
  return enabled && DevelopmentExport ? <Suspense fallback={fallback}><DevelopmentExport {...props} /></Suspense> : fallback;
}
