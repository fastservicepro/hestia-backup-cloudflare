(function () {
	const app = document.getElementById("hbc-app");
	if (!app) return;
	const token = app.dataset.token || "";
	let lastStatus = null;
	let savedRemoteName = "r2hestia";
	let lastBackupNow = null;
	let backupNowPollTimer = null;
	let backupNowRunning = false;

	async function parseApiResponse(response) {
		const text = await response.text();
		try {
			return JSON.parse(text);
		} catch (e) {
			return { ok: false, error: text || response.statusText || "Invalid JSON response" };
		}
	}

	function api(action, body, method) {
		method = method || "GET";
		const url = "/backup-center/api.php?action=" + encodeURIComponent(action);
		const opts = {
			method,
			headers: { "X-CSRF-Token": token },
			credentials: "same-origin",
		};
		if (body && method !== "GET") {
			opts.body = body;
		} else if (body && method === "GET") {
			return fetch(url + "&" + new URLSearchParams(body), opts).then(parseApiResponse);
		}
		return fetch(url, opts).then(parseApiResponse);
	}

	function showPanel(n) {
		document.querySelectorAll(".hbc-panel").forEach((p) => {
			p.classList.toggle("is-active", p.dataset.panel === String(n));
		});
		document.querySelectorAll(".hbc-steps li").forEach((li) => {
			li.classList.toggle("is-active", li.dataset.step === String(n));
			li.addEventListener("click", () => showPanel(li.dataset.step));
		});
		if (String(n) === "backups") loadRestoreUsersOverview();
	}

	document.querySelectorAll(".hbc-steps li").forEach((li) => {
		li.addEventListener("click", () => showPanel(li.dataset.step));
	});

	document.querySelectorAll("[data-hbc-next]").forEach((btn) => {
		btn.addEventListener("click", () => showPanel(btn.dataset.hbcNext));
	});

	function badge(ok, yes, no) {
		const cls = ok ? "hbc-badge--ok" : "hbc-badge--err";
		return `<span class="hbc-badge ${cls}">${ok ? yes : no}</span>`;
	}

	function extractResticCronSchedule(j) {
		if (j && j.restic_cron_schedule) return String(j.restic_cron_schedule).trim();
		const line = (j && j.restic_cron_line) || "";
		const m = line.trim().match(/^([0-9*/,-]+\s+[0-9*/,-]+\s+[0-9*/,-]+\s+[0-9*/,-]+\s+[0-9*/,-]+)/);
		return m ? m[1] : "";
	}

	function describeResticCronSchedule(schedule) {
		if (!schedule) return "";
		const p = schedule.trim().split(/\s+/);
		if (p.length < 5) return schedule;
		const min = parseInt(p[0], 10);
		const hour = parseInt(p[1], 10);
		const dom = p[2];
		const mon = p[3];
		const dow = p[4];
		if (Number.isNaN(min) || Number.isNaN(hour)) return schedule;
		const hm =
			String(hour).padStart(2, "0") + ":" + String(min).padStart(2, "0");
		if (dom === "*" && mon === "*" && dow === "*") {
			return _("Every day at") + " " + hm;
		}
		if (dom === "*" && mon === "*" && dow !== "*") {
			const labels = [
				_("Sunday"),
				_("Monday"),
				_("Tuesday"),
				_("Wednesday"),
				_("Thursday"),
				_("Friday"),
				_("Saturday"),
			];
			const wi = parseInt(dow, 10);
			const wd = labels[wi] || dow;
			return _("Every") + " " + wd + " " + _("at") + " " + hm;
		}
		return schedule;
	}

	function incrementalScheduleNoteHtml(j) {
		const configured = !!(j && j.restic_cron_configured);
		const schedule = extractResticCronSchedule(j);
		if (!configured || !schedule) {
			return `<strong>${_("Incremental backups are not scheduled on this server.")}</strong>`;
		}
		const human = describeResticCronSchedule(schedule);
		return `<strong>${_("Live incremental run time")}:</strong> ${human}`;
	}

	function updateIncrementalScheduleNote(j) {
		const el = document.getElementById("hbc-incremental-schedule-note");
		if (el) el.innerHTML = incrementalScheduleNoteHtml(j);
	}

	function describeFullSchedule(pd) {
		const s = inferScheduleFromPolicy(pd);
		const hm = String(s.hour).padStart(2, "0") + ":00";
		if (s.mode === "weekly") {
			return _("Weekly") + " " + (WEEKDAY_LABELS[s.weekday] || s.weekday) + " " + _("at") + " " + hm;
		}
		if (s.mode === "interval") {
			return _("Every") + " " + s.interval + " " + _("days") + " " + _("at") + " " + hm;
		}
		return _("Daily") + " " + _("at") + " " + hm;
	}

	function renderSummary(j) {
		const el = document.getElementById("hbc-status-summary");
		if (!el) return;
		if (!j || !j.ok) {
			el.innerHTML = `<p>${_("Error loading status")}</p>`;
			return;
		}
		const st = j.state || {};
		const target = [st.remote, st.bucket, st.prefix].filter(Boolean).join(" · ");
		const keepBackups =
			(j.retention && (j.retention.keep_backups ?? j.retention.retention_days)) || "—";
		const incrOn = (j.backup_incremental || "").toLowerCase() === "yes";
		const resticHuman = describeResticCronSchedule(extractResticCronSchedule(j));
		const incrLabel = incrOn
			? _("Enabled") + (resticHuman ? " · " + resticHuman : "")
			: _("Disabled");
		el.innerHTML = `
			<dl>
				<dt>${_("Version")}</dt><dd>${j.version || "—"}</dd>
				<dt>${_("Cloud storage")}</dt><dd>${target || _("not configured")}</dd>
				<dt>${_("rclone")}</dt><dd>${badge(j.rclone_installed, _("installed"), _("missing"))}</dd>
				<dt>${_("Default full schedule")}</dt><dd>${describeFullSchedule(j.policy_default)}</dd>
				<dt>${_("Full backups kept")}</dt><dd>${keepBackups}</dd>
				<dt>${_("Incremental (restic)")}</dt><dd>${incrLabel}</dd>
				<dt>${_("Automatic updates")}</dt><dd>${j.auto_update_enabled ? _("On") : _("Off")}</dd>
			</dl>`;
		renderTechnicalSummary(j);
		renderResticSummary(j);
		renderUsersTable(j.policy_users || []);
	}

	function renderTechnicalSummary(j) {
		const el = document.getElementById("hbc-status-technical");
		if (!el) return;
		if (!j || !j.ok) {
			el.innerHTML = `<p>${_("Error loading status")}</p>`;
			return;
		}
		const rcloneInSystem = (j.backup_system || "")
			.split(",")
			.map((s) => s.trim())
			.includes("rclone");
		const hestiaHost =
			j.backup_host ||
			(j.hestia_rclone_backup && j.hestia_rclone_backup.host) ||
			"—";
		const hestiaPath = j.backup_path || (j.hestia_rclone_backup && j.hestia_rclone_backup.path) || "";
		const rc = j.restic_config || {};
		const repo = rc.REPO || j.suggested_restic_repo || "—";
		el.innerHTML = `
			<dl>
				<dt>${_("Backup system")}</dt><dd>${j.backup_system || "—"} ${rcloneInSystem ? badge(true, "rclone", "") : ""}</dd>
				<dt>${_("Hestia backup host (rclone)")}</dt><dd>${hestiaHost}${hestiaPath ? " → " + hestiaPath : ""}</dd>
				<dt>${_("Orchestrator cron")}</dt><dd>${badge(j.cron_configured, _("configured"), _("not set"))}<br><span class="u-text-small">${j.cron_line || ""}</span></dd>
				<dt>${_("Default full schedule (cron)")}</dt><dd>${(j.policy_default && j.policy_default.schedule_cron) || "—"} <span class="u-text-small">(${(j.policy_default && j.policy_default.schedule_preset) || ""})</span></dd>
				<dt>${_("BACKUP_INCREMENTAL (server)")}</dt><dd>${j.backup_incremental || _("—")}</dd>
				<dt>${_("Restic REPO")}</dt><dd class="u-text-small">${repo}</dd>
				<dt>${_("Incremental retention")}</dt><dd class="u-text-small">SNAPSHOTS=${rc.SNAPSHOTS || "—"} · daily=${rc.KEEP_DAILY || "—"} · weekly=${rc.KEEP_WEEKLY || "—"} · monthly=${rc.KEEP_MONTHLY || "—"} · yearly=${rc.KEEP_YEARLY || "—"}</dd>
				<dt>${_("Restic cron")}</dt><dd>${badge(j.restic_cron_configured, _("configured"), _("not set"))}<br><span class="u-text-small">${j.restic_cron_line || ""}</span>${j.restic_cron_schedule ? `<br><span class="u-text-small">${_("Schedule")}: <code>${j.restic_cron_schedule}</code>${describeResticCronSchedule(j.restic_cron_schedule) ? " — " + describeResticCronSchedule(j.restic_cron_schedule) : ""}</span>` : ""}</dd>
			</dl>`;
	}

	function renderResticSummary(j) {
		const el = document.getElementById("hbc-restic-summary");
		if (el) {
			const incrOn = (j.backup_incremental || "").toLowerCase() === "yes";
			el.innerHTML = `
				<dl>
					<dt>${_("Server incremental")}</dt><dd>${incrOn ? _("Enabled") : _("Disabled")}</dd>
					<dt>${_("Live incremental run time")}</dt><dd>${describeResticCronSchedule(extractResticCronSchedule(j)) || _("not scheduled")}</dd>
				</dl>`;
		}
		updateIncrementalScheduleNote(j);
		fillIncrementalForm(j);
	}

	function fillIncrementalForm(j) {
		const en = document.getElementById("hbc-incr-enabled");
		const fields = document.getElementById("hbc-incr-fields");
		if (!en) return;
		const on = (j.backup_incremental || "").toLowerCase() === "yes";
		en.value = on ? "yes" : "no";
		if (fields) fields.hidden = !on;
		const rc = j.restic_config || {};
		const repoEl = document.getElementById("hbc-restic-repo");
		if (repoEl) {
			repoEl.placeholder = j.suggested_restic_repo || repoEl.placeholder;
			if (rc.REPO) repoEl.value = rc.REPO;
			else if (j.suggested_restic_repo && !repoEl.value) repoEl.value = j.suggested_restic_repo;
		}
		const map = [
			["hbc-snapshots", "SNAPSHOTS"],
			["hbc-keep-daily", "KEEP_DAILY"],
			["hbc-keep-weekly", "KEEP_WEEKLY"],
			["hbc-keep-monthly", "KEEP_MONTHLY"],
			["hbc-keep-yearly", "KEEP_YEARLY"],
		];
		map.forEach(([id, key]) => {
			const el = document.getElementById(id);
			if (el && rc[key] !== undefined && rc[key] !== "") el.value = rc[key];
		});
	}

	const WEEKDAY_LABELS = [
		_("Sunday"),
		_("Monday"),
		_("Tuesday"),
		_("Wednesday"),
		_("Thursday"),
		_("Friday"),
		_("Saturday"),
	];

	function hourSelectOptions(selected) {
		let html = "";
		for (let h = 0; h < 24; h++) {
			const lbl = String(h).padStart(2, "0") + ":00";
			html += `<option value="${h}" ${h === selected ? "selected" : ""}>${lbl}</option>`;
		}
		return html;
	}

	function inferScheduleFromPolicy(pd) {
		if (!pd) return { mode: "daily", hour: 2, weekday: 0, interval: 7 };
		let mode = (pd.schedule_mode || "").toLowerCase();
		let hour = pd.schedule_hour != null ? parseInt(pd.schedule_hour, 10) : null;
		let weekday = pd.schedule_weekday != null ? parseInt(pd.schedule_weekday, 10) : 0;
		let interval = pd.schedule_interval_days != null ? parseInt(pd.schedule_interval_days, 10) : 7;
		const preset = pd.schedule_preset || "";
		const legacy = {
			daily_2am: ["daily", 2],
			daily_3am: ["daily", 3],
			daily_4am: ["daily", 4],
			weekly_sun_2am: ["weekly", 2, 0],
			weekly_sun_3am: ["weekly", 3, 0],
		};
		if (legacy[preset]) {
			const L = legacy[preset];
			mode = L[0];
			hour = L[1];
			if (L[2] !== undefined) weekday = L[2];
		} else if (preset.startsWith("daily_h")) {
			mode = "daily";
			hour = parseInt(preset.replace("daily_h", ""), 10);
		} else if (preset.startsWith("weekly_dow")) {
			const m = preset.match(/^weekly_dow(\d)_h(\d+)/);
			if (m) {
				mode = "weekly";
				weekday = parseInt(m[1], 10);
				hour = parseInt(m[2], 10);
			}
		} else if (preset.startsWith("interval_n")) {
			const m = preset.match(/^interval_n(\d+)_h(\d+)/);
			if (m) {
				mode = "interval";
				interval = parseInt(m[1], 10);
				hour = parseInt(m[2], 10);
			}
		}
		if (!mode) {
			const cron = (pd.schedule_cron || "").trim();
			const p = cron.split(/\s+/);
			if (p.length === 5 && p[2] === "*" && p[3] === "*") {
				hour = hour != null ? hour : parseInt(p[1], 10) || 2;
				if (p[4] === "*") mode = "daily";
				else {
					mode = "weekly";
					weekday = parseInt(p[4], 10) || 0;
				}
			} else {
				mode = "daily";
			}
		}
		if (hour == null || Number.isNaN(hour)) hour = 2;
		return { mode, hour, weekday, interval };
	}

	function toggleScheduleFormMode(mode) {
		const wd = document.getElementById("hbc-schedule-weekday-wrap");
		const iv = document.getElementById("hbc-schedule-interval-wrap");
		if (wd) wd.hidden = mode !== "weekly";
		if (iv) iv.hidden = mode !== "interval";
	}

	function applyScheduleFromPolicy(pd) {
		const s = inferScheduleFromPolicy(pd);
		const modeEl = document.getElementById("hbc-schedule-mode");
		const hourEl = document.getElementById("hbc-schedule-hour");
		const wdEl = document.getElementById("hbc-schedule-weekday");
		const ivEl = document.getElementById("hbc-schedule-interval");
		if (modeEl) modeEl.value = s.mode;
		toggleScheduleFormMode(s.mode);
		if (hourEl) hourEl.innerHTML = hourSelectOptions(s.hour);
		if (wdEl) wdEl.value = String(s.weekday);
		if (ivEl) ivEl.value = String(s.interval);
	}

	function initScheduleForm() {
		const hourEl = document.getElementById("hbc-schedule-hour");
		if (hourEl && !hourEl.options.length) hourEl.innerHTML = hourSelectOptions(2);
		const modeEl = document.getElementById("hbc-schedule-mode");
		modeEl?.addEventListener("change", (ev) => toggleScheduleFormMode(ev.target.value));
	}

	const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

	function effectiveKeepDisplay(u, eff) {
		if (eff.keep_backups != null && eff.keep_backups !== "") return String(eff.keep_backups);
		if (u.backups != null && u.backups !== "" && u.backups !== "—") return String(u.backups);
		return "";
	}

	function userRowState(tr) {
		if (!tr) return null;
		return {
			backupsOff: tr.querySelector(".hbc-backups-off")?.checked,
			useDef: tr.querySelector(".hbc-use-default")?.checked,
			incr: tr.querySelector(".hbc-user-incr")?.value,
			mode: tr.querySelector(".hbc-user-mode")?.value,
			hour: tr.querySelector(".hbc-user-hour")?.value,
			weekday: tr.querySelector(".hbc-user-weekday")?.value,
			interval: tr.querySelector(".hbc-user-interval")?.value,
			keep: (tr.querySelector(".hbc-user-keep")?.value || "").trim(),
		};
	}

	function captureUserRowBaseline(tr) {
		if (!tr) return;
		const state = userRowState(tr);
		if (state) tr.dataset.rowBaseline = JSON.stringify(state);
	}

	function captureAllUserRowBaselines(wrap) {
		wrap?.querySelectorAll("tbody tr").forEach(captureUserRowBaseline);
	}

	function rowDiffersFromBaseline(tr) {
		if (!tr) return false;
		if (tr.dataset.dirty === "1") return true;
		const base = tr.dataset.rowBaseline;
		if (!base) return false;
		try {
			return JSON.stringify(userRowState(tr)) !== base;
		} catch (_e) {
			return false;
		}
	}

	function rowsNeedingSave(wrap, flushInput) {
		if (!wrap) return [];
		if (flushInput) {
			const active = document.activeElement;
			if (active && wrap.contains(active)) active.blur();
		}
		return [...wrap.querySelectorAll("tbody tr")].filter(rowDiffersFromBaseline);
	}

	function markUsersRowDirty(tr) {
		if (!tr) return;
		tr.dataset.dirty = "1";
		tr.classList.add("hbc-users-row--dirty");
		updateSaveAllButtonState();
	}

	function updateSaveAllButtonState() {
		const saveAll = document.getElementById("hbc-save-all-users");
		if (!saveAll) return;
		const wrap = document.getElementById("hbc-users-table");
		const any = wrap && rowsNeedingSave(wrap, false).length;
		saveAll.disabled = !any;
	}

	function syncUserScheduleRow(tr) {
		if (!tr) return;
		const useDef = tr.querySelector(".hbc-use-default").checked;
		const off = tr.querySelector(".hbc-backups-off").checked;
		const mode = tr.querySelector(".hbc-user-mode").value;
		const locked = useDef || off;
		tr.querySelector(".hbc-user-mode").disabled = locked;
		tr.querySelector(".hbc-user-hour").disabled = locked;
		const wdLine = tr.querySelector(".hbc-sched-weekly");
		const ivLine = tr.querySelector(".hbc-sched-interval");
		const wdSel = tr.querySelector(".hbc-user-weekday");
		const ivInp = tr.querySelector(".hbc-user-interval");
		if (wdLine) wdLine.hidden = mode !== "weekly";
		if (ivLine) ivLine.hidden = mode !== "interval";
		if (wdSel) wdSel.disabled = locked || mode !== "weekly";
		if (ivInp) ivInp.disabled = locked || mode !== "interval";
	}

	function bindUsersTable(wrap) {
		wrap.querySelectorAll("tbody tr").forEach((tr) => syncUserScheduleRow(tr));
		wrap.querySelectorAll("tbody input, tbody select").forEach((el) => {
			if (el.classList.contains("hbc-backup-select")) {
				el.addEventListener("change", syncSelectAllUsers);
				return;
			}
			const onEdit = () => {
				const tr = el.closest("tr");
				syncUserScheduleRow(tr);
				markUsersRowDirty(tr);
			};
			el.addEventListener("change", onEdit);
			if (el.type === "number") {
				el.addEventListener("input", onEdit);
			}
		});
		wrap.querySelectorAll(".hbc-save-user").forEach((btn) => {
			btn.addEventListener("click", () => saveUserPolicy(btn.closest("tr")));
		});
		captureAllUserRowBaselines(wrap);
	}

	function renderUsersTable(users) {
		const wrap = document.getElementById("hbc-users-table");
		if (!wrap) return;
		if (!users.length) {
			wrap.innerHTML = `<p class="u-text-small">${_("No users found")}</p>`;
			updateSaveAllButtonState();
			return;
		}
		const rows = users
			.map((u) => {
				const eff = u.effective || {};
				const useDef = eff.use_server_default !== false;
				const sched = inferScheduleFromPolicy(eff);
				const disabled =
					u.backups_disabled === true ||
					u.backups_disabled === "true" ||
					(eff.backups_disabled === true || eff.backups_disabled === "true");
				const incrVal = (u.backups_incremental || "no").toLowerCase() === "yes" ? "yes" : "no";
				const incr = `<select class="form-control hbc-user-incr hbc-input-compact"><option value="yes" ${incrVal === "yes" ? "selected" : ""}>yes</option><option value="no" ${incrVal === "no" ? "selected" : ""}>no</option></select>`;
				const keepVal = effectiveKeepDisplay(u, eff);
				const backupCount = u.backups != null && u.backups !== "" ? String(u.backups) : "—";
				const modeOpts = ["daily", "weekly", "interval"]
					.map(
						(m) =>
							`<option value="${m}" ${m === sched.mode ? "selected" : ""}>${m === "daily" ? _("Daily") : m === "weekly" ? _("Weekly") : _("Every N days")}</option>`
					)
					.join("");
				const wdOpts = WEEKDAY_SHORT.map(
					(lbl, i) => `<option value="${i}" ${i === sched.weekday ? "selected" : ""}>${lbl}</option>`
				).join("");
				const badgeSuspended =
					u.suspended === "yes" ? ' <span class="hbc-badge hbc-badge--warn">suspended</span>' : "";
				const badgeOff = disabled ? ' <span class="hbc-badge hbc-badge--warn">' + _("backups off") + "</span>" : "";
				const schedBlock = `<div class="hbc-sched-stack">
					<select class="form-control hbc-user-mode hbc-input-compact" ${useDef ? "disabled" : ""}>${modeOpts}</select>
					<select class="form-control hbc-user-hour hbc-input-compact" ${useDef ? "disabled" : ""}>${hourSelectOptions(sched.hour)}</select>
					<div class="hbc-sched-weekly" ${sched.mode !== "weekly" ? "hidden" : ""}>
						<select class="form-control hbc-user-weekday hbc-input-compact" ${useDef || sched.mode !== "weekly" ? "disabled" : ""}>${wdOpts}</select>
					</div>
					<div class="hbc-sched-interval" ${sched.mode !== "interval" ? "hidden" : ""}>
						<input class="form-control hbc-user-interval hbc-input-compact" type="number" min="1" max="90" value="${sched.interval}" ${useDef || sched.mode !== "interval" ? "disabled" : ""} title="${_("Every N days")}">
					</div>
				</div>`;
				return `<tr data-user="${u.user}">
					<td class="hbc-col-pick"><input type="checkbox" class="hbc-backup-select" title="${_("Select for Backup now")}"></td>
					<td class="hbc-col-user"><div class="hbc-user-cell"><strong class="hbc-user-name">${u.user}</strong>${badgeSuspended}${badgeOff}<div class="hbc-user-backup-count" title="${_("Full backups kept")}">${backupCount}</div></div></td>
					<td class="hbc-col-inc">${incr}</td>
					<td class="hbc-col-check"><input type="checkbox" class="hbc-backups-off" data-was-off="${disabled ? "1" : "0"}" ${disabled ? "checked" : ""} title="${_("All backups off")}"></td>
					<td class="hbc-col-check"><input type="checkbox" class="hbc-use-default" ${useDef ? "checked" : ""} title="${_("Server default")}"></td>
					<td class="hbc-col-sched">${schedBlock}</td>
					<td class="hbc-col-keep"><input class="form-control hbc-user-keep hbc-input-compact" type="number" min="0" max="99" value="${keepVal}" title="${_("Full backups kept")}"></td>
					<td class="hbc-col-save"><button type="button" class="button button-secondary hbc-save-user hbc-btn-icon" title="${_("Save")}"><i class="fas fa-floppy-disk" aria-hidden="true"></i><span class="hbc-sr-only">${_("Save")}</span></button></td>
					<td class="hbc-col-last u-text-small">${u.last_full_at || "—"}</td>
					<td class="hbc-col-now u-text-small hbc-backup-now-cell">—</td>
				</tr>`;
			})
			.join("");
		wrap.innerHTML = `<table class="hbc-users-table"><colgroup>
			<col class="hbc-col-pick"><col class="hbc-col-user"><col class="hbc-col-inc"><col class="hbc-col-check"><col class="hbc-col-check">
			<col class="hbc-col-sched"><col class="hbc-col-keep"><col class="hbc-col-save"><col class="hbc-col-last"><col class="hbc-col-now">
		</colgroup><thead><tr>
			<th class="hbc-col-pick"><input type="checkbox" id="hbc-select-all-header" title="${_("Select all")}"></th>
			<th>${_("User")}</th><th>inc</th><th>${_("All off")}</th><th>${_("Server Default")}</th>
			<th>${_("Schedule")}</th><th>${_("Keep")}</th><th></th><th>${_("Last full")}</th><th>${_("Backup now")}</th>
		</tr></thead><tbody>${rows}</tbody></table>`;
		bindUsersTable(wrap);
		bindSelectAllUsers();
		applyBackupNowToTable(lastBackupNow);
		updateSaveAllButtonState();
	}

	function selectedBackupUsers() {
		const wrap = document.getElementById("hbc-users-table");
		if (!wrap) return [];
		return [...wrap.querySelectorAll("tbody .hbc-backup-select:checked")]
			.map((el) => el.closest("tr")?.dataset.user)
			.filter(Boolean);
	}

	function setAllUserChecks(checked) {
		const wrap = document.getElementById("hbc-users-table");
		wrap?.querySelectorAll("tbody .hbc-backup-select").forEach((el) => {
			el.checked = checked;
		});
		syncSelectAllUsers();
	}

	function syncSelectAllUsers() {
		const wrap = document.getElementById("hbc-users-table");
		const boxes = wrap ? [...wrap.querySelectorAll("tbody .hbc-backup-select")] : [];
		const allOn = boxes.length > 0 && boxes.every((el) => el.checked);
		const someOn = boxes.some((el) => el.checked);
		["hbc-select-all-users", "hbc-select-all-header"].forEach((id) => {
			const el = document.getElementById(id);
			if (!el) return;
			el.checked = allOn;
			el.indeterminate = someOn && !allOn;
		});
	}

	function bindSelectAllUsers() {
		const header = document.getElementById("hbc-select-all-header");
		header?.addEventListener("change", () => setAllUserChecks(header.checked));
		syncSelectAllUsers();
	}

	function escapeHtml(value) {
		return String(value ?? "")
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;")
			.replace(/"/g, "&quot;");
	}

	function backupNowBadge(state) {
		const label = escapeHtml(state || "—");
		let cls = "hbc-badge";
		if (state === "success") cls += " hbc-badge--ok";
		else if (state === "error") cls += " hbc-badge--err";
		else if (state === "running" || state === "queued") cls += " hbc-badge--warn";
		return `<span class="${cls}">${label}</span>`;
	}

	function applyBackupNowToTable(job) {
		const wrap = document.getElementById("hbc-users-table");
		if (!wrap) return;
		const byUser = {};
		(job?.users || []).forEach((row) => {
			if (row?.user) byUser[row.user] = row;
		});
		wrap.querySelectorAll("tbody tr").forEach((tr) => {
			const cell = tr.querySelector(".hbc-backup-now-cell");
			if (!cell) return;
			const row = byUser[tr.dataset.user];
			if (!row) {
				cell.textContent = "—";
				return;
			}
			cell.innerHTML = backupNowBadge(row.state) + (row.message ? `<div class="u-text-small">${escapeHtml(row.message)}</div>` : "");
		});
	}

	function renderBackupNowStatus(job) {
		const box = document.getElementById("hbc-backup-now-status");
		if (!box) return;
		lastBackupNow = job;
		if (!job || job.state === "idle" || !(job.users || []).length) {
			box.hidden = true;
			box.innerHTML = "";
			applyBackupNowToTable(job);
			return;
		}
		box.hidden = false;
		box.classList.toggle("is-running", job.state === "queued" || job.state === "running");
		box.classList.toggle("is-ok", job.state === "done" && !(job.users || []).some((r) => r.state === "error"));
		box.classList.toggle("is-err", job.state === "error" || (job.users || []).some((r) => r.state === "error"));
		const items = (job.users || [])
			.map(
				(row) =>
					`<li><strong>${escapeHtml(row.user)}</strong> ${backupNowBadge(row.state)} <span class="u-text-small">${escapeHtml(row.message || "")}</span></li>`
			)
			.join("");
		box.innerHTML = `<strong>${_("Backup now")}</strong> — ${escapeHtml(job.message || job.state)}<ul class="hbc-backup-now-list">${items}</ul>`;
		applyBackupNowToTable(job);
	}

	function stopBackupNowPoll() {
		if (backupNowPollTimer) {
			clearTimeout(backupNowPollTimer);
			backupNowPollTimer = null;
		}
	}

	async function pollBackupNowStatus() {
		const btn = document.getElementById("hbc-backup-now");
		try {
			const job = await api("backup_now_status", null, "POST");
			renderBackupNowStatus(job);
			if (job && (job.state === "queued" || job.state === "running")) {
				backupNowRunning = true;
				if (btn) btn.disabled = true;
				backupNowPollTimer = setTimeout(pollBackupNowStatus, 3000);
				return;
			}
			backupNowRunning = false;
			if (btn) btn.disabled = false;
			stopBackupNowPoll();
			if (job && job.state === "done") await loadStatus();
		} catch (_e) {
			backupNowPollTimer = setTimeout(pollBackupNowStatus, 4000);
		}
	}

	async function startBackupNow() {
		const users = selectedBackupUsers();
		const log = document.getElementById("hbc-users-log");
		if (!users.length) {
			if (log) {
				log.hidden = false;
				log.classList.add("hbc-log--error");
				log.textContent = _("Select at least one user, or use Select all.");
			}
			return;
		}
		const confirmMsg =
			_("Run a full Hestia backup now for the selected users?") +
			"\n\n" +
			users.join(", ") +
			"\n\n" +
			_("This uses stock v-backup-user and runs one user after another. It may take a long time.");
		if (!confirm(confirmMsg)) return;
		const btn = document.getElementById("hbc-backup-now");
		if (btn) btn.disabled = true;
		const fd = new FormData();
		fd.append("action", "backup_now");
		const allBoxes = document.querySelectorAll("#hbc-users-table tbody .hbc-backup-select");
		if (allBoxes.length && users.length === allBoxes.length) {
			fd.append("all", "1");
		} else {
			fd.append("users", users.join(","));
		}
		const j = await fetch("/backup-center/api.php", {
			method: "POST",
			headers: { "X-CSRF-Token": token },
			body: fd,
			credentials: "same-origin",
		}).then((r) => r.json());
		if (log) {
			log.hidden = false;
			log.textContent = j.ok ? _("Backup now started.") : j.error || JSON.stringify(j, null, 2);
			log.classList.toggle("hbc-log--error", !j.ok);
		}
		if (!j.ok) {
			if (btn) btn.disabled = false;
			return;
		}
		renderBackupNowStatus(j);
		backupNowRunning = true;
		stopBackupNowPoll();
		pollBackupNowStatus();
	}

	async function saveUserPolicy(tr, quiet) {
		if (!tr) return false;
		const log = document.getElementById("hbc-users-log");
		const user = tr.dataset.user;
		const fd = new FormData();
		fd.append("action", "policy_set_user");
		fd.append("user", user);
		const backupsOff = tr.querySelector(".hbc-backups-off").checked;
		if (backupsOff) {
			fd.append("backups_disabled", "yes");
		} else if (tr.querySelector(".hbc-backups-off").dataset.wasOff === "1") {
			fd.append("backups_disabled", "no");
		}
		const rowState = userRowState(tr);
		let baselineKeep = "";
		try {
			baselineKeep = JSON.parse(tr.dataset.rowBaseline || "{}").keep || "";
		} catch (_e) {
			baselineKeep = "";
		}
		if (!backupsOff) {
			if (tr.querySelector(".hbc-use-default").checked) {
				fd.append("use_server_default", "1");
				if (rowState?.keep && rowState.keep !== baselineKeep) {
					fd.append("keep_backups", rowState.keep);
				}
			} else {
				fd.append("schedule_mode", tr.querySelector(".hbc-user-mode").value);
				fd.append("schedule_hour", tr.querySelector(".hbc-user-hour").value);
				if (tr.querySelector(".hbc-user-mode").value === "weekly") {
					fd.append("schedule_weekday", tr.querySelector(".hbc-user-weekday").value);
				}
				if (tr.querySelector(".hbc-user-mode").value === "interval") {
					fd.append("schedule_interval_days", tr.querySelector(".hbc-user-interval").value);
				}
				if (rowState?.keep) fd.append("keep_backups", rowState.keep);
			}
		}
		const incrSel = tr.querySelector(".hbc-user-incr");
		if (incrSel) fd.append("backups_incremental", incrSel.value);
		const j = await fetch("/backup-center/api.php", {
			method: "POST",
			headers: { "X-CSRF-Token": token },
			body: fd,
			credentials: "same-origin",
		}).then((r) => r.json());
		if (!quiet && log) {
			log.hidden = false;
			log.textContent = JSON.stringify(j, null, 2);
			log.classList.toggle("hbc-log--error", !j.ok);
		}
		if (j.ok) {
			tr.removeAttribute("data-dirty");
			tr.classList.remove("hbc-users-row--dirty");
			tr.querySelector(".hbc-backups-off").dataset.wasOff = backupsOff ? "1" : "0";
			captureUserRowBaseline(tr);
			if (!quiet) await loadStatus();
		}
		return !!j.ok;
	}

	async function saveAllDirtyUsers() {
		const wrap = document.getElementById("hbc-users-table");
		if (!wrap) return;
		const rows = rowsNeedingSave(wrap, true);
		if (!rows.length) return;
		const log = document.getElementById("hbc-users-log");
		const saveAll = document.getElementById("hbc-save-all-users");
		if (saveAll) saveAll.disabled = true;
		const results = [];
		for (const tr of rows) {
			const ok = await saveUserPolicy(tr, true);
			results.push({ user: tr.dataset.user, ok });
		}
		if (log) {
			log.hidden = false;
			log.textContent = JSON.stringify({ ok: results.every((r) => r.ok), saved: results }, null, 2);
			log.classList.toggle("hbc-log--error", !results.every((r) => r.ok));
		}
		updateSaveAllButtonState();
		await loadStatus();
	}

	function renderRemotes(j) {
		const panel = document.getElementById("hbc-remotes-panel");
		const list = document.getElementById("hbc-remotes-list");
		if (!panel || !list) return;
		const remotes = j.module_remotes || [];
		if (!remotes.length) {
			panel.hidden = true;
			return;
		}
		panel.hidden = false;
		list.innerHTML = "";
		remotes.forEach((name) => {
			const li = document.createElement("li");
			const active = name === (j.module_remote || j.state?.remote) ? ` <span class="hbc-badge hbc-badge--ok">${_("active")}</span>` : "";
			li.innerHTML = `<span>${name}</span>${active}`;
			const btn = document.createElement("button");
			btn.type = "button";
			btn.className = "button button-danger button-secondary";
			btn.textContent = _("Remove");
			btn.addEventListener("click", () => removeRemote(name));
			li.appendChild(btn);
			list.appendChild(li);
		});
	}

	async function removeRemote(name) {
		if (!confirm(_("Delete module remote") + " " + name + "?")) return;
		const fd = new FormData();
		fd.append("action", "remove_remote");
		fd.append("remote", name);
		const j = await fetch("/backup-center/api.php", {
			method: "POST",
			headers: { "X-CSRF-Token": token },
			body: fd,
			credentials: "same-origin",
		}).then((r) => r.json());
		const log = document.getElementById("hbc-test-result");
		if (log) {
			log.hidden = false;
			log.textContent = JSON.stringify(j, null, 2);
			log.classList.toggle("hbc-log--error", !j.ok);
		}
		if (j.ok) loadStatus();
	}

	function updateRemoteWarn() {
		const warn = document.getElementById("hbc-remote-warn");
		const inp = document.getElementById("hbc-remote");
		if (!warn || !inp) return;
		const v = inp.value.trim();
		const prev = savedRemoteName;
		const enBase = app.dataset.remoteWarnEn || "";
		if (prev && v && v !== prev && (lastStatus?.module_remotes || []).includes(prev)) {
			warn.hidden = false;
			warn.className = "u-text-small";
			warn.textContent = (enBase + " " + prev).trim();
		} else {
			warn.hidden = true;
			warn.textContent = "";
		}
	}

	function fillPrefixSelect(prefixes) {
		const picker = document.getElementById("hbc-prefix-picker");
		const sel = document.getElementById("hbc-prefix-select");
		const prefixInp = document.getElementById("hbc-prefix");
		if (!picker || !sel) return;
		picker.hidden = false;
		sel.innerHTML = "";
		const optRoot = document.createElement("option");
		optRoot.value = "";
		optRoot.textContent = _("(bucket root)");
		sel.appendChild(optRoot);
		(prefixes || []).forEach((p) => {
			const o = document.createElement("option");
			o.value = p;
			o.textContent = p;
			sel.appendChild(o);
		});
		sel.onchange = () => {
			if (prefixInp) prefixInp.value = sel.value;
		};
	}

	function r2FormPayload(form) {
		const fd = new FormData(form);
		const prefixNew = (fd.get("prefix_new") || "").toString().trim();
		const prefix = (fd.get("prefix") || "").toString().trim() || prefixNew;
		fd.set("prefix", prefix);
		return fd;
	}

	async function listPrefixesFromForm() {
		const form = document.getElementById("hbc-r2-form");
		const log = document.getElementById("hbc-r2-log");
		if (!form) return;
		log.hidden = false;
		log.textContent = "…";
		const fd = r2FormPayload(form);
		fd.append("action", "list_prefixes");
		const j = await fetch("/backup-center/api.php", {
			method: "POST",
			headers: { "X-CSRF-Token": token },
			body: fd,
			credentials: "same-origin",
		}).then((r) => r.json());
		if (j.ok && j.prefixes) {
			fillPrefixSelect(j.prefixes);
			log.textContent = _("Folders loaded:") + " " + j.prefixes.length;
			log.classList.remove("hbc-log--error");
		} else {
			log.textContent = j.error || JSON.stringify(j, null, 2);
			log.classList.add("hbc-log--error");
		}
	}

	async function loadStatus() {
		const pre = document.getElementById("hbc-status-json");
		try {
			const j = await api("status");
			lastStatus = j;
			if (pre) pre.textContent = JSON.stringify(j, null, 2);
			renderSummary(j);
			renderRemotes(j);
			if (j.retention) {
				const n = j.retention.keep_backups ?? j.retention.retention_days;
				if (n) {
					const el = document.getElementById("hbc-retention");
					if (el) el.value = n;
				}
			}
			if (j.state) {
				const r = document.getElementById("hbc-remote");
				const b = document.getElementById("hbc-bucket");
				const p = document.getElementById("hbc-prefix");
				const e = document.getElementById("hbc-endpoint");
				if (r && j.state.remote) {
					r.value = j.state.remote;
					savedRemoteName = j.state.remote;
				}
				if (b && j.state.bucket) b.value = j.state.bucket;
				if (p && j.state.prefix) p.value = j.state.prefix;
				if (e && j.state.endpoint) e.value = j.state.endpoint;
			}
			if (j.module_remote) savedRemoteName = j.module_remote;
			updateRemoteWarn();
			if (j.policy_default) applyScheduleFromPolicy(j.policy_default);
			if (j.policy_users) renderUsersTable(j.policy_users);
			if (!backupNowRunning) {
				try {
					const nowJob = await api("backup_now_status", null, "POST");
					renderBackupNowStatus(nowJob);
					if (nowJob && (nowJob.state === "queued" || nowJob.state === "running")) {
						backupNowRunning = true;
						const btn = document.getElementById("hbc-backup-now");
						if (btn) btn.disabled = true;
						stopBackupNowPoll();
						pollBackupNowStatus();
					}
				} catch (_e) {
					/* status is optional on first paint */
				}
			} else {
				applyBackupNowToTable(lastBackupNow);
			}
			const autoSel = document.getElementById("hbc-auto-update");
			if (autoSel) autoSel.value = j.auto_update_enabled ? "yes" : "no";
		} catch (e) {
			if (pre) pre.textContent = String(e);
		}
	}

	document.getElementById("hbc-toggle-json")?.addEventListener("click", (ev) => {
		const pre = document.getElementById("hbc-status-json");
		const btn = ev.currentTarget;
		if (!pre) return;
		const show = pre.hidden;
		pre.hidden = !show;
		btn.setAttribute("aria-expanded", show ? "true" : "false");
		btn.textContent = show ? _("Hide raw JSON") : _("Show raw JSON");
	});

	document.getElementById("hbc-refresh-status")?.addEventListener("click", loadStatus);

	document.getElementById("hbc-remote")?.addEventListener("input", updateRemoteWarn);

	function showUpdateInstallButton(updateAvailable) {
		const btn = document.getElementById("hbc-install-update-btn");
		if (!btn) return;
		btn.hidden = false;
		btn.classList.toggle("button-secondary", !updateAvailable);
	}

	async function pollUpdateJob(previousVersion) {
		for (let i = 0; i < 90; i++) {
			await new Promise((resolve) => setTimeout(resolve, 4000));
			try {
				const st = await api("update_status", null, "POST");
				const job = (st && st.job) || {};
				if (job.state === "ok") return st;
				if (job.state === "error") return { ok: false, error: job.message || _("Install failed") };
				if (st && st.installed_version && previousVersion && st.installed_version !== previousVersion) {
					return { ok: true, version: st.installed_version, message: _("Update installed.") };
				}
			} catch (e) {
				/* keep polling while the installer restarts panel files */
			}
		}
		return { ok: false, error: _("Install is still running or the panel timed out. Reload Status and check the version.") };
	}

	document.getElementById("hbc-check-update-btn")?.addEventListener("click", async () => {
		const log = document.getElementById("hbc-update-result");
		if (!log) return;
		log.hidden = false;
		log.textContent = "…";
		const j = await api("check_update", null, "POST");
		if (j.ok) {
			log.classList.remove("hbc-log--error");
			let msg =
				_("Installed") +
				": " +
				(j.installed_version || "—") +
				"\n" +
				_("Latest release") +
				": " +
				(j.latest_tag || j.latest_version || "—");
			msg +=
				"\n" +
				(j.update_available
					? _("A newer release is available. Click Install update.")
					: _("You are on the latest release."));
			log.textContent = msg;
			showUpdateInstallButton(!!j.update_available);
		} else {
			log.classList.add("hbc-log--error");
			log.textContent = j.error || _("Update check failed") + "\n" + JSON.stringify(j, null, 2);
			showUpdateInstallButton(false);
		}
	});

	document.getElementById("hbc-install-update-btn")?.addEventListener("click", async () => {
		const log = document.getElementById("hbc-update-result");
		const confirmMsg =
			_("Install the latest public GitHub release? Module code and panel assets will be upgraded; saved R2 settings in hestia data are not removed. This may take a few minutes.") +
			"\n\n" +
			_("Do not close this page until finished.");
		if (!confirm(confirmMsg)) return;
		if (log) {
			log.hidden = false;
			log.textContent = _("Installing update…");
			log.classList.remove("hbc-log--error");
		}
		const btn = document.getElementById("hbc-install-update-btn");
		if (btn) btn.disabled = true;
		const previousVersion = (lastStatus && lastStatus.version) || "";
		let j = null;
		try {
			j = await api("install_update", null, "POST");
		} catch (e) {
			j = await pollUpdateJob(previousVersion);
		}
		if (j && !j.ok && /timed out|Failed to fetch|NetworkError/i.test(String(j.error || ""))) {
			j = await pollUpdateJob(previousVersion);
		}
		if (btn) btn.disabled = false;
		if (j && j.ok) {
			if (log) {
				log.textContent =
					_("Installed version") + ": " + (j.version || "—") + "\n" + (j.message || _("Update installed."));
			}
			showUpdateInstallButton(false);
			loadStatus();
		} else if (log) {
			log.classList.add("hbc-log--error");
			log.textContent = (j && j.error) || _("Install failed") + "\n" + JSON.stringify(j, null, 2);
		}
	});

	document.getElementById("hbc-auto-update-form")?.addEventListener("submit", async (ev) => {
		ev.preventDefault();
		const log = document.getElementById("hbc-auto-update-log");
		const sel = document.getElementById("hbc-auto-update");
		if (log) {
			log.hidden = false;
			log.textContent = "…";
			log.classList.remove("hbc-log--error");
		}
		const fd = new FormData();
		fd.append("action", "auto_update_set");
		fd.append("enabled", sel && sel.value === "yes" ? "yes" : "no");
		const j = await api("auto_update_set", fd, "POST");
		if (log) {
			if (j && j.ok) {
				log.textContent = j.enabled
					? _("Automatic updates are on. A daily check can install a newer GitHub release.")
					: _("Automatic updates are off. Use Check for updates and Install update.");
			} else {
				log.classList.add("hbc-log--error");
				log.textContent = (j && j.error) || _("Could not save automatic update setting");
			}
		}
		if (j && j.ok) loadStatus();
	});

	document.getElementById("hbc-save-all-users")?.addEventListener("click", saveAllDirtyUsers);

	document.getElementById("hbc-test-btn")?.addEventListener("click", async () => {
		const log = document.getElementById("hbc-test-result");
		log.hidden = false;
		log.textContent = "…";
		const j = await api("test", null, "POST");
		if (j.ok) {
			log.classList.remove("hbc-log--error");
			const steps = (j.steps || []).map((s) => `${s.step}: ${s.ok ? "OK" : "FAIL"} ${s.detail || ""}`).join("\n");
			log.textContent = _("Target") + ": " + (j.target || "") + "\n" + steps;
			const lp = await api("list_prefixes", null, "GET");
			if (lp.ok && lp.prefixes && lp.prefixes.length) {
				fillPrefixSelect(lp.prefixes);
			}
		} else {
			log.classList.add("hbc-log--error");
			log.textContent = j.error || _("Test failed") + "\n" + JSON.stringify(j, null, 2);
		}
	});

	document.getElementById("hbc-list-prefixes-btn")?.addEventListener("click", listPrefixesFromForm);

	document.getElementById("hbc-r2-form")?.addEventListener("submit", async (ev) => {
		ev.preventDefault();
		const log = document.getElementById("hbc-r2-log");
		log.hidden = false;
		log.textContent = "…";
		const fd = r2FormPayload(ev.target);
		fd.append("action", "configure_rclone");
		const j = await fetch("/backup-center/api.php", {
			method: "POST",
			headers: { "X-CSRF-Token": token },
			body: fd,
			credentials: "same-origin",
		}).then((r) => r.json());
		log.textContent = JSON.stringify(j, null, 2);
		log.classList.toggle("hbc-log--error", !j.ok);
		if (j.ok) {
			ev.target.querySelector("#hbc-secret").value = "";
			savedRemoteName = fd.get("remote");
			loadStatus();
		}
	});

	document.getElementById("hbc-schedule-form")?.addEventListener("submit", async (ev) => {
		ev.preventDefault();
		const log = document.getElementById("hbc-schedule-log");
		log.hidden = false;
		const fd = new FormData(ev.target);
		fd.append("action", "set_schedule");
		const j = await fetch("/backup-center/api.php", {
			method: "POST",
			headers: { "X-CSRF-Token": token },
			body: fd,
			credentials: "same-origin",
		}).then((r) => r.json());
		log.textContent = JSON.stringify(j, null, 2);
		if (j.ok) loadStatus();
	});

	document.getElementById("hbc-incr-enabled")?.addEventListener("change", (ev) => {
		const fields = document.getElementById("hbc-incr-fields");
		if (fields) fields.hidden = ev.target.value !== "yes";
	});

	document.getElementById("hbc-incremental-form")?.addEventListener("submit", async (ev) => {
		ev.preventDefault();
		const log = document.getElementById("hbc-restic-log");
		if (log) {
			log.hidden = false;
			log.textContent = "…";
		}
		const fd = new FormData();
		fd.append("action", "set_incremental");
		const enabled = document.getElementById("hbc-incr-enabled")?.value === "yes";
		if (!enabled) {
			fd.append("disable", "1");
		} else {
			const useSuggested = document.getElementById("hbc-use-suggested-repo")?.checked;
			if (useSuggested) fd.append("use_suggested_repo", "1");
			else fd.append("repo", document.getElementById("hbc-restic-repo")?.value.trim() || "");
			["snapshots", "keep_daily", "keep_weekly", "keep_monthly", "keep_yearly"].forEach((name) => {
				const el = document.getElementById("hbc-" + name.replace(/_/g, "-"));
				if (el) fd.append(name, el.value.trim());
			});
			if (document.getElementById("hbc-ensure-cron-on-save")?.checked) {
				fd.append("ensure_cron", "1");
				fd.append("cron_preset", "daily_3am");
			}
		}
		const j = await fetch("/backup-center/api.php", {
			method: "POST",
			headers: { "X-CSRF-Token": token },
			body: fd,
			credentials: "same-origin",
		}).then((r) => r.json());
		if (log) {
			log.textContent = JSON.stringify(j, null, 2);
			log.classList.toggle("hbc-log--error", !j.ok);
		}
		if (j.ok) loadStatus();
	});

	document.getElementById("hbc-ensure-restic")?.addEventListener("click", async () => {
		const log = document.getElementById("hbc-restic-log");
		if (log) {
			log.hidden = false;
			log.textContent = "…";
		}
		const fd = new FormData();
		fd.append("action", "ensure_restic_cron");
		fd.append("preset", "daily_3am");
		const j = await fetch("/backup-center/api.php", {
			method: "POST",
			headers: { "X-CSRF-Token": token },
			body: fd,
			credentials: "same-origin",
		}).then((r) => r.json());
		if (log) {
			log.textContent = JSON.stringify(j, null, 2);
			log.classList.toggle("hbc-log--error", !j.ok);
		}
		if (j.ok) loadStatus();
	});

	document.getElementById("hbc-refresh-users")?.addEventListener("click", loadStatus);

	document.getElementById("hbc-select-all-users")?.addEventListener("change", (ev) => {
		setAllUserChecks(!!ev.currentTarget.checked);
	});

	document.getElementById("hbc-backup-now")?.addEventListener("click", startBackupNow);

	document.getElementById("hbc-run-dry")?.addEventListener("click", async () => {
		const log = document.getElementById("hbc-users-log");
		if (log) {
			log.hidden = false;
			log.textContent = "…";
		}
		const j = await api("run_dry", null, "POST");
		if (log) {
			log.textContent = JSON.stringify(j, null, 2);
			log.classList.toggle("hbc-log--error", !j.ok);
		}
	});

	document.getElementById("hbc-retention-form")?.addEventListener("submit", async (ev) => {
		ev.preventDefault();
		const log = document.getElementById("hbc-retention-log");
		log.hidden = false;
		const fd = new FormData(ev.target);
		fd.append("action", "set_retention");
		const j = await fetch("/backup-center/api.php", {
			method: "POST",
			headers: { "X-CSRF-Token": token },
			body: fd,
			credentials: "same-origin",
		}).then((r) => r.json());
		log.textContent = JSON.stringify(j, null, 2);
		if (j.ok) loadStatus();
	});

	function formatRestoreLastFull(last) {
		if (!last?.name) return `<span class="u-text-small u-muted">${_("None")}</span>`;
		const when = [last.date, last.time].filter(Boolean).join(" ");
		return `<code>${last.name}</code>${when ? `<br><span class="u-text-small">${when}</span>` : ""}`;
	}

	function formatRestoreLastRestic(last) {
		if (!last?.id) return `<span class="u-text-small u-muted">${_("None")}</span>`;
		return `<code>${last.id}</code>${last.time ? `<br><span class="u-text-small">${last.time}</span>` : ""}`;
	}

	function showRestoreUserOverview() {
		const overview = document.getElementById("hbc-restore-users-wrap");
		const detail = document.getElementById("hbc-restore-detail");
		const hiddenUser = document.getElementById("hbc-restore-user");
		if (overview) overview.hidden = false;
		if (detail) detail.hidden = true;
		if (hiddenUser) hiddenUser.value = "";
	}

	function showRestoreUserDetail(user) {
		const overview = document.getElementById("hbc-restore-users-wrap");
		const detail = document.getElementById("hbc-restore-detail");
		const title = document.getElementById("hbc-restore-detail-title");
		const hiddenUser = document.getElementById("hbc-restore-user");
		if (overview) overview.hidden = true;
		if (detail) detail.hidden = false;
		if (hiddenUser) hiddenUser.value = user;
		if (title) title.textContent = user;
	}

	function renderRestoreUsersOverview(users) {
		const wrap = document.getElementById("hbc-restore-users-wrap");
		if (!wrap) return;
		if (!users?.length) {
			wrap.innerHTML = `<p class="u-text-small">${_("No users found")}</p>`;
			return;
		}
		const rows = users
			.map(
				(u) => `<tr data-user="${u.user}">
				<td><strong>${u.user}</strong></td>
				<td class="u-text-small">${formatRestoreLastFull(u.last_full)}</td>
				<td class="u-text-small">${formatRestoreLastRestic(u.last_restic)}</td>
				<td><button type="button" class="button button-secondary hbc-restore-view-btn">${_("View backups")}</button></td>
			</tr>`
			)
			.join("");
		wrap.innerHTML = `<table class="hbc-users-table hbc-restore-users-table"><thead><tr>
			<th>${_("User")}</th><th>${_("Last full backup")}</th><th>${_("Last incremental snapshot")}</th><th></th>
		</tr></thead><tbody>${rows}</tbody></table>`;
		wrap.querySelectorAll(".hbc-restore-view-btn").forEach((btn) => {
			btn.addEventListener("click", () => {
				const tr = btn.closest("tr");
				const user = tr?.dataset.user;
				if (user) {
					showRestoreUserDetail(user);
					loadUserBackupsForRestore(user);
				}
			});
		});
	}

	async function loadRestoreUsersOverview() {
		const log = document.getElementById("hbc-restore-log");
		const wrap = document.getElementById("hbc-restore-users-wrap");
		showRestoreUserOverview();
		if (wrap) wrap.innerHTML = `<p class="u-text-small">…</p>`;
		if (log) {
			log.hidden = false;
			log.textContent = "…";
			log.classList.remove("hbc-log--error");
		}
		const j = await api("list_restore_users");
		if (!j.ok) {
			if (log) {
				log.textContent = j.error || JSON.stringify(j, null, 2);
				log.classList.add("hbc-log--error");
			}
			if (wrap) wrap.innerHTML = `<p class="u-text-small">${_("Failed to load users")}</p>`;
			return;
		}
		renderRestoreUsersOverview(j.users || []);
		if (log) {
			log.hidden = true;
			log.textContent = "";
		}
	}

	function renderRestoreFullTable(backups) {
		const wrap = document.getElementById("hbc-restore-full-table");
		if (!wrap) return;
		if (!backups?.length) {
			wrap.innerHTML = `<p class="u-text-small">${_("No full backups")}</p>`;
			return;
		}
		const rows = backups
			.map(
				(b) => `<tr data-backup="${b.name}">
				<td><code>${b.name}</code></td>
				<td class="u-text-small">${b.date || "—"} ${b.time || ""}</td>
				<td class="u-text-small">${b.size || "—"}</td>
			</tr>`
			)
			.join("");
		wrap.innerHTML = `<table class="hbc-users-table hbc-restore-backups-table"><thead><tr>
			<th>${_("Backup")}</th><th>${_("Date")}</th><th>${_("Size")}</th>
		</tr></thead><tbody>${rows}</tbody></table>`;
	}

	function renderRestoreResticTable(snapshots) {
		const wrap = document.getElementById("hbc-restore-restic-table");
		if (!wrap) return;
		if (!snapshots?.length) {
			wrap.innerHTML = `<p class="u-text-small">${_("No restic snapshots")}</p>`;
			return;
		}
		const rows = snapshots
			.map(
				(s) => `<tr data-snapshot="${s.id}">
				<td><code>${s.id}</code></td>
				<td class="u-text-small">${s.time || "—"}</td>
				<td class="u-text-small">${s.size || "—"}</td>
			</tr>`
			)
			.join("");
		wrap.innerHTML = `<table class="hbc-users-table hbc-restore-backups-table"><thead><tr>
			<th>${_("Snapshot")}</th><th>${_("Time")}</th><th>${_("Size")}</th>
		</tr></thead><tbody>${rows}</tbody></table>`;
	}

	async function loadUserBackupsForRestore(userArg) {
		const log = document.getElementById("hbc-restore-log");
		const user = (
			userArg ||
			document.getElementById("hbc-restore-user")?.value ||
			""
		).trim();
		if (!user) {
			if (log) {
				log.hidden = false;
				log.textContent = _("Select a user");
				log.classList.add("hbc-log--error");
			}
			return;
		}
		if (log) {
			log.hidden = false;
			log.textContent = "…";
			log.classList.remove("hbc-log--error");
		}
		const fd = new FormData();
		fd.append("action", "list_user_backups");
		fd.append("user", user);
		const j = await fetch("/backup-center/api.php", {
			method: "POST",
			headers: { "X-CSRF-Token": token },
			body: fd,
			credentials: "same-origin",
		}).then((r) => r.json());
		if (!j.ok) {
			if (log) {
				log.textContent = j.error || JSON.stringify(j, null, 2);
				log.classList.add("hbc-log--error");
			}
			return;
		}
		renderRestoreFullTable(j.full || []);
		renderRestoreResticTable(j.restic || []);
		let msg = _("Loaded") + ": " + (j.full?.length || 0) + " full, " + (j.restic?.length || 0) + " restic";
		if (j.restic_error) msg += "\n" + j.restic_error;
		if (log) {
			log.textContent = msg;
			log.classList.remove("hbc-log--error");
		}
	}

	document.getElementById("hbc-restore-refresh")?.addEventListener("click", loadRestoreUsersOverview);
	document.getElementById("hbc-restore-back")?.addEventListener("click", showRestoreUserOverview);

	function _(s) {
		return s;
	}

	initScheduleForm();
	loadStatus();
})();