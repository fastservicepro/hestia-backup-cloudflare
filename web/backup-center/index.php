<?php
// hestia-backup-center — admin only
ob_start();
include $_SERVER["DOCUMENT_ROOT"] . "/inc/main.php";

if ($_SESSION["userContext"] !== "admin" || !empty($_SESSION["look"])) {
	header("Location: /list/user/");
	exit();
}

$TAB = "BACKUP";
render_page($_SESSION["user"], $TAB, "backup_center");
