#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
RESTORE_COMPILE_ONLY=false
if [[ "${1:-}" == '--compile-only' ]]; then RESTORE_COMPILE_ONLY=true; shift; fi
# Explicitly separate package; this script neither syncs Capacitor nor installs an APK.
RESTORE_ASSETS_DIR=$(mktemp -d /tmp/minhaestante-restore-android-assets.XXXXXX)
node_modules/.bin/tsc --noEmit
node_modules/.bin/vite build --config vite.backup-restore-android-dev.config.ts --outDir "$RESTORE_ASSETS_DIR/public" --emptyOutDir
cp android/app/src/main/assets/capacitor.plugins.json "$RESTORE_ASSETS_DIR/capacitor.plugins.json"
node --import tsx -e 'import {OMITTED_MEDIA_SCHEMA} from "./src/services/storage/backupHybrid/omitted.ts"; import {READING_TRACKING_SCHEMA} from "./src/services/reader/ReadingTracking.ts"; import {V3_MIGRATION_SQL,INITIAL_SCHEMA_SQL,V2_MIGRATION_SQL} from "./src/services/database/databaseService.ts"; import {ISOLATED_RESTORE_MARKER_SCHEMA} from "./src/services/storage/backupV2/restore/execution/domain.ts"; import {writeFileSync} from "node:fs"; writeFileSync(process.argv[1],INITIAL_SCHEMA_SQL+V2_MIGRATION_SQL+READING_TRACKING_SCHEMA+OMITTED_MEDIA_SCHEMA+ISOLATED_RESTORE_MARKER_SCHEMA); writeFileSync(new URL("journey-v3.sql", "file://"+process.argv[1]),V3_MIGRATION_SQL);' "$RESTORE_ASSETS_DIR/restore-synthetic-schema.sql"
python3 - "$RESTORE_ASSETS_DIR" <<'PY'
import json,pathlib,sys
root=pathlib.Path(sys.argv[1])
config={'appId':'com.booknookapp.restoretest','appName':'MinhaEstante Restore TEST','webDir':'public',
        'android':{'loggingBehavior':'none','webContentsDebuggingEnabled':True}}
(root/'capacitor.config.json').write_text(json.dumps(config))
(root/'restore-synthetic-build.json').write_text(json.dumps({'applicationId':config['appId'],'synthetic':True}))
PY
if [[ "$RESTORE_COMPILE_ONLY" == true ]]; then
  "${GRADLE_BIN:-android/gradlew}" -p android :app:compileRestoreDebugKotlin :app:compileRestoreDebugJavaWithJavac --offline --no-daemon \
    "-PrestoreSyntheticAssets=$RESTORE_ASSETS_DIR" "$@"
  echo 'Kotlin/Java restoretest compilados, sem assemble/install.'
else
  "${GRADLE_BIN:-android/gradlew}" -p android :app:assembleRestoreDebug --offline --no-daemon \
    "-PrestoreSyntheticAssets=$RESTORE_ASSETS_DIR" "$@"
  echo 'APK: android/app/build/outputs/apk/restoreDebug/app-restoreDebug.apk (somente com.booknookapp.restoretest)'
  echo 'Auditar applicationId, certificado e assets antes de instalar. O script não instala.'
fi
