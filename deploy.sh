#!/usr/bin/env bash
set -euo pipefail

SRC="$(cd "$(dirname "$0")" && pwd)"
DST="/opt/personal-workstation"

for f in app.py bookmarks.py planner.py planner_journal.py editor_ai.py; do
  python3 -m py_compile "$SRC/$f"
done
for f in "$SRC"/static/*.js; do
  [[ "$(basename "$f")" == quill-* ]] && continue
  node --check "$f"
done

sudo rsync -a --delete \
  --exclude=".git" \
  --exclude=".gitignore" \
  --exclude="deploy" \
  --exclude="deploy.sh" \
  --exclude="README.md" \
  --exclude="__pycache__" \
  --exclude="*.gz" \
  "$SRC/" "$DST/"

sudo chown -R root:root "$DST"
sudo python3 - << "PYEOF"
import glob, gzip, os
static_dir = "/opt/personal-workstation/static"
for pattern in ("*.js", "*.css"):
    for path in glob.glob(os.path.join(static_dir, pattern)):
        with open(path, "rb") as f:
            raw = f.read()
        gz_path = path + ".gz"
        with gzip.open(gz_path, "wb", compresslevel=9) as g:
            g.write(raw)
        st = os.stat(path)
        os.utime(gz_path, (st.st_atime, st.st_mtime))
        os.chmod(gz_path, 0o644)
PYEOF

sudo -u workstation WORKSTATION_DATA=/var/lib/personal-workstation PYTHONDONTWRITEBYTECODE=1 \
  /usr/bin/python3 "$DST/app.py" migrate
sudo systemctl restart workstation.service workstation-preview.service
systemctl is-active workstation.service workstation-preview.service
echo "Deploy complete."
