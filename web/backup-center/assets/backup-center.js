(function () {
	const app = document.getElementById("hbc-app");
	if (!app) return;
	const token = app.dataset.token || "";
	let lastStatus = null;
	let savedRemoteName = "r2backup";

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

	const SCHEDULE_PRESETS = [
		{ value: "daily_2am", label: "Daily 02:00" },
		{ value: "daily_3am", label: "Daily 03:00" },
		{ value: "daily_4am", label: "Daily 04:00" },
		{ value: "weekly_sun_2am", label: "Weekly Sun 02:00" },
		{ value: "weekly_sun_3am", label: "Weekly Sun 03:00" },
		{ value: "custom", label: _("Custom cron") },
	];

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
				const preset = eff.schedule_preset || "daily_4am";
				const cronVal = eff.schedule_cron || "";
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
				const presetOpts = SCHEDULE_PRESETS.map(
					(p) => `<option value="${p.value}" ${p.value === preset ? "selected" : ""}>${p.label}</option>`
				).join("");
				return `<tr data-user="${u.user}">
					<td><strong>${u.user}</strong>${u.suspended === "yes" ? ' <span class="hbc-badge hbc-badge--warn">suspended</span>' : ""}</td>
					<td>BACKUPS=${u.backups || "—"}</td>
					<td>${incr}</td>
					<td><label class="u-text-small"><input type="checkbox" class="hbc-use-default" ${useDef ? "checked" : ""}> ${_("server default")}</label></td>
					<td><select class="form-control hbc-user-preset" ${useDef ? "disabled" : ""}>${presetOpts}</select></td>
					<td><input class="form-control form-control--cron hbc-user-cron" type="text" placeholder="0 4 * * *" value="${cronVal}" ${useDef || preset !== "custom" ? "disabled" : ""}></td>
					<td><input class="form-control hbc-user-keep" type="number" min="0" max="99" value="${keepDisplay}" placeholder="${keepPlaceholder}" title="${_("Optional BACKUPS override")}"></td>
					<td><button type="button" class="button button-secondary hbc-save-user">${_("Save")}</button></td>
					<td class="u-text-small">${u.last_full_at || "—"}</td>
				</tr>`;
			})
			.join("");
		wrap.innerHTML = `<table class="hbc-users-table"><thead><tr>
			<th>${_("User")}</th><th>BACKUPS</th><th>${_("Incremental")}</th><th>${_("Default")}</th>
			<th>${_("Full preset")}</th><th>${_("Cron")}</th><th>${_("Keep")}</th><th></th><th>${_("Last full")}</th>
		</tr></thead><tbody>${rows}</tbody></table>`;

		wrap.querySelectorAll(".hbc-use-default").forEach((cb) => {
			cb.addEventListener("change", (ev) => {
				const tr = ev.target.closest("tr");
				const on = ev.target.checked;
				tr.querySelector(".hbc-user-preset").disabled = on;
				const preset = tr.querySelector(".hbc-user-preset").value;
				tr.querySelector(".hbc-user-cron").disabled = on || preset !== "custom";
			});
		});
		wrap.querySelectorAll(".hbc-user-preset").forEach((sel) => {
			sel.addEventListener("change", (ev) => {
				const tr = ev.target.closest("tr");
				const custom = ev.target.value === "custom";
				tr.querySelector(".hbc-user-cron").disabled = tr.querySelector(".hbc-use-default").checked || !custom;
			});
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
		if (tr.querySelector(".hbc-use-default").checked) {
			fd.append("use_server_default", "1");
		} else {
			const preset = tr.querySelector(".hbc-user-preset").value;
			if (preset === "custom") {
				fd.append("cron", tr.querySelector(".hbc-user-cron").value.trim());
			} else {
				fd.append("preset", preset);
			}
			const keep = tr.querySelector(".hbc-user-keep").value.trim();
			if (keep) fd.append("keep_backups", keep);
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

	function updateRemoteWarn() {
		const warn = document.getElementById("hbc-remote-warn");
		const inp = document.getElementById("hbc-remote");
		if (!warn || !inp) return;
		const v = inp.value.trim();
		const prev = savedRemoteName;
		const enBase = app.dataset.remoteWarnEn || "";
		if (prev && v && v !== prev && (lastStatus?.module_remotes || []).includes(prev)) {
			warn.hidden = false;
			warn.className = "u-text-small hbc-bi-hint";
			warn.textContent = enBase + (enBase ? " " : "") + "(" + prev + ")";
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
			let msg = j.error || _("Test failed") + "\n" + JSON.stringify(j, null, 2);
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

	loadStatus();
})();