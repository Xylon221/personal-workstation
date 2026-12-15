"""Online SQLite snapshots and weekly full archives for each local account."""
import contextlib
from datetime import datetime
import os
from pathlib import Path
import shutil
import sqlite3
import tarfile
import tempfile
from zoneinfo import ZoneInfo

import app

ROOT = Path(os.environ.get("WORKSTATION_BACKUPS", "/var/backups/workstation-snapshots"))
TODAY = datetime.now(ZoneInfo("Asia/Shanghai")).date()


def verify(path):
    with contextlib.closing(sqlite3.connect(path)) as db:
        if db.execute("PRAGMA integrity_check").fetchall() != [('ok',)]:
            raise RuntimeError("Snapshot integrity check failed")
        db.execute("SELECT count(*) FROM owner").fetchone()


def snapshot(folder):
    folder.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=folder) as temp:
        scratch = Path(temp)
        copy = scratch / "workspace.sqlite3"
        with contextlib.closing(app.connect()) as source, contextlib.closing(sqlite3.connect(copy)) as db:
            source.backup(db)
            with db:
                db.execute('DELETE FROM sessions')
                db.execute('DELETE FROM attempts')
        verify(copy)
        copy.replace(folder / f"{TODAY}.sqlite3")
        for old in sorted(folder.glob("????-??-??.sqlite3"))[:-14]:
            old.unlink()
        archives = sorted(folder.glob("????-??-??.tar.gz"))
        if archives and (TODAY - TODAY.fromisoformat(archives[-1].name[:10])).days < 7:
            return
        with app.database() as db:
            if shutil.disk_usage(folder).free < app.stored_bytes(db) + 1024**3:
                raise RuntimeError("Full archive would leave less than 1 GiB free")
        with tempfile.TemporaryDirectory(dir=app.workspace_data() / 'work') as source_temp:
            stage = Path(source_temp)
            app.make_backup_snapshot(stage)
            verify(stage / 'workspace.sqlite3')
            archive = scratch / 'archive.tar.gz'
            with tarfile.open(archive, 'w:gz', compresslevel=3) as out:
                out.add(stage / 'workspace.sqlite3', 'workspace.sqlite3')
                out.add(stage / 'files', 'files')
        # Re-open the archived DB and check every referenced original/version.
        with tarfile.open(archive) as src:
            with src.extractfile('workspace.sqlite3') as stream, copy.open('wb') as dest:
                shutil.copyfileobj(stream, dest)
            verify(copy)
            with contextlib.closing(sqlite3.connect(copy)) as db:
                for key, ext, size in db.execute("""
                    SELECT coalesce(content_id,id),ext,size FROM files UNION ALL
                    SELECT v.id,f.ext,v.size FROM file_versions v JOIN files f ON f.id=v.file_id"""):
                    if src.getmember('files/' + key + ext).size != size:
                        raise RuntimeError("Incomplete file archive")
        archive.replace(folder / f"{TODAY}.tar.gz")
        for old in archives[:-2]:
            old.unlink()


if __name__ == '__main__':
    os.umask(0o077)
    failures = 0
    for path in app.account_paths():
        try:
            with app.workspace_context(path):
                snapshot(ROOT / path.relative_to(app.DATA))
        except Exception:
            app.app.logger.exception("Snapshot failed for %s", path)
            failures += 1
    if failures:
        raise SystemExit(1)
