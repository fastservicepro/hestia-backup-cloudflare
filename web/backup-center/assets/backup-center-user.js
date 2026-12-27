(function () {
	const app = document.getElementById("hbc-user-app");
	if (!app) return;
	const token = app.dataset.token || "";
	const form = document.getElementById("hbc-user-form");
	const logEl = document.getElementById("hbc-user-log");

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

	function renderSummary(j) {
		const el = document.getElementById("hbc-user-summary");
		if (!el || !j || !j.ok) {
			if (el) el.innerHTML = `<p>${_("Error loading status")}</p>`;
			return;
		}
		const eff = j.effective || {};
		const panel = j.panel || {};
		const cron = eff.schedule_cron || "—";
		const preset = eff.schedule_preset || "";
		const src = eff.use_server_default ? _("server default") : _("custom");
		el.innerHTML = `
			<dt>${_("Effective full schedule")}</dt><dd>${cron} <span class="u-text-small">(${preset}) · ${src}</span></dd>
			<dt>${_("Last automated full backup")}</dt><dd>${panel.last_full_at || _("never recorded")}</dd>
			<dt>${_("BACKUPS")}</dt><dd>${panel.backups ?? "—"}</dd>
			<dt>${_("BACKUPS_INCREMENTAL")}</dt><dd>${panel.backups_incremental || "—"}</dd>
		`;
	}

	function fillForm(j) {
		const eff = j.effective || {};
		const panel = j.panel || {};
		const override = j.override || {};
		const useDef = eff.use_server_default !== false && override.use_server_default !== false;
		document.getElementById("hbc-user-use-default").checked = useDef;
		const preset = useDef ? eff.schedule_preset : override.schedule_preset || eff.schedule_preset;
		const presetEl = document.getElementById("hbc-user-preset");
		if (preset && [...presetEl.options].some((o) => o.value === preset)) {
			presetEl.value = preset;
		} else if (!useDef && override.schedule_cron) {
			presetEl.value = "custom";
		}
		document.getElementById("hbc-user-cron").value = useDef
			? ""
			: override.schedule_cron || eff.schedule_cron || "";
		document.getElementById("hbc-user-keep").value = panel.backups ?? "";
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
		const preset = document.getElementById("hbc-user-preset").value;
		document.getElementById("hbc-user-preset").disabled = useDef;
		document.getElementById("hbc-user-cron").disabled = useDef || preset !== "custom";
	}

	document.getElementById("hbc-user-use-default")?.addEventListener("change", toggleDisabled);
	document.getElementById("hbc-user-preset")?.addEventListener("change", toggleDisabled);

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
			const st = await api("status");
			renderSummary(st);
			fillForm(st);
		} else {
			setLog((j && j.error) || _("Save failed"), false);
		}
	});

	api("status").then((j) => {
		renderSummary(j);
		fillForm(j);
	});
})();