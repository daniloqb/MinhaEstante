#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
DEV_COMPILE_ONLY=false
if [[ "${1:-}" == '--compile-only' ]]; then DEV_COMPILE_ONLY=true; shift; fi

# Dedicated temporary assets, no cap sync, no personal public/ assets, no install.
# The full app DEV entry is opt-in; existing SAF diagnostics remain the default.
DIGITAL_DEBUG_CONFIG=${DIGITAL_DEBUG_CONFIG:-vite.saf-diagnostics.config.ts}
case "$DIGITAL_DEBUG_CONFIG" in
  vite.app-dev.config.ts|vite.saf-diagnostics.config.ts|vite.attachments-dev.config.ts|vite.backup-export-dev.config.ts|vite.backup-restore-dev.config.ts) ;;
  *) echo "Unsupported diagnostic build configuration" >&2; exit 1 ;;
esac
SAF_ASSETS_DIR=$(mktemp -d /tmp/minhaestante-saf-debug.XXXXXX)
node_modules/.bin/tsc --noEmit
node_modules/.bin/vite build --config "$DIGITAL_DEBUG_CONFIG" --outDir "$SAF_ASSETS_DIR/public" --emptyOutDir
cp android/app/src/main/assets/capacitor.plugins.json "$SAF_ASSETS_DIR/capacitor.plugins.json"
if [[ "$DIGITAL_DEBUG_CONFIG" == 'vite.app-dev.config.ts' ]]; then
  node_modules/.bin/vite build --config vite.epub-reader.config.ts --outDir "$SAF_ASSETS_DIR/epub-reader" --emptyOutDir
  node --import tsx -e 'import {OMITTED_MEDIA_SCHEMA} from "./src/services/storage/backupHybrid/omitted.ts"; import {READING_TRACKING_SCHEMA} from "./src/services/reader/ReadingTracking.ts"; import {V3_MIGRATION_SQL,INITIAL_SCHEMA_SQL,V2_MIGRATION_SQL} from "./src/services/database/databaseService.ts"; import {ISOLATED_RESTORE_MARKER_SCHEMA} from "./src/services/storage/backupV2/restore/execution/domain.ts"; import {writeFileSync} from "node:fs"; writeFileSync(process.argv[1],INITIAL_SCHEMA_SQL+V2_MIGRATION_SQL+READING_TRACKING_SCHEMA+OMITTED_MEDIA_SCHEMA+ISOLATED_RESTORE_MARKER_SCHEMA); writeFileSync(new URL("journey-v3.sql", "file://"+process.argv[1]),V3_MIGRATION_SQL);' "$SAF_ASSETS_DIR/restore-synthetic-schema.sql"
fi
# Shared native services validate their own packaged identity in every DEV composition.
echo '{"applicationId":"com.booknookapp.dev","isolatedDev":true}' > "$SAF_ASSETS_DIR/restore-synthetic-build.json"
python3 - "$SAF_ASSETS_DIR" <<'PY'
import json, pathlib, sys
config = json.loads(pathlib.Path('android/app/src/main/assets/capacitor.config.json').read_text())
config.update(appId='com.booknookapp.dev', appName='MinhaEstante DEV')
config.pop('server', None)  # No external dev server overrides; serve only packaged assets.
config['android'] = {'loggingBehavior': 'none', 'webContentsDebuggingEnabled': True}
pathlib.Path(sys.argv[1], 'capacitor.config.json').write_text(json.dumps(config))
PY

# GRADLE_BIN may name an existing local Gradle executable. No wrapper download required.
if [[ "$DEV_COMPILE_ONLY" == true ]]; then
  "${GRADLE_BIN:-android/gradlew}" -p android :app:compileDebugKotlin :app:compileDebugJavaWithJavac --offline --no-daemon \
    "-PdigitalDiagnosticAssets=$SAF_ASSETS_DIR" "$@"
  echo 'Kotlin/Java DEV compilados, sem assemble/install.'
else
  "${GRADLE_BIN:-android/gradlew}" -p android :app:assembleDebug --offline --no-daemon \
    "-PdigitalDiagnosticAssets=$SAF_ASSETS_DIR" "$@"
  echo 'APK debug isolado: android/app/build/outputs/apk/debug/app-debug.apk'
  echo 'Verifique applicationId e assinatura do APK antes de instalar. Este script não instala.'
fi
