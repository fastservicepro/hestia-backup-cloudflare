# hestia-backup-cloudflare

**Version 0.3.22** (see [`VERSION`](VERSION))

Third-party add-on for [Hestia Control Panel](https://hestiacp.com/). It helps you point Hestia at **Cloudflare R2** (via **rclone**), run **scheduled full user backups** (stock `v-backup-user` tar uploads), manage **incremental restic** settings (stock Hestia CLIs), and restore a user account through Hestia’s own restore queue.

## What it does

- **Wizard UI** — admin `/backup-center/` opens on **Users**, then **User backups**, **Status**, **Cloudflare R2**, **Schedule**, and **Retention**. End users `/backup-center/my/` see the backup list first, then backup settings. The panel is English only.
- **R2 / rclone** — writes an rclone stanza, registers `v-add-backup-host`, sets `BACKUP_SYSTEM=rclone`; secrets are not stored in the panel.
- **Full backups** — hourly `v-backup-center-run` cron (marker `hestia-backup-center`) runs per-user full backups when their policy says they are due (not bulk `v-backup-users`). On **Users**, **Backup now** runs stock `v-backup-user` for selected users, one after another.
- **Policies** — server default plus per-user JSON under `/usr/local/hestia/data/hestia-backup-center/`. Schedule screens show the calendar fields (daily / weekly / every N days) from the saved policy or the server default. Opening the UI does not rewrite stored policies.
- **Retention** — sets `BACKUPS=` in all packages (full tar count); separate from restic keep rules.
- **Incremental** — wrappers around `v-add-backup-host-restic` and optional restic cron (marker `hestia-backup-center-restic`).
- **Backup lists** — full tar names and counts come from stock `v-list-user-backups`, matching the Hestia **Backups** screen.
- **Restore** — admin **User backups** is list-only. A restore runs only while logged in as that user (or while an admin is in **look** mode for that user) and queues stock `v-schedule-user-restore` / `v-schedule-user-restore-restic`. Restore status is stored and shown per account.
- **Updates** — admin **Check for updates** and **Install update**. **Automatic updates** default to off.

## How it fits Hestia

The module **does not replace** Hestia’s **Backups** screens: download tar, restore, exclusions, and **Backups → Incremental** stay stock. It adds a **Backup center** button on the backup list toolbar (next to create/exclusions when the template allows) and a `post_install` hook so links survive Hestia upgrades.

When an administrator uses Hestia **look** mode, `/backup-center/my/` and `user-api.php` follow `$_SESSION["look"]`, the same account shown on `/list/backup/`. Restore status for that viewed user does not show another account’s job.

## Requirements

- Hestia on Debian/Ubuntu, install as **root**.
- `install.sh` may install: `rclone`, `python3`, `rsync`, `curl`, `ca-certificates`.

## Install

After cloning [hestia-backup-cloudflare](https://github.com/fastservicepro/hestia-backup-cloudflare), copy the tree to the server and run:

```bash
bash /path/to/hestia-backup-cloudflare/install.sh
```

`install.sh` installs the module under **`/usr/local/hestia-backup-center`** (fixed path used by Hestia hooks and CLI), plus symlinks, sudoers, web routes, and the Hestia hook. It **does not** configure R2 credentials, retention, schedules, or cron — use **Backup center** in the panel or the `v-backup-center-*` CLI after install. Automatic updates stay off.

Optional one-liner (`install-remote.sh` clones the **latest GitHub Release**, or the newest `v*` tag when no Release exists; it never installs floating `main`):

```bash
curl -fsSL https://raw.githubusercontent.com/fastservicepro/hestia-backup-cloudflare/v0.3.22/install-remote.sh | bash
```

Pin a specific release: `HESTIA_BACKUP_CENTER_REF=v0.3.22 bash install-remote.sh` or `--ref TAG`.

To upgrade an existing install from the panel, use **Status → Check for updates** and **Install update**, or run as root:

```bash
bash /usr/local/hestia-backup-center/install-remote.sh
```

That upgrade replaces module files only. It does not rewrite saved R2 settings, retention, or schedules.

A server on 0.3.16 or 0.3.17 needs one SSH install of this tag. Those builds cannot finish **Install update**: 0.3.16 requires an executable `install-remote.sh` that Git does not set, and 0.3.17 reuses a shallow clone pinned to an older tag. Run the GitHub installer, not the local copy:

```bash
curl -fsSL https://raw.githubusercontent.com/fastservicepro/hestia-backup-cloudflare/v0.3.22/install-remote.sh | bash
```

After that, panel **Install update** can fetch later tags.

## Uninstall

```bash
bash /usr/local/hestia-backup-center/uninstall.sh
bash /usr/local/hestia-backup-center/uninstall.sh --purge
```

Removes module files, symlinks, sudoers, hook block, auto-update cron, and menu button. `--purge` also deletes module data and logs. It does **not** remove rclone stanzas, Hestia backup hosts, or cron lines you added outside the module markers — review `crontab -u hestiaweb -l` if needed.

## Documentation

- [`docs/ADMIN.md`](docs/ADMIN.md) — admin Backup Center
- [`docs/USER.md`](docs/USER.md) — user Backup Center, look mode, restore
- [`docs/OPERATIONS.md`](docs/OPERATIONS.md) — cron, due logic, update checks

## License

MIT — see [LICENSE](LICENSE). Not affiliated with hestiacp.com.
