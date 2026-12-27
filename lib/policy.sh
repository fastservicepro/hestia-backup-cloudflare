#!/usr/bin/env bash
# Per-user full backup policies (v0.2+)
set -o pipefail

BC_POLICIES="${BC_POLICIES:-$BC_DATA/policies}"
BC_POLICY_DEFAULT="${BC_POLICY_DEFAULT:-$BC_POLICIES/policy-default.json}"
BC_POLICY_USERS="${BC_POLICY_USERS:-$BC_POLICIES/users}"
BC_RUN_STATE="${BC_RUN_STATE:-$BC_DATA/run-state.json}"
ORCHESTRATOR_CMD="${ORCHESTRATOR_CMD:-sudo /usr/local/hestia/bin/v-backup-center-run-orchestrator}"
RESTIC_CRON_CMD="${RESTIC_CRON_CMD:-sudo /usr/local/hestia/bin/v-backup-center-run-restic}"
RESTIC_CRON_MARKER="hestia-backup-center-restic"

ensure_policy_layout() {
	# Guard: never call write_policy_default from here (bash stack overflow → SIGSEGV).
	if [[ -n "${_BC_ENSURE_POLICY_LAYOUT:-}" ]]; then
		return 0
	fi
	_BC_ENSURE_POLICY_LAYOUT=1
	mkdir -p "$BC_POLICY_USERS"
	chmod 700 "$BC_POLICIES" 2>/dev/null || true
	if [[ -f "$BC_POLICY_DEFAULT" ]] && ! python3 - "$BC_POLICY_DEFAULT" <<'PY' >/dev/null 2>&1
import json, sys
json.load(open(sys.argv[1], encoding="utf-8"))
PY
	then
		rm -f "$BC_POLICY_DEFAULT"
	fi
	if [[ ! -f "$BC_POLICY_DEFAULT" ]]; then
		_POLICY_JSON='{"schedule_preset":"daily_4am","schedule_cron":"0 4 * * *","orchestrator_cron":"0 * * * *","restic_cron":"0 3 * * *","restic_cron_preset":"daily_3am"}'
		python3 - "$BC_POLICY_DEFAULT" "$_POLICY_JSON" <<'PY'
import json, os, sys
path, raw = sys.argv[1], sys.argv[2]
data = json.loads(raw)
os.makedirs(os.path.dirname(path), exist_ok=True)
with open(path, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2)
    f.write("\n")
PY
		chmod 640 "$BC_POLICY_DEFAULT"
	fi
	unset _BC_ENSURE_POLICY_LAYOUT
}

write_policy_default() {
	local json=$1
	mkdir -p "$BC_POLICY_USERS"
	python3 - "$BC_POLICY_DEFAULT" "$json" <<'PY'
import json, os, sys
path, raw = sys.argv[1], sys.argv[2]
data = json.loads(raw) if raw.strip() else {}
os.makedirs(os.path.dirname(path), exist_ok=True)
with open(path, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2)
    f.write("\n")
PY
	chmod 640 "$BC_POLICY_DEFAULT"
}

read_policy_default() {
	ensure_policy_layout
	if [[ -f "$BC_POLICY_DEFAULT" ]]; then
		cat "$BC_POLICY_DEFAULT"
	else
		echo '{"schedule_preset":"daily_4am","schedule_cron":"0 4 * * *","orchestrator_cron":"0 * * * *"}'
	fi
}

read_user_policy_file() {
	local user=$1
	local f="$BC_POLICY_USERS/${user}.json"
	if [[ -f "$f" ]]; then
		cat "$f"
	else
		echo '{}'
	fi
}

write_user_policy_file() {
	local user=$1
	local json=$2
	ensure_policy_layout
	local f="$BC_POLICY_USERS/${user}.json"
	local patch
	patch=$(mktemp)
	chmod 600 "$patch"
	printf '%s\n' "$json" >"$patch"
	python3 - "$f" "$patch" <<'PY'
import json, os, sys
out_path, in_path = sys.argv[1], sys.argv[2]
with open(in_path, encoding="utf-8") as f:
    data = json.load(f)
os.makedirs(os.path.dirname(out_path), exist_ok=True)
with open(out_path, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2)
    f.write("\n")
PY
	rm -f "$patch"
	chmod 640 "$f"
}

remove_user_policy_file() {
	local user=$1
	rm -f "$BC_POLICY_USERS/${user}.json"
}

list_hestia_users() {
	local udir="${HESTIA_DIR:-/usr/local/hestia}/data/users"
	[[ -d "$udir" ]] || return 0
	for d in "$udir"/*; do
		[[ -d "$d" ]] || continue
		basename "$d"
	done
}

user_conf_field() {
	local user=$1
	local key=$2
	local f="${HESTIA_DIR:-/usr/local/hestia}/data/users/${user}/user.conf"
	[[ -f "$f" ]] || return 0
	grep -E "^${key}=" "$f" 2>/dev/null | head -n1 | cut -d= -f2- | tr -d "'\"" || true
}

user_backups_enabled() {
	local user=$1
	local n
	n=$(user_conf_field "$user" BACKUPS)
	[[ -n "$n" ]] && [[ "$n" =~ ^[0-9]+$ ]] && [[ "$n" -gt 0 ]]
}

effective_user_policy_json() {
	local user=$1
	python3 - "$BC_POLICY_DEFAULT" "$BC_POLICY_USERS" "$user" <<'PY'
import json, os, sys

def load(path, default=None):
    if not os.path.isfile(path):
        return default if default is not None else {}
    with open(path, encoding="utf-8") as f:
        return json.load(f)

default_path, users_dir, user = sys.argv[1:4]
default = load(default_path, {
    "schedule_preset": "daily_4am",
    "schedule_cron": "0 4 * * *",
    "orchestrator_cron": "0 * * * *",
})
override = load(os.path.join(users_dir, f"{user}.json"), {})

use_default = override.get("use_server_default", True)
if use_default is False or override.get("use_server_default") is False:
    cron = override.get("schedule_cron") or ""
    preset = override.get("schedule_preset") or ""
    keep = override.get("keep_backups")
    out = {
        "use_server_default": False,
        "schedule_preset": preset or None,
        "schedule_cron": cron,
        "schedule_mode": override.get("schedule_mode"),
        "schedule_hour": override.get("schedule_hour"),
        "schedule_weekday": override.get("schedule_weekday"),
        "schedule_interval_days": override.get("schedule_interval_days"),
        "keep_backups": keep,
        "backups_disabled": override.get("backups_disabled"),
        "source": "user",
    }
else:
    out = {
        "use_server_default": True,
        "schedule_preset": default.get("schedule_preset"),
        "schedule_cron": default.get("schedule_cron", "0 4 * * *"),
        "schedule_mode": default.get("schedule_mode"),
        "schedule_hour": default.get("schedule_hour"),
        "schedule_weekday": default.get("schedule_weekday"),
        "schedule_interval_days": default.get("schedule_interval_days"),
        "keep_backups": default.get("keep_backups"),
        "backups_disabled": override.get("backups_disabled"),
        "source": "server_default",
    }
print(json.dumps(out))
PY
}

all_users_status_json() {
	python3 - "$BC_POLICY_DEFAULT" "$BC_POLICY_USERS" "$BC_RUN_STATE" "${HESTIA_DIR:-/usr/local/hestia}" <<'PY'
import glob, json, os, re, sys

default_path, users_dir, run_state_path, hestia_dir = sys.argv[1:5]
users_root = os.path.join(hestia_dir, "data", "users")

def load(path, default=None):
    if not os.path.isfile(path):
        return default if default is not None else {}
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default if default is not None else {}

def conf_field(user, key):
    path = os.path.join(users_root, user, "user.conf")
    if not os.path.isfile(path):
        return ""
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            if line.startswith(key + "="):
                m = re.match(r"[^=]+='([^']*)'", line.strip())
                if m:
                    return m.group(1)
    return ""

default = load(default_path, {})
run_state = load(run_state_path, {})
rows = []
if os.path.isdir(users_root):
    for name in sorted(os.listdir(users_root)):
        upath = os.path.join(users_root, name)
        if not os.path.isdir(upath):
            continue
        override = load(os.path.join(users_dir, name + ".json"), {})
        use_default = override.get("use_server_default", True)
        if use_default is False or override.get("use_server_default") is False:
            eff = {
                "use_server_default": False,
                "schedule_preset": override.get("schedule_preset"),
                "schedule_cron": override.get("schedule_cron", ""),
                "schedule_mode": override.get("schedule_mode"),
                "schedule_hour": override.get("schedule_hour"),
                "schedule_weekday": override.get("schedule_weekday"),
                "schedule_interval_days": override.get("schedule_interval_days"),
                "keep_backups": override.get("keep_backups"),
                "backups_disabled": override.get("backups_disabled"),
                "source": "user",
            }
        else:
            eff = {
                "use_server_default": True,
                "schedule_preset": default.get("schedule_preset"),
                "schedule_cron": default.get("schedule_cron", "0 4 * * *"),
                "schedule_mode": default.get("schedule_mode"),
                "schedule_hour": default.get("schedule_hour"),
                "schedule_weekday": default.get("schedule_weekday"),
                "schedule_interval_days": default.get("schedule_interval_days"),
                "keep_backups": default.get("keep_backups"),
                "backups_disabled": override.get("backups_disabled"),
                "source": "server_default",
            }
        suspended = conf_field(name, "SUSPENDED")
        rows.append({
            "user": name,
            "suspended": suspended,
            "backups": conf_field(name, "BACKUPS"),
            "backups_incremental": conf_field(name, "BACKUPS_INCREMENTAL"),
            "backups_disabled": override.get("backups_disabled"),
            "policy_override": override if override else None,
            "effective": eff,
            "last_full_at": (run_state.get("users") or {}).get(name),
        })
print(json.dumps(rows))
PY
}

user_panel_fields_json() {
	local user=$1
	python3 - "$BC_POLICY_USERS" "$BC_RUN_STATE" "${HESTIA_DIR:-/usr/local/hestia}" "$user" <<'PY'
import json, os, re, sys

users_dir, run_state_path, hestia_dir, user = sys.argv[1:5]
users_root = os.path.join(hestia_dir, "data", "users")

def load(path, default=None):
    if not os.path.isfile(path):
        return default if default is not None else {}
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default if default is not None else {}

def conf_field(uname, key):
    path = os.path.join(users_root, uname, "user.conf")
    if not os.path.isfile(path):
        return ""
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            if line.startswith(key + "="):
                m = re.match(r"[^=]+='([^']*)'", line.strip())
                if m:
                    return m.group(1)
    return ""

def hestia_conf(key):
    path = os.path.join(hestia_dir, "conf", "hestia.conf")
    if not os.path.isfile(path):
        return ""
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            if line.startswith(key + "="):
                m = re.match(r"[^=]+='([^']*)'", line.strip())
                if m:
                    return m.group(1)
    return ""

run_state = load(run_state_path, {})
last_full = (run_state.get("users") or {}).get(user)
out = {
    "backups": conf_field(user, "BACKUPS"),
    "backups_incremental": conf_field(user, "BACKUPS_INCREMENTAL"),
    "last_full_at": last_full,
    "server_incremental_enabled": hestia_conf("BACKUP_INCREMENTAL") or "no",
}
print(json.dumps(out))
PY
}

read_run_state_json() {
	if [[ -f "$BC_RUN_STATE" ]]; then
		cat "$BC_RUN_STATE"
	else
		echo '{"users":{}}'
	fi
}

record_user_full_run() {
	local user=$1
	local ts
	ts=$(date -Iseconds 2>/dev/null || date '+%Y-%m-%dT%H:%M:%S')
	python3 - "$BC_RUN_STATE" "$user" "$ts" <<'PY'
import json, os, sys
path, user, ts = sys.argv[1:4]
data = {}
if os.path.isfile(path):
    try:
        data = json.load(open(path, encoding="utf-8"))
    except Exception:
        data = {}
users = data.get("users") or {}
users[user] = ts
data["users"] = users
data["last_orchestrator_at"] = ts
os.makedirs(os.path.dirname(path), exist_ok=True)
with open(path, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2)
    f.write("\n")
PY
}

user_full_is_due() {
	local user=$1
	local eff last verdict
	eff=$(effective_user_policy_json "$user")
	last=$(python3 - "$BC_RUN_STATE" "$user" <<'PY'
import json, os, sys
path, user = sys.argv[1:3]
if not os.path.isfile(path):
    print("")
    sys.exit(0)
d = json.load(open(path, encoding="utf-8"))
print((d.get("users") or {}).get(user, ""))
PY
)
	verdict=$(python3 - "$eff" "$last" <<'PY'
import json, sys
from datetime import datetime, timedelta

eff = json.loads(sys.argv[1])
last_s = (sys.argv[2] if len(sys.argv) > 2 else "").strip()
cron = (eff.get("schedule_cron") or "").strip()
mode = (eff.get("schedule_mode") or "").strip().lower()
interval_days = eff.get("schedule_interval_days")
hour_i = eff.get("schedule_hour")
now = datetime.now().astimezone()

def parse_last():
    if not last_s:
        return None
    try:
        last = datetime.fromisoformat(last_s.replace("Z", "+00:00"))
    except Exception:
        return None
    if last.tzinfo is None:
        return last.replace(tzinfo=now.tzinfo)
    return last.astimezone(now.tzinfo)

last = parse_last()

def cron_due():
    parts = cron.split()
    if len(parts) != 5:
        return False
    minute, hour, dom, month, dow = parts
    try:
        h_i, m_i = int(hour), int(minute)
    except ValueError:
        return False
    if dom == "*" and month == "*":
        if dow == "*":
            slot = now.replace(hour=h_i, minute=m_i, second=0, microsecond=0)
            if now >= slot:
                return last is None or last < slot
        else:
            try:
                target_dow = int(dow)
            except ValueError:
                target_dow = 0
            py_dow = 6 if target_dow == 0 else (target_dow - 1) % 7
            days_back = (now.weekday() - py_dow) % 7
            slot = (now - timedelta(days=days_back)).replace(
                hour=h_i, minute=m_i, second=0, microsecond=0
            )
            if now >= slot:
                return last is None or last < slot
    else:
        return last is None or (now - last) >= timedelta(hours=23)
    return False

due = False
if mode == "interval" and interval_days:
    try:
        n = int(interval_days)
        h = int(hour_i) if hour_i is not None else 2
    except (TypeError, ValueError):
        n = 0
        h = 2
    if 1 <= n <= 90:
        slot = now.replace(hour=h, minute=0, second=0, microsecond=0)
        if now >= slot:
            if last is None or (now - last) >= timedelta(days=n):
                due = True
elif cron:
    due = cron_due()
print("yes" if due else "no")
PY
)
	[[ "$verdict" == "yes" ]]
}

acquire_run_lock() {
	local lockfile="${BC_DATA}/.run.lock"
	if [[ -f "$lockfile" ]]; then
		local pid
		pid=$(cat "$lockfile" 2>/dev/null || true)
		if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
			return 1
		fi
	fi
	echo $$ >"$lockfile"
	return 0
}

release_run_lock() {
	rm -f "${BC_DATA}/.run.lock"
}

find_restic_cron_line() {
	read_hestiaweb_crontab | grep -F "$RESTIC_CRON_MARKER" | head -n1 || true
}

_restic_cron_schedule_from_crontab() {
	local existing
	existing=$(read_hestiaweb_crontab)
	python3 - "$existing" "$RESTIC_CRON_MARKER" <<'PY'
import re, sys

text, marker = sys.argv[1], sys.argv[2]
cron_re = re.compile(
    r"^([0-9*/,-]+\ +[0-9*/,-]+\ +[0-9*/,-]+\ +[0-9*/,-]+\ +[0-9*/,-]+)\ +"
)
for ln in text.splitlines():
    s = ln.strip()
    if not s or s.startswith("#"):
        continue
    if marker in ln or "v-backup-users-restic" in ln:
        m = cron_re.match(s)
        if m:
            print(m.group(1))
            raise SystemExit(0)
raise SystemExit(1)
PY
}

ensure_restic_cron() {
	local schedule=${1:-0 3 * * *}
	local existing new_body line
	existing=$(read_hestiaweb_crontab)
	line="$schedule $RESTIC_CRON_CMD # $RESTIC_CRON_MARKER"
	new_body=$(python3 - "$existing" "$line" "$RESTIC_CRON_MARKER" <<'PY'
import sys
text, new_line, marker = sys.argv[1], sys.argv[2], sys.argv[3]
lines = [ln.rstrip("\n") for ln in text.splitlines()]
filtered = []
for ln in lines:
    if marker in ln:
        continue
    if "v-backup-users-restic" in ln:
        continue
    if ln.strip():
        filtered.append(ln)
filtered.append(new_line)
print("\n".join(filtered))
if filtered:
    print()
PY
)
	write_hestiaweb_crontab "$new_body"
}

# Replace stock v-backup-users-restic cron with module wrapper (schedule unchanged).
migrate_restic_cron_to_wrapper() {
	local existing schedule
	existing=$(read_hestiaweb_crontab)
	if echo "$existing" | grep -F "$RESTIC_CRON_MARKER" | grep -Fq "v-backup-center-run-restic"; then
		return 0
	fi
	schedule=$(_restic_cron_schedule_from_crontab 2>/dev/null || true)
	if [[ -z "$schedule" ]]; then
		schedule=$(python3 -c "import json; print(json.load(open('$BC_POLICY_DEFAULT')).get('restic_cron','0 3 * * *'))" 2>/dev/null || echo "0 3 * * *")
	fi
	ensure_restic_cron "$schedule"
}

ensure_orchestrator_cron() {
	local schedule=${1:-0 * * * *}
	local existing new_body line
	existing=$(read_hestiaweb_crontab)
	line="$schedule $ORCHESTRATOR_CMD # $CRON_MARKER"
	new_body=$(python3 - "$existing" "$line" "$CRON_MARKER" <<'PY'
import sys
text, new_line, marker = sys.argv[1], sys.argv[2], sys.argv[3]
lines = [ln.rstrip("\n") for ln in text.splitlines()]
filtered = []
for ln in lines:
    if ln.rstrip().endswith("# " + marker):
        continue
    if "v-backup-users" in ln and "v-backup-users-restic" not in ln:
        continue
    if ln.strip():
        filtered.append(ln)
filtered.append(new_line)
print("\n".join(filtered))
if filtered:
    print()
PY
)
	write_hestiaweb_crontab "$new_body"
}

migrate_v01_schedule_to_policy() {
	local state="$BC_DATA/state.json"
	[[ -f "$state" ]] || return 0
	python3 - "$state" "$BC_POLICY_DEFAULT" <<'PY'
import json, os, sys
state_path, default_path = sys.argv[1:3]
try:
    st = json.load(open(state_path, encoding="utf-8"))
except Exception:
    sys.exit(0)
preset = (st.get("schedule_preset") or "").strip()
cron = (st.get("schedule_cron") or "").strip()
presets = {
    "daily_2am": "0 2 * * *",
    "daily_3am": "0 3 * * *",
    "daily_4am": "0 4 * * *",
    "weekly_sun_2am": "0 2 * * 0",
    "weekly_sun_3am": "0 3 * * 0",
}
if preset and not cron:
    cron = presets.get(preset, "0 4 * * *")
if not cron:
    cron = "0 4 * * *"
if not preset:
    preset = "daily_4am"
data = {}
if os.path.isfile(default_path):
    try:
        data = json.load(open(default_path, encoding="utf-8"))
    except Exception:
        data = {}
data.setdefault("schedule_preset", preset)
data.setdefault("schedule_cron", cron)
data.setdefault("orchestrator_cron", "0 * * * *")
os.makedirs(os.path.dirname(default_path), exist_ok=True)
with open(default_path, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2)
    f.write("\n")
PY
}
