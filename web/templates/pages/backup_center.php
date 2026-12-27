<link rel="stylesheet" href="/backup-center/assets/backup-center.css">

<div class="toolbar">
	<div class="toolbar-inner">
		<div class="toolbar-buttons">
			<a class="button button-secondary button-back js-button-back" href="/list/backup/">
				<i class="fas fa-arrow-left icon-blue"></i><?= tohtml(_("Back")) ?>
			</a>
		</div>
		<div class="toolbar-buttons">
			<span class="u-text-small" id="hbc-version">
				<i class="fas fa-cloud icon-blue"></i>
				hestia-backup-center
				<?= tohtml(trim(@file_get_contents("/usr/local/hestia-backup-center/VERSION") ?: "0.1.0")) ?>
			</span>
		</div>
	</div>
</div>

<div class="container units">
	<div class="hbc-wrap" id="hbc-app" data-token="<?= htmlentities($_SESSION["token"] ?? "") ?>"
		data-remote-warn-en="<?= htmlentities(_("Changing the remote name leaves the old rclone remote on the server. Remove unused remotes on the Status tab or CLI: v-backup-center-remove-remote")) ?>"
		data-remote-same-en="<?= htmlentities(_("Saving updates the existing remote with this name; a new stanza is created only when the name changes.")) ?>">

		<ol class="hbc-steps">
			<li class="is-active" data-step="users"><i class="fas fa-users"></i> <?= _("Users") ?></li>
			<li data-step="backups"><i class="fas fa-archive"></i> <?= _("User backups") ?></li>
			<li data-step="status"><i class="fas fa-gauge"></i> <?= _("Status") ?></li>
			<li data-step="r2"><i class="fas fa-plug"></i> <?= _("Cloudflare R2") ?></li>
			<li data-step="schedule"><i class="fas fa-clock"></i> <?= _("Schedule") ?></li>
			<li data-step="retention"><i class="fas fa-layer-group"></i> <?= _("Retention") ?></li>
		</ol>

		<section class="hbc-panel is-active" data-panel="users">
			<h1 class="u-mb10"><i class="fas fa-users icon-green"></i> <?= _("Per-user full backups") ?></h1>
			<p class="u-mb10 u-text-small"><?= _("Per-user full schedule + BACKUPS_INCREMENTAL toggle. Incremental cron is server-wide (Status tab).") ?></p>
			<p class="u-mb10 u-text-small"><?= _("Backup now runs a stock Hestia full tar (v-backup-user) for the selected users, one after another. Schedule and due time are ignored. Dry-run orchestrator stays a preview only.") ?></p>
			<div class="hbc-actions u-mb15">
				<button type="button" class="button button-secondary" id="hbc-refresh-users">
					<i class="fas fa-rotate"></i> <?= _("Refresh users") ?>
				</button>
				<button type="button" class="button" id="hbc-save-all-users" disabled>
					<i class="fas fa-floppy-disk"></i> <?= _("Save all changed") ?>
				</button>
				<button type="button" class="button button-secondary" id="hbc-run-dry">
					<i class="fas fa-eye"></i> <?= _("Dry-run orchestrator") ?>
				</button>
				<label class="hbc-select-all u-text-small">
					<input type="checkbox" id="hbc-select-all-users"> <?= _("Select all") ?>
				</label>
				<button type="button" class="button" id="hbc-backup-now">
					<i class="fas fa-box-archive"></i> <?= _("Backup now") ?>
				</button>
			</div>
			<div class="hbc-users-wrap" id="hbc-users-table">…</div>
			<div class="hbc-backup-now-status" id="hbc-backup-now-status" hidden></div>
			<pre class="hbc-log" id="hbc-users-log" hidden></pre>
		</section>

		<section class="hbc-panel" data-panel="backups">
			<h1 class="u-mb10"><i class="fas fa-archive icon-orange"></i> <?= _("User backups") ?></h1>
			<p class="u-mb10 u-text-small"><?= _("All panel users with their latest full tar and incremental restic snapshot. Open a user to list every backup. Restore is available only while logged in as that user, using stock Hestia restore.") ?></p>
			<input type="hidden" id="hbc-restore-user" value="">
			<div class="hbc-toolbar u-mb15">
				<button type="button" class="button button-secondary" id="hbc-restore-refresh">
					<i class="fas fa-rotate"></i> <?= _("Refresh users") ?>
				</button>
			</div>
			<div id="hbc-restore-users-wrap" class="hbc-users-wrap u-mb15">
				<p class="u-text-small">…</p>
			</div>
			<div id="hbc-restore-detail" class="hbc-restore-detail u-mb15" hidden>
				<div class="hbc-toolbar u-mb10">
					<button type="button" class="button button-secondary" id="hbc-restore-back">
						<i class="fas fa-arrow-left"></i> <?= _("All users") ?>
					</button>
					<span class="u-text-large" id="hbc-restore-detail-title"></span>
				</div>
				<div id="hbc-restore-lists" class="hbc-restore-lists">
					<h2 class="u-text-large u-mb10"><?= _("Full tar backups") ?></h2>
					<div id="hbc-restore-full-table" class="hbc-users-wrap u-mb20">…</div>
					<h2 class="u-text-large u-mb10"><?= _("Incremental restic snapshots") ?></h2>
					<div id="hbc-restore-restic-table" class="hbc-users-wrap">…</div>
				</div>
			</div>
			<pre class="hbc-log" id="hbc-restore-log" hidden></pre>
		</section>

		<section class="hbc-panel" data-panel="status">
			<h1 class="u-mb10"><i class="fas fa-cloud icon-blue"></i> <?= _("Remote backup center") ?></h1>
			<p class="u-mb20 u-text-small">
				<?= _("Cloud storage, schedule, and incremental backups at a glance.") ?>
			</p>
			<div id="hbc-status-summary" class="hbc-summary" aria-live="polite">…</div>
			<div class="hbc-actions">
				<button type="button" class="button button-secondary" id="hbc-refresh-status">
					<i class="fas fa-rotate"></i> <?= _("Refresh") ?>
				</button>
				<button type="button" class="button" id="hbc-test-btn">
					<i class="fas fa-vial"></i> <?= _("Test R2 connection") ?>
				</button>
				<button type="button" class="button button-secondary" id="hbc-check-update-btn">
					<i class="fas fa-cloud-arrow-down"></i> <?= tohtml(_("Check for updates")) ?>
				</button>
				<button type="button" class="button" id="hbc-install-update-btn">
					<i class="fas fa-download"></i> <?= tohtml(_("Install update")) ?>
				</button>
			</div>
			<div id="hbc-test-result" class="hbc-log hbc-log--error" hidden></div>
			<div id="hbc-update-result" class="hbc-log" hidden></div>

			<details class="hbc-setup-guide u-mb20">
				<summary class="u-text-large"><i class="fas fa-book icon-orange"></i> <?= _("First-time setup (R2)") ?></summary>
				<div class="hbc-note u-mt10">
					<p><strong><?= _("Required on tab Cloudflare R2") ?>:</strong></p>
					<ul class="u-text-small">
						<li><?= _("S3 endpoint") ?> — <code>https://&lt;account-id&gt;.r2.cloudflarestorage.com</code></li>
						<li><?= _("Bucket") ?> — <code>my-backups-bucket</code></li>
						<li><?= _("Access key ID") ?> — <code>R2_ACCESS_KEY_ID</code></li>
						<li><?= _("Secret access key") ?> — <code>••••••••</code> (<?= _("shown once when you save") ?>)</li>
						<li><?= _("rclone remote name") ?> — <code>r2hestia</code> (<?= _("letters, digits, _ -") ?>)</li>
					</ul>
					<p class="u-text-small u-mt10"><strong><?= _("Optional") ?>:</strong> <?= _("Prefix (folder in bucket), e.g.") ?> <code>backups</code> — <?= _("empty = bucket root") ?>.</p>
					<p class="u-text-small u-mt10"><strong><?= _("This module does not ask for") ?>:</strong>
						<?= _("Cloudflare dashboard password; separate Account ID field (only inside endpoint URL); manual rclone.conf edits; restic repo password (Hestia creates per-user restic.conf).") ?>
					</p>
					<p class="u-text-small u-mt10"><?= _("After R2: set schedule, retention, incremental on this page; per-user overrides on Users tab.") ?></p>
				</div>
			</details>

			<details class="hbc-setup-guide u-mb20" id="hbc-restic-panel">
				<summary class="u-text-large"><i class="fas fa-history icon-blue"></i> <?= _("Incremental (restic)") ?></summary>
				<div class="u-mt10">
					<p class="u-text-small u-mb10 hbc-note">
						<strong><?= tohtml(_("Full (tar)")) ?></strong> — <?= tohtml(_("archives in R2, downloaded as files from Backups.")) ?>
						<strong><?= tohtml(_("Incremental (restic)")) ?></strong> — <?= tohtml(_("separate snapshots, not a .tar chain. Restore a snapshot from Backups → Incremental (v-restore-user-restic), or from the user Backup Center.")) ?>
						<?= tohtml(_("Restic cleanup is forget --prune after each v-backup-user-restic, using the keep fields below (-1 disables a rule).")) ?>
					</p>
					<p class="u-text-small u-mb10 hbc-note">
						<strong><?= tohtml(_("Keep full (Retention tab)")) ?></strong> = <?= tohtml(_("full tar copies only (BACKUPS= in packages, rclone).")) ?>
						<strong><?= tohtml(_("Keep incremental")) ?></strong> = <?= tohtml(_("SNAPSHOTS / KEEP_DAILY… in restic.conf (below). This is separate from the full-tar count.")) ?>
					</p>
					<p class="u-text-small"><?= tohtml(_("Incremental (restic) backups normally run once per day on a single server-wide schedule for all users with incremental enabled. The exact day and time come from the live restic cron on this server (shown below), not from the Schedule tab — that tab only controls full .tar backups.")) ?></p>
					<p class="u-text-small u-mb10 hbc-incremental-schedule-note" id="hbc-incremental-schedule-note" data-hbc-schedule-hook="incremental" aria-live="polite">…</p>
					<div id="hbc-restic-summary" class="hbc-summary u-mb10">…</div>
					<form id="hbc-incremental-form" class="form u-mb10">
						<div class="form-group">
							<label class="form-label" for="hbc-incr-enabled"><?= _("Server incremental (BACKUP_INCREMENTAL)") ?></label>
							<select class="form-control" id="hbc-incr-enabled" name="enable">
								<option value="yes"><?= _("Enabled") ?></option>
								<option value="no"><?= _("Disabled") ?></option>
							</select>
						</div>
						<div id="hbc-incr-fields">
							<div class="form-group">
								<label class="form-label" for="hbc-restic-repo"><?= _("Repository (Hestia v_repo)") ?></label>
								<input class="form-control" type="text" id="hbc-restic-repo" name="repo" placeholder="rclone:remote:bucket/prefix/restic">
								<p class="u-text-small"><?= _("For R2 after module setup use suggested path or same bucket with a /restic suffix. Per-user repos: REPO/username.") ?></p>
								<label class="u-text-small"><input type="checkbox" id="hbc-use-suggested-repo" name="use_suggested_repo"> <?= _("Use suggested repo from R2 state") ?></label>
							</div>
							<div class="form-group u-mb10">
								<label class="form-label" for="hbc-snapshots"><?= _("Snapshots (keep-last)") ?></label>
								<input class="form-control" type="text" id="hbc-snapshots" name="snapshots" value="7">
							</div>
							<div class="hbc-grid-2">
								<div class="form-group">
									<label class="form-label" for="hbc-keep-daily"><?= _("Keep daily") ?></label>
									<input class="form-control" type="text" id="hbc-keep-daily" name="keep_daily" value="7">
								</div>
								<div class="form-group">
									<label class="form-label" for="hbc-keep-weekly"><?= _("Keep weekly") ?></label>
									<input class="form-control" type="text" id="hbc-keep-weekly" name="keep_weekly" value="4">
								</div>
								<div class="form-group">
									<label class="form-label" for="hbc-keep-monthly"><?= _("Keep monthly") ?></label>
									<input class="form-control" type="text" id="hbc-keep-monthly" name="keep_monthly" value="6">
								</div>
								<div class="form-group">
									<label class="form-label" for="hbc-keep-yearly"><?= _("Keep yearly") ?></label>
									<input class="form-control" type="text" id="hbc-keep-yearly" name="keep_yearly" value="1">
								</div>
							</div>
							<p class="u-text-small u-mb10"><?= _("-1 disables a keep rule (same as Server → Configure → Incremental).") ?></p>
						</div>
						<label class="u-text-small u-mb10"><input type="checkbox" id="hbc-ensure-cron-on-save" checked> <?= _("Ensure daily v-backup-users-restic cron after save") ?></label>
						<div class="hbc-actions">
							<button type="submit" class="button" id="hbc-save-incremental">
								<i class="fas fa-save"></i> <?= _("Save incremental settings") ?>
							</button>
							<button type="button" class="button button-secondary" id="hbc-ensure-restic">
								<i class="fas fa-calendar-plus"></i> <?= _("Ensure restic cron only") ?>
							</button>
						</div>
					</form>
					<pre class="hbc-log" id="hbc-restic-log" hidden></pre>
				</div>
			</details>

			<details class="hbc-update-box u-mb20" id="hbc-auto-update-panel">
				<summary class="u-text-large"><i class="fas fa-rotate icon-blue"></i> <?= tohtml(_("Module updates")) ?></summary>
				<div class="u-mt10">
					<p class="u-text-small u-mb10"><?= tohtml(_("Check for updates compares this install with the latest public GitHub release or v* tag. Install update downloads that version. Saved R2 settings, retention, and schedules are not rewritten.")) ?></p>
					<form id="hbc-auto-update-form" class="form u-mb10">
						<div class="form-group">
							<label class="form-label" for="hbc-auto-update"><?= tohtml(_("Automatic updates")) ?></label>
							<select class="form-control" id="hbc-auto-update" name="enabled">
								<option value="no"><?= tohtml(_("Off (manual check and install only)")) ?></option>
								<option value="yes"><?= tohtml(_("On (install a newer GitHub release when found)")) ?></option>
							</select>
							<p class="u-text-small"><?= tohtml(_("Default is Off. When On, a daily cron checks GitHub and installs a newer tag if one exists. When Off, only Check for updates and Install update are used.")) ?></p>
						</div>
						<button type="submit" class="button button-secondary" id="hbc-save-auto-update">
							<i class="fas fa-save"></i> <?= tohtml(_("Save automatic update setting")) ?>
						</button>
					</form>
					<pre class="hbc-log" id="hbc-auto-update-log" hidden></pre>
				</div>
			</details>

			<details class="hbc-setup-guide u-mb20" id="hbc-technical-details">
				<summary class="u-text-large"><i class="fas fa-code icon-blue"></i> <?= _("Technical details") ?></summary>
				<div class="u-mt10">
					<div id="hbc-status-technical" class="hbc-summary">…</div>
					<div class="hbc-remotes-list" id="hbc-remotes-panel" hidden>
						<strong><?= _("Module rclone remotes") ?></strong>
						<p class="u-text-small u-mb10"><?= _("Only remotes registered by this module can be deleted here.") ?></p>
						<ul id="hbc-remotes-list"></ul>
					</div>
					<button type="button" class="hbc-details-toggle" id="hbc-toggle-json" aria-expanded="false">
						<?= _("Show raw JSON") ?>
					</button>
					<pre class="hbc-json" id="hbc-status-json" hidden>…</pre>
				</div>
			</details>

			<p class="u-mt20">
				<button type="button" class="button" data-hbc-next="r2"><?= _("Configure R2") ?> <i class="fas fa-arrow-right"></i></button>
			</p>
		</section>

		<section class="hbc-panel" data-panel="r2">
			<h1 class="u-mb10"><i class="fas fa-plug icon-orange"></i> <?= tohtml(_("Connect Cloudflare R2")) ?></h1>
			<p class="u-text-small"><?= tohtml(_("Secrets are passed once to a root CLI via a mode-0600 temp file; they are not shown again in the panel after save.")) ?></p>
			<p class="hbc-note"><?= tohtml(_("Saving updates the existing remote with this name; a new rclone stanza is created only when the name changes.")) ?></p>
			<details class="hbc-setup-guide" open>
				<summary><?= tohtml(_("Private R2 setup (required)")) ?></summary>
				<div class="u-mt10">
					<p class="u-text-small"><?= tohtml(_("In Cloudflare: create a bucket and do NOT enable public access. Do not attach a public r2.dev URL to backup data — backups must stay private (S3 API + keys only).")) ?></p>
					<p class="u-text-small"><?= tohtml(_("Create an R2 API token limited to this bucket (Object Read & Write). Paste Access Key ID and Secret here. The module does not use your Cloudflare account password.")) ?></p>
					<p class="u-text-small"><?= tohtml(_("The rclone stanza uses provider Cloudflare and no S3 ACL header (R2 rejects acl=private on upload). Privacy comes from bucket settings and token scope, not from a public URL.")) ?></p>
					<p class="u-text-small u-mt10"><strong><?= tohtml(_("Fill in this form")) ?>:</strong></p>
					<ul class="u-text-small">
						<li><?= tohtml(_("S3 endpoint")) ?> — <code>https://&lt;account-id&gt;.r2.cloudflarestorage.com</code></li>
						<li><?= tohtml(_("Bucket name")) ?></li>
						<li><?= tohtml(_("Access key ID + secret access key (R2 token)")) ?></li>
						<li><?= tohtml(_("Optional prefix (folder inside bucket, e.g. backups)")) ?></li>
						<li><?= tohtml(_("rclone remote name (default r2hestia)")) ?></li>
					</ul>
					<p class="u-text-small u-mt10"><strong><?= tohtml(_("Do not fill / not needed")) ?>:</strong></p>
					<ul class="u-text-small">
						<li><?= tohtml(_("Separate Account ID field (only inside the endpoint URL)")) ?></li>
						<li><?= tohtml(_("Cloudflare dashboard login password")) ?></li>
						<li><?= tohtml(_("Public bucket URL or r2.dev link for backups")) ?></li>
						<li><?= tohtml(_("Manual rclone.conf edits or restic repository password (Hestia sets per-user restic.conf)")) ?></li>
					</ul>
				</div>
			</details>
			<p class="u-mb10 u-text-small" id="hbc-remote-warn" hidden></p>
			<form id="hbc-r2-form" class="form">
				<div class="form-group">
					<label class="form-label" for="hbc-remote"><?= tohtml(_("rclone remote name")) ?></label>
					<input class="form-control" type="text" id="hbc-remote" name="remote" value="r2hestia" required pattern="[A-Za-z0-9_-]+">
					<p class="u-text-small"><?= tohtml(_("Recommended default: r2hestia. Letters, digits, underscore, hyphen only.")) ?></p>
				</div>
				<div class="form-group">
					<label class="form-label" for="hbc-endpoint"><?= tohtml(_("S3 endpoint (R2)")) ?></label>
					<input class="form-control" type="url" id="hbc-endpoint" name="endpoint" required placeholder="https://&lt;accountid&gt;.r2.cloudflarestorage.com">
					<p class="u-text-small"><?= tohtml(_("From Cloudflare R2 → bucket → S3 API. Format: https://&lt;account-id&gt;.r2.cloudflarestorage.com (not a public r2.dev host).")) ?></p>
				</div>
				<div class="form-group">
					<label class="form-label" for="hbc-bucket"><?= tohtml(_("Bucket")) ?></label>
					<input class="form-control" type="text" id="hbc-bucket" name="bucket" required>
					<p class="u-text-small"><?= tohtml(_("Exact bucket name. Bucket must remain private (no public access in Cloudflare).")) ?></p>
				</div>
				<div class="hbc-prefix-picker" id="hbc-prefix-picker" hidden>
					<label class="form-label" for="hbc-prefix-select"><?= tohtml(_("Folder prefix in bucket")) ?></label>
					<select class="form-control" id="hbc-prefix-select"></select>
					<p class="u-text-small"><?= tohtml(_("Or enter a new prefix below:")) ?></p>
					<input class="form-control u-mt10" type="text" id="hbc-prefix-new" name="prefix_new" placeholder="backups">
				</div>
				<div class="form-group">
					<label class="form-label" for="hbc-prefix"><?= tohtml(_("Prefix (path)")) ?></label>
					<input class="form-control" type="text" id="hbc-prefix" name="prefix" placeholder="backups">
					<p class="u-text-small"><?= tohtml(_("Optional subfolder for all backup objects (full tar and restic). Empty = bucket root.")) ?></p>
				</div>
				<div class="form-group">
					<label class="form-label" for="hbc-access-key"><?= tohtml(_("Access key ID")) ?></label>
					<input class="form-control" type="text" id="hbc-access-key" name="access_key" required autocomplete="off">
					<p class="u-text-small"><?= tohtml(_("From R2 API token (Object Read & Write on this bucket). Re-enter on save if you change keys.")) ?></p>
				</div>
				<div class="form-group">
					<label class="form-label" for="hbc-secret"><?= tohtml(_("Secret access key")) ?></label>
					<input class="form-control" type="password" id="hbc-secret" name="secret" required autocomplete="new-password">
					<p class="u-text-small"><?= tohtml(_("Shown once when the token is created; required each time you save new credentials.")) ?></p>
				</div>
				<div class="hbc-actions">
					<button type="button" class="button button-secondary" id="hbc-list-prefixes-btn">
						<i class="fas fa-folder-tree"></i> <?= tohtml(_("Load folders")) ?>
					</button>
					<button type="submit" class="button" id="hbc-save-r2"><i class="fas fa-save"></i> <?= tohtml(_("Save & register backup host")) ?></button>
				</div>
				<p class="u-text-small"><?= tohtml(_("Save registers Hestia BACKUP_SYSTEM=rclone and v-add-backup-host. Does not overwrite saved values until you submit the form.")) ?></p>
			</form>
			<pre class="hbc-log" id="hbc-r2-log" hidden></pre>
		</section>

		<section class="hbc-panel" data-panel="schedule">
			<h1 class="u-mb10"><i class="fas fa-clock icon-blue"></i> <?= _("Backup schedule") ?></h1>
			<p class="u-mb10 u-text-small"><?= _("Server default full schedule: stored in policy-default.json. Cron runs v-backup-center-run hourly (marked hestia-backup-center) — not v-backup-users.") ?></p>
			<p class="u-mb10 u-text-small hbc-note"><?= _("Per-user overrides: Users tab. Users with custom full schedules still need BACKUPS&gt;0 in user.conf. Restic-only users may set BACKUPS=0 to skip full tar.") ?></p>
			<form id="hbc-schedule-form" class="form">
				<div class="form-group">
					<label class="form-label" for="hbc-schedule-mode"><?= _("Schedule type") ?></label>
					<select class="form-control" id="hbc-schedule-mode" name="schedule_mode">
						<option value="daily"><?= _("Daily") ?></option>
						<option value="weekly"><?= _("Weekly") ?></option>
						<option value="interval"><?= _("Every N days") ?></option>
					</select>
				</div>
				<div class="form-group" id="hbc-schedule-weekday-wrap" hidden>
					<label class="form-label" for="hbc-schedule-weekday"><?= _("Weekday") ?></label>
					<select class="form-control" id="hbc-schedule-weekday" name="schedule_weekday">
						<option value="0"><?= _("Sunday") ?></option>
						<option value="1"><?= _("Monday") ?></option>
						<option value="2"><?= _("Tuesday") ?></option>
						<option value="3"><?= _("Wednesday") ?></option>
						<option value="4"><?= _("Thursday") ?></option>
						<option value="5"><?= _("Friday") ?></option>
						<option value="6"><?= _("Saturday") ?></option>
					</select>
				</div>
				<div class="form-group" id="hbc-schedule-interval-wrap" hidden>
					<label class="form-label" for="hbc-schedule-interval"><?= _("Days between full backups") ?></label>
					<input class="form-control" type="number" id="hbc-schedule-interval" name="schedule_interval_days" min="1" max="90" value="7">
				</div>
				<div class="form-group">
					<label class="form-label" for="hbc-schedule-hour"><?= _("Hour (server local time, 0–23)") ?></label>
					<select class="form-control" id="hbc-schedule-hour" name="schedule_hour"></select>
				</div>
				<button type="submit" class="button"><i class="fas fa-calendar-check"></i> <?= _("Apply schedule") ?></button>
			</form>
			<pre class="hbc-log" id="hbc-schedule-log" hidden></pre>
		</section>

		<section class="hbc-panel" data-panel="retention">
			<h1 class="u-mb10"><i class="fas fa-layer-group icon-purple"></i> <?= _("Retention (BACKUPS=)") ?></h1>
			<p class="u-mb10 u-text-small"><?= _("Sets how many full backups Hestia keeps per user (BACKUPS= in every hosting package). This is a count, not days.") ?></p>
			<p class="u-mb10 u-text-small hbc-note"><?= tohtml(_("This count applies only to full tar archives in R2. Older full archives are removed by stock v-backup-user when the limit is exceeded. Restic snapshots are configured on Status → Incremental (SNAPSHOTS, KEEP_DAILY…).")) ?></p>
			<form id="hbc-retention-form" class="form">
				<div class="form-group">
					<label class="form-label" for="hbc-retention"><?= _("Number of full backups kept per user") ?></label>
					<input class="form-control" type="number" id="hbc-retention" name="retention" min="1" max="99" value="7" required>
				</div>
				<button type="submit" class="button"><i class="fas fa-check"></i> <?= _("Apply retention") ?></button>
			</form>
			<pre class="hbc-log" id="hbc-retention-log" hidden></pre>
		</section>
	</div>
</div>

<script src="/backup-center/assets/backup-center.js" defer></script>
