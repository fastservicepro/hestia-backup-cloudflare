<?php
/**
 * JSON API for hestia-backup-center wizard.
 */
ob_start();
include $_SERVER["DOCUMENT_ROOT"] . "/inc/main.php";
header("Content-Type: application/json; charset=utf-8");

if ($_SESSION["userContext"] !== "admin" || !empty($_SESSION["look"])) {
	http_response_code(403);
	echo json_encode(["ok" => false, "error" => "admin only"]);
	exit();
}

$token = $_SERVER["HTTP_X_CSRF_TOKEN"] ?? ($_POST["token"] ?? ($_GET["token"] ?? ""));
if (empty($token) || $token !== ($_SESSION["token"] ?? "")) {
	http_response_code(403);
	echo json_encode(["ok" => false, "error" => "invalid csrf token"]);
	exit();
}

$action = $_GET["action"] ?? ($_POST["action"] ?? "");
$bin = "/usr/bin/sudo";

function bc_exec(string $cmd): array {
	$output = [];
	$return_var = 0;
	exec($cmd . " 2>&1", $output, $return_var);
	$raw = implode("\n", $output);
	$json = null;
	if (preg_match('/(\{.*\})\s*$/s', $raw, $m)) {
		$json = json_decode($m[1], true);
	}
	if ($json === null) {
		$json = json_decode($raw, true);
	}
	return [$return_var, $raw, $json];
}

function bc_schedule_payload_from_post(): array {
	$preset = trim($_POST["preset"] ?? "");
	if ($preset !== "") {
		return ["preset" => $preset];
	}
	$mode = strtolower(trim($_POST["schedule_mode"] ?? $_POST["mode"] ?? ""));
	$payload = [];
	if ($mode !== "") {
		$payload["mode"] = $mode;
	}
	$hour = trim($_POST["schedule_hour"] ?? $_POST["hour"] ?? "");
	if ($hour !== "" && ctype_digit($hour)) {
		$payload["hour"] = (int) $hour;
	}
	$dow = trim($_POST["schedule_weekday"] ?? $_POST["weekday"] ?? "");
	if ($dow !== "" && ctype_digit($dow)) {
		$payload["weekday"] = (int) $dow;
	}
	$interval = trim($_POST["schedule_interval_days"] ?? $_POST["interval_days"] ?? "");
	if ($interval !== "" && ctype_digit($interval)) {
		$payload["interval_days"] = (int) $interval;
	}
	$cron = trim($_POST["cron"] ?? "");
	if ($cron !== "") {
		$payload["cron"] = $cron;
	}
	return $payload;
}

function bc_schedule_json_tmp(array $payload): string {
	$tmp = tempnam("/tmp", "hbcsched");
	file_put_contents($tmp, json_encode($payload, JSON_UNESCAPED_SLASHES));
	chmod($tmp, 0600);
	return $tmp;
}

switch ($action) {
	case "status":
		[$rc, $raw, $json] = bc_exec("$bin /usr/local/hestia/bin/v-backup-center-status");
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "repair_rclone_host":
		[$rc, $raw, $json] = bc_exec(
			"$bin /usr/local/hestia/bin/v-backup-center-configure-rclone --repair-host"
		);
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "configure_rclone":
		$remote = trim($_POST["remote"] ?? "r2hestia");
		$access_key = trim($_POST["access_key"] ?? "");
		$secret = $_POST["secret"] ?? "";
		$endpoint = trim($_POST["endpoint"] ?? "");
		$bucket = trim($_POST["bucket"] ?? "");
		$prefix = trim($_POST["prefix"] ?? "");
		if ($access_key === "" || $secret === "" || $endpoint === "" || $bucket === "") {
			echo json_encode(["ok" => false, "error" => "remote, access_key, secret, endpoint, bucket required"]);
			exit();
		}
		if (!preg_match('/^[A-Za-z0-9_-]+$/', $remote)) {
			echo json_encode(["ok" => false, "error" => "invalid remote name"]);
			exit();
		}
		$payload = json_encode([
			"remote" => $remote,
			"access_key" => $access_key,
			"secret" => $secret,
			"endpoint" => $endpoint,
			"bucket" => $bucket,
			"prefix" => $prefix,
		], JSON_UNESCAPED_SLASHES);
		$tmp = tempnam("/tmp", "hbcfg");
		file_put_contents($tmp, $payload);
		chmod($tmp, 0600);
		[$rc, $raw, $json] = bc_exec(
			"$bin /usr/local/hestia/bin/v-backup-center-configure-rclone --json-file " . escapeshellarg($tmp)
		);
		@unlink($tmp);
		if (is_array($json)) {
			unset($json["secret"]);
		}
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "set_schedule":
		$payload = bc_schedule_payload_from_post();
		if ($payload === []) {
			echo json_encode(["ok" => false, "error" => "schedule mode/hour or preset required"]);
			exit();
		}
		$tmp = bc_schedule_json_tmp($payload);
		[$rc, $raw, $json] = bc_exec(
			"$bin /usr/local/hestia/bin/v-backup-center-set-schedule --json-file " . escapeshellarg($tmp)
		);
		@unlink($tmp);
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "set_retention":
		$n = preg_replace("/[^0-9]/", "", (string) ($_POST["retention"] ?? $_POST["n"] ?? ""));
		if ($n === "" || (int) $n < 1) {
			echo json_encode(["ok" => false, "error" => "keep_backups count must be >= 1"]);
			exit();
		}
		[$rc, $raw, $json] = bc_exec(
			"$bin /usr/local/hestia/bin/v-backup-center-set-retention " . escapeshellarg($n)
		);
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "test":
		[$rc, $raw, $json] = bc_exec("$bin /usr/local/hestia/bin/v-backup-center-test");
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "list_prefixes":
		$useState = true;
		$access_key = trim($_POST["access_key"] ?? "");
		$secret = $_POST["secret"] ?? "";
		$endpoint = trim($_POST["endpoint"] ?? "");
		$bucket = trim($_POST["bucket"] ?? "");
		$remote = trim($_POST["remote"] ?? "r2hestia");
		if ($access_key !== "" && $secret !== "" && $endpoint !== "" && $bucket !== "") {
			if (!preg_match('/^[A-Za-z0-9_-]+$/', $remote)) {
				echo json_encode(["ok" => false, "error" => "invalid remote name"]);
				exit();
			}
			$payload = json_encode([
				"remote" => $remote,
				"access_key" => $access_key,
				"secret" => $secret,
				"endpoint" => $endpoint,
				"bucket" => $bucket,
			], JSON_UNESCAPED_SLASHES);
			$tmp = tempnam("/tmp", "hbpre");
			file_put_contents($tmp, $payload);
			chmod($tmp, 0600);
			[$rc, $raw, $json] = bc_exec(
				"$bin /usr/local/hestia/bin/v-backup-center-list-prefixes --json-file " . escapeshellarg($tmp)
			);
			@unlink($tmp);
			$useState = false;
		}
		if ($useState) {
			[$rc, $raw, $json] = bc_exec("$bin /usr/local/hestia/bin/v-backup-center-list-prefixes");
		}
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "remove_remote":
		$remote = trim($_POST["remote"] ?? ($_GET["remote"] ?? ""));
		if ($remote === "" || !preg_match('/^[A-Za-z0-9_-]+$/', $remote)) {
			echo json_encode(["ok" => false, "error" => "invalid remote name"]);
			exit();
		}
		[$rc, $raw, $json] = bc_exec(
			"$bin /usr/local/hestia/bin/v-backup-center-remove-remote " . escapeshellarg($remote)
		);
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "set_prefix":
		$prefix = trim($_POST["prefix"] ?? "");
		[$rc, $raw, $json] = bc_exec(
			"$bin /usr/local/hestia/bin/v-backup-center-set-prefix " . escapeshellarg($prefix)
		);
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "policy_list":
		[$rc, $raw, $json] = bc_exec("$bin /usr/local/hestia/bin/v-backup-center-policy-get --all-effective");
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "policy_set_user":
		$user = trim($_POST["user"] ?? "");
		if ($user === "" || !preg_match('/^[a-z0-9][a-z0-9_-]{0,30}$/i', $user)) {
			echo json_encode(["ok" => false, "error" => "invalid user"]);
			exit();
		}
		$useDefault = !empty($_POST["use_server_default"]);
		$keep = preg_replace("/[^0-9]/", "", (string) ($_POST["keep_backups"] ?? ""));
		$backupsOff = strtolower(trim($_POST["backups_disabled"] ?? ""));
		if ($backupsOff === "yes" || $backupsOff === "no") {
			$cmd = "$bin /usr/local/hestia/bin/v-backup-center-policy-set --user " . escapeshellarg($user)
				. " --backups-disabled " . escapeshellarg($backupsOff);
			$incr = strtolower(trim($_POST["backups_incremental"] ?? ""));
			if ($incr === "yes" || $incr === "no") {
				$cmd .= " --incremental " . escapeshellarg($incr);
			}
			[$rc, $raw, $json] = bc_exec($cmd);
			echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
			break;
		}
		$payload = ["target" => "user", "user" => $user];
		if ($useDefault) {
			$payload["use_server_default"] = true;
			if ($keep !== "") {
				$payload["keep_backups"] = (int) $keep;
			}
		} else {
			$payload = array_merge($payload, bc_schedule_payload_from_post());
			if ($keep !== "") {
				$payload["keep_backups"] = (int) $keep;
			}
		}
		$incr = strtolower(trim($_POST["backups_incremental"] ?? ""));
		if ($incr === "yes" || $incr === "no") {
			$payload["incremental"] = $incr;
		}
		$hasSchedule = $useDefault || !empty($payload["preset"]) || !empty($payload["mode"]) || !empty($payload["cron"]);
		if (!$hasSchedule) {
			echo json_encode(["ok" => false, "error" => "schedule, use_server_default, or backups_disabled required"]);
			exit();
		}
		$tmp = bc_schedule_json_tmp($payload);
		[$rc, $raw, $json] = bc_exec(
			"$bin /usr/local/hestia/bin/v-backup-center-policy-set --json-file " . escapeshellarg($tmp)
		);
		@unlink($tmp);
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "policy_set_default":
		$preset = trim($_POST["preset"] ?? "");
		$cron = trim($_POST["cron"] ?? "");
		if ($preset !== "") {
			$cmd = "$bin /usr/local/hestia/bin/v-backup-center-policy-set --default --preset " . escapeshellarg($preset);
		} elseif ($cron !== "") {
			$cmd = "$bin /usr/local/hestia/bin/v-backup-center-policy-set --default --cron " . escapeshellarg($cron);
		} else {
			echo json_encode(["ok" => false, "error" => "preset or cron required"]);
			exit();
		}
		[$rc, $raw, $json] = bc_exec($cmd);
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "ensure_restic_cron":
		$preset = trim($_POST["preset"] ?? "daily_3am");
		[$rc, $raw, $json] = bc_exec(
			"$bin /usr/local/hestia/bin/v-backup-center-ensure-restic-cron --preset " . escapeshellarg($preset)
		);
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "set_incremental":
		if (!empty($_POST["disable"])) {
			$cmd = "$bin /usr/local/hestia/bin/v-backup-center-set-incremental --disable";
		} else {
			$repo = trim($_POST["repo"] ?? "");
			$useSuggested = !empty($_POST["use_suggested_repo"]);
			$snapshots = preg_replace("/[^0-9-]/", "", (string) ($_POST["snapshots"] ?? "7"));
			$keepDaily = preg_replace("/[^0-9-]/", "", (string) ($_POST["keep_daily"] ?? "7"));
			$keepWeekly = preg_replace("/[^0-9-]/", "", (string) ($_POST["keep_weekly"] ?? "4"));
			$keepMonthly = preg_replace("/[^0-9-]/", "", (string) ($_POST["keep_monthly"] ?? "6"));
			$keepYearly = preg_replace("/[^0-9-]/", "", (string) ($_POST["keep_yearly"] ?? "1"));
			if ($repo === "" && !$useSuggested) {
				echo json_encode(["ok" => false, "error" => "repo required or use suggested"]);
				exit();
			}
			$cmd = "$bin /usr/local/hestia/bin/v-backup-center-set-incremental";
			if ($useSuggested) {
				$cmd .= " --use-suggested-repo";
			} else {
				$cmd .= " --repo " . escapeshellarg($repo);
			}
			$cmd .= " --snapshots " . escapeshellarg($snapshots !== "" ? $snapshots : "7");
			$cmd .= " --keep-daily " . escapeshellarg($keepDaily !== "" ? $keepDaily : "7");
			$cmd .= " --keep-weekly " . escapeshellarg($keepWeekly !== "" ? $keepWeekly : "4");
			$cmd .= " --keep-monthly " . escapeshellarg($keepMonthly !== "" ? $keepMonthly : "6");
			$cmd .= " --keep-yearly " . escapeshellarg($keepYearly !== "" ? $keepYearly : "1");
			if (!empty($_POST["ensure_cron"])) {
				$preset = trim($_POST["cron_preset"] ?? "daily_3am");
				$cmd .= " --ensure-cron --cron-preset " . escapeshellarg($preset);
			}
		}
		[$rc, $raw, $json] = bc_exec($cmd);
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "set_user_incremental":
		$user = trim($_POST["user"] ?? "");
		$incr = strtolower(trim($_POST["incremental"] ?? ""));
		if ($user === "" || !preg_match('/^[a-z0-9][a-z0-9_-]{0,30}$/i', $user)) {
			echo json_encode(["ok" => false, "error" => "invalid user"]);
			exit();
		}
		if ($incr !== "yes" && $incr !== "no") {
			echo json_encode(["ok" => false, "error" => "incremental must be yes or no"]);
			exit();
		}
		$flag = $incr === "yes" ? "--yes" : "--no";
		[$rc, $raw, $json] = bc_exec(
			"$bin /usr/local/hestia/bin/v-backup-center-set-user-incremental --user "
				. escapeshellarg($user) . " " . $flag
		);
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "run_dry":
		[$rc, $raw, $json] = bc_exec("$bin /usr/local/hestia/bin/v-backup-center-run --dry-run");
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "backup_now":
		$all = !empty($_POST["all"]);
		$users = [];
		if (!$all) {
			$rawUsers = $_POST["users"] ?? "";
			if (is_array($rawUsers)) {
				$parts = $rawUsers;
			} else {
				$parts = preg_split("/[,\s]+/", (string) $rawUsers) ?: [];
			}
			foreach ($parts as $part) {
				$user = trim((string) $part);
				if ($user === "") {
					continue;
				}
				if (!preg_match('/^[a-z0-9][a-z0-9_-]{0,30}$/i', $user)) {
					echo json_encode(["ok" => false, "error" => "invalid user"]);
					exit();
				}
				$users[] = $user;
			}
			$users = array_values(array_unique($users));
			if ($users === []) {
				echo json_encode(["ok" => false, "error" => "select at least one user"]);
				exit();
			}
		}
		$payload = $all ? ["all" => true] : ["users" => $users];
		$tmp = tempnam("/tmp", "hbcbak");
		file_put_contents($tmp, json_encode($payload, JSON_UNESCAPED_SLASHES));
		chmod($tmp, 0600);
		[$rc, $raw, $json] = bc_exec(
			"$bin /usr/local/hestia/bin/v-backup-center-backup-now --json-file " . escapeshellarg($tmp) . " --yes"
		);
		@unlink($tmp);
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "backup_now_status":
		[$rc, $raw, $json] = bc_exec("$bin /usr/local/hestia/bin/v-backup-center-backup-now-status");
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "check_update":
		[$rc, $raw, $json] = bc_exec("$bin /usr/local/hestia/bin/v-backup-center-check-update");
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "install_update":
		set_time_limit(900);
		ignore_user_abort(true);
		[$rc, $raw, $json] = bc_exec("$bin /usr/local/hestia/bin/v-backup-center-install-update");
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "update_status":
		[$rc, $raw, $json] = bc_exec("$bin /usr/local/hestia/bin/v-backup-center-update-status");
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "auto_update_get":
		[$rc, $raw, $json] = bc_exec("$bin /usr/local/hestia/bin/v-backup-center-auto-update-get");
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "auto_update_set":
		$enabled = strtolower(trim($_POST["enabled"] ?? ""));
		if ($enabled !== "yes" && $enabled !== "no") {
			echo json_encode(["ok" => false, "error" => "enabled must be yes or no"]);
			exit();
		}
		$flag = $enabled === "yes" ? "--yes" : "--no";
		[$rc, $raw, $json] = bc_exec(
			"$bin /usr/local/hestia/bin/v-backup-center-auto-update-set " . $flag
		);
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "list_restore_users":
		[$rc, $raw, $json] = bc_exec("$bin /usr/local/hestia/bin/v-backup-center-list-restore-users");
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "list_user_backups":
		$user = trim($_GET["user"] ?? ($_POST["user"] ?? ""));
		if ($user === "" || !preg_match('/^[a-z0-9][a-z0-9_-]{0,30}$/i', $user)) {
			echo json_encode(["ok" => false, "error" => "invalid user"]);
			exit();
		}
		[$rc, $raw, $json] = bc_exec(
			"$bin /usr/local/hestia/bin/v-backup-center-list-user-backups --user " . escapeshellarg($user)
		);
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	default:
		echo json_encode(["ok" => false, "error" => "unknown action"]);
}