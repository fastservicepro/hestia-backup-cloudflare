#!/usr/bin/env bash
# One-liner installer (set HESTIA_BACKUP_CENTER_REPO when published).
#
#   curl -fsSL https://raw.githubusercontent.com/fastservicepro/hestia-backup-cloudflare/main/install-remote.sh | bash
#
# Optional:
#   bash install-remote.sh --ref v0.1.0
set -euo pipefail

if [[ $(id -u) -ne 0 ]]; then
	echo "Run as root: curl -fsSL ... | bash" >&2
	exit 1
fi

REPO_URL="${HESTIA_BACKUP_CENTER_REPO:-https://github.com/fastservicepro/hestia-backup-cloudflare.git}"
REF="${HESTIA_BACKUP_CENTER_REF:-main}"
SRC_DIR="${HESTIA_BACKUP_CENTER_SRC:-/usr/local/src/hestia-backup-cloudflare}"

while [[ $# -gt 0 ]]; do
	case "$1" in
	--repo) REPO_URL=$2; shift 2 ;;
	--ref) REF=$2; shift 2 ;;
	--src) SRC_DIR=$2; shift 2 ;;
	-h | --help)
		echo "Usage: $0 [--repo URL] [--ref BRANCH|TAG] [--src DIR]"
		exit 0
		;;
	*)
		echo "Unknown arg: $1" >&2
		exit 1
		;;
	esac
done

if [[ ! -d /usr/local/hestia ]]; then
	echo "Hestia Control Panel not found in /usr/local/hestia" >&2
	exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq >/dev/null 2>&1 || true
apt-get install -y -qq git rclone python3 rsync curl ca-certificates >/dev/null 2>&1 || true

mkdir -p "$(dirname "$SRC_DIR")"
if [[ -d "$SRC_DIR/.git" ]]; then
	git -C "$SRC_DIR" fetch origin --prune
	git -C "$SRC_DIR" fetch --tags --force
	git -C "$SRC_DIR" checkout "$REF"
	if git -C "$SRC_DIR" rev-parse --verify "origin/$REF" >/dev/null 2>&1; then
		git -C "$SRC_DIR" reset --hard "origin/$REF"
	else
		git -C "$SRC_DIR" reset --hard "$REF"
	fi
else
	rm -rf "$SRC_DIR"
	if ! git clone --branch "$REF" --depth 1 "$REPO_URL" "$SRC_DIR" 2>/dev/null; then
		echo "Git clone failed (repo may not exist yet). Copy this directory to the server and run install.sh:" >&2
		echo "  scp -r hestia-backup-cloudflare root@server:/usr/local/src/" >&2
		echo "  ssh root@server 'bash /usr/local/src/hestia-backup-cloudflare/install.sh'" >&2
		exit 1
	fi
fi

bash "$SRC_DIR/install.sh"