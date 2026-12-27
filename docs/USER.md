# User guide — hestia-backup-center

Module version: **0.3.22**.

## How to open

1. Sign in to Hestia as your own user (not admin).
2. Open **Backups**.
3. Click **Backup center**, or go to **`/backup-center/my/`**.

An administrator without **look** mode is sent to the admin wizard. In look mode, Backup Center shows backups and settings for the **viewed** user — the same archives as **Backups** for that account.

The page title is **Backup center** plus the module version.

---

## What you see

The page shows **Your backups** first (full tar archives and restic snapshots), then **Backup settings** (calendar full-backup schedule, keep count, incremental toggle). A **Restore status** line for **this** account appears when a restore is queued or finished. The server-wide incremental run time is under **Server incremental schedule**, collapsed at the bottom.

The summary is built from:

- the effective full-backup policy;
- fields in your `user.conf`;
- the last automated full backup from module `run-state.json`, when the orchestrator has already run `v-backup-user` for your login.

---

## What you can change

**Save** posts to `user-api.php`, which calls `v-backup-center-policy-set` / `v-backup-center-set-user-incremental`.

| UI field | Meaning |
|----------|---------|
| **Use server default full backup schedule** | Use the server schedule again and remove your override file. |
| **Full backup schedule** | Daily / Weekly / Every N days, hour, and weekday — the same calendar fields as the admin Schedule tab. |
| **Restore** | On a full tar or restic snapshot: queues stock `v-schedule-user-restore` / `v-schedule-user-restore-restic`. **Restore status** shows this account’s job (queued, stage, success, or error) and stays after reload. |
| **Full backups kept (BACKUPS)** | How many full `.tar` files Hestia keeps for your account. |
| **Incremental backups (BACKUPS_INCREMENTAL)** | `yes` / `no` — whether the server restic cron includes you. |

**Back to backups** opens `/list/backup/`.

Restore status is per user. A job for another account is not shown on your page.

---

## What you cannot see or do

- Cloudflare R2 keys, endpoint, bucket, rclone remote names.
- Other users, global package retention, server restic repository settings.
- Starting a backup from this screen. Cron or the administrator starts backups.
- Raw server JSON.
- Module updates. Only an administrator can check for updates, install an update, or change automatic updates.

If **`BACKUPS=0`**, the orchestrator does not run automatic full tar backups for the account.

If **`BACKUPS_INCREMENTAL=no`**, the server restic cron skips the account.

---

## Incremental backups

The module does not replace **Backups → Incremental**:

- snapshot listing stays there; Backup Center restore queues the same `v-schedule-user-restore-restic`;
- Hestia stores the restic repository password in `data/users/<you>/restic.conf`.

Backup Center only turns participation on or off. The administrator must enable restic on the server first.

---

## Access errors

| Situation | Response |
|-----------|----------|
| Invalid CSRF token | Reload the page and save again. |
| Admin opens `/backup-center/my/` without look | API: *use admin api* — use the admin **Backup center**. |
| Empty or invalid session login | 403 *unauthorized*. |

---

## Full backups in the Backups list

Full archives are still created by **`v-backup-user`** and stored on the configured remote. Backup Center decides **when** the orchestrator runs a backup and how many copies Hestia keeps (**BACKUPS**). Download remains on the stock **Backups** screen. The Backup Center list uses the same `v-list-user-backups` inventory.
