# hestia-backup-cloudflare

**Version 0.3.2** (see [`VERSION`](VERSION))

Third-party add-on for [Hestia Control Panel](https://hestiacp.com/). It helps you point Hestia at **Cloudflare R2** (via **rclone**), run **scheduled full user backups** (stock `v-backup-user` tar uploads), and manage **incremental restic** settings (stock Hestia CLIs).

## What it does

- **Wizard UI** — admin `/backup-center/`, end users `/backup-center/my/` (schedule overrides and incremental toggle).
- **R2 / rclone** — writes an rclone stanza, registers `v-add-backup-host`, sets `BACKUP_SYSTEM=rclone`; secrets are not stored in the panel.
- **Full backups** — hourly `v-backup-center-run` cron (marker `hestia-backup-center`) runs per-user full backups when their policy says they are due (not bulk `v-backup-users`).
- **Policies** — server default plus per-user JSON under `/usr/local/hestia/data/hestia-backup-center/`.
- **Retention** — sets `BACKUPS=` in all packages (full tar count); separate from restic keep rules.
- **Incremental** — wrappers around `v-add-backup-host-restic` and optional `v-backup-users-restic` cron (marker `hestia-backup-center-restic`).

## How it fits Hestia

The module **does not replace** Hestia’s **Backups** screens: download tar, restore, exclusions, and **Backups → Incremental** stay stock. It adds a **Backup center** button on the backup list toolbar (next to create/exclusions when the template allows) and a `post_install` hook so links survive Hestia upgrades.

## Requirements

- Hestia on Debian/Ubuntu, install as **root**.
- `install.sh` may install: `rclone`, `python3`, `rsync`, `curl`, `ca-certificates`.

## Install

After cloning [hestia-backup-cloudflare](https://github.com/fastservicepro/hestia-backup-cloudflare), copy the tree to the server and run:

```bash
bash /path/to/hestia-backup-cloudflare/install.sh
```

`install.sh` installs the module under **`/usr/local/hestia-backup-center`** (fixed path used by Hestia hooks and CLI), plus symlinks, sudoers, web routes, and the Hestia hook. It **does not** configure R2 credentials, retention, schedules, or cron — use **Backup center** in the panel or the `v-backup-center-*` CLI after install.

Optional one-liner (`install-remote.sh` clones the **latest GitHub Release** tag, not `main`):

```bash
curl -fsSL https://raw.githubusercontent.com/fastservicepro/hestia-backup-cloudflare/v0.3.2/install-remote.sh | bash
```

Pin a specific release: `HESTIA_BACKUP_CENTER_REF=v0.3.1 bash install-remote.sh` or `--ref TAG`.

## Uninstall

```bash
bash /usr/local/hestia-backup-center/uninstall.sh
bash /usr/local/hestia-backup-center/uninstall.sh --purge
```

Removes module files, symlinks, sudoers, hook block, and menu button. `--purge` also deletes module data and logs. It does **not** remove rclone stanzas, Hestia backup hosts, or cron lines you added outside the module markers — review `crontab -u hestiaweb -l` if needed.

## License

MIT — see [LICENSE](LICENSE). Not affiliated with hestiacp.com.