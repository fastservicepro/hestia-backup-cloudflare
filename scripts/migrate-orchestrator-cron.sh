#!/usr/bin/env bash
# Rewrite hestia-backup-center orchestrator cron to v-backup-center-run-orchestrator (schedule unchanged).
set -euo pipefail
MODULE="${MODULE:-/usr/local/hestia-backup-center}"
# shellcheck source=/dev/null
source "$MODULE/lib/common.sh"
# shellcheck source=/dev/null
source "$MODULE/lib/hestia_helpers.sh"
# shellcheck source=/dev/null
source "$MODULE/lib/policy.sh"
ORCHESTRATOR_CMD="sudo /usr/local/hestia/bin/v-backup-center-run-orchestrator"
orch=$(python3 -c "import json; print(json.load(open('$BC_POLICY_DEFAULT')).get('orchestrator_cron','0 * * * *'))" 2>/dev/null || echo "0 * * * *")
ensure_orchestrator_cron "$orch"
restic_sched=$(python3 -c "import json; print(json.load(open('$BC_POLICY_DEFAULT')).get('restic_cron','0 3 * * *'))" 2>/dev/null || echo "0 3 * * *")
if ! read_hestiaweb_crontab | grep -Fq "$RESTIC_CRON_MARKER"; then
	ensure_restic_cron "$restic_sched"
fi
find_backup_cron_line