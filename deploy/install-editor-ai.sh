#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
sudo test -s /etc/personal-workstation/deepseek.key
sudo install -m 644 workstation-ai-broker.py /usr/local/lib/workstation-ai-broker.py
sudo install -m 644 workstation-ai.{socket,service} /etc/systemd/system/
sudo install -D -m 644 workstation-ai.conf /etc/systemd/system/workstation.service.d/editor-ai.conf
sudo systemctl daemon-reload
sudo systemctl enable --now workstation-ai.socket
sudo systemctl try-restart workstation-ai.service
