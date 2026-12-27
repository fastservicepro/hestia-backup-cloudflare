#!/usr/bin/env bash
# One-time restic repository init for a single Hestia user (does not enable incremental cron).
#
# Usage:
#   restic-init-user.sh USER REMOTE BUCKET PREFIX
#   restic-init-user.sh --help
#
# REMOTE/BUCKET/PREFIX must match your rclone remote and path layout (PREFIX is optional, no leading slash).
# Repo path: rclone:REMOTE:BUCKET[/PREFIX]/restic/USER
#
# By default this script does NOT delete remote data. Pass --wipe-remote-path to remove that path first.
set -euo pipefail

WIPE=0
usage() {
	cat <<'EOF'
Usage: restic-init-user.sh [OPTIONS] USER REMOTE BUCKET [PREFIX]

Arguments:
  USER     Hestia system user (login)
  REMOTE   rclone remote name (e.g. r2backup)
  BUCKET   S3/R2 bucket name
  PREFIX   optional folder prefix inside bucket (e.g. prod or server1)

Options:
  --wipe-remote-path   Delete remote BUCKET[/PREFIX]/restic/USER before init (destructive)
  -h, --help           Show this help

Requires: restic, rclone, openssl; run as root on the Hestia server.
EOF
}

while [[ $# -gt 0 ]]; do
	case "$1" in
	--wipe-remote-path) WIPE=1; shift ;;
	-h | --help)
		usage
		exit 0
		;;
	-*)
		echo "Unknown option: $1" >&2
		usage >&2
		exit 2
		;;
	*)
		break
		;;
	esac
done

if [[ $(id -u) -ne 0 ]]; then
	echo "Run as root" >&2
	exit 1
fi

if [[ $# -lt 3 || $# -gt 4 ]]; then
	usage >&2
	exit 2
fi

USER="$1"
REMOTE="$2"
BUCKET="$3"
PREFIX="${4:-}"

if [[ ! "$USER" =~ ^[a-zA-Z0-9._-]+$ ]]; then
	echo "Invalid USER" >&2
	exit 2
fi
if [[ ! "$REMOTE" =~ ^[A-Za-z0-9_-]+$ ]]; then
	echo "Invalid REMOTE" >&2
	exit 2
fi

user_conf="/usr/local/hestia/data/users/$USER/user.conf"
if [[ ! -f "$user_conf" ]]; then
	echo "Hestia user not found: $USER" >&2
	exit 1
fi

if ! grep -q "BACKUPS_INCREMENTAL='yes'" "$user_conf" 2>/dev/null; then
	echo "WARN: BACKUPS_INCREMENTAL is not yes for $USER (restic backups may still be skipped by Hestia)" >&2
fi

restic_conf="/usr/local/hestia/conf/restic.conf"
if [[ ! -f "$restic_conf" ]]; then
	echo "Missing $restic_conf — configure restic host first (v-backup-center-set-incremental or Hestia UI)" >&2
	exit 1
fi

base_repo=$(grep -m1 "^REPO=" "$restic_conf" | sed "s/^REPO='\(.*\)'/\1/" || true)
if [[ -z "$base_repo" ]]; then
	echo "REPO= not set in $restic_conf" >&2
	exit 1
fi

repo="${base_repo%/}/$USER"
pw_file="/usr/local/hestia/data/users/$USER/restic.conf"

remote_path="${BUCKET}"
[[ -n "$PREFIX" ]] && remote_path="${remote_path}/${PREFIX}"
remote_path="${remote_path}/restic/${USER}"
remote_spec="${REMOTE}:${remote_path}"

if [[ "$WIPE" -eq 1 ]]; then
	echo "Wiping remote path: $remote_spec"
	rclone delete "$remote_spec" --rmdirs 2>/dev/null || true
fi

if [[ -f "$pw_file" ]]; then
	echo "Password file exists: $pw_file (not overwriting)"
else
	pw=$(openssl rand -hex 16)
	printf '%s\n' "$pw" >"$pw_file"
	chmod 600 "$pw_file"
	echo "Created password file: $pw_file"
fi

if restic --repo "$repo" --password-file "$pw_file" snapshots >/dev/null 2>&1; then
	echo "Repository already initialized: $repo"
	restic --repo "$repo" --password-file "$pw_file" snapshots | head -5
	exit 0
fi

echo "Initializing restic repo: $repo"
restic --repo "$repo" --password-file "$pw_file" init
restic --repo "$repo" --password-file "$pw_file" snapshots | head -5
echo "ok:$USER"