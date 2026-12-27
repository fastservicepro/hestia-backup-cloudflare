<?php
if (!function_exists('hbc_bi')) {
	function hbc_bi(string $en, string $ru): string {
		return '<span class="hbc-bi">'
			. '<span class="hbc-bi-en" lang="en">' . tohtml($en) . '</span>'
			. '<span class="hbc-bi-ru" lang="ru">' . tohtml($ru) . '</span>'
			. '</span>';
	}
	function hbc_hint(string $en, string $ru): string {
		return '<p class="u-text-small hbc-bi-hint">' . hbc_bi($en, $ru) . '</p>';
	}
}
?>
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
		data-remote-warn-ru="<?= htmlentities('Смена имени remote оставляет старый stanza rclone на сервере. Удалите лишние remote на вкладке Status или CLI: v-backup-center-remove-remote') ?>"
		data-remote-same-en="<?= htmlentities(_('Saving updates the existing remote with this name; a new stanza is created only when the name changes.')) ?>"
		data-remote-same-ru="<?= htmlentities('Сохранение обновляет существующий remote с этим именем; новый stanza создаётся только при другом имени.') ?>">

		<ol class="hbc-steps">
			<li class="is-active" data-step="1"><i class="fas fa-gauge"></i> <?= _("Status") ?></li>
			<li data-step="2"><i class="fas fa-plug"></i> <?= _("Cloudflare R2") ?></li>
			<li data-step="3"><i class="fas fa-clock"></i> <?= _("Schedule") ?></li>
			<li data-step="4"><i class="fas fa-layer-group"></i> <?= _("Retention") ?></li>
			<li data-step="5"><i class="fas fa-users"></i> <?= _("Users") ?></li>
			<li data-step="6"><i class="fas fa-archive"></i> <?= _("User backups") ?></li>
		</ol>

		<section class="hbc-panel is-active" data-panel="1">
			<h1 class="u-mb10"><i class="fas fa-cloud icon-blue"></i> <?= _("Remote backup center") ?></h1>
			<details class="hbc-setup-guide u-mb20" open>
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
			<p class="u-mb20 u-text-small">
				<?= _("Full tar via orchestrator + incremental restic (stock CLIs). Two retention systems — see help below.") ?>
			</p>
			<div id="hbc-status-summary" class="hbc-summary" aria-live="polite">…</div>
			<div class="hbc-restic-box u-mb20" id="hbc-restic-panel">
				<h2 class="u-text-large u-mb10"><i class="fas fa-history icon-blue"></i> <?= _("Incremental (restic)") ?></h2>
				<p class="u-text-small u-mb10 hbc-note">
					<strong>Полные (tar)</strong> — архивы в R2, скачивание как файл в панели «Backups».
					<strong>Инкрементальные (restic)</strong> — отдельные снимки (snapshots), не цепочка .tar; в четверг выбираете снимок за четверг или ближайший и восстанавливаете через «Backups → Incremental» (v-restore-user-restic), а не скачивание одного tar.
					Очистка restic — <code>forget --prune</code> после каждого v-backup-user-restic по полям ниже (-1 = выкл.).
				</p>
				<p class="u-text-small u-mb10 hbc-note">
					<strong>Keep full (вкладка Retention)</strong> = только полные tar (BACKUPS= в пакетах, rclone).
					<strong>Keep incremental</strong> = SNAPSHOTS / KEEP_DAILY… в restic.conf (ниже), не путать с «2 full».
				</p>
				<?= hbc_hint(
					"Incremental (restic) backups normally run once per day on a single server-wide schedule for all users with incremental enabled. The exact day and time come from the live restic cron on this server (shown below), not from the Schedule tab — that tab only controls full .tar backups.",
					"Инкрементальные (restic) бэкапы обычно запускаются раз в сутки по одному общему расписанию на сервере для всех пользователей с включённым incremental. Точные день и время берутся из актуального restic cron (ниже), а не с вкладки Schedule — там только полные .tar бэкапы."
				) ?>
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
			<div class="hbc-actions">
				<button type="button" class="button button-secondary" id="hbc-refresh-status">
					<i class="fas fa-rotate"></i> <?= _("Refresh") ?>
				</button>
				<button type="button" class="button" id="hbc-test-btn">
					<i class="fas fa-vial"></i> <?= _("Test R2 connection") ?>
				</button>
				<button type="button" class="button button-secondary" id="hbc-check-update-btn">
					<i class="fas fa-cloud-arrow-down"></i> <?= hbc_bi("Check for updates", "Проверить обновления") ?>
				</button>
				<button type="button" class="button button-secondary" id="hbc-install-update-btn" hidden>
					<i class="fas fa-download"></i> <?= hbc_bi("Install update", "Установить обновление") ?>
				</button>
			</div>
			<div id="hbc-test-result" class="hbc-log hbc-log--error" hidden></div>
			<div id="hbc-update-result" class="hbc-log" hidden></div>
			<div class="hbc-remotes-list" id="hbc-remotes-panel" hidden>
				<strong><?= _("Module rclone remotes") ?></strong>
				<p class="u-text-small u-mb10"><?= _("Only remotes registered by this module can be deleted here.") ?></p>
				<ul id="hbc-remotes-list"></ul>
			</div>
			<button type="button" class="hbc-details-toggle" id="hbc-toggle-json" aria-expanded="false">
				<?= _("Show raw JSON") ?>
			</button>
			<pre class="hbc-json" id="hbc-status-json" hidden>…</pre>
			<p class="u-mt20">
				<button type="button" class="button" data-hbc-next="2"><?= _("Configure R2") ?> <i class="fas fa-arrow-right"></i></button>
			</p>
		</section>

		<section class="hbc-panel" data-panel="2">
			<h1 class="u-mb10"><i class="fas fa-plug icon-orange"></i> <?= hbc_bi("Connect Cloudflare R2", "Подключение Cloudflare R2") ?></h1>
			<?= hbc_hint(
				"Secrets are passed once to a root CLI via a mode-0600 temp file; they are not shown again in the panel after save.",
				"Секреты один раз передаются в root CLI через временный файл 0600; после сохранения в панели больше не отображаются."
			) ?>
			<p class="hbc-note"><?= hbc_bi(
				"Saving updates the existing remote with this name; a new rclone stanza is created only when the name changes.",
				"Сохранение обновляет существующий remote с этим именем; новый stanza rclone создаётся только при другом имени."
			) ?></p>
			<details class="hbc-bi-box" open>
				<summary><?= hbc_bi("Private R2 setup (required)", "Приватная настройка R2 (обязательно)") ?></summary>
				<div class="u-mt10">
					<?= hbc_hint(
						"In Cloudflare: create a bucket and do NOT enable public access. Do not attach a public r2.dev URL to backup data — backups must stay private (S3 API + keys only).",
						"В Cloudflare: создайте bucket и НЕ включайте публичный доступ. Не привязывайте публичный URL r2.dev к данным бэкапов — архивы должны быть только приватными (S3 API + ключи)."
					) ?>
					<?= hbc_hint(
						"Create an R2 API token limited to this bucket (Object Read & Write). Paste Access Key ID and Secret here. The module does not use your Cloudflare account password.",
						"Создайте API-токен R2 только для этого bucket (чтение и запись объектов). Вставьте Access Key ID и Secret сюда. Пароль входа в Cloudflare модулю не нужен."
					) ?>
					<?= hbc_hint(
						"The rclone stanza uses provider Cloudflare and no S3 ACL header (R2 rejects acl=private on upload). Privacy comes from bucket settings and token scope, not from a public URL.",
						"Stanza rclone: provider Cloudflare, без заголовка S3 ACL (R2 отклоняет acl=private при загрузке). Приватность — настройки bucket и scope токена, а не публичный URL."
					) ?>
					<p class="u-text-small u-mt10"><strong><?= hbc_bi("Fill in this form", "Заполните в форме") ?>:</strong></p>
					<ul class="u-text-small">
						<li><?= hbc_bi("S3 endpoint", "S3 endpoint") ?> — <code>https://&lt;account-id&gt;.r2.cloudflarestorage.com</code></li>
						<li><?= hbc_bi("Bucket name", "Имя bucket") ?></li>
						<li><?= hbc_bi("Access key ID + secret access key (R2 token)", "Access key ID + secret (токен R2)") ?></li>
						<li><?= hbc_bi("Optional prefix (folder inside bucket, e.g. backups)", "Необязательный prefix (папка в bucket, напр. backups)") ?></li>
						<li><?= hbc_bi("rclone remote name (default r2hestia)", "Имя remote rclone (по умолчанию r2hestia)") ?></li>
					</ul>
					<p class="u-text-small u-mt10"><strong><?= hbc_bi("Do not fill / not needed", "Не заполняйте / не нужно") ?>:</strong></p>
					<ul class="u-text-small">
						<li><?= hbc_bi("Separate Account ID field (only inside the endpoint URL)", "Отдельное поле Account ID (только внутри URL endpoint)") ?></li>
						<li><?= hbc_bi("Cloudflare dashboard login password", "Пароль входа в панель Cloudflare") ?></li>
						<li><?= hbc_bi("Public bucket URL or r2.dev link for backups", "Публичный URL bucket или ссылка r2.dev для бэкапов") ?></li>
						<li><?= hbc_bi("Manual rclone.conf edits or restic repository password (Hestia sets per-user restic.conf)", "Ручное редактирование rclone.conf или пароль репозитория restic (Hestia задаёт restic.conf на пользователя)") ?></li>
					</ul>
				</div>
			</details>
			<p class="u-mb10 u-text-small hbc-bi-hint" id="hbc-remote-warn" hidden></p>
			<form id="hbc-r2-form" class="form">
				<div class="form-group">
					<label class="form-label hbc-form-label" for="hbc-remote"><?= hbc_bi("rclone remote name", "Имя remote rclone") ?></label>
					<input class="form-control" type="text" id="hbc-remote" name="remote" value="r2hestia" required pattern="[A-Za-z0-9_-]+">
					<?= hbc_hint(
						"Recommended default: r2hestia. Letters, digits, underscore, hyphen only.",
						"Рекомендуется: r2hestia. Только буквы, цифры, _ и -."
					) ?>
				</div>
				<div class="form-group">
					<label class="form-label hbc-form-label" for="hbc-endpoint"><?= hbc_bi("S3 endpoint (R2)", "S3 endpoint (R2)") ?></label>
					<input class="form-control" type="url" id="hbc-endpoint" name="endpoint" required placeholder="https://&lt;accountid&gt;.r2.cloudflarestorage.com">
					<?= hbc_hint(
						"From Cloudflare R2 → bucket → S3 API. Format: https://&lt;account-id&gt;.r2.cloudflarestorage.com (not a public r2.dev host).",
						"Из Cloudflare R2 → bucket → S3 API. Формат: https://&lt;account-id&gt;.r2.cloudflarestorage.com (не публичный хост r2.dev)."
					) ?>
				</div>
				<div class="form-group">
					<label class="form-label hbc-form-label" for="hbc-bucket"><?= hbc_bi("Bucket", "Bucket") ?></label>
					<input class="form-control" type="text" id="hbc-bucket" name="bucket" required>
					<?= hbc_hint(
						"Exact bucket name. Bucket must remain private (no public access in Cloudflare).",
						"Точное имя bucket. Bucket должен оставаться приватным (без публичного доступа в Cloudflare)."
					) ?>
				</div>
				<div class="hbc-prefix-picker" id="hbc-prefix-picker" hidden>
					<label class="form-label hbc-form-label" for="hbc-prefix-select"><?= hbc_bi("Folder prefix in bucket", "Папка-prefix в bucket") ?></label>
					<select class="form-control" id="hbc-prefix-select"></select>
					<?= hbc_hint("Or enter a new prefix below:", "Или введите новый prefix ниже:") ?>
					<input class="form-control u-mt10" type="text" id="hbc-prefix-new" name="prefix_new" placeholder="backups">
				</div>
				<div class="form-group">
					<label class="form-label hbc-form-label" for="hbc-prefix"><?= hbc_bi("Prefix (path)", "Prefix (путь)") ?></label>
					<input class="form-control" type="text" id="hbc-prefix" name="prefix" placeholder="backups">
					<?= hbc_hint(
						"Optional subfolder for all backup objects (full tar and restic). Empty = bucket root.",
						"Необязательная подпапка для всех объектов бэкапа (полные tar и restic). Пусто = корень bucket."
					) ?>
				</div>
				<div class="form-group">
					<label class="form-label hbc-form-label" for="hbc-access-key"><?= hbc_bi("Access key ID", "Access key ID") ?></label>
					<input class="form-control" type="text" id="hbc-access-key" name="access_key" required autocomplete="off">
					<?= hbc_hint(
						"From R2 API token (Object Read & Write on this bucket). Re-enter on save if you change keys.",
						"Из API-токена R2 (чтение/запись объектов в этом bucket). При смене ключей введите снова при сохранении."
					) ?>
				</div>
				<div class="form-group">
					<label class="form-label hbc-form-label" for="hbc-secret"><?= hbc_bi("Secret access key", "Secret access key") ?></label>
					<input class="form-control" type="password" id="hbc-secret" name="secret" required autocomplete="new-password">
					<?= hbc_hint(
						"Shown once when the token is created; required each time you save new credentials.",
						"Показывается один раз при создании токена; нужен при каждом сохранении новых учётных данных."
					) ?>
				</div>
				<div class="hbc-actions">
					<button type="button" class="button button-secondary" id="hbc-list-prefixes-btn">
						<i class="fas fa-folder-tree"></i> <?= hbc_bi("Load folders", "Загрузить папки") ?>
					</button>
					<button type="submit" class="button" id="hbc-save-r2"><i class="fas fa-save"></i> <?= hbc_bi("Save &amp; register backup host", "Сохранить и зарегистрировать backup host") ?></button>
				</div>
				<?= hbc_hint(
					"Save registers Hestia BACKUP_SYSTEM=rclone and v-add-backup-host. Does not overwrite saved values until you submit the form.",
					"Сохранение выставляет BACKUP_SYSTEM=rclone и v-add-backup-host. Сохранённые значения не меняются, пока вы не отправите форму."
				) ?>
			</form>
			<pre class="hbc-log" id="hbc-r2-log" hidden></pre>
		</section>

		<section class="hbc-panel" data-panel="3">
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

		<section class="hbc-panel" data-panel="4">
			<h1 class="u-mb10"><i class="fas fa-layer-group icon-purple"></i> <?= _("Retention (BACKUPS=)") ?></h1>
			<p class="u-mb10 u-text-small"><?= _("Sets how many full backups Hestia keeps per user (BACKUPS= in every hosting package). This is a count, not days.") ?></p>
			<p class="u-mb10 u-text-small hbc-note">Только <strong>полные tar</strong> в R2 (старые удаляются штатным v-backup-user при превышении лимита). Снимки restic настраиваются на вкладке Status → Incremental (SNAPSHOTS, KEEP_DAILY…).</p>
			<form id="hbc-retention-form" class="form">
				<div class="form-group">
					<label class="form-label" for="hbc-retention"><?= _("Number of full backups kept per user") ?></label>
					<input class="form-control" type="number" id="hbc-retention" name="retention" min="1" max="99" value="7" required>
				</div>
				<button type="submit" class="button"><i class="fas fa-check"></i> <?= _("Apply retention") ?></button>
			</form>
			<pre class="hbc-log" id="hbc-retention-log" hidden></pre>
		</section>

		<section class="hbc-panel" data-panel="5">
			<h1 class="u-mb10"><i class="fas fa-users icon-green"></i> <?= _("Per-user full backups") ?></h1>
			<p class="u-mb10 u-text-small"><?= _("Per-user full schedule + BACKUPS_INCREMENTAL toggle. Incremental cron is server-wide (Status tab).") ?></p>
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
			</div>
			<div class="hbc-users-wrap" id="hbc-users-table">…</div>
			<pre class="hbc-log" id="hbc-users-log" hidden></pre>
		</section>

		<section class="hbc-panel" data-panel="6">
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
	</div>
</div>

<script src="/backup-center/assets/backup-center.js" defer></script>
