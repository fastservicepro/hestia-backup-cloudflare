#!/bin/bash
set -euo pipefail
echo "before: $(rclone version 2>/dev/null | head -1)"
ver=$(rclone version 2>/dev/null | head -1 || true)
if echo "$ver" | grep -qE 'v1\.(7[0-9]|[89][0-9])'; then
	echo "rclone recent enough"
	exit 0
fi
tmpdir=$(mktemp -d)
cd "$tmpdir"
curl -fsSLO https://downloads.rclone.org/rclone-current-linux-amd64.zip
unzip -q rclone-current-linux-amd64.zip
install -m 755 rclone-*-linux-amd64/rclone /usr/bin/rclone
cd /
rm -rf "$tmpdir"
echo "after: $(rclone version 2>/dev/null | head -1)"
