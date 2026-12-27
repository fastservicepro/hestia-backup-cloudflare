# Operations — hestia-backup-center

Module version: **0.3.22**. Paths below are the post-`install.sh` layout on a Hestia server.

---

## Cron

`hestiaweb` crontab.

### Full-backup orchestrator (marker `hestia-backup-center`)

Typical line (`orchestrator_cron` in `policy-default.json`, default hourly):

```text
0 * * * * sudo /usr/local/hestia/bin/v-backup-center-run # hestia-backup-center
```

`ensure_orchestrator_cron` removes other `v-backup-users` lines that do **not** contain `v-backup-users-restic`, so full backups are not doubled.

### Restic (marker `hestia-backup-center-restic`)

Typical line:

```text
0 3 * * * sudo /usr/local/hestia/bin/v-backup-center-run-restic # hestia-backup-center-restic
```

Installed by `v-backup-center-ensure-restic-cron` or `v-backup-center-set-incremental --ensure-cron`.

### Automatic updates (marker `hestia-backup-center-autoupdate`)

Default: **off**. No cron line is installed until an administrator turns automatic updates on.

When on:

```text
20 4 * * * sudo /usr/local/hestia/bin/v-backup-center-auto-update-run # hestia-backup-center-autoupdate
```

The job checks the latest public GitHub Release or newest `v*` tag and installs only when that version is newer. Turning the setting off removes this cron line. The setting lives in `auto-update.json` and does not rewrite R2, retention, or backup schedules.

### After a Hestia upgrade

`hooks/post_install.sh` restores symlinks and the menu button. If a module-marked cron still has `v-backup-users` and no `v-backup-center-run`, it tries `v-backup-center-set-schedule --preset daily_4am` as a best-effort repair.

---

## Logs

| Path | Contents |
|------|----------|
| `/var/log/hestia-backup-center/backup-center.log` | Module `log_msg` lines |
| `/var/log/hestia-backup-center/backup-now.log` | Output from a **Backup now** run (`v-backup-user`) |
| `/var/log/hestia-backup-center/install-update.log` | Last `install-remote.sh` output from panel or auto-update |
| Hestia logs | Stock `v-backup-user` / restore output |

---

## Dry-run and manual run

```bash
sudo /usr/local/hestia/bin/v-backup-center-run --dry-run
sudo /usr/local/hestia/bin/v-backup-center-run --user LOGIN
sudo /usr/local/hestia/bin/v-backup-center-backup-now --users LOGIN --yes
sudo /usr/local/hestia/bin/v-backup-center-backup-now --all --yes
sudo /usr/local/hestia/bin/v-backup-center-backup-now-status
```

**Dry-run orchestrator** stays a preview. **Backup now** is a real sequential run of stock `v-backup-user`. It ignores schedule due time. Selected users are backed up even when **All off** is set, unless Hestia itself refuses the backup.

A second orchestrator without `--user` returns lock code 9. Lockfile: `/usr/local/hestia/data/hestia-backup-center/.run.lock`. **Backup now** uses the same lock so it does not overlap a scheduled full run.

If **`BACKUP_SYSTEM`** is empty, the orchestrator exits with `ok:true` and `skipped:"no BACKUP_SYSTEM"`.

---

## Status JSON

```bash
sudo /usr/local/hestia/bin/v-backup-center-status
sudo /usr/local/hestia/bin/v-backup-center-policy-get --all-effective
sudo /usr/local/hestia/bin/v-backup-center-check-update
sudo /usr/local/hestia/bin/v-backup-center-auto-update-get
sudo /usr/local/hestia/bin/v-backup-center-test-due-logic
```

`v-backup-center-check-update` compares the installed `VERSION` with the latest public GitHub Release, or the newest `v*` tag when no Release exists.

Panel **Install update** runs `v-backup-center-install-update`. If the HTTP request times out, the panel polls `v-backup-center-update-status` until the job finishes.

`install-remote.sh` must fetch the requested tag even when `/usr/local/src/hestia-backup-cloudflare` is a shallow clone created with `git clone --branch OLD_TAG --depth 1`. That clone pins `remote.origin.fetch` to the original tag. The installer rewrites the fetch refspec, fetches the requested tag, and reclones if the existing tree cannot be updated.

---

## Full-backup due logic

Implemented in `user_full_is_due` in `lib/policy.sh`.

- Uses the user’s **effective** cron (default or override).
- Compares **`last_full_at`** in `run-state.json` with the current schedule slot in the **server local timezone**.
- Daily: due when now is at or after today’s HH:MM and the last full is missing or older than that slot.
- Weekly: slot is the most recent matching weekday at HH:MM.
- Other cron shapes: due if last is missing or at least 23 hours have passed.

The orchestrator is hourly because due is evaluated on each run.

---

## Restore

User restore does **not** call `v-restore-user` directly and does not override Hestia `UDIR`. It queues:

- full tar: `v-schedule-user-restore USER BACKUP.tar`
- restic: `v-schedule-user-restore-restic USER SNAPSHOT`

`v-backup-center-restore-status --user USER` reads `restore-jobs/USER.json` and Hestia queue/process/log state for that user only. A tar name that does not start with `USER.` is treated as idle.

Admin Backup Center lists backups and does not start restore.

---

## R2 / rclone failures

`v-backup-center-test` runs list, probe upload, and delete.

- **403 on upload, list OK** — often an rclone stanza with `acl = private`. Repair with `v-backup-center-configure-rclone --repair-host` or save R2 again in the wizard.
- **General 403** — check the R2 token, endpoint `https://<account_id>.r2.cloudflarestorage.com`, and key validity.

---

## Uninstall leftovers

`uninstall.sh` removes module CLI symlinks listed in the script, sudoers, web links, the hook block, the auto-update cron line, and the module directory. `--purge` also deletes module data and logs. rclone stanzas, Hestia backup hosts, and unmarked cron lines stay until removed by hand.

---

## Security notes

- R2 secrets stay in `/root/.config/rclone/rclone.conf` (0600) and in a temporary 0600 file during save.
- `hestiaweb` may run only the sudoers commands listed for the module.
- User API is limited to the session login; in look mode it uses the viewed user, matching stock `/list/backup/`. Admin API is admin without look.
- Automatic updates stay off until an administrator enables them.
