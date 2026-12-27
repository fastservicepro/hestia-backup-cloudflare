#!/usr/bin/env bash
# Re-apply symlinks + Backup list toolbar button after Hestia upgrades.
set -euo pipefail

MODULE=/usr/local/hestia-backup-center
[[ -d "$MODULE" ]] || exit 0

WEB=/usr/local/hestia/web
mkdir -p "$WEB/backup-center/my" "$WEB/templates/pages"
ln -sfn "$MODULE/web/backup-center/index.php" "$WEB/backup-center/index.php"
ln -sfn "$MODULE/web/backup-center/api.php" "$WEB/backup-center/api.php"
ln -sfn "$MODULE/web/backup-center/user-api.php" "$WEB/backup-center/user-api.php"
ln -sfn "$MODULE/web/backup-center/my/index.php" "$WEB/backup-center/my/index.php"
ln -sfn "$MODULE/web/backup-center/assets" "$WEB/backup-center/assets"
ln -sfn "$MODULE/web/templates/pages/backup_center.php" "$WEB/templates/pages/backup_center.php"
ln -sfn "$MODULE/web/templates/pages/backup_center_user.php" "$WEB/templates/pages/backup_center_user.php"

for cmd in \
	v-backup-center-status \
	v-backup-center-configure-rclone \
	v-backup-center-set-schedule \
	v-backup-center-set-retention \
	v-backup-center-test \
	v-backup-center-list-prefixes \
	v-backup-center-remove-remote \
	v-backup-center-set-prefix \
	v-backup-center-run \
	v-backup-center-run-orchestrator \
	v-backup-center-run-restic \
	v-backup-center-policy-get \
	v-backup-center-policy-set \
	v-backup-center-ensure-restic-cron \
	v-backup-center-set-incremental \
	v-backup-center-set-user-incremental \
	v-backup-center-test-due-logic \
	v-backup-center-check-update \
	v-backup-center-install-update \
	v-backup-center-update-status \
	v-backup-center-auto-update-get \
	v-backup-center-auto-update-set \
	v-backup-center-auto-update-run \
	v-backup-center-list-user-backups \
	v-backup-center-list-restore-users \
	v-backup-center-restore-user \
	v-backup-center-restore-status \
	v-backup-center-backup-now \
	v-backup-center-backup-now-status
do
	[[ -x "$MODULE/bin/$cmd" ]] && ln -sfn "$MODULE/bin/$cmd" "/usr/local/hestia/bin/$cmd"
done

MARKER="hestia-backup-center-btn"
REMOVE_FROM=(
	/usr/local/hestia/web/templates/pages/list_server.php
	/usr/local/hestia/web/templates/pages/edit_server.php
	/usr/local/hestia/web/templates/pages/list_backup.php
)

for path in "${REMOVE_FROM[@]}"; do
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

LIST_BACKUP=/usr/local/hestia/web/templates/pages/list_backup.php
[[ -f "$LIST_BACKUP" ]] || exit 0

python3 - "$LIST_BACKUP" "$MARKER" <<'PY'
import re, sys
path, marker = sys.argv[1], sys.argv[2]
with open(path, encoding="utf-8", errors="replace") as f:
    text = f.read()

snippet = f'''\t\t\t<!-- {marker} -->
\t\t\t<?php
\t\t\t$hbc_center_href = ($_SESSION["userContext"] === "admin" && empty($_SESSION["look"]))
\t\t\t\t? "/backup-center/"
\t\t\t\t: "/backup-center/my/";
\t\t\t?>
\t\t\t<a class="button button-secondary" href="<?= tohtml($hbc_center_href) ?>">
\t\t\t\t<i class="fas fa-cloud icon-blue"></i><?= tohtml(_("Backup center")) ?>
\t\t\t</a>
\t\t\t<!-- /{marker} -->
'''

needles = [
    'href="/list/backup/exclusions/"',
    'href="/schedule/backup/',
    'class="toolbar-buttons"',
]
insert_at = -1
for needle in needles:
    m = re.search(rf"^.*{re.escape(needle)}.*\n", text, re.M)
    if m:
        insert_at = m.end()
        break
if insert_at < 0:
    sys.exit(0)
text = text[:insert_at] + snippet + text[insert_at:]
with open(path, "w", encoding="utf-8") as f:
    f.write(text)
PY

if [[ -x "$MODULE/bin/v-backup-center-policy-get" ]]; then
	"$MODULE/bin/v-backup-center-policy-get" --default >/dev/null 2>&1 || true
fi
if [[ -f "$MODULE/lib/common.sh" ]]; then
	# shellcheck source=/dev/null
	source "$MODULE/lib/common.sh"
	migrate_restic_cron_to_wrapper 2>/dev/null || true
fi
if [[ -x "$MODULE/bin/v-backup-center-set-schedule" ]] && \
	crontab -u hestiaweb -l 2>/dev/null | grep -F 'hestia-backup-center' | grep -q 'v-backup-users' && \
	! crontab -u hestiaweb -l 2>/dev/null | grep -F 'hestia-backup-center' | grep -Eq 'v-backup-center-run(-orchestrator)?'; then
	"$MODULE/bin/v-backup-center-set-schedule" --preset daily_4am >/dev/null 2>&1 || true
fi

exit 0