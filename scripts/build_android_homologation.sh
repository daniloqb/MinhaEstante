#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Default is homologation compilation only. --primary prepares the same services for
# the main release package; --apk always requires explicit authorization.
LIBRARY_PRIMARY=false
if [[ "${1:-}" == '--primary' ]]; then LIBRARY_PRIMARY=true; shift; fi
LIBRARY_PREPARE_ONLY=false
LIBRARY_PREPARED_DIR=''
if [[ "${1:-}" == '--prepare-only' ]]; then
  LIBRARY_PREPARE_ONLY=true; shift
  LIBRARY_PREPARED_DIR="${1:?Informe um diretório vazio de assets}"; shift
  [[ -d "$LIBRARY_PREPARED_DIR" && -z "$(ls -A "$LIBRARY_PREPARED_DIR")" ]] || { echo 'Diretório de assets deve existir e estar vazio.' >&2; exit 1; }
fi
HOMOLOGATION_APK=false
if [[ "${1:-}" == '--apk' ]]; then HOMOLOGATION_APK=true; shift; fi
LIBRARY_APP_ID=com.booknookapp.homolog
LIBRARY_VITE_CONFIG=vite.app-homologation.config.ts
LIBRARY_VARIANT=Homologation
LIBRARY_ASSETS_PROPERTY=backupHomologationAssets
if [[ "$LIBRARY_PRIMARY" == true ]]; then
  LIBRARY_APP_ID=com.booknookapp
  LIBRARY_VITE_CONFIG=vite.app-android.config.ts
  LIBRARY_VARIANT=Release
  LIBRARY_ASSETS_PROPERTY=backupPrimaryAssets
fi
HOMOLOGATION_ASSETS="${LIBRARY_PREPARED_DIR:-$(mktemp -d /tmp/minhaestante-homologation.XXXXXX)}"
node_modules/.bin/tsc --noEmit
node_modules/.bin/vite build --config "$LIBRARY_VITE_CONFIG" --outDir "$HOMOLOGATION_ASSETS/public" --emptyOutDir
node_modules/.bin/vite build --config vite.epub-reader.config.ts --outDir "$HOMOLOGATION_ASSETS/epub-reader" --emptyOutDir
cp android/app/src/main/assets/capacitor.plugins.json "$HOMOLOGATION_ASSETS/capacitor.plugins.json"
node --import tsx -e 'import {OMITTED_MEDIA_SCHEMA} from "./src/services/storage/backupHybrid/omitted.ts"; import {READING_TRACKING_SCHEMA} from "./src/services/reader/ReadingTracking.ts"; import {V3_MIGRATION_SQL,INITIAL_SCHEMA_SQL,V2_MIGRATION_SQL} from "./src/services/database/databaseService.ts"; import {ISOLATED_RESTORE_MARKER_SCHEMA} from "./src/services/storage/backupV2/restore/execution/domain.ts"; import {writeFileSync} from "node:fs"; writeFileSync(process.argv[1],INITIAL_SCHEMA_SQL+V2_MIGRATION_SQL+READING_TRACKING_SCHEMA+OMITTED_MEDIA_SCHEMA+ISOLATED_RESTORE_MARKER_SCHEMA); writeFileSync(new URL("journey-v3.sql", "file://"+process.argv[1]),V3_MIGRATION_SQL);' "$HOMOLOGATION_ASSETS/backup-runtime-schema.sql"
python3 - "$HOMOLOGATION_ASSETS" "$LIBRARY_APP_ID" <<'PY'
import json,pathlib,sys
root=pathlib.Path(sys.argv[1])
config={'appId':sys.argv[2],'appName':'MinhaEstante Homologação','webDir':'public',
        'android':{'loggingBehavior':'none','webContentsDebuggingEnabled':False}}
(root/'capacitor.config.json').write_text(json.dumps(config))
(root/'backup-runtime-build.json').write_text(json.dumps({'applicationId':config['appId'],'isolated':True}))
PY
if [[ "$LIBRARY_PRIMARY" == true ]]; then
  node --import tsx --input-type=module - "$HOMOLOGATION_ASSETS" <<'JS'
import config from './capacitor.config.ts';
import {writeFileSync} from 'node:fs';
const root=process.argv[2];
const value={...config,android:{...config.android,loggingBehavior:'none',webContentsDebuggingEnabled:false}};
delete value.android.buildOptions;
writeFileSync(`${root}/capacitor.config.json`,JSON.stringify(value));
JS
fi
if [[ "$LIBRARY_PREPARE_ONLY" == true ]]; then
  echo "Assets independentes: $HOMOLOGATION_ASSETS"
  exit 0
fi
if [[ "$HOMOLOGATION_APK" == true ]]; then
  "${GRADLE_BIN:-android/gradlew}" -p android ":app:assemble$LIBRARY_VARIANT" --offline --no-daemon \
    "-P$LIBRARY_ASSETS_PROPERTY=$HOMOLOGATION_ASSETS" "$@"
else
  "${GRADLE_BIN:-android/gradlew}" -p android ":app:compile${LIBRARY_VARIANT}Kotlin" ":app:compile${LIBRARY_VARIANT}JavaWithJavac" --offline --no-daemon \
    "-P$LIBRARY_ASSETS_PROPERTY=$HOMOLOGATION_ASSETS" "$@"
fi
echo "Assets independentes: $HOMOLOGATION_ASSETS"
echo "Pacote: $LIBRARY_APP_ID. Sem cap sync ou instalação. Versão/assinaturas existentes preservadas."
