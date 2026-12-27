#!/usr/bin/env bash
# Resolve latest GitHub Release tag (read-only; no auth — fails on private repos).

hestia_bc_github_repo_slug() {
	printf '%s' "${HESTIA_BACKUP_CENTER_GITHUB_REPO:-fastservicepro/hestia-backup-cloudflare}"
}

# Newest v* semver tag from the tags API (not main; used when there is no GitHub Release).
fetch_newest_version_tag_from_github() {
	local slug api tmp code tag
	slug=$1
	api="https://api.github.com/repos/${slug}/tags?per_page=100"
	tmp=$(mktemp)
	code=$(curl -sS -o "$tmp" -w '%{http_code}' \
		-H 'Accept: application/vnd.github+json' \
		-H 'User-Agent: hestia-backup-center' \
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

# Prints tag (e.g. v0.3.2) on stdout. On failure prints a human message to stderr and returns non-zero.
fetch_github_latest_release_tag() {
	local slug api tmp code body tag redirect loc
	slug=$(hestia_bc_github_repo_slug)
	api="https://api.github.com/repos/${slug}/releases/latest"

	if ! command -v curl >/dev/null 2>&1; then
		echo "curl is required to resolve the latest GitHub release." >&2
		return 1
	fi

	tmp=$(mktemp)
	trap 'rm -f "$tmp"' RETURN
	code=$(curl -sS -o "$tmp" -w '%{http_code}' \
		-H 'Accept: application/vnd.github+json' \
		-H 'User-Agent: hestia-backup-center' \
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
			tag="${BASH_REMATCH[1]}"
			printf '%s' "$tag"
			return 0
		fi
		if tag=$(fetch_newest_version_tag_from_github "$slug"); then
			printf '%s' "$tag"
			return 0
		fi
		echo "Cannot read latest release for ${slug} (GitHub HTTP 404). The repository may be private, have no releases, or is unreachable without authentication. This installer does not fall back to the main branch — set HESTIA_BACKUP_CENTER_REF or use --ref TAG." >&2
		return 1
	fi

	echo "Cannot read latest release for ${slug} (GitHub API HTTP ${code}). Set HESTIA_BACKUP_CENTER_REF or use --ref TAG. No fallback to main." >&2
	return 1
}
