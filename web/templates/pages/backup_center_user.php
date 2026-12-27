<link rel="stylesheet" href="/backup-center/assets/backup-center.css">
<div class="toolbar">
	<div class="toolbar-inner">
		<div class="toolbar-buttons">
			<a class="button button-secondary button-back js-button-back" href="/list/backup/">
				<i class="fas fa-arrow-left icon-blue"></i><?= tohtml(_("Back")) ?>
			</a>
		</div>
	</div>
</div>
<div class="container units">
	<div class="hbc-wrap" id="hbc-user-app" data-token="<?= tohtml($_SESSION["token"]) ?>" data-user="<?= tohtml($user_plain ?? "") ?>">
		<h1 class="u-mb10">
			<i class="fas fa-cloud icon-blue"></i>
			<?= _("Backup center") ?>
			<span class="u-text-small">
				<?= tohtml(trim(@file_get_contents("/usr/local/hestia-backup-center/VERSION") ?: "0.1.0")) ?>
			</span>
		</h1>
		<p class="u-text-small u-mb20">
			<?= _("Your backups first, then your backup settings. Server-wide storage and other users are not shown here.") ?>
		</p>

		<div class="hbc-restore-status u-mb20" id="hbc-user-restore-status" hidden aria-live="polite">
			<strong id="hbc-user-restore-status-title"><?= _("Restore status") ?></strong>
			<p class="u-mb0 u-text-small" id="hbc-user-restore-status-text"></p>
		</div>

		<section class="u-mb20" id="hbc-user-backups">
			<h2 class="u-text-large u-mb10"><?= _("Your backups") ?></h2>
			<p class="u-text-small u-mb10" id="hbc-user-backup-count"></p>
			<h3 class="u-text-small u-mb10"><?= _("Full tar backups") ?></h3>
			<div id="hbc-user-full-table" class="hbc-users-wrap u-mb20">…</div>
			<h3 class="u-text-small u-mb10"><?= _("Incremental restic snapshots") ?></h3>
			<div id="hbc-user-restic-table" class="hbc-users-wrap">…</div>
		</section>

		<section class="u-mb20" id="hbc-user-settings">
			<h2 class="u-text-large u-mb10"><?= _("Backup settings") ?></h2>
			<div class="hbc-summary u-mb20">
				<dl id="hbc-user-summary">…</dl>
			</div>

			<form id="hbc-user-form" class="hbc-form-grid">
				<div class="form-group">
					<label class="form-label u-flex" style="gap:0.5rem;align-items:center;">
						<input type="checkbox" id="hbc-user-use-default" name="use_server_default" value="1">
						<?= _("Use server default full backup schedule") ?>
					</label>
				</div>

				<div class="hbc-user-sched-block">
					<p class="form-label u-mb10"><?= _("Full backup schedule") ?></p>
					<p class="u-text-small u-mb10" id="hbc-user-sched-human"></p>
					<div class="hbc-sched-stack">
						<div class="form-group u-mb0">
							<label class="form-label u-text-small" for="hbc-user-mode"><?= _("Schedule type") ?></label>
							<select class="form-select hbc-input-compact" id="hbc-user-mode" name="schedule_mode">
								<option value="daily"><?= _("Daily") ?></option>
								<option value="weekly"><?= _("Weekly") ?></option>
								<option value="interval"><?= _("Every N days") ?></option>
							</select>
						</div>
						<div class="form-group u-mb0">
							<label class="form-label u-text-small" for="hbc-user-hour"><?= _("Hour") ?></label>
							<select class="form-select hbc-input-compact" id="hbc-user-hour" name="schedule_hour"></select>
						</div>
						<div class="form-group u-mb0" id="hbc-user-weekday-wrap">
							<label class="form-label u-text-small" for="hbc-user-weekday"><?= _("Weekday") ?></label>
							<select class="form-select hbc-input-compact" id="hbc-user-weekday" name="schedule_weekday">
								<option value="0"><?= _("Sunday") ?></option>
								<option value="1"><?= _("Monday") ?></option>
								<option value="2"><?= _("Tuesday") ?></option>
								<option value="3"><?= _("Wednesday") ?></option>
								<option value="4"><?= _("Thursday") ?></option>
								<option value="5"><?= _("Friday") ?></option>
								<option value="6"><?= _("Saturday") ?></option>
							</select>
						</div>
						<div class="form-group u-mb0" id="hbc-user-interval-wrap" hidden>
							<label class="form-label u-text-small" for="hbc-user-interval"><?= _("Days between full backups") ?></label>
							<input class="form-control hbc-input-compact" type="number" id="hbc-user-interval" name="schedule_interval_days" min="1" max="90" value="7">
						</div>
					</div>
				</div>

				<div class="hbc-grid-2">
					<div class="form-group">
						<label class="form-label" for="hbc-user-keep"><?= _("Full backups kept") ?></label>
						<input class="form-control" type="number" id="hbc-user-keep" name="keep_backups" min="0" max="99">
						<p class="u-text-small u-mb0"><?= _("How many full .tar backups Hestia keeps for your account.") ?></p>
					</div>
					<div class="form-group" id="hbc-user-incr-wrap">
						<label class="form-label" for="hbc-user-incr"><?= _("Incremental (restic)") ?></label>
						<select class="form-select" id="hbc-user-incr" name="backups_incremental">
							<option value="yes"><?= _("yes") ?></option>
							<option value="no"><?= _("no") ?></option>
						</select>
					</div>
				</div>
				<div class="form-group u-mb0">
					<button type="submit" class="button button-secondary" id="hbc-user-save">
						<i class="fas fa-floppy-disk"></i> <?= _("Save") ?>
					</button>
					<a href="/list/backup/" class="button button-secondary u-ml10">
						<i class="fas fa-archive"></i> <?= _("Back to backups") ?>
					</a>
				</div>
			</form>
			<pre class="hbc-log" id="hbc-user-log" hidden></pre>
		</section>

		<details class="hbc-setup-guide u-mb20">
			<summary><?= _("Server incremental schedule") ?></summary>
			<p class="u-text-small u-mt10 u-mb0" id="hbc-user-incr-schedule-note" data-hbc-schedule-hook="incremental-user" aria-live="polite"></p>
		</details>
	</div>
</div>
<script src="/backup-center/assets/backup-center-user.js" defer></script>
