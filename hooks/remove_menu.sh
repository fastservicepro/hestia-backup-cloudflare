#!/usr/bin/env bash
set -euo pipefail
MARKER="hestia-backup-center-btn"
for path in \
	/usr/local/hestia/web/templates/pages/list_server.php \
	/usr/local/hestia/web/templates/pages/edit_server.php \
	/usr/local/hestia/web/templates/pages/list_backup.php
do
	[[ -f "$path" ]] || continue
	python3 - "$path" "$MARKER" <<'PY'
import re, sys
path, marker = sys.argv[1], sys.argv[2]
with open(path, encoding="utf-8", errors="replace") as f:
    text = f.read()
text = re.sub(
    rf"\s*<!-- {re.escape(marker)} -->.*?<!-- /{re.escape(marker)} -->\s*",
    "\n",
    text,
    flags=re.S,
)
with open(path, "w", encoding="utf-8") as f:
    f.write(text)
PY
done
