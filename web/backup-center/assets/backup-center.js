(function () {
	const app = document.getElementById("hbc-app");
	if (!app) return;
	const token = app.dataset.token || "";
	let lastStatus = null;
	let savedRemoteName = "r2hestia";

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
			return fetch(url + "&" + new URLSearchParams(body), opts).then((r) => r.json());
		}
		return fetch(url, opts).then((r) => r.json());
	}

	function showPanel(n) {
		document.querySelectorAll(".hbc-panel").forEach((p) => {
			p.classList.toggle("is-active", p.dataset.panel === String(n));
		});
		document.querySelectorAll(".hbc-steps li").forEach((li) => {
			li.classList.toggle("is-active", li.dataset.step === String(n));
			li.addEventListener("click", () => showPanel(li.dataset.step));
		});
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

	function renderSummary(j) {
		const el = document.getElementById("hbc-status-summary");
		if (!el) return;
		if (!j || !j.ok) {
			el.innerHTML = `<p>${_("Error loading status")}</p>`;
			return;
		}
		const st = j.state || {};
		const target = [st.remote, st.bucket, st.prefix].filter(Boolean).join(" · ");
		const rcloneInSystem = (j.backup_system || "")
			.split(",")
			.map((s) => s.trim())
			.includes("rclone");
		const keepBackups =
			(j.retention && (j.retention.keep_backups ?? j.retention.retention_days)) || "—";
		const hestiaHost =
			j.backup_host ||
			(j.hestia_rclone_backup && j.hestia_rclone_backup.host) ||
			"—";
		const hestiaPath = j.backup_path || (j.hestia_rclone_backup && j.hestia_rclone_backup.path) || "";
		el.innerHTML = `
			<dl>
				<dt>${_("Version")}</dt><dd>${j.version || "—"}</dd>
				<dt>${_("Backup system")}</dt><dd>${j.backup_system || "—"} ${rcloneInSystem ? badge(true, "rclone", "") : ""}</dd>
				<dt>${_("Active remote / path")}</dt><dd>${target || _("not configured")}</dd>
				<dt>${_("Hestia backup host (rclone)")}</dt><dd>${hestiaHost}${hestiaPath ? " → " + hestiaPath : ""}</dd>
				<dt>${_("rclone")}</dt><dd>${badge(j.rclone_installed, _("installed"), _("missing"))}</dd>
				<dt>${_("Orchestrator cron")}</dt><dd>${badge(j.cron_configured, _("configured"), _("not set"))}<br><span class="u-text-small">${j.cron_line || ""}</span></dd>
				<dt>${_("Default full schedule")}</dt><dd>${(j.policy_default && j.policy_default.schedule_cron) || "—"} <span class="u-text-small">(${(j.policy_default && j.policy_default.schedule_preset) || ""})</span></dd>
				<dt>${_("Full backups kept (packages)")}</dt><dd>${keepBackups}</dd>
			</dl>`;
		renderResticSummary(j);
		renderUsersTable(j.policy_users || []);
	}

	function renderResticSummary(j) {
		const el = document.getElementById("hbc-restic-summary");
		if (!el) return;
		const rc = j.restic_config || {};
		const repo = rc.REPO || j.suggested_restic_repo || "—";
		el.innerHTML = `
			<dl>
				<dt>${_("BACKUP_INCREMENTAL (server)")}</dt><dd>${j.backup_incremental || _("—")}</dd>
				<dt>${_("Restic REPO")}</dt><dd class="u-text-small">${repo}</dd>
				<dt>${_("Incremental retention")}</dt><dd class="u-text-small">SNAPSHOTS=${rc.SNAPSHOTS || "—"} · daily=${rc.KEEP_DAILY || "—"} · weekly=${rc.KEEP_WEEKLY || "—"} · monthly=${rc.KEEP_MONTHLY || "—"} · yearly=${rc.KEEP_YEARLY || "—"}</dd>
				<dt>${_("Restic cron")}</dt><dd>${badge(j.restic_cron_configured, _("configured"), _("not set"))}<br><span class="u-text-small">${j.restic_cron_line || ""}</span></dd>
			</dl>`;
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

	function renderUsersTable(users) {
		const wrap = document.getElementById("hbc-users-table");
		if (!wrap) return;
		if (!users.length) {
			wrap.innerHTML = `<p class="u-text-small">${_("No users found")}</p>`;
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
				const incr = `<select class="form-control hbc-user-incr"><option value="yes" ${incrVal === "yes" ? "selected" : ""}>yes</option><option value="no" ${incrVal === "no" ? "selected" : ""}>no</option></select>`;
				const keepDisplay =
					!useDef && eff.keep_backups != null && eff.keep_backups !== ""
						? String(eff.keep_backups)
						: !useDef && u.backups
							? String(u.backups)
							: "";
				const keepPlaceholder =
					useDef && eff.keep_backups != null && eff.keep_backups !== ""
						? String(eff.keep_backups)
						: "—";
				const modeOpts = ["daily", "weekly", "interval"]
					.map(
						(m) =>
							`<option value="${m}" ${m === sched.mode ? "selected" : ""}>${m === "daily" ? _("Daily") : m === "weekly" ? _("Weekly") : _("Every N days")}</option>`
					)
					.join("");
				const wdOpts = WEEKDAY_LABELS.map(
					(lbl, i) => `<option value="${i}" ${i === sched.weekday ? "selected" : ""}>${lbl}</option>`
				).join("");
				return `<tr data-user="${u.user}">
					<td><strong>${u.user}</strong>${u.suspended === "yes" ? ' <span class="hbc-badge hbc-badge--warn">suspended</span>' : ""}${disabled ? ' <span class="hbc-badge hbc-badge--warn">' + _("backups off") + "</span>" : ""}</td>
					<td>BACKUPS=${u.backups || "—"}</td>
					<td>${incr}</td>
					<td><label class="u-text-small" title="${_("Skip full and incremental backups for this user")}"><input type="checkbox" class="hbc-backups-off" data-was-off="${disabled ? "1" : "0"}" ${disabled ? "checked" : ""}> ${_("All backups off")}</label></td>
					<td><label class="u-text-small"><input type="checkbox" class="hbc-use-default" ${useDef ? "checked" : ""}> ${_("server default")}</label></td>
					<td><select class="form-control hbc-user-mode" ${useDef ? "disabled" : ""}>${modeOpts}</select></td>
					<td><select class="form-control hbc-user-hour" ${useDef ? "disabled" : ""}>${hourSelectOptions(sched.hour)}</select></td>
					<td class="hbc-user-weekday-cell"><select class="form-control hbc-user-weekday" ${useDef || sched.mode !== "weekly" ? "disabled" : ""}>${wdOpts}</select></td>
					<td class="hbc-user-interval-cell"><input class="form-control hbc-user-interval" type="number" min="1" max="90" value="${sched.interval}" ${useDef || sched.mode !== "interval" ? "disabled" : ""}></td>
					<td><input class="form-control hbc-user-keep" type="number" min="0" max="99" value="${keepDisplay}" placeholder="${keepPlaceholder}" title="${_("Optional BACKUPS override")}"></td>
					<td><button type="button" class="button button-secondary hbc-save-user">${_("Save")}</button></td>
					<td class="u-text-small">${u.last_full_at || "—"}</td>
				</tr>`;
			})
			.join("");
		wrap.innerHTML = `<table class="hbc-users-table"><thead><tr>
			<th>${_("User")}</th><th>BACKUPS</th><th>${_("Incremental")}</th><th>${_("All off")}</th><th>${_("Default")}</th>
			<th>${_("Type")}</th><th>${_("Hour")}</th><th>${_("Weekday")}</th><th>${_("N days")}</th><th>${_("Keep")}</th><th></th><th>${_("Last full")}</th>
		</tr></thead><tbody>${rows}</tbody></table>`;

		function syncUserScheduleRow(tr) {
			const useDef = tr.querySelector(".hbc-use-default").checked;
			const off = tr.querySelector(".hbc-backups-off").checked;
			const mode = tr.querySelector(".hbc-user-mode").value;
			tr.querySelector(".hbc-user-mode").disabled = useDef || off;
			tr.querySelector(".hbc-user-hour").disabled = useDef || off;
			tr.querySelector(".hbc-user-weekday").disabled = useDef || off || mode !== "weekly";
			tr.querySelector(".hbc-user-interval").disabled = useDef || off || mode !== "interval";
		}
		wrap.querySelectorAll("tbody tr").forEach((tr) => syncUserScheduleRow(tr));
		wrap.querySelectorAll(".hbc-use-default, .hbc-backups-off, .hbc-user-mode").forEach((el) => {
			el.addEventListener("change", (ev) => syncUserScheduleRow(ev.target.closest("tr")));
		});
		wrap.querySelectorAll(".hbc-save-user").forEach((btn) => {
			btn.addEventListener("click", () => saveUserPolicy(btn.closest("tr")));
		});
	}

	async function saveUserPolicy(tr) {
		if (!tr) return;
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
		if (!backupsOff) {
			if (tr.querySelector(".hbc-use-default").checked) {
				fd.append("use_server_default", "1");
			} else {
				fd.append("schedule_mode", tr.querySelector(".hbc-user-mode").value);
				fd.append("schedule_hour", tr.querySelector(".hbc-user-hour").value);
				if (tr.querySelector(".hbc-user-mode").value === "weekly") {
					fd.append("schedule_weekday", tr.querySelector(".hbc-user-weekday").value);
				}
				if (tr.querySelector(".hbc-user-mode").value === "interval") {
					fd.append("schedule_interval_days", tr.querySelector(".hbc-user-interval").value);
				}
				const keep = tr.querySelector(".hbc-user-keep").value.trim();
				if (keep) fd.append("keep_backups", keep);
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
		if (log) {
			log.hidden = false;
			log.textContent = JSON.stringify(j, null, 2);
			log.classList.toggle("hbc-log--error", !j.ok);
		}
		if (j.ok) loadStatus();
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

	function biWarnHtml(en, ru, extra) {
		const suffix = extra ? " " + extra : "";
		return (
			'<span class="hbc-bi">' +
			'<span class="hbc-bi-en" lang="en">' +
			en +
			suffix +
			"</span>" +
			'<span class="hbc-bi-ru" lang="ru">' +
			ru +
			suffix +
			"</span></span>"
		);
	}

	function updateRemoteWarn() {
		const warn = document.getElementById("hbc-remote-warn");
		const inp = document.getElementById("hbc-remote");
		if (!warn || !inp) return;
		const v = inp.value.trim();
		const prev = savedRemoteName;
		const enBase = app.dataset.remoteWarnEn || "";
		const ruBase = app.dataset.remoteWarnRu || "";
		if (prev && v && v !== prev && (lastStatus?.module_remotes || []).includes(prev)) {
			warn.hidden = false;
			warn.className = "u-text-small hbc-bi-hint";
			warn.innerHTML = biWarnHtml(enBase, ruBase, prev);
		} else {
			warn.hidden = true;
			warn.innerHTML = "";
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
			log.textContent = j.error || j.error_ru || JSON.stringify(j, null, 2);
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
					? _("A newer release is available. Re-run install-remote.sh or install.sh on the server to upgrade.")
					: _("You are on the latest release."));
			log.textContent = msg;
		} else {
			log.classList.add("hbc-log--error");
			log.textContent = j.error || _("Update check failed") + "\n" + JSON.stringify(j, null, 2);
		}
	});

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
			let msg = j.error_ru || _("Test failed") + "\n" + JSON.stringify(j, null, 2);
			log.textContent = msg;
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

	function _(s) {
		return s;
	}

	initScheduleForm();
	loadStatus();
})();