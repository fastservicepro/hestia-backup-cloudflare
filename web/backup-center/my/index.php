<?php
// hestia-backup-center — per-user backup settings (no server secrets)
ob_start();
include $_SERVER["DOCUMENT_ROOT"] . "/inc/main.php";

if ($_SESSION["userContext"] === "admin" && empty($_SESSION["look"])) {
	header("Location: /backup-center/");
	exit();
}

$TAB = "BACKUP";
render_page($_SESSION["user"], $TAB, "backup_center_user");