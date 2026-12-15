#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
sudo install -d -m 700 -o workstation -g www-data /var/backups/workstation-snapshots
sudo install -m 644 snapshot.py /usr/local/lib/workstation-snapshot.py
sudo install -m 644 workstation-snapshot.{timer,service} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now workstation-snapshot.timer
sudo systemctl start workstation-snapshot.service
