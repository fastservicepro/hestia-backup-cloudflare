#!/usr/bin/env bash
set -euo pipefail

if [[ $(id -u) -ne 0 ]]; then
	echo "Run as root" >&2
	exit 1
fi

DEST=/usr/local/hestia-backup-center
PURGE=0
[[ "${1:-}" == "--purge" ]] && PURGE=1

CMDS=(
	v-backup-center-status
	v-backup-center-configure-rclone
	v-backup-center-set-schedule
	v-backup-center-set-retention
	v-backup-center-test
	v-backup-center-list-prefixes
	v-backup-center-remove-remote
	v-backup-center-set-prefix
	v-backup-center-run
	v-backup-center-run-orchestrator
	v-backup-center-policy-get
	v-backup-center-policy-set
	v-backup-center-ensure-restic-cron
	v-backup-center-set-incremental
	v-backup-center-set-user-incremental
	v-backup-center-test-due-logic
	v-backup-center-check-update
	v-backup-center-install-update
	v-backup-center-update-status
	v-backup-center-auto-update-get
	v-backup-center-auto-update-set
	v-backup-center-auto-update-run
	v-backup-center-run-restic
	v-backup-center-list-user-backups
	v-backup-center-list-restore-users
	v-backup-center-restore-user
	v-backup-center-restore-status
	v-backup-center-backup-now
	v-backup-center-backup-now-status
)
for cmd in "${CMDS[@]}"; do
	rm -f "/usr/local/hestia/bin/$cmd"
done

rm -f /etc/sudoers.d/hestia-backup-center
rm -f /usr/local/hestia/web/backup-center/index.php
rm -f /usr/local/hestia/web/backup-center/api.php
rm -f /usr/local/hestia/web/backup-center/user-api.php
rm -f /usr/local/hestia/web/backup-center/my/index.php
rm -f /usr/local/hestia/web/templates/pages/backup_center_user.php
rm -f /usr/local/hestia/web/templates/pages/backup_center.php
rm -f /usr/local/hestia/web/backup-center/assets 2>/dev/null || true
rmdir /usr/local/hestia/web/backup-center 2>/dev/null || true

HOOK=/etc/hestiacp/hooks/post_install.sh
if [[ -f "$HOOK" ]]; then
	awk '
		/# >>> hestia-backup-center/ {skip=1; next}
		/# <<< hestia-backup-center/ {skip=0; next}
		!skip {print}
	' "$HOOK" >"$HOOK.tmp" && mv "$HOOK.tmp" "$HOOK"
fi

if [[ -x "$DEST/hooks/remove_menu.sh" ]]; then
	"$DEST/hooks/remove_menu.sh" || true
fi

if command -v crontab >/dev/null 2>&1; then
	existing=$(crontab -u hestiaweb -l 2>/dev/null || true)
	if [[ -n "$existing" ]]; then
		printf '%s\n' "$existing" | grep -v 'hestia-backup-center-autoupdate' | crontab -u hestiaweb - || true
	fi
fi

[[ "$PURGE" -eq 1 ]] && rm -rf /usr/local/hestia/data/hestia-backup-center /var/log/hestia-backup-center
rm -rf "$DEST"

echo "hestia-backup-center removed"