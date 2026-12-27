# Auto-update setting and cron. Default is off. Does not touch R2, retention, or schedules.

AUTO_UPDATE_FILE="${AUTO_UPDATE_FILE:-$BC_DATA/auto-update.json}"
AUTO_UPDATE_MARKER="hestia-backup-center-autoupdate"
AUTO_UPDATE_CMD="sudo /usr/local/hestia/bin/v-backup-center-auto-update-run"
AUTO_UPDATE_CRON="${AUTO_UPDATE_CRON:-20 4 * * *}"
UPDATE_LOCK="${UPDATE_LOCK:-$BC_DATA/.update.lock}"
UPDATE_JOB_FILE="${UPDATE_JOB_FILE:-$BC_DATA/update-job.json}"

ensure_auto_update_file() {
	mkdir -p "$BC_DATA" 2>/dev/null || true
	if [[ ! -f "$AUTO_UPDATE_FILE" ]]; then
		printf '%s\n' '{"enabled":false}' >"$AUTO_UPDATE_FILE"
		chmod 600 "$AUTO_UPDATE_FILE" 2>/dev/null || true
	fi
}

auto_update_enabled() {
	ensure_auto_update_file
	python3 - "$AUTO_UPDATE_FILE" <<'PY'
import json, sys
try:
    d = json.load(open(sys.argv[1], encoding="utf-8"))
except Exception:
    print("false")
    raise SystemExit(0)
print("true" if d.get("enabled") is True else "false")
PY
}

read_auto_update_json() {
	ensure_auto_update_file
	python3 - "$AUTO_UPDATE_FILE" <<'PY'
import json, sys
try:
    d = json.load(open(sys.argv[1], encoding="utf-8"))
except Exception:
    d = {}
enabled = d.get("enabled") is True
print(json.dumps({"enabled": enabled}, separators=(",", ":")))
PY
}

write_auto_update_enabled() {
	local enabled=$1
	ensure_auto_update_file
	python3 - "$AUTO_UPDATE_FILE" "$enabled" <<'PY'
import json, os, sys
path, flag = sys.argv[1], sys.argv[2]
enabled = flag == "true"
tmp = path + ".tmp"
with open(tmp, "w", encoding="utf-8") as f:
    json.dump({"enabled": enabled}, f, indent=2)
    f.write("\n")
os.chmod(tmp, 0o600)
os.replace(tmp, path)
PY
}

find_auto_update_cron_line() {
	read_hestiaweb_crontab | grep -F "$AUTO_UPDATE_MARKER" | head -n1 || true
}

remove_auto_update_cron() {
	local existing new_body
	existing=$(read_hestiaweb_crontab)
	new_body=$(python3 - "$existing" "$AUTO_UPDATE_MARKER" <<'PY'
import sys
text, marker = sys.argv[1], sys.argv[2]
lines = [ln.rstrip("\n") for ln in text.splitlines() if marker not in ln]
print("\n".join(lines))
if lines:
    print()
PY
)
	write_hestiaweb_crontab "$new_body"
}

ensure_auto_update_cron() {
	local existing new_body line
	existing=$(read_hestiaweb_crontab)
	line="$AUTO_UPDATE_CRON $AUTO_UPDATE_CMD # $AUTO_UPDATE_MARKER"
	new_body=$(python3 - "$existing" "$line" "$AUTO_UPDATE_MARKER" <<'PY'
import sys
text, new_line, marker = sys.argv[1], sys.argv[2], sys.argv[3]
lines = [ln.rstrip("\n") for ln in text.splitlines() if marker not in ln and ln.strip()]
lines.append(new_line)
print("\n".join(lines))
print()
PY
)
	write_hestiaweb_crontab "$new_body"
}

sync_auto_update_cron() {
	if [[ "$(auto_update_enabled)" == "true" ]]; then
		ensure_auto_update_cron
	else
		remove_auto_update_cron
	fi
}

write_update_job() {
	local state=$1
	local message=$2
	local version=${3:-}
	python3 - "$UPDATE_JOB_FILE" "$state" "$message" "$version" <<'PY'
import json, os, sys, time
path, state, message, version = sys.argv[1:5]
payload = {
    "state": state,
    "message": message,
    "version": version,
    "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
}
tmp = path + ".tmp"
with open(tmp, "w", encoding="utf-8") as f:
    json.dump(payload, f, indent=2)
    f.write("\n")
os.chmod(tmp, 0o600)
os.replace(tmp, path)
PY
}

read_update_job_json() {
	if [[ ! -f "$UPDATE_JOB_FILE" ]]; then
		printf '%s' '{"state":"idle","message":"","version":""}'
		return 0
	fi
	python3 - "$UPDATE_JOB_FILE" <<'PY'
import json, sys
try:
    d = json.load(open(sys.argv[1], encoding="utf-8"))
except Exception:
    d = {}
print(json.dumps({
    "state": d.get("state") or "idle",
    "message": d.get("message") or "",
    "version": d.get("version") or "",
    "updated_at": d.get("updated_at") or "",
}, separators=(",", ":")))
PY
}
