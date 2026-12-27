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
	<div class="hbc-wrap" id="hbc-user-app" data-token="<?= tohtml($_SESSION["token"]) ?>">
		<h1 class="u-mb10">
			<i class="fas fa-cloud icon-blue"></i>
			<?= _("Backup center") ?>
			<span class="u-text-small">
				<?= tohtml(trim(@file_get_contents("/usr/local/hestia-backup-center/VERSION") ?: "0.1.0")) ?>
			</span>
		</h1>
		<p class="u-text-small u-mb20">
			<?= _("Your scheduled full backups and incremental settings. Server-wide storage and other users are not shown here.") ?>
		</p>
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
				<div class="form-group">
					<label class="form-label" for="hbc-user-preset"><?= _("Full backup schedule") ?></label>
					<select class="form-select" id="hbc-user-preset" name="preset">
						<option value="daily_2am"><?= _("Daily 02:00") ?></option>
						<option value="daily_3am"><?= _("Daily 03:00") ?></option>
						<option value="daily_4am"><?= _("Daily 04:00") ?></option>
						<option value="weekly_sun_2am"><?= _("Weekly Sun 02:00") ?></option>
						<option value="weekly_sun_3am"><?= _("Weekly Sun 03:00") ?></option>
						<option value="custom"><?= _("Custom cron") ?></option>
					</select>
				</div>
				<div class="form-group">
					<label class="form-label" for="hbc-user-cron"><?= _("Custom cron") ?></label>
					<input class="form-control" type="text" id="hbc-user-cron" name="cron" placeholder="0 4 * * *">
				</div>
				<div class="form-group">
					<label class="form-label" for="hbc-user-keep"><?= _("Full backups kept (BACKUPS)") ?></label>
					<input class="form-control" type="number" id="hbc-user-keep" name="keep_backups" min="0" max="99">
					<p class="u-text-small u-mb0"><?= _("How many full .tar backups Hestia keeps for your account.") ?></p>
				</div>
				<div class="form-group" id="hbc-user-incr-wrap">
					<label class="form-label" for="hbc-user-incr"><?= _("Incremental backups (BACKUPS_INCREMENTAL)") ?></label>
					<select class="form-select" id="hbc-user-incr" name="backups_incremental">
						<option value="yes"><?= _("yes") ?></option>
						<option value="no"><?= _("no") ?></option>
					</select>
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
	</div>
</div>
<script src="/backup-center/assets/backup-center-user.js" defer></script>