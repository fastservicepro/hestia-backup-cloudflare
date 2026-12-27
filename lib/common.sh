#!/usr/bin/env bash
# Shared helpers for hestia-backup-center

set -o pipefail

BC_ROOT="${BC_ROOT:-/usr/local/hestia-backup-center}"
BC_DATA="${BC_DATA:-/usr/local/hestia/data/hestia-backup-center}"
BC_LOG_DIR="${BC_LOG_DIR:-/var/log/hestia-backup-center}"
HESTIA_BIN="${HESTIA_BIN:-/usr/local/hestia/bin}"
HESTIA_DIR="${HESTIA_DIR:-/usr/local/hestia}"
HESTIA_CONF="${HESTIA_CONF:-/usr/local/hestia/conf/hestia.conf}"
RCLONE_CONF="${RCLONE_CONF:-/root/.config/rclone/rclone.conf}"
CRON_MARKER="hestia-backup-center"
BACKUP_CRON_CMD="sudo /usr/local/hestia/bin/v-backup-center-run-orchestrator"

mkdir -p "$BC_DATA" "$BC_LOG_DIR" 2>/dev/null || true
chmod 700 "$BC_DATA" 2>/dev/null || true

json_escape() {
	local s=${1-}
	s=${s//\\/\\\\}
	s=${s//\"/\\\"}
	s=${s//$'\n'/\\n}
	s=${s//$'\r'/\\r}
	s=${s//$'\t'/\\t}
	printf '%s' "$s"
}

log_msg() {
	local level=$1
	shift
	local msg="$*"
	local ts
	ts=$(date '+%F %T')
	echo "[$ts] [$level] $msg" >>"$BC_LOG_DIR/backup-center.log"
}

die_json() {
	local code=$1
	local msg=$2
	printf '{"ok":false,"error":"%s","code":%s}\n' "$(json_escape "$msg")" "$code"
	exit 1
}

ok_json() {
	printf '%s\n' "$1"
}

require_root() {
	if [[ $(id -u) -ne 0 ]]; then
		die_json 1 "root required"
	fi
}

hestia_conf_value() {
	local key=$1
	grep -E "^${key}=" "$HESTIA_CONF" 2>/dev/null | head -n1 | cut -d= -f2- | tr -d "'\"" || true
}

source /usr/local/hestia-backup-center/lib/hestia_helpers.sh 2>/dev/null || \
	source "$(dirname "${BASH_SOURCE[0]}")/hestia_helpers.sh"
source /usr/local/hestia-backup-center/lib/policy.sh 2>/dev/null || \
	source "$(dirname "${BASH_SOURCE[0]}")/policy.sh"
source /usr/local/hestia-backup-center/lib/schedule.sh 2>/dev/null || \
	source "$(dirname "${BASH_SOURCE[0]}")/schedule.sh"
source /usr/local/hestia-backup-center/lib/auto_update.sh 2>/dev/null || \
	source "$(dirname "${BASH_SOURCE[0]}")/auto_update.sh"
