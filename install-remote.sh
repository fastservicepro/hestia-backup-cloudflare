#!/usr/bin/env bash
# One-liner installer: clones the latest GitHub Release tag (not floating main).
#
#   curl -fsSL https://raw.githubusercontent.com/fastservicepro/hestia-backup-cloudflare/v0.3.17/install-remote.sh | bash
#
# Optional:
#   bash install-remote.sh --ref v0.3.2
set -euo pipefail

if [[ $(id -u) -ne 0 ]]; then
	echo "Run as root: curl -fsSL ... | bash" >&2
	exit 1
fi

REPO_URL="${HESTIA_BACKUP_CENTER_REPO:-https://github.com/fastservicepro/hestia-backup-cloudflare.git}"
SRC_DIR="${HESTIA_BACKUP_CENTER_SRC:-/usr/local/src/hestia-backup-cloudflare}"
REF="${HESTIA_BACKUP_CENTER_REF:-}"

while [[ $# -gt 0 ]]; do
	case "$1" in
	--repo) REPO_URL=$2; shift 2 ;;
	--ref) REF=$2; shift 2 ;;
	--src) SRC_DIR=$2; shift 2 ;;
	-h | --help)
		echo "Usage: $0 [--repo URL] [--ref TAG] [--src DIR]"
		echo "Without --ref, installs the latest GitHub Release (not main)."
		exit 0
		;;
	*)
		echo "Unknown arg: $1" >&2
		exit 1
		;;
	esac
done

fetch_newest_version_tag_from_github() {
	local slug api tmp code tag
	slug=$1
	api="https://api.github.com/repos/${slug}/tags?per_page=100"
	tmp=$(mktemp)
	code=$(curl -sS -o "$tmp" -w '%{http_code}' \
		-H 'Accept: application/vnd.github+json' \
		-H 'User-Agent: hestia-backup-center-install' \
		"$api" 2>/dev/null) || code="000"
	if [[ "$code" == "200" ]]; then
		tag=$(python3 -c '
import json, re, subprocess, sys
try:
    tags = [t["name"] for t in json.load(sys.stdin) if re.match(r"^v[0-9]", t.get("name", ""))]
except Exception:
    sys.exit(1)
if not tags:
    sys.exit(1)
latest = subprocess.check_output(["sort", "-V"], input="\n".join(tags) + "\n", text=True).strip().split("\n")[-1]
print(latest)
' <"$tmp" 2>/dev/null) || tag=""
		rm -f "$tmp"
		if [[ -n "$tag" ]]; then
			printf '%s' "$tag"
			return 0
		fi
	else
		rm -f "$tmp"
	fi
	return 1
}

fetch_latest_release_tag() {
	local slug api tmp code body tag redirect
	slug="${HESTIA_BACKUP_CENTER_GITHUB_REPO:-fastservicepro/hestia-backup-cloudflare}"
	api="https://api.github.com/repos/${slug}/releases/latest"
	if ! command -v curl >/dev/null 2>&1; then
		echo "curl is required to resolve the latest GitHub release." >&2
		return 1
	fi
	tmp=$(mktemp)
	trap 'rm -f "$tmp"' RETURN
	code=$(curl -sS -o "$tmp" -w '%{http_code}' \
		-H 'Accept: application/vnd.github+json' \
		-H 'User-Agent: hestia-backup-center-install' \
		"$api" 2>/dev/null) || code="000"
	body=$(cat "$tmp" 2>/dev/null || true)
	if [[ "$code" == "200" ]]; then
		tag=$(python3 -c 'import json,sys; print(json.load(sys.stdin).get("tag_name","").strip())' <<<"$body" 2>/dev/null || true)
		if [[ -n "$tag" ]]; then
			printf '%s' "$tag"
			return 0
		fi
		echo "GitHub API returned 200 but no tag_name for ${slug}." >&2
		return 1
	fi
	if [[ "$code" == "404" ]]; then
		redirect=$(curl -sS -o /dev/null -w '%{url_effective}' -L \
			"https://github.com/${slug}/releases/latest" 2>/dev/null || true)
		if [[ "$redirect" =~ /tag/(v[^/?#]+) ]]; then
			printf '%s' "${BASH_REMATCH[1]}"
			return 0
		fi
		if tag=$(fetch_newest_version_tag_from_github "$slug"); then
			printf '%s' "$tag"
			return 0
		fi
		echo "Cannot resolve latest GitHub release for ${slug} (HTTP 404). The repository may be private or unreachable without authentication. Set HESTIA_BACKUP_CENTER_REF or pass --ref TAG. This installer does not use the main branch." >&2
		return 1
	fi
	echo "Cannot resolve latest GitHub release for ${slug} (GitHub API HTTP ${code}). Set HESTIA_BACKUP_CENTER_REF or pass --ref TAG. No fallback to main." >&2
	return 1
}

if [[ -z "$REF" ]]; then
	if ! REF=$(fetch_latest_release_tag); then
		exit 1
	fi
	echo "==> Latest GitHub release: $REF"
fi

if [[ ! -d /usr/local/hestia ]]; then
	echo "Hestia Control Panel not found in /usr/local/hestia" >&2
	exit 1
fi

need_pkgs=()
for cmd in git rclone python3 rsync curl; do
	command -v "$cmd" >/dev/null 2>&1 || need_pkgs+=("$cmd")
done
if [[ ${#need_pkgs[@]} -gt 0 ]] && command -v apt-get >/dev/null 2>&1; then
	export DEBIAN_FRONTEND=noninteractive
	apt-get update -qq >/dev/null 2>&1 || true
	apt-get install -y -qq git rclone python3 rsync curl ca-certificates >/dev/null 2>&1 || true
fi
for cmd in git rclone python3 rsync curl; do
	if ! command -v "$cmd" >/dev/null 2>&1; then
		echo "ERROR: required command not found: $cmd" >&2
		exit 1
	fi
done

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
		echo "Git clone failed for ref ${REF} (repo may be private or missing). Copy this directory to the server and run install.sh:" >&2
		echo "  scp -r hestia-backup-cloudflare root@server:/usr/local/src/" >&2
		echo "  ssh root@server 'bash /usr/local/src/hestia-backup-cloudflare/install.sh'" >&2
		exit 1
	fi
fi

bash "$SRC_DIR/install.sh"
installed=$(tr -d '[:space:]' </usr/local/hestia-backup-center/VERSION 2>/dev/null || echo "unknown")
echo "==> Installed hestia-backup-center ${installed} from ${REF}"
echo "    Saved R2 settings, retention, and schedules were not rewritten."
