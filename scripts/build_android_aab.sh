#!/usr/bin/env bash
# All AAB entry points use the same tested functional Release pipeline.
set -Eeuo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
if (($#)); then
  exec bash "$ROOT/scripts/build_release_artifacts.sh" "$@"
fi
read -r RELEASE_CODE RELEASE_NAME < <(python3 - "$ROOT/android/app/build.gradle" <<'PYTHON'
import pathlib,re,sys
source=pathlib.Path(sys.argv[1]).read_text()
print(re.search(r'versionCode\s+(\d+)',source)[1], re.search(r'versionName\s+"([^"]+)"',source)[1])
PYTHON
)
exec bash "$ROOT/scripts/build_release_artifacts.sh" --version-code "$RELEASE_CODE" --version-name "$RELEASE_NAME"
