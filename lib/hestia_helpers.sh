#!/usr/bin/env bash
# Best-effort HestiaCP backup / config helpers (Debian variants)

set -o pipefail

hestia_cmd() {
	local name=$1
	shift
	local p
	for p in "$HESTIA_BIN/$name" "/usr/local/hestia/func/$name.sh"; do
		if [[ -x "$p" ]]; then
			"$p" "$@"
			return $?
		fi
	done
	return 127
}

# Hestia stores remote backup targets in conf/<type>.backup.conf (not always in hestia.conf).
hestia_type_backup_conf_value() {
	local type=$1
	local key=$2
	local f="${HESTIA_DIR:-/usr/local/hestia}/conf/${type}.backup.conf"
	[[ -f "$f" ]] || return 0
	grep -E "^${key}=" "$f" 2>/dev/null | head -n1 | cut -d= -f2- | tr -d "'\"" || true
}

hestia_rclone_backup_host_json() {
	local host path
	host=$(hestia_type_backup_conf_value rclone HOST)
	path=$(hestia_type_backup_conf_value rclone BPATH)
	if [[ -z "$host" && -z "$path" ]]; then
		printf '{}'
		return
	fi
	printf '{"host":"%s","path":"%s"}' "$(json_escape "${host:-}")" "$(json_escape "${path:-}")"
}

hestia_set_conf() {
	local key=$1
	local val=$2
	if hestia_cmd v-change-sys-config-value "$key" "$val" 2>/dev/null; then
		return 0
	fi
	if hestia_cmd v-change-sys-config "$key" "$val" 2>/dev/null; then
		return 0
	fi
	log_msg WARN "could not set $key=$val via Hestia CLI"
	return 1
}

hestia_change_user_config_value() {
	local user=$1
	local key=$2
	local val=$3
	if hestia_cmd v-change-user-config-value "$user" "$key" "$val"; then
		return 0
	fi
	# Legacy Hestia builds (if present)
	if hestia_cmd v-change-user-value "$user" "$key" "$val" 2>/dev/null; then
		return 0
	fi
	log_msg WARN "could not set $key=$val for user $user"
	return 1
}

read_restic_conf_json() {
	local f="${HESTIA_DIR}/conf/restic.conf"
	if [[ ! -f "$f" ]]; then
		echo 'null'
		return
	fi
	python3 - "$f" <<'PY'
import json, re, sys
path = sys.argv[1]
data = {}
with open(path, encoding="utf-8", errors="replace") as fh:
    for line in fh:
        m = re.match(r"([A-Z_]+)='([^']*)'", line.strip())
        if m:
            data[m.group(1)] = m.group(2)
print(json.dumps(data) if data else "null")
PY
}

suggest_restic_repo_from_module() {
	python3 - "$BC_DATA/state.json" <<'PY'
import json, os, sys

path = sys.argv[1]
if not os.path.isfile(path):
    print("")
    sys.exit(0)
with open(path, encoding="utf-8") as f:
    d = json.load(f)
remote = (d.get("remote") or "").strip()
bucket = (d.get("bucket") or "").strip()
prefix = (d.get("prefix") or "").strip()
if not remote or not bucket:
    print("")
    sys.exit(0)
base = bucket
if prefix:
    base = f"{bucket}/{prefix.strip('/')}"
base = base.rstrip("/")
print(f"rclone:{remote}:{base}/restic")
PY
}

rclone_remote_exists() {
	local remote=$1
	[[ -f "$RCLONE_CONF" ]] || return 1
	grep -qF "[${remote}]" "$RCLONE_CONF" 2>/dev/null
}

hestia_add_rclone_host() {
	local remote=$1
	local bucket=$2
	local prefix=$3
	local path="$bucket"
	[[ -n "$prefix" ]] && path="${bucket}/${prefix}"
	path="${path#/}"

	# Hestia: v-add-backup-host TYPE HOST USERNAME PASSWORD [PATH] [PORT]
	hestia_cmd v-add-backup-host rclone "$remote" '' '' "$path"
}

hestia_repair_rclone_host_from_state() {
	local state="$BC_DATA/state.json"
	[[ -f "$state" ]] || return 1
	local parsed
	parsed=$(python3 - "$state" <<'PY'
import json, sys
with open(sys.argv[1], encoding="utf-8") as f:
    d = json.load(f)
remote = (d.get("remote") or "").strip()
bucket = (d.get("bucket") or "").strip()
prefix = (d.get("prefix") or "").strip()
if not remote or not bucket:
    sys.exit(1)
print(json.dumps({"remote": remote, "bucket": bucket, "prefix": prefix}))
PY
) || return 1
	local remote bucket prefix
	remote=$(python3 -c 'import json,sys; print(json.loads(sys.argv[1])["remote"])' "$parsed")
	bucket=$(python3 -c 'import json,sys; print(json.loads(sys.argv[1])["bucket"])' "$parsed")
	prefix=$(python3 -c 'import json,sys; print(json.loads(sys.argv[1])["prefix"])' "$parsed")
	rclone_remote_exists "$remote" || return 1
	hestia_add_rclone_host "$remote" "$bucket" "$prefix"
}

ensure_rclone_installed() {
	if command -v rclone >/dev/null 2>&1; then
		return 0
	fi
	if [[ -x /usr/bin/rclone ]]; then
		return 0
	fi
	return 1
}

rclone_conf_dir() {
	dirname "$RCLONE_CONF"
}

ensure_rclone_conf_dir() {
	local d
	d=$(rclone_conf_dir)
	mkdir -p "$d"
	chmod 700 "$d"
}

write_rclone_stanza() {
	local remote=$1 access_key=$2 secret=$3 endpoint=$4
	ensure_rclone_conf_dir
	local tmp
	tmp=$(mktemp)
	chmod 600 "$tmp"
	if [[ -f "$RCLONE_CONF" ]]; then
		cp -a "$RCLONE_CONF" "$tmp"
	else
		: >"$tmp"
	fi
	python3 - "$tmp" "$remote" "$access_key" "$secret" "$endpoint" <<'PY'
import re, sys
path, remote, ak, sk, endpoint = sys.argv[1:6]
with open(path, "r", encoding="utf-8", errors="replace") as f:
    text = f.read()
block = (
    f"[{remote}]\n"
    "type = s3\n"
    "provider = Cloudflare\n"
    f"access_key_id = {ak}\n"
    f"secret_access_key = {sk}\n"
    f"endpoint = {endpoint}\n"
    "no_check_bucket = true\n"
)
pat = re.compile(rf"^\[{re.escape(remote)}\][^\[]*", re.M | re.S)
if pat.search(text):
    text = pat.sub(block.rstrip() + "\n", text, count=1)
else:
    if text and not text.endswith("\n"):
        text += "\n"
    text += block
with open(path, "w", encoding="utf-8") as f:
    f.write(text)
PY
	mv "$tmp" "$RCLONE_CONF"
	chmod 600 "$RCLONE_CONF"
}

# Cloudflare R2 rejects PutObject when rclone sends S3 ACL headers (acl = private → 403).
repair_rclone_stanza_r2() {
	local remote=$1
	[[ -f "$RCLONE_CONF" ]] || return 1
	rclone_remote_exists "$remote" || return 1
	local tmp
	tmp=$(mktemp)
	chmod 600 "$tmp"
	cp -a "$RCLONE_CONF" "$tmp"
	python3 - "$tmp" "$remote" <<'PY'
import re, sys
path, remote = sys.argv[1:3]
with open(path, "r", encoding="utf-8", errors="replace") as f:
    text = f.read()
pat = re.compile(rf"^\[{re.escape(remote)}\][^\[]*", re.M | re.S)
m = pat.search(text)
if not m:
    sys.exit(1)
block = m.group(0)
new_block = re.sub(r"(?m)^acl = .*\n", "", block)
if "no_check_bucket" not in new_block:
    new_block = re.sub(
        r"(?m)^(endpoint = .*\n)",
        r"\1no_check_bucket = true\n",
        new_block,
        count=1,
    )
if new_block == block:
    sys.exit(2)
text = pat.sub(new_block.rstrip() + "\n", text, count=1)
with open(path, "w", encoding="utf-8") as f:
    f.write(text)
PY
	local rc=$?
	if [[ "$rc" -eq 2 ]]; then
		rm -f "$tmp"
		return 0
	fi
	if [[ "$rc" -ne 0 ]]; then
		rm -f "$tmp"
		return 1
	fi
	mv "$tmp" "$RCLONE_CONF"
	chmod 600 "$RCLONE_CONF"
	return 0
}

# Returns true if stanza existed before write (UPSERT overwrite).
rclone_stanza_exists() {
	local remote=$1
	rclone_remote_exists "$remote"
}

remove_rclone_stanza() {
	local remote=$1
	[[ -f "$RCLONE_CONF" ]] || return 1
	rclone_remote_exists "$remote" || return 1
	local tmp
	tmp=$(mktemp)
	chmod 600 "$tmp"
	python3 - "$RCLONE_CONF" "$tmp" "$remote" <<'PY'
import re, sys
src, dst, remote = sys.argv[1:4]
with open(src, "r", encoding="utf-8", errors="replace") as f:
    text = f.read()
pat = re.compile(rf"^\[{re.escape(remote)}\][^\[]*", re.M | re.S)
new_text, n = pat.subn("", text, count=1)
if n == 0:
    sys.exit(1)
new_text = re.sub(r"\n{3,}", "\n\n", new_text).strip()
if new_text:
    new_text += "\n"
with open(dst, "w", encoding="utf-8") as f:
    f.write(new_text)
PY
	mv "$tmp" "$RCLONE_CONF"
	chmod 600 "$RCLONE_CONF"
	return 0
}

read_module_remotes_json() {
	local f="$BC_DATA/state.json"
	if [[ ! -f "$f" ]]; then
		echo '[]'
		return
	fi
	python3 - "$f" <<'PY'
import json, sys
try:
    d = json.load(open(sys.argv[1], encoding="utf-8"))
    remotes = list(d.get("module_remotes") or [])
    active = (d.get("remote") or "").strip()
    if active and active not in remotes:
        remotes.append(active)
    print(json.dumps(sorted(remotes)))
except Exception:
    print("[]")
PY
}

module_remote_tracked() {
	local remote=$1
	python3 - "$BC_DATA/state.json" "$remote" <<'PY'
import json, os, sys
path, remote = sys.argv[1], sys.argv[2]
if not os.path.isfile(path):
    sys.exit(1)
d = json.load(open(path, encoding="utf-8"))
remotes = list(d.get("module_remotes") or [])
active = (d.get("remote") or "").strip()
if active and active == remote and active not in remotes:
    remotes.append(active)
if remote in remotes:
    sys.exit(0)
sys.exit(1)
PY
}

register_module_remote() {
	local remote=$1
	python3 - "$BC_DATA/state.json" "$remote" <<'PY'
import json, os, sys
out, remote = sys.argv[1], sys.argv[2]
data = {}
if os.path.isfile(out):
    try:
        data = json.load(open(out, encoding="utf-8"))
    except Exception:
        data = {}
remotes = list(data.get("module_remotes") or [])
if remote not in remotes:
    remotes.append(remote)
data["module_remotes"] = sorted(remotes)
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2)
    f.write("\n")
PY
	chmod 640 "$BC_DATA/state.json" 2>/dev/null || true
}

unregister_module_remote() {
	local remote=$1
	[[ -f "$BC_DATA/state.json" ]] || return 0
	python3 - "$BC_DATA/state.json" "$remote" <<'PY'
import json, sys
path, remote = sys.argv[1], sys.argv[2]
with open(path, encoding="utf-8") as f:
    data = json.load(f)
remotes = [r for r in (data.get("module_remotes") or []) if r != remote]
data["module_remotes"] = remotes
with open(path, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2)
    f.write("\n")
PY
	chmod 640 "$BC_DATA/state.json" 2>/dev/null || true
}

clear_module_rclone_state() {
	local patch
	patch=$(mktemp)
	chmod 600 "$patch"
	echo '{"remote":"","bucket":"","prefix":"","endpoint":"","configured_at":""}' >"$patch"
	python3 - "$BC_DATA/state.json" "$patch" <<'PY'
import json, os, sys
out, patch_path = sys.argv[1], sys.argv[2]
data = {}
if os.path.isfile(out):
    try:
        data = json.load(open(out, encoding="utf-8"))
    except Exception:
        data = {}
patch = json.load(open(patch_path))
for k, v in patch.items():
    data[k] = v
with open(out, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2)
    f.write("\n")
PY
	rm -f "$patch"
}

clear_hestia_rclone_backup_host_if_match() {
	local remote=$1
	local host
	host=$(hestia_conf_value BACKUP_HOST)
	[[ "$host" == "$remote" ]] || return 1
	if hestia_cmd v-delete-backup-host rclone "$remote" 2>/dev/null; then
		return 0
	fi
	log_msg WARN "could not v-delete-backup-host rclone $remote"
	return 1
}

read_state_json() {
	local f="$BC_DATA/state.json"
	if [[ -f "$f" ]]; then
		cat "$f"
	else
		echo '{}'
	fi
}

read_retention_json() {
	local f="$BC_DATA/retention.json"
	if [[ -f "$f" ]]; then
		python3 - "$f" <<'PY'
import json, sys
path = sys.argv[1]
with open(path, encoding="utf-8") as f:
    data = json.load(f)
n = data.get("keep_backups")
if n is None:
    n = data.get("retention_days", 3)
print(json.dumps({"keep_backups": int(n)}))
PY
	else
		echo '{"keep_backups":3}'
	fi
}

write_retention_json() {
	local n=$1
	mkdir -p "$BC_DATA"
	python3 - "$BC_DATA/retention.json" "$n" <<'PY'
import json, sys, os
path, n = sys.argv[1], int(sys.argv[2])
os.makedirs(os.path.dirname(path), exist_ok=True)
data = {"keep_backups": n}
with open(path, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2)
    f.write("\n")
PY
	chmod 640 "$BC_DATA/retention.json"
}

merge_state_json() {
	local patch_file=$1
	python3 - "$BC_DATA/state.json" "$patch_file" <<'PY'
import json, os, sys
out, patch_path = sys.argv[1], sys.argv[2]
data = {}
if os.path.isfile(out):
    try:
        data = json.load(open(out, encoding="utf-8"))
    except Exception:
        data = {}
with open(patch_path, encoding="utf-8") as f:
    patch = json.load(f)
data.update(patch)
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2)
    f.write("\n")
PY
	chmod 640 "$BC_DATA/state.json"
}

packages_backups_summary() {
	local pkg_dir="$HESTIA_DIR/data/packages"
	if [[ ! -d "$pkg_dir" ]]; then
		echo '[]'
		return
	fi
	python3 - "$pkg_dir" <<'PY'
import glob, json, os, re, sys
pkg_dir = sys.argv[1]
rows = []
for path in sorted(glob.glob(os.path.join(pkg_dir, "*.pkg"))):
    name = os.path.splitext(os.path.basename(path))[0]
    backups = None
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            if line.startswith("BACKUPS="):
                m = re.match(r"BACKUPS='([^']*)'", line.strip())
                if m:
                    backups = m.group(1)
                break
    rows.append({"package": name, "BACKUPS": backups})
print(json.dumps(rows))
PY
}

update_all_packages_backups() {
	local n=$1
	local pkg_dir="$HESTIA_DIR/data/packages"
	[[ -d "$pkg_dir" ]] || return 0
	python3 - "$pkg_dir" "$n" <<'PY'
import glob, os, re, sys
pkg_dir, n = sys.argv[1], sys.argv[2]
for path in glob.glob(os.path.join(pkg_dir, "*.pkg")):
    with open(path, encoding="utf-8", errors="replace") as f:
        lines = f.readlines()
    found = False
    out = []
    for line in lines:
        if line.startswith("BACKUPS="):
            out.append(f"BACKUPS='{n}'\n")
            found = True
        else:
            out.append(line)
    if not found:
        out.append(f"BACKUPS='{n}'\n")
    tmp = path + ".hbc.tmp"
    with open(tmp, "w", encoding="utf-8", newline="") as f:
        f.writelines(out)
    os.replace(tmp, path)
PY
}

hestiaweb_crontab_file() {
	if [[ -f /var/spool/cron/crontabs/hestiaweb ]]; then
		echo /var/spool/cron/crontabs/hestiaweb
		return
	fi
	if [[ -f /var/spool/cron/hestiaweb ]]; then
		echo /var/spool/cron/hestiaweb
		return
	fi
	echo ""
}

read_hestiaweb_crontab() {
	local f
	f=$(hestiaweb_crontab_file)
	if [[ -n "$f" && -f "$f" ]]; then
		cat "$f"
	else
		crontab -u hestiaweb -l 2>/dev/null || true
	fi
}

write_hestiaweb_crontab() {
	local body=$1
	local tmp
	tmp=$(mktemp)
	printf '%s\n' "$body" >"$tmp"
	crontab -u hestiaweb "$tmp"
	rm -f "$tmp"
}

ensure_backup_cron() {
	local schedule=$1
	ensure_policy_layout
	migrate_v01_schedule_to_policy
	local orch
	orch=$(python3 -c "import json; print(json.load(open('$BC_POLICY_DEFAULT')).get('orchestrator_cron','0 * * * *'))" 2>/dev/null || echo "0 * * * *")
	local def
	def=$(read_policy_default)
	local full_cron
	full_cron=$(python3 -c 'import json,sys; d=json.loads(sys.argv[1]); print(d.get("schedule_cron") or "0 4 * * *")' "$def")
	python3 - "$BC_POLICY_DEFAULT" "$schedule" <<'PY'
import json, os, sys
path, schedule = sys.argv[1], sys.argv[2]
presets = {
    "daily_2am": "0 2 * * *",
    "daily_3am": "0 3 * * *",
    "daily_4am": "0 4 * * *",
    "weekly_sun_2am": "0 2 * * 0",
    "weekly_sun_3am": "0 3 * * 0",
}
data = {}
if os.path.isfile(path):
    try:
        data = json.load(open(path, encoding="utf-8"))
    except Exception:
        data = {}
if schedule in presets:
    data["schedule_preset"] = schedule
    data["schedule_cron"] = presets[schedule]
else:
    data["schedule_cron"] = schedule
    data["schedule_preset"] = data.get("schedule_preset") or "custom"
data.setdefault("orchestrator_cron", "0 * * * *")
with open(path, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2)
    f.write("\n")
PY
	ensure_orchestrator_cron "$orch"
}

find_backup_cron_line() {
	read_hestiaweb_crontab | grep -F "$CRON_MARKER" | head -n1 || true
}

preset_to_cron() {
	local preset=$1
	case "$preset" in
	daily_2am) echo "0 2 * * *" ;;
	daily_3am) echo "0 3 * * *" ;;
	daily_4am) echo "0 4 * * *" ;;
	weekly_sun_2am) echo "0 2 * * 0" ;;
	weekly_sun_3am) echo "0 3 * * 0" ;;
	*) echo "" ;;
	esac
}

remote_bucket_path() {
	local remote=$1 bucket=$2 prefix=$3
	local p="$bucket"
	[[ -n "$prefix" ]] && p="${bucket}/${prefix}"
	echo "${remote}:${p}"
}
