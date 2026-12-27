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
migrate_restic_cron_to_wrapper
find_backup_cron_line
