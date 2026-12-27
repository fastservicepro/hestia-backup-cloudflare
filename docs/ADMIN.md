# Administrator guide — hestia-backup-center

Module version for this document: **0.3.23**.

Access: Hestia **admin** account, not **look** mode. URL: **`/backup-center/`**. From the backup list: **Backups** → **Backup center**.

The wizard tabs are **Users**, **User backups**, **Status**, **Cloudflare R2**, **Schedule**, and **Retention**. The first page is **Users** (per-user backup settings). **User backups** lists archives only. Restore from the admin Backup Center is disabled. Restore runs while logged in as that user, through the stock Hestia restore queue.

The panel UI is English only.

---

## Cloudflare R2 and rclone

1. **`v-backup-center-configure-rclone`** accepts JSON (`remote`, `access_key`, `secret`, `endpoint`, `bucket`, optional `prefix`) on stdin or `--json-file` (mode **0600**).
2. It writes an S3 stanza with **provider = Cloudflare** in `/root/.config/rclone/rclone.conf`, records the remote in `state.json`, calls **`v-add-backup-host rclone`**, and sets **`BACKUP_SYSTEM=rclone`**.
3. Secrets are not stored in the panel. PHP writes a temporary `0600` file for the root CLI and strips `secret` from the API response.
4. **`--repair-host`** repairs the stanza for R2 without new keys (`repair_rclone_stanza_r2`: removes `acl = private`, adds `no_check_bucket`) and recreates the backup host from `state.json`.
5. Default remote name in the form: **`r2hestia`**. Saving the same name updates that stanza. A new stanza appears only for a different name. Remove unused module remotes from **Status** or `v-backup-center-remove-remote`.

**Test R2 connection** runs `v-backup-center-test`. **Load folders** runs `v-backup-center-list-prefixes`.

`v-backup-center-remove-remote REMOTE` deletes a stanza only when the remote is listed in `module_remotes` / active `state.json`.

---

## Two retention settings

| Type | Where | What it keeps | Hestia mechanism |
|------|--------|----------------|------------------|
| **Full tar** | **Retention (BACKUPS=)** / `v-backup-center-set-retention N` | Number of **full** `.tar` files per user | **`BACKUPS=`** in each `data/packages/*.pkg`; also `retention.json` |
| **Per-user full (optional)** | **Users** Keep column / user UI | Override for one user | `v-backup-center-policy-set --user … --keep-backups N` → `BACKUPS` in `user.conf` |
| **Incremental (restic)** | **Incremental (restic)** on **Status** / `v-backup-center-set-incremental` | Restic snapshots | `v-add-backup-host-restic` → `/usr/local/hestia/conf/restic.conf` |

Restic prune is stock `v-backup-user-restic` (`forget --prune` after backup). Incremental restore stays on **Backups → Incremental** (`v-restore-user-restic`) or the user Backup Center queue (`v-schedule-user-restore-restic`).

---

## Full backup schedule

Server default file: `/usr/local/hestia/data/hestia-backup-center/policies/policy-default.json`.

The **Schedule** tab and user schedule forms show calendar fields (`schedule_mode`, hour, weekday, interval) derived from the saved preset/cron. Display does not rewrite stored policies.

`v-backup-center-set-schedule` or `v-backup-center-policy-set --default` updates the preset/cron and, through **`ensure_orchestrator_cron`**, installs this `hestiaweb` crontab line:

```text
<orchestrator_cron> sudo /usr/local/hestia/bin/v-backup-center-run # hestia-backup-center
```

Per-user files live in `policies/users/<user>.json`. `--use-server-default` removes the override.

A full backup runs when `BACKUPS>0`, the user is not suspended, and the due logic matches the current slot. See [`OPERATIONS.md`](OPERATIONS.md).

---

## User backups tab

`v-backup-center-list-restore-users` lists panel users with the latest full tar and restic snapshot. Opening a user calls `v-backup-center-list-user-backups`, which reads stock `v-list-user-backups` (and restic list). Counts match Hestia **Backups**.

There is no Restore button on this admin tab.

---

## Status tab

**Status** opens with a short summary: version, cloud storage, rclone, default full schedule, full backups kept, incremental on/off, and automatic updates. **Refresh**, **Test R2 connection**, **Check for updates**, and **Install update** stay on this page.

These blocks stay collapsed until opened:

- **First-time setup (R2)**
- **Incremental (restic)** — server-wide restic settings
- **Module updates** — automatic update setting
- **Technical details** — backup host, cron lines, restic repository, keep rules, module remotes, and raw JSON

---

## Updates

On **Status**:

1. **Check for updates** runs `v-backup-center-check-update` against the public GitHub repository.
2. **Install update** runs `v-backup-center-install-update`, which calls `install-remote.sh`. That installer resolves the latest GitHub Release or the newest `v*` tag, never floating `main`.
3. **Automatic updates** is **Off** by default. Save **On** only if this server should install a newer GitHub tag by itself. Save **Off** to keep updates manual.

Saved R2 data, retention, and schedules stay in `/usr/local/hestia/data/hestia-backup-center/`. An update replaces module files only.

CLI:

```bash
sudo /usr/local/hestia/bin/v-backup-center-check-update
sudo /usr/local/hestia/bin/v-backup-center-install-update
sudo /usr/local/hestia/bin/v-backup-center-auto-update-get
sudo /usr/local/hestia/bin/v-backup-center-auto-update-set --no
sudo /usr/local/hestia/bin/v-backup-center-auto-update-set --yes
```

A server on 0.3.16 or 0.3.17 needs one SSH install of the current tag with the GitHub `install-remote.sh` one-liner. After that, panel **Install update** and optional automatic updates work.

---

## Users tab and orchestrator

**Users** is the first admin tab.

- Table: select, user, **BACKUPS**, **Incremental**, server-default flag, schedule, keep, **Last full**, **Backup now** status.
- **Select all** and per-user checkboxes choose who to back up.
- **Backup now** asks for confirmation, then runs stock `v-backup-user LOGIN` for each selected user, one after another. Schedule and due time are ignored. A user with **All off** can still be backed up when selected. Status per user is queued, running, success, or error.
- **Save** → `v-backup-center-policy-set`.
- **Dry-run orchestrator** → `v-backup-center-run --dry-run` (preview only; it does not start backups).
- Force one full backup (root CLI): `v-backup-center-run --user USERNAME`.
- Panel **Backup now** → `v-backup-center-backup-now --json-file PATH --yes`, then `v-backup-center-backup-now-status`. The starter clears the panel `sudo` identity and detaches the worker so the sequential `v-backup-user` run continues after the HTTP request ends.

---

## Data on disk

```
/usr/local/hestia/data/hestia-backup-center/
  policies/
    policy-default.json
    users/
  state.json
  retention.json
  run-state.json
  auto-update.json
  restore-jobs/
  backup-now-job.json
```

`auto-update.json` stores `{"enabled": false}` until an administrator changes it. `restore-jobs/<user>.json` holds restore status for that account only. `backup-now-job.json` holds the latest **Backup now** job and per-user status.

---

## Sudo and API

- `/etc/sudoers.d/hestia-backup-center` — `hestiaweb` only, matching `api.php` / `user-api.php`.
- Admin API: `/backup-center/api.php` (admin without look).
- User API: `/backup-center/user-api.php`. Admin without look receives 403 `use admin api`. In look mode the API uses the looked-at user.

---

## After a Hestia upgrade

`/usr/local/hestia-backup-center/hooks/post_install.sh` restores CLI/web symlinks and the **Backup center** button. Module code in `/usr/local/hestia-backup-center` is not replaced by a Hestia upgrade; reinstall or update the module for that.
