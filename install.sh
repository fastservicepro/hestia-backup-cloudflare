#!/usr/bin/env bash
# Install hestia-backup-center as a standalone module for HestiaCP.
set -euo pipefail

if [[ $(id -u) -ne 0 ]]; then
	echo "Run as root: sudo bash install.sh" >&2
	exit 1
fi

if [[ ! -d /usr/local/hestia ]]; then
	echo "Hestia Control Panel not found in /usr/local/hestia" >&2
	exit 1
fi

SRC="$(cd "$(dirname "$0")" && pwd)"
DEST=/usr/local/hestia-backup-center
VERSION=$(cat "$SRC/VERSION" 2>/dev/null || echo "0.1.0")

echo "==> Installing hestia-backup-center $VERSION to $DEST"

NEED_PKGS=(rclone python3 rsync curl ca-certificates)
echo "==> Ensuring packages: ${NEED_PKGS[*]}"
export DEBIAN_FRONTEND=noninteractive
pkgs_missing=()
for pkg in "${NEED_PKGS[@]}"; do
	if ! dpkg-query -W -f='${Status}' "$pkg" 2>/dev/null | grep -q 'install ok installed'; then
		pkgs_missing+=("$pkg")
	fi
done
if [[ ${#pkgs_missing[@]} -eq 0 ]]; then
	echo "==> Required packages already installed (skipping apt-get)"
elif command -v apt-get >/dev/null 2>&1; then
	apt-get update -qq >/dev/null 2>&1 || true
	apt-get install -y -qq "${pkgs_missing[@]}" >/dev/null 2>&1 \
		|| apt-get install -y -qq python3 rsync curl ca-certificates >/dev/null
else
	echo "WARN: apt-get not found; ensure rclone + python3 are installed" >&2
fi
for cmd in rclone python3 rsync curl; do
	if ! command -v "$cmd" >/dev/null 2>&1; then
		echo "ERROR: required command not found: $cmd" >&2
		exit 1
	fi
done

mkdir -p "$DEST" /usr/local/hestia/data/hestia-backup-center /var/log/hestia-backup-center
if command -v rsync >/dev/null 2>&1; then
	rsync -a --delete \
		--exclude '.git' \
		--exclude 'dist' \
		--exclude '.cursor' \
		--exclude '.idea' \
		--exclude '.vscode' \
		--exclude '.agent' \
		--exclude 'agent-transcripts' \
		--exclude '*.plan.md' \
		"$SRC/" "$DEST/"
else
	find "$DEST" -mindepth 1 -maxdepth 1 ! -name '.*' -exec rm -rf {} +
	cp -a "$SRC"/. "$DEST"/
	rm -rf "$DEST/.git" "$DEST/dist" 2>/dev/null || true
fi

chmod 755 "$DEST"
chmod 700 /usr/local/hestia/data/hestia-backup-center
chmod 750 /var/log/hestia-backup-center
find "$DEST/bin" -type f -exec chmod 755 {} \;
find "$DEST/lib" -type f -exec chmod 644 {} \;
chmod 755 "$DEST/hooks/"*.sh "$DEST/install.sh" "$DEST/install-remote.sh" "$DEST/uninstall.sh" 2>/dev/null || true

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
	v-backup-center-run-restic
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
	v-backup-center-list-user-backups
	v-backup-center-list-restore-users
	v-backup-center-restore-user
	v-backup-center-restore-status
	v-backup-center-backup-now
	v-backup-center-backup-now-status
)
for cmd in "${CMDS[@]}"; do
	ln -sfn "$DEST/bin/$cmd" "/usr/local/hestia/bin/$cmd"
	chmod 755 "$DEST/bin/$cmd"
done

SUDOERS=/etc/sudoers.d/hestia-backup-center
cp "$DEST/sudo/hestia-backup-center" "$SUDOERS"
chmod 440 "$SUDOERS"
visudo -cf "$SUDOERS" >/dev/null

WEB=/usr/local/hestia/web
mkdir -p "$WEB/backup-center/my" "$WEB/templates/pages"
ln -sfn "$DEST/web/backup-center/index.php" "$WEB/backup-center/index.php"
ln -sfn "$DEST/web/backup-center/api.php" "$WEB/backup-center/api.php"
ln -sfn "$DEST/web/backup-center/user-api.php" "$WEB/backup-center/user-api.php"
ln -sfn "$DEST/web/backup-center/my/index.php" "$WEB/backup-center/my/index.php"
ln -sfn "$DEST/web/backup-center/assets" "$WEB/backup-center/assets"
ln -sfn "$DEST/web/templates/pages/backup_center.php" "$WEB/templates/pages/backup_center.php"
ln -sfn "$DEST/web/templates/pages/backup_center_user.php" "$WEB/templates/pages/backup_center_user.php"

HOOKS=/etc/hestiacp/hooks
mkdir -p "$HOOKS"
HOOK="$HOOKS/post_install.sh"
MARKER_BEGIN="# >>> hestia-backup-center"
MARKER_END="# <<< hestia-backup-center"
if [[ -f "$HOOK" ]]; then
	awk -v b="$MARKER_BEGIN" -v e="$MARKER_END" '
		$0==b {skip=1; next}
		$0==e {skip=0; next}
		!skip {print}
	' "$HOOK" >"$HOOK.tmp" && mv "$HOOK.tmp" "$HOOK"
else
	printf '#!/usr/bin/env bash\n' >"$HOOK"
fi
{
	echo "$MARKER_BEGIN"
	echo "/usr/local/hestia-backup-center/hooks/post_install.sh || true"
	echo "$MARKER_END"
} >>"$HOOK"
chmod +x "$HOOK"

"$DEST/hooks/post_install.sh"

if [[ -x "$DEST/scripts/migrate-orchestrator-cron.sh" ]]; then
	bash "$DEST/scripts/migrate-orchestrator-cron.sh" || true
fi

if [[ -x "$DEST/bin/v-backup-center-policy-get" ]]; then
	"$DEST/bin/v-backup-center-policy-get" --default >/dev/null 2>&1 || true
fi

# Auto-update stays off unless an administrator already enabled it.
# Creating the default file never turns the setting on, and never rewrites R2/retention/schedule.
if [[ -f "$DEST/lib/common.sh" ]]; then
	# shellcheck source=/dev/null
	source "$DEST/lib/common.sh"
	ensure_auto_update_file
	sync_auto_update_cron
fi

echo "$VERSION" >"$DEST/.installed_version"
echo "==> hestia-backup-center $VERSION installed"
echo "    Backups → Backup center  ·  /backup-center/ (admin)  ·  /backup-center/my/ (user)"
