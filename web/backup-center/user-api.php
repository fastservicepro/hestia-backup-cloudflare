<?php
/**
 * JSON API for per-user backup center (scoped to logged-in panel user).
 */
ob_start();
include $_SERVER["DOCUMENT_ROOT"] . "/inc/main.php";
header("Content-Type: application/json; charset=utf-8");

// Native Hestia list/backup uses $_SESSION["look"] while an admin is viewing as a user.
// $_SESSION["user"] stays the admin login, so listing/restore must follow look.
$panel_user = (string) ($_SESSION["user"] ?? "");
$look_user = trim((string) ($_SESSION["look"] ?? ""));
if (($_SESSION["userContext"] ?? "") === "admin" && $look_user !== "") {
	$panel_user = $look_user;
}
if ($panel_user === "" || !preg_match('/^[a-z0-9][a-z0-9_-]{0,30}$/i', $panel_user)) {
	http_response_code(403);
	echo json_encode(["ok" => false, "error" => "unauthorized"]);
	exit();
}

if ($_SESSION["userContext"] === "admin" && empty($_SESSION["look"])) {
	http_response_code(403);
	echo json_encode(["ok" => false, "error" => "use admin api"]);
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

function bc_user_exec(string $cmd): array {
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

switch ($action) {
	case "status":
		[$rc, $raw, $json] = bc_user_exec(
			"$bin /usr/local/hestia/bin/v-backup-center-policy-get --user " . escapeshellarg($panel_user)
		);
		if ($json && !empty($json["ok"])) {
			$ver = trim(@file_get_contents("/usr/local/hestia-backup-center/VERSION") ?: "0.1.0");
			$json["version"] = $ver;
		}
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "list_backups":
		[$rc, $raw, $json] = bc_user_exec(
			"$bin /usr/local/hestia/bin/v-backup-center-list-user-backups --user " . escapeshellarg($panel_user)
		);
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "restore_status":
		[$rc, $raw, $json] = bc_user_exec(
			"$bin /usr/local/hestia/bin/v-backup-center-restore-status --user " . escapeshellarg($panel_user)
		);
		if (is_array($json) && !empty($json["ok"])) {
			$got_user = (string) ($json["user"] ?? "");
			$got_backup = (string) ($json["backup"] ?? "");
			$foreign_user = $got_user !== "" && $got_user !== $panel_user;
			$foreign_tar =
				$got_backup !== "" &&
				str_ends_with($got_backup, ".tar") &&
				!str_starts_with($got_backup, $panel_user . ".");
			if ($foreign_user || $foreign_tar) {
				$json = [
					"ok" => true,
					"user" => $panel_user,
					"state" => "idle",
					"stage" => "idle",
					"message" => "",
				];
			}
		}
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "restore_backup":
		$full = trim($_POST["full"] ?? "");
		$restic = trim($_POST["restic"] ?? "");
		$confirm = trim($_POST["confirm"] ?? "");
		if ($confirm !== "yes") {
			echo json_encode(["ok" => false, "error" => "confirmation required"]);
			exit();
		}
		if ($full !== "" && $restic !== "") {
			echo json_encode(["ok" => false, "error" => "specify full or restic, not both"]);
			exit();
		}
		if ($full === "" && $restic === "") {
			echo json_encode(["ok" => false, "error" => "full or restic required"]);
			exit();
		}
		if ($full !== "") {
			if (!preg_match('/^[a-z0-9][a-z0-9._-]{0,120}\.tar$/i', $full)) {
				echo json_encode(["ok" => false, "error" => "invalid backup name"]);
				exit();
			}
			$cmd = "$bin /usr/local/hestia/bin/v-backup-center-restore-user --user "
				. escapeshellarg($panel_user) . " --full " . escapeshellarg($full) . " --yes-restore";
		} else {
			if (!preg_match('/^[0-9a-fA-F]{6,64}$/', $restic)) {
				echo json_encode(["ok" => false, "error" => "invalid snapshot id"]);
				exit();
			}
			$cmd = "$bin /usr/local/hestia/bin/v-backup-center-restore-user --user "
				. escapeshellarg($panel_user) . " --restic " . escapeshellarg($restic) . " --yes-restore";
		}
		[$rc, $raw, $json] = bc_user_exec($cmd);
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "policy_save":
		$use_default = ($_POST["use_server_default"] ?? "") === "1";
		$preset = trim($_POST["preset"] ?? "");
		$cron = trim($_POST["cron"] ?? "");
		$keep = trim($_POST["keep_backups"] ?? "");
		$incr = trim($_POST["backups_incremental"] ?? "");
		$mode = strtolower(trim($_POST["schedule_mode"] ?? ""));
		$hour = trim($_POST["schedule_hour"] ?? "");
		$weekday = trim($_POST["schedule_weekday"] ?? "");
		$interval = trim($_POST["schedule_interval_days"] ?? "");

		if ($use_default) {
			$cmd = "$bin /usr/local/hestia/bin/v-backup-center-policy-set --user "
				. escapeshellarg($panel_user) . " --use-server-default";
			if ($incr === "yes" || $incr === "no") {
				$cmd .= " --incremental " . escapeshellarg($incr);
			}
			[$rc, $raw, $json] = bc_user_exec($cmd);
			echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
			break;
		}

		$payload = ["target" => "user", "user" => $panel_user];
		if ($mode !== "") {
			$payload["mode"] = $mode;
			if ($hour !== "" && ctype_digit($hour)) {
				$payload["hour"] = (int) $hour;
			}
			if ($weekday !== "" && ctype_digit($weekday)) {
				$payload["weekday"] = (int) $weekday;
			}
			if ($interval !== "" && ctype_digit($interval)) {
				$payload["interval_days"] = (int) $interval;
			}
		} elseif ($preset !== "" && $preset !== "custom") {
			$payload["preset"] = $preset;
		} elseif ($cron !== "") {
			$payload["cron"] = $cron;
		} else {
			echo json_encode(["ok" => false, "error" => "schedule required"]);
			exit();
		}
		if ($keep !== "" && ctype_digit($keep)) {
			$payload["keep_backups"] = (int) $keep;
		}
		if ($incr === "yes" || $incr === "no") {
			$payload["incremental"] = $incr;
		}
		$tmp = tempnam("/tmp", "hbcusched");
		file_put_contents($tmp, json_encode($payload, JSON_UNESCAPED_SLASHES));
		chmod($tmp, 0600);
		[$rc, $raw, $json] = bc_user_exec(
			"$bin /usr/local/hestia/bin/v-backup-center-policy-set --json-file " . escapeshellarg($tmp)
		);
		@unlink($tmp);
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	case "set_incremental":
		$incr = trim($_POST["backups_incremental"] ?? "");
		if ($incr !== "yes" && $incr !== "no") {
			echo json_encode(["ok" => false, "error" => "backups_incremental must be yes or no"]);
			exit();
		}
		$flag = $incr === "yes" ? "--yes" : "--no";
		[$rc, $raw, $json] = bc_user_exec(
			"$bin /usr/local/hestia/bin/v-backup-center-set-user-incremental --user "
				. escapeshellarg($panel_user) . " " . $flag
		);
		echo $json ? json_encode($json) : json_encode(["ok" => false, "error" => $raw, "code" => $rc]);
		break;

	default:
		http_response_code(400);
		echo json_encode(["ok" => false, "error" => "unknown action"]);
}
