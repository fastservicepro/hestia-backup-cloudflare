#!/usr/bin/env bash
# Schedule helpers: daily / weekly / interval N days (+ legacy named presets)
set -o pipefail

# Resolve schedule fields → JSON object with mode, hour, weekday, interval_days, preset, cron
schedule_resolve_json() {
	local preset="${1:-}"
	local mode="${2:-}"
	local hour="${3:-}"
	local weekday="${4:-}"
	local interval_days="${5:-}"
	local custom_cron="${6:-}"
	python3 - "$preset" "$mode" "$hour" "$weekday" "$interval_days" "$custom_cron" <<'PY'
import json, re, sys

preset, mode, hour_s, dow_s, interval_s, custom_cron = sys.argv[1:7]
preset = preset.strip()
mode = mode.strip().lower()
hour_s, dow_s, interval_s, custom_cron = hour_s.strip(), dow_s.strip(), interval_s.strip(), custom_cron.strip()

LEGACY = {
    "daily_2am": ("daily", 2, None, None),
    "daily_3am": ("daily", 3, None, None),
    "daily_4am": ("daily", 4, None, None),
    "weekly_sun_2am": ("weekly", 2, 0, None),
    "weekly_sun_3am": ("weekly", 3, 0, None),
    "weekly_mon_2am": ("weekly", 2, 1, None),
    "weekly_tue_2am": ("weekly", 2, 2, None),
    "weekly_wed_2am": ("weekly", 2, 3, None),
    "weekly_thu_2am": ("weekly", 2, 4, None),
    "weekly_fri_2am": ("weekly", 2, 5, None),
    "weekly_sat_2am": ("weekly", 2, 6, None),
}

def cron_for(mode, hour, dow, interval_days):
    hour = int(hour)
    if mode == "daily":
        return f"0 {hour} * * *"
    if mode == "weekly":
        return f"0 {hour} * * {int(dow)}"
    if mode == "interval":
        # Hourly orchestrator; due logic uses interval_days
        return f"0 {hour} * * *"
    return ""

def preset_id(mode, hour, dow, interval_days):
    if mode == "daily":
        return f"daily_h{hour}"
    if mode == "weekly":
        return f"weekly_dow{int(dow)}_h{hour}"
    if mode == "interval":
        return f"interval_n{int(interval_days)}_h{hour}"
    return "custom"

out = None
if preset and preset in LEGACY:
    mode, hour, dow, interval_days = LEGACY[preset]
    out = {
        "schedule_mode": mode,
        "schedule_hour": hour,
        "schedule_cron": cron_for(mode, hour, dow, interval_days),
        "schedule_preset": preset,
    }
    if mode == "weekly":
        out["schedule_weekday"] = dow
elif preset and re.match(r"^daily_h(\d{1,2})$", preset):
    hour = int(re.match(r"^daily_h(\d{1,2})$", preset).group(1))
    if 0 <= hour <= 23:
        mode = "daily"
        out = {
            "schedule_mode": "daily",
            "schedule_hour": hour,
            "schedule_cron": cron_for("daily", hour, None, None),
            "schedule_preset": preset,
        }
elif preset and re.match(r"^weekly_dow([0-6])_h(\d{1,2})$", preset):
    m = re.match(r"^weekly_dow([0-6])_h(\d{1,2})$", preset)
    dow, hour = int(m.group(1)), int(m.group(2))
    if 0 <= hour <= 23:
        out = {
            "schedule_mode": "weekly",
            "schedule_hour": hour,
            "schedule_weekday": dow,
            "schedule_cron": cron_for("weekly", hour, dow, None),
            "schedule_preset": preset,
        }
elif preset and re.match(r"^interval_n(\d{1,2})_h(\d{1,2})$", preset):
    m = re.match(r"^interval_n(\d{1,2})_h(\d{1,2})$", preset)
    n, hour = int(m.group(1)), int(m.group(2))
    if 1 <= n <= 90 and 0 <= hour <= 23:
        out = {
            "schedule_mode": "interval",
            "schedule_hour": hour,
            "schedule_interval_days": n,
            "schedule_cron": cron_for("interval", hour, None, n),
            "schedule_preset": preset,
        }
elif mode in ("daily", "weekly", "interval"):
    hour = int(hour_s) if hour_s != "" else 2
    if not (0 <= hour <= 23):
        print(json.dumps({"error": "hour must be 0-23"}))
        sys.exit(0)
    if mode == "daily":
        pid = preset_id("daily", hour, None, None)
        out = {
            "schedule_mode": "daily",
            "schedule_hour": hour,
            "schedule_cron": cron_for("daily", hour, None, None),
            "schedule_preset": pid,
        }
    elif mode == "weekly":
        if dow_s == "":
            print(json.dumps({"error": "weekday required for weekly"}))
            sys.exit(0)
        dow = int(dow_s)
        if not (0 <= dow <= 6):
            print(json.dumps({"error": "weekday must be 0-6 (0=Sun)"}))
            sys.exit(0)
        pid = preset_id("weekly", hour, dow, None)
        out = {
            "schedule_mode": "weekly",
            "schedule_hour": hour,
            "schedule_weekday": dow,
            "schedule_cron": cron_for("weekly", hour, dow, None),
            "schedule_preset": pid,
        }
    else:
        if interval_s == "":
            print(json.dumps({"error": "interval_days required"}))
            sys.exit(0)
        n = int(interval_s)
        if not (1 <= n <= 90):
            print(json.dumps({"error": "interval_days must be 1-90"}))
            sys.exit(0)
        pid = preset_id("interval", hour, None, n)
        out = {
            "schedule_mode": "interval",
            "schedule_hour": hour,
            "schedule_interval_days": n,
            "schedule_cron": cron_for("interval", hour, None, n),
            "schedule_preset": pid,
        }
elif custom_cron:
    if not re.match(r"^[0-9*/,-]+\ +[0-9*/,-]+\ +[0-9*/,-]+\ +[0-9*/,-]+\ +[0-9*/,-]+$", custom_cron):
        print(json.dumps({"error": "invalid cron expression"}))
        sys.exit(0)
    out = {
        "schedule_mode": "custom",
        "schedule_cron": custom_cron,
        "schedule_preset": "custom",
    }
elif preset == "custom" and not custom_cron:
    print(json.dumps({"error": "cron required for custom preset"}))
    sys.exit(0)
else:
    print(json.dumps({"error": "provide preset, mode, or cron"}))
    sys.exit(0)

print(json.dumps(out))
PY
}

preset_to_cron() {
	local preset=$1
	local resolved
	resolved=$(schedule_resolve_json "$preset" "" "" "" "" "")
	if python3 -c 'import json,sys; d=json.loads(sys.argv[1]); print(d.get("error") or "")' "$resolved" | grep -q .; then
		echo ""
		return 1
	fi
	python3 -c 'import json,sys; print(json.loads(sys.argv[1]).get("schedule_cron",""))' "$resolved"
}

merge_schedule_into_policy_json() {
	local policy_json=$1
	local schedule_json=$2
	python3 - "$policy_json" "$schedule_json" <<'PY'
import json, sys

policy = json.loads(sys.argv[1]) if sys.argv[1].strip() else {}
sched = json.loads(sys.argv[2])
if sched.get("error"):
    print(json.dumps({"error": sched["error"]}))
    sys.exit(0)
for k, v in sched.items():
    if v is not None:
        policy[k] = v
# Drop stale interval field when switching away
if sched.get("schedule_mode") != "interval":
    policy.pop("schedule_interval_days", None)
if sched.get("schedule_mode") != "weekly":
    policy.pop("schedule_weekday", None)
print(json.dumps(policy))
PY
}

user_backups_disabled_in_policy() {
	local user=$1
	local f="$BC_POLICY_USERS/${user}.json"
	[[ -f "$f" ]] || return 1
	python3 - "$f" <<'PY'
import json, sys
try:
    d = json.load(open(sys.argv[1], encoding="utf-8"))
except Exception:
    sys.exit(1)
v = d.get("backups_disabled")
sys.exit(0 if v is True or str(v).lower() in ("true", "yes", "1") else 1)
PY
}
