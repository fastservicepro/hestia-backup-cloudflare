(function () {
	const app = document.getElementById("hbc-user-app");
	if (!app) return;
	const token = app.dataset.token || "";
	const pageUser = (app.dataset.user || "").trim();
	const form = document.getElementById("hbc-user-form");
	const logEl = document.getElementById("hbc-user-log");
	let pollTimer = null;

	function api(action, body) {
		const fd = body instanceof FormData ? body : null;
		const url = "/backup-center/user-api.php?action=" + encodeURIComponent(action);
		const opts = {
			method: fd ? "POST" : "GET",
			headers: { "X-CSRF-Token": token },
			credentials: "same-origin",
		};
		if (fd) {
			fd.append("token", token);
			opts.body = fd;
		}
		return fetch(url, opts).then((r) => r.json());
	}

	function setLog(msg, ok) {
		if (!logEl) return;
		logEl.hidden = !msg;
		logEl.textContent = msg || "";
		logEl.classList.toggle("hbc-log--ok", !!ok);
		logEl.classList.toggle("hbc-log--err", msg && !ok);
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
		if (Number.isNaN(weekday)) weekday = 0;
		if (Number.isNaN(interval) || interval < 1) interval = 7;
		return { mode, hour, weekday, interval };
	}

	function describeFullSchedule(eff) {
		const s = inferScheduleFromPolicy(eff);
		const hm = String(s.hour).padStart(2, "0") + ":00";
		if (s.mode === "weekly") {
			return _("Weekly") + " " + (WEEKDAY_LABELS[s.weekday] || s.weekday) + " " + _("at") + " " + hm;
		}
		if (s.mode === "interval") {
			return _("Every") + " " + s.interval + " " + _("days") + " " + _("at") + " " + hm;
		}
		return _("Daily") + " " + _("at") + " " + hm;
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
			const wi = parseInt(dow, 10);
			const wd = WEEKDAY_LABELS[wi] || dow;
			return _("Every") + " " + wd + " " + _("at") + " " + hm;
		}
		return schedule;
	}

	function serverIncrementalScheduleNote(j) {
		const configured = !!(j && j.restic_cron_configured);
		const schedule = extractResticCronSchedule(j);
		if (!configured || !schedule) {
			return _("Server incremental (restic) runs: not scheduled.");
		}
		const human = describeResticCronSchedule(schedule);
		return (
			_("Server incremental (restic) runs daily at a fixed server-wide time") +
			": " +
			human +
			" (" +
			schedule +
			"). " +
			_("This is separate from your full backup schedule below.")
		);
	}

	function updateIncrementalScheduleNote(j) {
		const el = document.getElementById("hbc-user-incr-schedule-note");
		if (el) el.textContent = serverIncrementalScheduleNote(j);
	}

	function renderSummary(j, backupCount) {
		const el = document.getElementById("hbc-user-summary");
		if (!el || !j || !j.ok) {
			if (el) el.innerHTML = `<p>${_("Error loading status")}</p>`;
			return;
		}
		const eff = j.effective || {};
		const panel = j.panel || {};
		const src = eff.use_server_default !== false ? _("server default") : _("custom");
		const keep = panel.backups != null && panel.backups !== "" ? String(panel.backups) : "—";
		const incr = panel.backups_incremental || "—";
		const count = backupCount == null ? "—" : String(backupCount);
		el.innerHTML = `
			<dt>${_("Schedule")}</dt>
			<dd class="hbc-sched-summary">
				<div>${describeFullSchedule(eff)}</div>
				<div class="u-text-small"><code>${eff.schedule_cron || "—"}</code> · ${src}</div>
			</dd>
			<dt>${_("Full backups on this account")}</dt><dd>${count}</dd>
			<dt>${_("Last automated full backup")}</dt><dd>${panel.last_full_at || _("never recorded")}</dd>
			<div class="hbc-user-metrics">
				<div><dt>${_("Full backups kept")}</dt><dd>${keep}</dd></div>
				<div><dt>${_("Incremental")}</dt><dd>${incr}</dd></div>
			</div>
		`;
		updateIncrementalScheduleNote(j);
		const human = document.getElementById("hbc-user-sched-human");
		if (human) human.textContent = describeFullSchedule(eff) + " · " + src;
	}

	function fillForm(j) {
		const eff = j.effective || {};
		const panel = j.panel || {};
		const override = j.override || {};
		const useDef = eff.use_server_default !== false && override.use_server_default !== false;
		document.getElementById("hbc-user-use-default").checked = useDef;
		const hasOverrideSched = !!(override.schedule_cron || override.schedule_mode || override.schedule_preset);
		const sched = inferScheduleFromPolicy(useDef ? eff : hasOverrideSched ? override : eff);
		const hourEl = document.getElementById("hbc-user-hour");
		if (hourEl) hourEl.innerHTML = hourSelectOptions(sched.hour);
		const modeEl = document.getElementById("hbc-user-mode");
		if (modeEl) modeEl.value = sched.mode;
		const wdEl = document.getElementById("hbc-user-weekday");
		if (wdEl) wdEl.value = String(sched.weekday);
		const ivEl = document.getElementById("hbc-user-interval");
		if (ivEl) ivEl.value = String(sched.interval);
		const keepEl = document.getElementById("hbc-user-keep");
		if (panel.backups != null && panel.backups !== "") {
			keepEl.value = String(panel.backups);
		} else {
			keepEl.value = "";
		}
		const incrEl = document.getElementById("hbc-user-incr");
		if (panel.backups_incremental === "yes" || panel.backups_incremental === "no") {
			incrEl.value = panel.backups_incremental;
		}
		const incrWrap = document.getElementById("hbc-user-incr-wrap");
		if (incrWrap && panel.server_incremental_enabled === "no") {
			incrWrap.style.opacity = "0.6";
		}
		toggleDisabled();
	}

	function toggleDisabled() {
		const useDef = document.getElementById("hbc-user-use-default").checked;
		const mode = document.getElementById("hbc-user-mode")?.value || "daily";
		["hbc-user-mode", "hbc-user-hour", "hbc-user-weekday", "hbc-user-interval"].forEach((id) => {
			const el = document.getElementById(id);
			if (el) el.disabled = useDef;
		});
		const wdWrap = document.getElementById("hbc-user-weekday-wrap");
		const ivWrap = document.getElementById("hbc-user-interval-wrap");
		if (wdWrap) wdWrap.hidden = mode !== "weekly";
		if (ivWrap) ivWrap.hidden = mode !== "interval";
	}

	function renderRestoreStatus(j) {
		const box = document.getElementById("hbc-user-restore-status");
		const text = document.getElementById("hbc-user-restore-status-text");
		if (!box || !text) return;
		const foreignUser = pageUser && j && j.user && j.user !== pageUser;
		const foreignTar =
			pageUser &&
			j &&
			j.backup &&
			String(j.backup).endsWith(".tar") &&
			!String(j.backup).startsWith(pageUser + ".");
		if (!j || !j.ok || !j.state || j.state === "idle" || foreignUser || foreignTar) {
			box.hidden = true;
			box.classList.remove("is-running", "is-ok", "is-err");
			return;
		}
		box.hidden = false;
		box.classList.toggle("is-running", j.state === "queued" || j.state === "running");
		box.classList.toggle("is-ok", j.state === "success");
		box.classList.toggle("is-err", j.state === "failed");
		const bits = [
			j.state,
			j.stage && j.stage !== j.state ? j.stage : "",
			j.backup || "",
			j.message || "",
		].filter(Boolean);
		text.textContent = bits.join(" · ");
		if (j.state === "queued" || j.state === "running") startPoll();
		else stopPoll();
	}

	function startPoll() {
		if (pollTimer) return;
		pollTimer = setInterval(() => {
			api("restore_status").then(renderRestoreStatus).catch(() => {});
		}, 2000);
	}

	function stopPoll() {
		if (!pollTimer) return;
		clearInterval(pollTimer);
		pollTimer = null;
	}

	function renderFullTable(backups) {
		const wrap = document.getElementById("hbc-user-full-table");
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
				<td class="u-text-small">${b.type || "—"}</td>
				<td><button type="button" class="button button-secondary hbc-user-restore-full">${_("Restore")}</button></td>
			</tr>`
			)
			.join("");
		wrap.innerHTML = `<table class="hbc-users-table hbc-restore-backups-table"><thead><tr>
			<th>${_("Backup")}</th><th>${_("Date")}</th><th>${_("Size")}</th><th>${_("Type")}</th><th></th>
		</tr></thead><tbody>${rows}</tbody></table>`;
		wrap.querySelectorAll(".hbc-user-restore-full").forEach((btn) => {
			btn.addEventListener("click", () => {
				const name = btn.closest("tr")?.dataset.backup;
				if (name) restoreBackup({ full: name });
			});
		});
	}

	function renderResticTable(snapshots) {
		const wrap = document.getElementById("hbc-user-restic-table");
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
				<td><button type="button" class="button button-secondary hbc-user-restore-restic">${_("Restore")}</button></td>
			</tr>`
			)
			.join("");
		wrap.innerHTML = `<table class="hbc-users-table hbc-restore-backups-table"><thead><tr>
			<th>${_("Snapshot")}</th><th>${_("Time")}</th><th>${_("Size")}</th><th></th>
		</tr></thead><tbody>${rows}</tbody></table>`;
		wrap.querySelectorAll(".hbc-user-restore-restic").forEach((btn) => {
			btn.addEventListener("click", () => {
				const id = btn.closest("tr")?.dataset.snapshot;
				if (id) restoreBackup({ restic: id });
			});
		});
	}

	async function loadBackups() {
		const j = await api("list_backups");
		const countEl = document.getElementById("hbc-user-backup-count");
		if (!j || !j.ok) {
			if (countEl) countEl.textContent = (j && j.error) || _("Failed to load backups");
			return 0;
		}
		const n = (j.full || []).length;
		if (countEl) {
			countEl.textContent =
				n +
				" " +
				(n === 1 ? _("backup") : _("backups")) +
				" · " +
				((j.restic || []).length) +
				" restic";
		}
		renderFullTable(j.full || []);
		renderResticTable(j.restic || []);
		return n;
	}

	async function restoreBackup(opts) {
		const label = opts.full || opts.restic || "";
		const msg =
			_("Restore this backup?") +
			"\n" +
			label +
			"\n\n" +
			_("This queues the same Hestia restore used on the Backups page and overwrites live data. Continue?");
		if (!window.confirm(msg)) return;
		const fd = new FormData();
		fd.append("action", "restore_backup");
		fd.append("confirm", "yes");
		if (opts.full) fd.append("full", opts.full);
		if (opts.restic) fd.append("restic", opts.restic);
		const j = await api("restore_backup", fd);
		if (j && j.ok) {
			setLog(_("Restore queued"), true);
			const st = await api("restore_status");
			renderRestoreStatus(st);
			startPoll();
		} else {
			setLog((j && j.error) || _("Restore failed"), false);
			renderRestoreStatus({
				ok: true,
				state: "failed",
				stage: "failed",
				backup: label,
				message: (j && j.error) || _("Restore failed"),
			});
		}
	}

	document.getElementById("hbc-user-use-default")?.addEventListener("change", toggleDisabled);
	document.getElementById("hbc-user-mode")?.addEventListener("change", toggleDisabled);

	form?.addEventListener("submit", async (e) => {
		e.preventDefault();
		setLog(_("Saving…"), true);
		const fd = new FormData(form);
		fd.append("action", "policy_save");
		if (!document.getElementById("hbc-user-use-default").checked) {
			fd.delete("use_server_default");
		}
		const j = await api("policy_save", fd);
		if (j && j.ok) {
			setLog(_("Saved"), true);
			await refreshAll();
		} else {
			setLog((j && j.error) || _("Save failed"), false);
		}
	});

	async function refreshAll() {
		const st = await api("status");
		const n = await loadBackups();
		renderSummary(st, n);
		fillForm(st);
		const rs = await api("restore_status");
		renderRestoreStatus(rs);
	}

	refreshAll();

	function _(s) {
		return s;
	}
})();
