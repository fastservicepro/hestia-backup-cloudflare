<?php
/**
 * JSON API for per-user backup center (scoped to logged-in panel user).
 */
ob_start();
include $_SERVER["DOCUMENT_ROOT"] . "/inc/main.php";
header("Content-Type: application/json; charset=utf-8");

$panel_user = $_SESSION["user"] ?? "";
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

	case "policy_save":
		$use_default = ($_POST["use_server_default"] ?? "") === "1";
		$preset = trim($_POST["preset"] ?? "");
		$cron = trim($_POST["cron"] ?? "");
		$keep = trim($_POST["keep_backups"] ?? "");
		$incr = trim($_POST["backups_incremental"] ?? "");

		if ($use_default) {
			$cmd = "$bin /usr/local/hestia/bin/v-backup-center-policy-set --user "
				. escapeshellarg($panel_user) . " --use-server-default";
			if ($incr === "yes" || $incr === "no") {
				$cmd .= " --incremental " . escapeshellarg($incr);
			}
		} else {
			if ($preset !== "" && $preset !== "custom") {
				$cmd = "$bin /usr/local/hestia/bin/v-backup-center-policy-set --user "
					. escapeshellarg($panel_user) . " --preset " . escapeshellarg($preset);
			} elseif ($cron !== "") {
				$cmd = "$bin /usr/local/hestia/bin/v-backup-center-policy-set --user "
					. escapeshellarg($panel_user) . " --cron " . escapeshellarg($cron);
			} else {
				echo json_encode(["ok" => false, "error" => "preset or cron required"]);
				exit();
			}
			if ($keep !== "" && ctype_digit($keep)) {
				$cmd .= " --keep-backups " . escapeshellarg($keep);
			}
			if ($incr === "yes" || $incr === "no") {
				$cmd .= " --incremental " . escapeshellarg($incr);
			}
		}
		[$rc, $raw, $json] = bc_user_exec($cmd);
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