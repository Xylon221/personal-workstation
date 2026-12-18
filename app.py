"""Private document workspaces. Originals never leave this server."""
import argparse
import contextlib
import fcntl
import getpass
import hashlib
import hmac
import json
import mimetypes
import os
from pathlib import Path
import re
import secrets
import shutil
import signal
import sqlite3
import subprocess
import sys
import tempfile
import time
import uuid

from flask import Flask, Response, abort, g, has_app_context, jsonify, request, send_file
from werkzeug.exceptions import HTTPException
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import check_password_hash, generate_password_hash
import planner
import bookmarks
import editor_ai

DATA = Path(os.environ.get("WORKSTATION_DATA", "/var/lib/personal-workstation"))
CONFIG = Path(os.environ.get("WORKSTATION_CONFIG", "/etc/personal-workstation/config.json"))
ORIGIN = os.environ.get("WORKSTATION_ORIGIN", "https://124.222.63.80")
ADDITIONAL_ORIGINS = frozenset(os.environ.get("WORKSTATION_ADDITIONAL_ORIGINS", "").split())
LIMIT = 500 * 1024**2
QUOTA = 15 * 1024**3
OFFICE = {".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx", ".odt", ".odp", ".ods", ".rtf"}
IMAGES = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
TEXT = {".txt", ".md", ".csv", ".json", ".log", ".py", ".js", ".css", ".yaml", ".yml", ".tex"}
MEDIA = {".mp3", ".wav", ".ogg", ".mp4", ".webm"}
COOKIE = "__Host-workstation"
ACCOUNT_NAME = re.compile(r'[a-z0-9][a-z0-9_-]{0,31}')
app = Flask(__name__, static_folder="static", static_url_path="/static")
app.config.update(MAX_CONTENT_LENGTH=LIMIT + 2*1024**2, MAX_FORM_MEMORY_SIZE=256*1024)
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)


class InsufficientStorage(HTTPException):
    code = 507
    description = "存储空间不足"


app.aborter.mapping[507] = InsufficientStorage


def workspace_data():
    return g.get('workspace_data', DATA) if has_app_context() else DATA


def account_path(account):
    if not ACCOUNT_NAME.fullmatch(account):
        return None
    path = DATA / 'accounts' / account
    return path if (path / 'workspace.sqlite3').is_file() else None


def account_paths():
    yield DATA
    accounts = DATA / 'accounts'
    if accounts.is_dir():
        for account in sorted(accounts.iterdir()):
            if account_path(account.name):
                yield account


@contextlib.contextmanager
def workspace_context(path):
    with app.app_context():
        g.workspace_data = path
        yield


def connect(path=None):
    db = sqlite3.connect((path if path is not None else workspace_data()) / "workspace.sqlite3", timeout=30)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    db.execute("PRAGMA busy_timeout=30000")
    db.execute("PRAGMA synchronous=NORMAL")
    db.execute("PRAGMA temp_store=MEMORY")
    db.execute("PRAGMA cache_size=-8000")
    return db


@contextlib.contextmanager
def database(path=None):
    db = connect(path)
    try:
        with db:
            yield db
    finally:
        db.close()


app.extensions['workspace_database'] = database
app.register_blueprint(planner.planner)
app.register_blueprint(bookmarks.bookmarks)
app.register_blueprint(editor_ai.editor_ai)


def initialize():
    for part in ("", "files", "previews", "work"):
        (workspace_data() / part).mkdir(parents=True, exist_ok=True)
    with database() as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript("""
        CREATE TABLE IF NOT EXISTS owner (
          id INTEGER PRIMARY KEY CHECK(id=1), username TEXT NOT NULL,
          password TEXT NOT NULL, must_change INTEGER NOT NULL DEFAULT 1);
        CREATE TABLE IF NOT EXISTS sessions (
          token TEXT PRIMARY KEY, csrf TEXT NOT NULL, expires REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS attempts (
          ip TEXT PRIMARY KEY, failures INTEGER NOT NULL, started REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS folders (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, parent TEXT REFERENCES folders(id),
          created REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS files (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, ext TEXT NOT NULL,
          folder TEXT NOT NULL REFERENCES folders(id), size INTEGER NOT NULL,
          created REAL NOT NULL, modified REAL NOT NULL, opened REAL,
          starred INTEGER NOT NULL DEFAULT 0, trashed REAL,
          preview TEXT NOT NULL, error TEXT);
        CREATE INDEX IF NOT EXISTS files_folder ON files(folder);
        CREATE INDEX IF NOT EXISTS files_preview ON files(preview);
        CREATE INDEX IF NOT EXISTS files_trashed_modified ON files(trashed, modified DESC);
        CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires);
        CREATE TABLE IF NOT EXISTS file_versions (
          id TEXT PRIMARY KEY, file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
          size INTEGER NOT NULL, saved REAL NOT NULL);
        CREATE INDEX IF NOT EXISTS versions_file ON file_versions(file_id,saved);
        """)
        db.execute('BEGIN IMMEDIATE')
        columns = {row['name'] for row in db.execute('PRAGMA table_info(files)')}
        if 'content_id' not in columns:
            db.execute('ALTER TABLE files ADD COLUMN content_id TEXT')
            db.execute('ALTER TABLE files ADD COLUMN content_saved REAL')
        db.execute("INSERT OR IGNORE INTO folders VALUES ('root','我的文件',NULL,?)", (time.time(),))
        db.commit()
        planner.initialize(db)
        bookmarks.initialize(db)


def error(message, status=400):
    return jsonify(error=message), status


def valid_name(value):
    if not isinstance(value, str):
        abort(400, "名称不能为空")
    value = value.strip()
    if not value or len(value) > 200 or value in {".", ".."} or any(ord(c) < 32 or c in "/\\" for c in value):
        abort(400, "名称应为 1–200 个字符，不能包含路径或控制字符")
    return value


def content_id(row):
    return row['content_id'] or row['id']


def blob(row):
    return workspace_data() / 'files' / (content_id(row) + row['ext'])


def preview_path(content, extension):
    return workspace_data() / 'previews' / (content + extension)


def preview_status(ext, size):
    if ext in OFFICE and size > 100 * 1024**2:
        return 'too_large'
    if ext in OFFICE | {'.pdf'}:
        return 'pending'
    return 'ready' if ext in IMAGES | TEXT | MEDIA else 'unsupported'


@contextlib.contextmanager
def storage_lock():
    with open(workspace_data() / 'upload.lock', 'a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield


def stored_bytes(db):
    return db.execute('''SELECT (SELECT COALESCE(SUM(size),0) FROM files) +
                                (SELECT COALESCE(SUM(size),0) FROM file_versions)''').fetchone()[0]


def remove_content(content, ext):
    (workspace_data() / 'files' / (content + ext)).unlink(missing_ok=True)
    for suffix in ('.pdf', '.png', '.thumb.webp'):
        preview_path(content, suffix).unlink(missing_ok=True)


def image_thumbnail(row):
    source = blob(row)
    if not source.is_file():
        abort(404, "文件原件不存在")
    if row["ext"] == ".gif" or row["size"] <= 80 * 1024:
        return source
    thumb = preview_path(content_id(row), ".thumb.webp")
    if thumb.is_file():
        return thumb
    try:
        from PIL import Image, ImageOps
        with Image.open(source) as img:
            img = ImageOps.exif_transpose(img)
            if img.mode not in ("RGB", "RGBA"):
                img = img.convert("RGBA" if "A" in img.getbands() else "RGB")
            img.thumbnail((480, 480), Image.Resampling.LANCZOS)
            fd, temp_name = tempfile.mkstemp(dir=thumb.parent, prefix=".thumb-", suffix=".webp")
            os.close(fd)
            try:
                img.save(temp_name, format="WEBP", quality=80, method=4)
                os.chmod(temp_name, 0o600)
                os.replace(temp_name, thumb)
            except BaseException:
                with contextlib.suppress(OSError):
                    os.unlink(temp_name)
                raise
        return thumb
    except Exception:
        app.logger.warning("Image thumbnail fallback for %s", row["id"])
        return source


def make_backup_snapshot(directory):
    snapshot = directory / 'workspace.sqlite3'
    contents = directory / 'files'
    contents.mkdir()
    with storage_lock():
        with contextlib.closing(connect()) as source, contextlib.closing(sqlite3.connect(snapshot)) as copy:
            source.backup(copy)
            copy.execute('DELETE FROM sessions')
            copy.execute('DELETE FROM attempts')
            preview_rows = copy.execute('SELECT id,ext,size FROM files').fetchall()
            copy.executemany('UPDATE files SET preview=?,error=NULL WHERE id=?',
                             ((preview_status(ext, size), file_id) for file_id, ext, size in preview_rows))
            copy.commit()
            for file_id, ext in copy.execute('''
                SELECT COALESCE(content_id,id),ext FROM files UNION ALL
                SELECT v.id,f.ext FROM file_versions v JOIN files f ON f.id=v.file_id
            '''):
                name = file_id + ext
                src = workspace_data() / 'files' / name
                if src.is_file():
                    os.link(src, contents / name)
                else:
                    app.logger.warning("Backup skipped missing blob %s", name)
    os.chmod(snapshot, 0o600)


def stream_snapshot(directory):
    proc = subprocess.Popen(['tar', '-czf', '-', '-C', str(directory), 'workspace.sqlite3', 'files'],
                            stdout=subprocess.PIPE)
    try:
        while chunk := proc.stdout.read(256 * 1024):
            yield chunk
        if proc.wait():
            raise RuntimeError('Archive generation failed')
    finally:
        proc.stdout.close()
        if proc.poll() is None:
            proc.terminate()
            proc.wait()


@app.get('/api/backup')
def backup_download():
    with_name = time.strftime('workstation-%Y%m%d-%H%M%S.tar.gz', time.gmtime())
    headers = {'Content-Disposition': f'attachment; filename="{with_name}"', 'X-Accel-Buffering': 'no'}
    if request.method == 'HEAD':
        return Response(mimetype='application/gzip', headers=headers)
    scratch = tempfile.TemporaryDirectory(dir=workspace_data() / 'work', prefix='backup-')
    try:
        directory = Path(scratch.name)
        make_backup_snapshot(directory)
    except BaseException:
        scratch.cleanup()
        raise
    response = Response(stream_snapshot(directory), mimetype='application/gzip', headers=headers)
    response.call_on_close(scratch.cleanup)
    return response


def file_row(db, file_id, active=True):
    row = db.execute("SELECT * FROM files WHERE id=?", (file_id,)).fetchone()
    if row is None or (active and row["trashed"] is not None):
        abort(404, "文件不存在")
    return row


def kind(ext):
    if ext in OFFICE:
        return "slides" if ext in {".ppt", ".pptx", ".odp"} else "sheets" if ext in {".xls", ".xlsx", ".ods"} else "docs"
    if ext == ".pdf":
        return "pdf"
    if ext in IMAGES:
        return "images"
    if ext in TEXT:
        return "text"
    if ext in MEDIA:
        return "media"
    return "other"


def serialize(row, existing_previews=None):
    item = dict(row)
    item.pop('content_id', None)
    item["kind"] = kind(row["ext"])
    cid = content_id(row)
    has_thumb = row["ext"] in IMAGES or (
        (cid + '.png') in existing_previews if existing_previews is not None
        else preview_path(cid, '.png').exists()
    )
    item["thumbnail"] = f'/api/files/{row["id"]}/thumbnail?v={cid}' if has_thumb else None
    return item


def session_cookie(response, token):
    response.set_cookie(COOKIE, token, max_age=7*86400, secure=True, httponly=True, samesite="Strict", path="/")
    return response


def new_session(db):
    token = secrets.token_urlsafe(32)
    account = g.get('workspace_account')
    if account:
        token = account + '.' + token
    csrf = secrets.token_urlsafe(32)
    db.execute("DELETE FROM sessions WHERE expires < ?", (time.time(),))
    db.execute("INSERT INTO sessions VALUES (?,?,?)", (hashlib.sha256(token.encode()).hexdigest(), csrf, time.time()+7*86400))
    return token, csrf


@app.before_request
def protect():
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        origin = request.headers.get("Origin")
        # Match the original Host passed by nginx, before ProxyFix reads forwarded headers.
        proxy_original = request.environ.get("werkzeug.proxy_fix.orig", {})
        host = proxy_original.get("HTTP_HOST") or request.host
        target_origin = f"{request.scheme}://{host}"
        if origin != target_origin or (origin != ORIGIN and origin not in ADDITIONAL_ORIGINS):
            abort(403, "请求来源不匹配，请从工作站入口重新打开")
    if not request.path.startswith("/api/") or request.path == "/api/login":
        return
    token = request.cookies.get(COOKIE, "")
    if '.' in token:
        account, _, _ = token.partition('.')
        path = account_path(account)
        if path is None:
            abort(401, "请先登录")
        g.workspace_account, g.workspace_data = account, path
    with database() as db:
        g.auth = db.execute("SELECT * FROM sessions WHERE token=? AND expires>?",
            (hashlib.sha256(token.encode()).hexdigest(), time.time())).fetchone()
        g.owner = db.execute("SELECT username,must_change FROM owner WHERE id=1").fetchone()
    if g.auth is None or g.owner is None:
        abort(401, "请先登录")
    client_token = request.headers.get("X-CSRF-Token", "")
    matches = hmac.compare_digest(client_token.encode(), g.auth["csrf"].encode())
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        if client_token and not matches:
            abort(401, "登录状态已更新，请重新打开工作站")
    elif not matches:
        abort(403, "登录状态已更新，请刷新页面")
    if g.owner["must_change"] and request.path not in {"/api/session", "/api/password", "/api/logout"}:
        abort(403, "首次登录请先设置自己的密码")


@app.after_request
def headers(response):
    if request.path.startswith("/static/"):
        response.headers["Cache-Control"] = "public, max-age=300"
    elif request.path == "/" and response.status_code in (200, 304):
        response.headers["Cache-Control"] = "no-cache"
    elif response.status_code in (200, 304) and request.path.startswith("/api/files/") and request.path.endswith("/thumbnail") and request.args.get("v"):
        response.headers["Cache-Control"] = "private, max-age=86400"
    else:
        response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers["Content-Security-Policy"] = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self' https://api.open-meteo.com https://geocoding-api.open-meteo.com; frame-src 'self' blob:; media-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'"
    return response


@app.errorhandler(HTTPException)
def http_error(exc):
    if exc.code == 413:
        return error("单个文件最大支持 500 MB", 413)
    return error(str(exc.description), exc.code)


@app.errorhandler(Exception)
def unexpected(exc):
    app.logger.exception("Request failed")
    return error("操作未完成，请稍后重试", 500)


@app.get("/")
def index():
    return app.send_static_file("index.html")


@app.get("/favicon.ico")
def favicon():
    return app.send_static_file("icon-192.png")


@app.post("/api/login")
def login():
    value = request.get_json(silent=True)
    if not isinstance(value, dict):
        return error("用户名或密码错误", 401)
    username, password = value.get("username", ""), value.get("password", "")
    if not isinstance(username, str) or not isinstance(password, str) or len(username) > 64 or len(password) > 256:
        return error("用户名或密码错误", 401)
    now, ip = time.time(), request.remote_addr or "unknown"
    with database(DATA) as limiter:
        attempt = limiter.execute("SELECT * FROM attempts WHERE ip=?", (ip,)).fetchone()
        if attempt and now-attempt["started"] < 900 and attempt["failures"] >= 8:
            return error("尝试次数过多，请 15 分钟后再试", 429)
    path = account_path(username)
    if path is not None:
        g.workspace_account, g.workspace_data = username, path
    with database() as db:
        owner = db.execute("SELECT * FROM owner WHERE id=1").fetchone()
        # Always run a password hash check, including for an incorrect username.
        ok = owner is not None and check_password_hash(owner["password"], password)
        if not ok or not hmac.compare_digest(username.encode(), owner["username"].encode()):
            with database(DATA) as limiter:
                limiter.execute('''INSERT INTO attempts VALUES (?,1,?)
                    ON CONFLICT(ip) DO UPDATE SET
                    failures=CASE WHEN excluded.started-started >= 900 THEN 1 ELSE failures+1 END,
                    started=CASE WHEN excluded.started-started >= 900 THEN excluded.started ELSE started END''',
                    (ip, now))
            return error("用户名或密码错误", 401)
        token, csrf = new_session(db)
        response = jsonify(authenticated=True, username=owner["username"], must_change=bool(owner["must_change"]), csrf=csrf, editor_ai=editor_ai.enabled())
    with database(DATA) as limiter:
        limiter.execute("DELETE FROM attempts WHERE ip=?", (ip,))
    return session_cookie(response, token)


@app.get("/api/session")
def session_info():
    return jsonify(authenticated=True, username=g.owner["username"], must_change=bool(g.owner["must_change"]), csrf=g.auth["csrf"], editor_ai=editor_ai.enabled())


@app.post("/api/logout")
def logout():
    with database() as db:
        db.execute("DELETE FROM sessions WHERE token=?", (g.auth["token"],))
    response = jsonify(ok=True)
    response.delete_cookie(COOKIE, secure=True, httponly=True, samesite="Strict", path="/")
    return response


@app.post("/api/password")
def password():
    value = request.get_json(silent=True) or {}
    old, new = value.get("current", ""), value.get("password", "")
    if not isinstance(old, str) or not isinstance(new, str) or not 12 <= len(new) <= 128:
        return error("新密码需要 12–128 个字符")
    with database() as db:
        owner = db.execute("SELECT * FROM owner WHERE id=1").fetchone()
        if not check_password_hash(owner["password"], old):
            return error("当前密码不正确", 403)
        if hmac.compare_digest(old.encode(), new.encode()):
            return error("请设置不同于当前密码的新密码")
        db.execute("UPDATE owner SET password=?,must_change=0 WHERE id=1", (generate_password_hash(new),))
        db.execute("DELETE FROM sessions")
        token, csrf = new_session(db)
    return session_cookie(jsonify(ok=True, csrf=csrf), token)


@app.get("/api/pulse")
def pulse():
    with database() as db:
        db.execute("BEGIN")
        f_row = db.execute(
            "SELECT COUNT(*), COALESCE(SUM(modified),0), COALESCE(SUM(opened),0), "
            "COALESCE(SUM(starred),0), COUNT(trashed), COALESCE(SUM(trashed),0), "
            "SUM(CASE WHEN preview='ready' THEN 1 ELSE 0 END), "
            "SUM(CASE WHEN preview='failed' THEN 1 ELSE 0 END), "
            "SUM(CASE WHEN preview IN ('pending','processing') THEN 1 ELSE 0 END) "
            "FROM files"
        ).fetchone()
        fl_rows = db.execute("SELECT id, name, parent FROM folders ORDER BY id").fetchall()
        fv_row = db.execute("SELECT COUNT(*), COALESCE(SUM(size),0) FROM file_versions").fetchone()
        files_sig = hashlib.blake2b(
            f"{tuple(f_row)}|{[(r[0], r[1], r[2]) for r in fl_rows]}|{tuple(fv_row)}".encode(), digest_size=8
        ).hexdigest()

        ag_row = db.execute(
            "SELECT COUNT(*), COALESCE(SUM(updated),0), COUNT(removed), COALESCE(SUM(removed),0), "
            "COALESCE(SUM(completed),0), COALESCE(SUM(important),0) FROM agenda"
        ).fetchone()
        pref_rows = db.execute(
            "SELECT key, revision, CASE WHEN key='weather' THEN content ELSE '' END FROM planner_preferences ORDER BY key"
        ).fetchall()
        planner_sig = hashlib.blake2b(
            f"{tuple(ag_row)}|{[(r[0], r[1], r[2]) for r in pref_rows]}".encode(), digest_size=8
        ).hexdigest()

        jn_row = db.execute(
            "SELECT COUNT(*), COALESCE(SUM(revision),0), COALESCE(SUM(updated),0) FROM planner_journal"
        ).fetchone()
        jw_row = db.execute("SELECT COUNT(*), COALESCE(MAX(day),'') FROM planner_journal_weather").fetchone()
        journal_sig = hashlib.blake2b(
            f"{tuple(jn_row)}|{tuple(jw_row)}".encode(), digest_size=8
        ).hexdigest()

        en_row = db.execute(
            "SELECT COUNT(*), COALESCE(SUM(updated),0), COUNT(removed), COALESCE(SUM(removed),0), "
            "COALESCE(SUM(pinned),0), COALESCE(SUM(note_top),0) FROM workspace_entries"
        ).fetchone()
        nf_rows = db.execute("SELECT id, category, name FROM note_folders ORDER BY id").fetchall()
        entries_sig = hashlib.blake2b(
            f"{planner.project_links(db)}|{planner.project_stages(db)}|{planner.project_updates(db)}|{tuple(en_row)}|{[(r[0], r[1], r[2]) for r in nf_rows]}".encode(), digest_size=8
        ).hexdigest()

        bm_sig = ""
        if db.execute("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='bookmarks'").fetchone():
            bm_row = db.execute(
                "SELECT COUNT(*), COALESCE(SUM(updated),0), COUNT(removed), COALESCE(SUM(removed),0), "
                "COALESCE(SUM(visits),0) FROM bookmarks"
            ).fetchone()
            pin_rows = db.execute(
                "SELECT id, position FROM bookmarks WHERE removed IS NULL AND position IS NOT NULL ORDER BY position, id"
            ).fetchall()
            bf_rows = db.execute("SELECT id,name,rank,symbol,color FROM bookmark_folders ORDER BY id").fetchall()
            bp_row = db.execute("SELECT COUNT(*) FROM bookmark_projects").fetchone()
            bm_sig = hashlib.blake2b(
                f"{tuple(bm_row)}|{[(r[0], r[1]) for r in pin_rows]}|{[tuple(r) for r in bf_rows]}|{tuple(bp_row)}".encode(),
                digest_size=8,
            ).hexdigest()

    return jsonify(
        files=files_sig,
        planner=planner_sig,
        journal=journal_sig,
        entries=entries_sig,
        bookmarks=bm_sig,
        pending_previews=int(f_row[8] or 0),
    )


@app.get("/api/state")
def state():
    previews_dir = workspace_data() / "previews"
    try:
        existing_previews = set(os.listdir(previews_dir))
    except OSError:
        existing_previews = set()
    with database() as db:
        files = [serialize(row, existing_previews) for row in db.execute("SELECT * FROM files ORDER BY modified DESC")]
        folders = [dict(row) for row in db.execute("SELECT * FROM folders ORDER BY created")]
        usage = stored_bytes(db)
    disk = shutil.disk_usage(workspace_data())
    return jsonify(files=files, folders=folders, storage=dict(used=usage, quota=QUOTA, free=disk.free, max_file=LIMIT))


@app.post("/api/folders")
def add_folder():
    value = request.get_json(silent=True) or {}
    name, parent = valid_name(value.get("name")), value.get("parent", "root")
    with database() as db:
        if not db.execute("SELECT 1 FROM folders WHERE id=?", (parent,)).fetchone():
            abort(404, "目标文件夹不存在")
        if db.execute("SELECT 1 FROM folders WHERE parent=? AND name=?", (parent, name)).fetchone():
            return error("此文件夹中已存在同名文件夹", 409)
        folder_id = uuid.uuid4().hex
        db.execute("INSERT INTO folders VALUES (?,?,?,?)", (folder_id, name, parent, time.time()))
    return jsonify(id=folder_id), 201


@app.route('/api/folders/<folder_id>', methods=['PATCH', 'DELETE'])
def manage_folder(folder_id):
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        folder = db.execute("SELECT * FROM folders WHERE id=? AND parent IS NOT NULL", (folder_id,)).fetchone()
        if not folder:
            abort(404, '文件夹不存在或为根目录')
        parent = folder['parent']
        if request.method == 'PATCH':
            name = valid_name((request.get_json(silent=True) or {}).get('name'))
            if db.execute('SELECT 1 FROM folders WHERE parent=? AND name=? AND id<>?', (parent,name,folder_id)).fetchone():
                abort(409, '已存在同名文件夹')
            db.execute('UPDATE folders SET name=? WHERE id=?', (name,folder_id))
        else:
            if db.execute("""SELECT 1 FROM folders c JOIN folders s ON c.name=s.name
                             WHERE c.parent=? AND s.parent=? AND s.id<>?""", (folder_id,parent,folder_id)).fetchone():
                abort(409, '上一级有同名子文件夹，请先重命名')
            db.execute('UPDATE files SET folder=? WHERE folder=?', (parent,folder_id))
            db.execute('UPDATE folders SET parent=? WHERE parent=?', (parent,folder_id))
            db.execute('DELETE FROM folders WHERE id=?', (folder_id,))
    return jsonify(parent=parent)


@app.post('/api/files/batch')
def batch_files():
    data = request.get_json(silent=True) or {}
    ids = data.get('ids')
    if not isinstance(ids,list) or not ids or not all(isinstance(i,str) for i in ids):
        abort(400, '请选择文件')
    action = data.get('action')
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        if action=='move':
            folder = data.get('folder')
            if not db.execute('SELECT 1 FROM folders WHERE id=?',(folder,)).fetchone():
                abort(404, '目标文件夹不存在')
            sql = 'UPDATE files SET folder=?,modified=? WHERE id=? AND trashed IS NULL'
            values = (folder,time.time())
        elif action=='trash':
            sql = 'UPDATE files SET trashed=? WHERE id=? AND trashed IS NULL'
            values = (time.time(),)
        else:
            abort(400, '未知文件操作')
        count = db.executemany(sql, [(*values,key) for key in set(ids)]).rowcount
        if count != len(set(ids)):
            abort(409, '文件列表已变化，请刷新后重试')
    return jsonify(count=count)


@app.post("/api/upload")
def upload():
    folder = request.form.get("folder", "root")
    version_of = request.form.get('version_of')
    uploaded = request.files.get("file")
    if uploaded is None:
        return error("请选择要上传的文件")
    name = valid_name(uploaded.filename)
    ext = Path(name).suffix.lower()
    if len(ext) > 20 or not all(c.isalnum() or c == "." for c in ext):
        ext = ""
    file_id, now = uuid.uuid4().hex, time.time()
    path = workspace_data() / "files" / (file_id + ext)
    with storage_lock():
        with database() as db:
            if version_of:
                old = file_row(db, version_of)
                if ext != old['ext'] or Path(name).suffix.lower() != Path(old['name']).suffix.lower():
                    abort(400, '新版本必须与当前文件的扩展名相同')
            elif not db.execute("SELECT 1 FROM folders WHERE id=?", (folder,)).fetchone():
                abort(404, "目标文件夹不存在")
            used = stored_bytes(db)
        available = min(LIMIT, QUOTA-used, shutil.disk_usage(workspace_data()).free-1024**3)
        size = 0
        try:
            with path.open("xb") as out:
                os.chmod(path, 0o600)
                while chunk := uploaded.stream.read(1024**2):
                    size += len(chunk)
                    if size > available:
                        abort(413 if size > LIMIT else 507, "存储空间不足，请清理回收站或减少上传文件")
                    out.write(chunk)
                out.flush()
                os.fsync(out.fileno())
            status = preview_status(ext, size)
            with database() as db:
                db.execute('BEGIN IMMEDIATE')
                if version_of:
                    old = file_row(db, version_of)
                    if 'expected' in request.form and request.form.get('expected', type=float) != old['modified']:
                        abort(409, '文件已更新，请先复制修改内容并重新打开')
                    keep_version(db, old)
                    db.execute('''UPDATE files SET content_id=?,content_saved=?,size=?,modified=?,preview=?,error=NULL
                                  WHERE id=?''', (file_id, now, size, now, status, version_of))
                else:
                    db.execute("INSERT INTO files (id,name,ext,folder,size,created,modified,preview) VALUES (?,?,?,?,?,?,?,?)",
                        (file_id, name, ext, folder, size, now, now, status))
                row = file_row(db, version_of or file_id)
        except BaseException:
            path.unlink(missing_ok=True)
            raise
    return jsonify(file=serialize(row)), 201


@app.patch("/api/files/<file_id>")
def update_file(file_id):
    value = request.get_json(silent=True) or {}
    with database() as db:
        row = file_row(db, file_id, active=False)
        if "trashed" in value:
            db.execute("UPDATE files SET trashed=? WHERE id=?", (time.time() if value["trashed"] else None, file_id))
        if "starred" in value:
            db.execute("UPDATE files SET starred=? WHERE id=?", (int(bool(value["starred"])), file_id))
        if "name" in value:
            name = valid_name(value["name"])
            if Path(name).suffix.lower() != Path(row["name"]).suffix.lower():
                return error("重命名时请保留原来的文件扩展名")
            db.execute("UPDATE files SET name=?,modified=? WHERE id=?", (name, time.time(), file_id))
        if "folder" in value:
            if not db.execute("SELECT 1 FROM folders WHERE id=?", (value["folder"],)).fetchone():
                abort(404, "目标文件夹不存在")
            db.execute("UPDATE files SET folder=?,modified=? WHERE id=?", (value["folder"], time.time(), file_id))
    return jsonify(ok=True)


@app.delete("/api/files/<file_id>")
def delete_file(file_id):
    with storage_lock():
        with database() as db:
            db.execute('BEGIN IMMEDIATE')
            row = file_row(db, file_id, active=False)
            if row["trashed"] is None:
                return error("请先将文件移入回收站", 409)
            versions = db.execute('SELECT id FROM file_versions WHERE file_id=?', (file_id,)).fetchall()
            db.execute("DELETE FROM files WHERE id=?", (file_id,))
        for content in [content_id(row), *(version['id'] for version in versions)]:
            remove_content(content, row['ext'])
    return jsonify(ok=True)


def keep_version(db, row):
    db.execute('INSERT INTO file_versions VALUES (?,?,?,?)',
               (content_id(row), row['id'], row['size'], row['content_saved'] or row['created']))


def version_row(db, file_id, version_id):
    row = db.execute('SELECT * FROM file_versions WHERE file_id=? AND id=?', (file_id, version_id)).fetchone()
    if row is None:
        abort(404, '文件版本不存在')
    return row


@app.get('/api/files/<file_id>/versions')
def file_versions(file_id):
    with database() as db:
        row = file_row(db, file_id)
        versions = db.execute('SELECT id,size,saved FROM file_versions WHERE file_id=? ORDER BY saved DESC', (file_id,))
        return jsonify(current={'size': row['size'], 'saved': row['content_saved'] or row['created']},
                       versions=[dict(version) for version in versions])


@app.get('/api/files/<file_id>/versions/<version_id>/download')
def download_version(file_id, version_id):
    with database() as db:
        row = file_row(db, file_id)
        version = version_row(db, file_id, version_id)
    target = workspace_data() / 'files' / (version['id'] + row['ext'])
    if not target.is_file():
        abort(404, '这个版本的原文件不存在')
    return send_file(target, as_attachment=True, download_name=row['name'], conditional=True)


@app.post('/api/files/<file_id>/versions/<version_id>/restore')
def restore_version(file_id, version_id):
    with storage_lock(), database() as db:
        db.execute('BEGIN IMMEDIATE')
        row = file_row(db, file_id)
        version = version_row(db, file_id, version_id)
        ext, size = row['ext'], version['size']
        if not (workspace_data() / 'files' / (version_id + ext)).is_file():
            abort(409, '这个版本的原文件不存在')
        keep_version(db, row)
        status = preview_status(ext, size)
        if ext in OFFICE and preview_path(version_id, '.pdf').is_file():
            status = 'ready'
        db.execute('''UPDATE files SET content_id=?,content_saved=?,size=?,modified=?,preview=?,error=NULL WHERE id=?''',
                   (version_id, version['saved'], size, time.time(), status, file_id))
        db.execute('DELETE FROM file_versions WHERE id=?', (version_id,))
    return jsonify(ok=True)


@app.delete('/api/files/<file_id>/versions/<version_id>')
def delete_version(file_id, version_id):
    with storage_lock():
        with database() as db:
            db.execute('BEGIN IMMEDIATE')
            row = file_row(db, file_id)
            version_row(db, file_id, version_id)
            db.execute('DELETE FROM file_versions WHERE id=?', (version_id,))
        remove_content(version_id, row['ext'])
    return jsonify(ok=True)


@app.get("/api/files/<file_id>/download")
def download(file_id):
    with database() as db:
        row = file_row(db, file_id)
        target = blob(row)
        if not target.is_file():
            abort(404, "文件原件不存在")
        db.execute("UPDATE files SET opened=? WHERE id=?", (time.time(), file_id))
    return send_file(target, as_attachment=True, download_name=row["name"], conditional=True)


@app.get("/api/files/<file_id>/view")
def view(file_id):
    with database() as db:
        row = file_row(db, file_id)
        db.execute("UPDATE files SET opened=? WHERE id=?", (time.time(), file_id))
    ext = row["ext"]
    if ext in OFFICE:
        target = preview_path(content_id(row), '.pdf')
        if row["preview"] != "ready" or not target.exists():
            return error("预览尚未就绪，可先下载原文件", 409)
        return send_file(target, mimetype="application/pdf", download_name=Path(row["name"]).stem+".pdf", conditional=True)
    if ext == ".pdf" or ext in IMAGES | TEXT | MEDIA:
        if ext in TEXT and row["size"] > 2*1024**2:
            return error("文本超过 2 MB，请下载查看", 413)
        target = blob(row)
        if not target.is_file():
            abort(404, "文件原件不存在")
        mime = "text/plain; charset=utf-8" if ext in TEXT else mimetypes.guess_type(row["name"])[0] or "application/octet-stream"
        return send_file(target, mimetype=mime, download_name=row["name"], conditional=True)
    return error("此格式请下载后打开", 415)


@app.get("/api/files/<file_id>/thumbnail")
def thumbnail(file_id):
    with database() as db:
        row = file_row(db, file_id)
    path = image_thumbnail(row) if row["ext"] in IMAGES else preview_path(content_id(row), '.png')
    if not path.is_file():
        abort(404)
    return send_file(path, conditional=True)


@app.post("/api/files/<file_id>/retry")
def retry(file_id):
    with database() as db:
        row = file_row(db, file_id)
        if row["preview"] not in {"failed"}:
            return error("此文件无需重新生成预览")
        db.execute("UPDATE files SET preview='pending',error=NULL WHERE id=?", (file_id,))
    return jsonify(ok=True)


def run_bounded(args, timeout=120):
    proc = subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True)
    try:
        output, _ = proc.communicate(timeout=timeout)
        if proc.returncode:
            raise RuntimeError("conversion failed")
        return output
    except BaseException:
        with contextlib.suppress(ProcessLookupError):
            os.killpg(proc.pid, signal.SIGKILL)
        proc.wait()
        raise


def process_next_preview():
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        row = db.execute("SELECT * FROM files WHERE preview='pending' AND trashed IS NULL ORDER BY created LIMIT 1").fetchone()
        if row:
            db.execute("UPDATE files SET preview='processing' WHERE id=?", (row["id"],))
    if row is None:
        return False
    content = content_id(row)
    target = preview_path(content, '.pdf')
    try:
        with tempfile.TemporaryDirectory(dir=workspace_data() / "work") as temp:
            temp = Path(temp)
            if row["ext"] in OFFICE:
                profile = temp / "profile"
                (profile / "user").mkdir(parents=True)
                (profile / "user" / "registrymodifications.xcu").write_text(
                  '<?xml version="1.0" encoding="UTF-8"?><oor:items xmlns:oor="http://openoffice.org/2001/registry">'
                  '<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item>'
                  '<item oor:path="/org.openoffice.Office.Common/Load"><prop oor:name="UpdateLink" oor:op="fuse"><value>0</value></prop></item></oor:items>')
                run_bounded(["/usr/bin/libreoffice", "-env:UserInstallation="+profile.as_uri(),
                    "--headless", "--nologo", "--nodefault", "--norestore",
                    "--convert-to", "pdf", "--outdir", str(temp), str(blob(row))])
                result = temp / (content + '.pdf')
                if not result.is_file() or result.stat().st_size == 0:
                    raise RuntimeError("No preview generated")
                os.replace(result, target)
                pdf = target
            else:
                pdf = blob(row)
            try:
                run_bounded(["/usr/bin/pdftoppm", "-f", "1", "-singlefile", "-scale-to", "720", "-png",
                    str(pdf), str(temp/"cover")], timeout=40)
                os.replace(temp/"cover.png", preview_path(content, '.png'))
            except Exception:
                app.logger.warning("Thumbnail unavailable for %s", row["id"])
        with storage_lock(), database() as db:
            changed = db.execute("UPDATE files SET preview='ready',error=NULL WHERE id=? AND COALESCE(content_id,id)=?",
                                 (row['id'], content)).rowcount
            if not changed and not db.execute('SELECT 1 FROM file_versions WHERE id=?', (content,)).fetchone():
                target.unlink(missing_ok=True)
                preview_path(content, '.png').unlink(missing_ok=True)
    except Exception:
        app.logger.exception("Preview failed for %s", row["id"])
        with database() as db:
            db.execute("UPDATE files SET preview='failed',error=? WHERE id=? AND COALESCE(content_id,id)=?",
                ("预览生成失败。文件可能已加密或格式不兼容，仍可下载原文件。", row["id"], content))
    return True


def preview_worker():
    initialized = set()
    while True:
        handled = False
        for path in account_paths():
            with workspace_context(path):
                if path not in initialized:
                    with database() as db:
                        db.execute("UPDATE files SET preview='pending' WHERE preview='processing'")
                    initialized.add(path)
                if process_next_preview():
                    handled = True
        if not handled:
            time.sleep(2)


def add_account(username, password):
    if not ACCOUNT_NAME.fullmatch(username):
        raise ValueError('Use 1–32 letters, digits, hyphens, or underscores in the account name.')
    if not 1 <= len(password) <= 128:
        raise ValueError('Initial password must contain 1–128 characters.')
    with database(DATA) as db:
        owner = db.execute("SELECT username FROM owner WHERE id=1").fetchone()
        if owner and username == owner['username']:
            raise ValueError('Account already exists.')
    accounts = DATA / 'accounts'
    accounts.mkdir(mode=0o700, exist_ok=True)
    target = accounts / username
    if target.exists():
        raise ValueError('Account already exists.')
    with tempfile.TemporaryDirectory(dir=accounts, prefix='.new-') as temp:
        staging = Path(temp) / 'workspace'
        staging.mkdir(mode=0o700)
        with workspace_context(staging):
            initialize()
            with database() as db:
                db.execute("INSERT INTO owner VALUES (1,?,?,1)", (username, generate_password_hash(password)))
        os.rename(staging, target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["init", "reset-password", "worker", "backup", "migrate", "add-account"])
    parser.add_argument("account", nargs="?")
    args = parser.parse_args()
    if (args.command == "add-account" and not args.account or
        args.account and args.command not in {"add-account", "backup"}):
        parser.error("Specify an account name for add-account, or optionally for backup.")
    if args.command in {"migrate", "worker"}:
        for path in account_paths():
            with workspace_context(path):
                initialize()
    else:
        initialize()
    if args.command == "add-account":
        password_value = getpass.getpass("Initial password: ") if sys.stdin.isatty() else sys.stdin.readline().rstrip("\r\n")
        try:
            add_account(args.account, password_value)
        except ValueError as error:
            parser.error(str(error))
        print(f"Account {args.account} created. Password change required at first login.")
    elif args.command == "worker":
        preview_worker()
    elif args.command == 'backup':
        path = account_path(args.account) if args.account else DATA
        if path is None:
            parser.error("Account not found.")
        with workspace_context(path), tempfile.TemporaryDirectory(dir=path / 'work', prefix='backup-') as scratch:
            directory = Path(scratch)
            make_backup_snapshot(directory)
            for packet in stream_snapshot(directory):
                sys.stdout.buffer.write(packet)
    elif args.command != 'migrate':
        with database() as db:
            exists = db.execute("SELECT 1 FROM owner WHERE id=1").fetchone()
            if args.command == "reset-password" or not exists:
                password_value = secrets.token_urlsafe(18)
                db.execute("INSERT OR REPLACE INTO owner VALUES (1,'admin',?,1)", (generate_password_hash(password_value),))
                db.execute("DELETE FROM sessions")
                password_path = CONFIG.parent / "initial-password"
                password_path.write_text(password_value + "\n")
                os.chmod(password_path, 0o600)
                print("Account initialized. Temporary password saved to "+str(password_path))
