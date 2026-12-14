#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Default is compilation only. --apk is for a separately, explicitly authorized generation.
HOMOLOGATION_APK=false
if [[ "${1:-}" == '--apk' ]]; then HOMOLOGATION_APK=true; shift; fi
HOMOLOGATION_ASSETS=$(mktemp -d /tmp/minhaestante-homologation.XXXXXX)
node_modules/.bin/tsc --noEmit
node_modules/.bin/vite build --config vite.app-homologation.config.ts --outDir "$HOMOLOGATION_ASSETS/public" --emptyOutDir
node_modules/.bin/vite build --config vite.epub-reader.config.ts --outDir "$HOMOLOGATION_ASSETS/epub-reader" --emptyOutDir
cp android/app/src/main/assets/capacitor.plugins.json "$HOMOLOGATION_ASSETS/capacitor.plugins.json"
node --import tsx -e 'import {OMITTED_MEDIA_SCHEMA} from "./src/services/storage/backupHybrid/omitted.ts"; import {READING_TRACKING_SCHEMA} from "./src/services/reader/ReadingTracking.ts"; import {INITIAL_SCHEMA_SQL,V2_MIGRATION_SQL} from "./src/services/database/databaseService.ts"; import {ISOLATED_RESTORE_MARKER_SCHEMA} from "./src/services/storage/backupV2/restore/execution/domain.ts"; import {writeFileSync} from "node:fs"; writeFileSync(process.argv[1],INITIAL_SCHEMA_SQL+V2_MIGRATION_SQL+READING_TRACKING_SCHEMA+OMITTED_MEDIA_SCHEMA+ISOLATED_RESTORE_MARKER_SCHEMA);' "$HOMOLOGATION_ASSETS/backup-runtime-schema.sql"
python3 - "$HOMOLOGATION_ASSETS" <<'PY'
import json,pathlib,sys
root=pathlib.Path(sys.argv[1])
config={'appId':'com.booknookapp.homolog','appName':'MinhaEstante Homologação','webDir':'public',
        'android':{'loggingBehavior':'none','webContentsDebuggingEnabled':False}}
(root/'capacitor.config.json').write_text(json.dumps(config))
(root/'backup-runtime-build.json').write_text(json.dumps({'applicationId':config['appId'],'isolated':True}))
PY
if [[ "$HOMOLOGATION_APK" == true ]]; then
  "${GRADLE_BIN:-android/gradlew}" -p android :app:assembleHomologation --offline --no-daemon \
    "-PbackupHomologationAssets=$HOMOLOGATION_ASSETS" "$@"
else
  "${GRADLE_BIN:-android/gradlew}" -p android :app:compileHomologationKotlin :app:compileHomologationJavaWithJavac --offline --no-daemon \
    "-PbackupHomologationAssets=$HOMOLOGATION_ASSETS" "$@"
fi
echo "Assets independentes: $HOMOLOGATION_ASSETS"
echo 'Somente com.booknookapp.homolog. Sem cap sync ou instalação. Versão/assinaturas existentes preservadas.'
