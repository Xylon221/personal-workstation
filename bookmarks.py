"""Private bookmark storage, browser import/export, batch organize, and project references."""
from html import escape as html_escape
from html.parser import HTMLParser
import re
import threading
import time
from urllib.parse import urlsplit, urlunsplit
import uuid

from flask import Blueprint, Response, abort, current_app, g, jsonify, request


bookmarks = Blueprint('bookmarks', __name__, url_prefix='/api/bookmarks')
MAX_PINS = 12
IMPORT_SIZE = 2 * 1024 ** 2
BATCH_LIMIT = 500
_initialized_workspaces = set()
_init_lock = threading.Lock()


def ensure_columns(db):
    cols = {row['name'] for row in db.execute('PRAGMA table_info(bookmarks)')}
    if 'note' not in cols:
        db.execute("ALTER TABLE bookmarks ADD COLUMN note TEXT NOT NULL DEFAULT ''")
    if 'visits' not in cols:
        db.execute('ALTER TABLE bookmarks ADD COLUMN visits INTEGER NOT NULL DEFAULT 0')
    if 'last_opened' not in cols:
        db.execute('ALTER TABLE bookmarks ADD COLUMN last_opened REAL')

    for table in ('bookmarks', 'bookmark_folders'):
        names = {row['name'] for row in db.execute(f'PRAGMA table_info({table})')}
        for key in ('symbol', 'color'):
            if key not in names:
                db.execute(f"ALTER TABLE {table} ADD COLUMN {key} TEXT NOT NULL DEFAULT ''")
        if table == 'bookmark_folders' and 'rank' not in names:
            db.execute('ALTER TABLE bookmark_folders ADD COLUMN rank INTEGER')
        if table == 'bookmarks' and 'project_only' not in names:
            db.execute('ALTER TABLE bookmarks ADD COLUMN project_only INTEGER NOT NULL DEFAULT 0')


FOLDER_ORDER = 'rank IS NULL,rank,name,id'
SYMBOLS = ('', 'graduation', 'chip', 'spark', 'campus', 'coffee', 'folder', 'code', 'book', 'calendar',
           'desk', 'mail', 'cloud', 'network', 'orbit', 'play', 'flag', 'card', 'pulse', 'grid', 'bookmark')
COLORS = ('', 'blue', 'purple', 'green', 'orange', 'pink', 'teal', 'slate')


def save_appearance(db, table, key, value):
    if 'symbol' in value or 'color' in value:
        symbol, color = value.get('symbol', ''), value.get('color', '')
        if symbol not in SYMBOLS or color not in COLORS:
            abort(400, '请选择有效的图标与颜色')
        db.execute(f'UPDATE {table} SET symbol=?,color=? WHERE id=?', (symbol, color, key))
    if table == 'bookmarks' and 'project_only' in value:
        private = value['project_only']
        if private not in (0, 1):
            abort(400, '显示范围无效')
        db.execute('UPDATE bookmarks SET project_only=? WHERE id=?', (int(private), key))


@bookmarks.put('/folder-order')
def folder_order():
    value = data()
    order = value.get('order')
    if not isinstance(order, list) or not all(isinstance(key, str) for key in order):
        abort(400, '请检查收藏夹顺序')
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        current = [r[0] for r in db.execute('SELECT id FROM bookmark_folders ORDER BY ' + FOLDER_ORDER)]
        if value.get('expected') != current or sorted(order) != sorted(current):
            abort(409, '收藏夹已变更，请重试')
        db.executemany('UPDATE bookmark_folders SET rank=? WHERE id=?', enumerate(order, 1))
    return jsonify(ok=True)


@bookmarks.post('/trash/purge')
def purge_trash():
    rows = data().get('items')
    if not isinstance(rows, list) or not rows or not all(isinstance(r, dict) and
            isinstance(r.get('id'), str) and type(r.get('removed')) in (int, float) for r in rows):
        abort(400, '请选择回收站中的收藏')
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        affected = db.executemany('DELETE FROM bookmarks WHERE id=? AND removed=?',
                                  [(r['id'], r['removed']) for r in rows]).rowcount
        if affected != len(rows):
            abort(409, '回收站已变更，请刷新后重试')
    return jsonify(count=affected)


def initialize(db):
    db.executescript('''
        CREATE TABLE IF NOT EXISTS bookmark_folders (
            id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE
        );
        CREATE TABLE IF NOT EXISTS bookmarks (
            id TEXT PRIMARY KEY, title TEXT NOT NULL, url TEXT NOT NULL UNIQUE,
            folder TEXT REFERENCES bookmark_folders(id) ON DELETE SET NULL,
            position INTEGER, note TEXT NOT NULL DEFAULT '',
            visits INTEGER NOT NULL DEFAULT 0, last_opened REAL,
            updated REAL NOT NULL, removed REAL
        );
        CREATE TABLE IF NOT EXISTS bookmark_projects (
            project TEXT REFERENCES workspace_entries(id) ON DELETE CASCADE,
            bookmark TEXT REFERENCES bookmarks(id) ON DELETE CASCADE,
            PRIMARY KEY(project, bookmark)
        );
        CREATE INDEX IF NOT EXISTS bookmarks_active_updated ON bookmarks(removed, updated DESC);
        CREATE INDEX IF NOT EXISTS bookmarks_active_position ON bookmarks(removed, position);
    ''')
    ensure_columns(db)


def database():
    return current_app.extensions['workspace_database']()


@bookmarks.before_request
def prepare_existing_workspace():
    ws_key = str(g.get('workspace_data', 'default'))
    if ws_key in _initialized_workspaces:
        return
    with _init_lock:
        if ws_key in _initialized_workspaces:
            return
        with database() as db:
            if not db.execute("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='bookmark_projects'").fetchone():
                initialize(db)
            else:
                ensure_columns(db)
                db.executescript('''
                    CREATE INDEX IF NOT EXISTS bookmarks_active_updated ON bookmarks(removed, updated DESC);
                    CREATE INDEX IF NOT EXISTS bookmarks_active_position ON bookmarks(removed, position);
                ''')
        _initialized_workspaces.add(ws_key)


def data():
    value = request.get_json(silent=True)
    if not isinstance(value, dict):
        abort(400, '请检查输入内容')
    return value


def normalized_url(value):
    if not isinstance(value, str):
        raise ValueError('请输入网址')
    value = value.strip()
    if not value or len(value) > 2048 or re.search(r'[\s\x00-\x1f\x7f\\]', value):
        raise ValueError('请输入有效的网址')
    if value.startswith('//'):
        value = 'https:' + value
    elif '://' not in value:
        first = re.split(r'[/#?]', value, 1)[0]
        if ':' in first and not re.fullmatch(r'(?:[^:]+|\[[0-9a-fA-F:]+\])(?::\d+)?', first):
            raise ValueError('请输入有效的 HTTP 或 HTTPS 网址')
        value = 'https://' + value
    try:
        parts = urlsplit(value)
        if (parts.scheme not in ('http', 'https') or not parts.hostname or
                parts.username is not None or parts.password is not None or '%' in parts.hostname):
            raise ValueError()
        host = parts.hostname.encode('idna').decode('ascii')
        if ':' in host:
            host = f'[{host}]'
        default = 443 if parts.scheme == 'https' else 80
        port = parts.port
        netloc = host if port in (None, default) else f'{host}:{port}'
        return urlunsplit((parts.scheme, netloc, parts.path or '/', parts.query, parts.fragment))
    except (ValueError, UnicodeError) as exc:
        raise ValueError('请输入有效的 HTTP 或 HTTPS 网址') from exc


def label(value, limit):
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > limit or re.search(r'[\x00-\x1f\x7f]', value):
        abort(400, f'名称需要 1–{limit} 个字符')
    return value.strip()


def read_link(db, item_id):
    row = db.execute('SELECT * FROM bookmarks WHERE id=? AND removed IS NULL', (item_id,)).fetchone()
    if row is None:
        abort(404, '找不到这条网站收藏')
    return row


def check_folder(db, value):
    if value in (None, ''):
        return None
    if not isinstance(value, str) or not db.execute('SELECT 1 FROM bookmark_folders WHERE id=?', (value,)).fetchone():
        abort(400, '文件夹不存在')
    return value


def append_position(db):
    count, last = db.execute('SELECT count(*),max(position) FROM bookmarks WHERE removed IS NULL AND position IS NOT NULL').fetchone()
    return (last or 0) + 1 if count < MAX_PINS else None


def note_value(value):
    if value is None:
        return ''
    if not isinstance(value, str):
        abort(400, '备注格式无效')
    cleaned = value.replace('\r\n', '\n').replace('\r', '\n').strip()
    if len(cleaned) > 400 or re.search(r'[\x00-\x08\x0b-\x1f\x7f]', cleaned):
        abort(400, '备注最多 400 个字符')
    return cleaned


def bookmark_values(db, value, previous=None):
    fields = {**(dict(previous) if previous else {}), **value}
    try:
        url = normalized_url(fields.get('url'))
    except ValueError as exc:
        abort(400, str(exc))
    title = fields.get('title', '')
    if not isinstance(title, str):
        abort(400, '请输入网站名称')
    title = label(title, 120) if title.strip() else urlsplit(url).hostname
    folder = check_folder(db, fields.get('folder'))
    note = note_value(fields.get('note', ''))
    position = previous['position'] if previous else None
    if 'pinned' in value:
        if type(value['pinned']) is not bool:
            abort(400, '置顶状态无效')
        if not value['pinned']:
            position = None
        elif position is None:
            position = append_position(db)
            if position is None:
                abort(409, f'工作台最多置顶 {MAX_PINS} 个网站')
    return title, url, folder, position, note, time.time()


@bookmarks.get('')
def library():
    with database() as db:
        db.execute('BEGIN')
        links = [dict(row) for row in db.execute('SELECT * FROM bookmarks WHERE removed IS NULL ORDER BY updated DESC,id')]
        folders = [dict(row) for row in db.execute('SELECT * FROM bookmark_folders ORDER BY ' + FOLDER_ORDER)]
        trash = [dict(row) for row in db.execute("SELECT * FROM bookmarks WHERE removed IS NOT NULL ORDER BY removed DESC")]
        references = [dict(row) for row in db.execute('''
            SELECT r.project,r.bookmark FROM bookmark_projects r
            JOIN bookmarks b ON b.id=r.bookmark
            JOIN workspace_entries p ON p.id=r.project
            WHERE b.removed IS NULL AND p.removed IS NULL AND p.kind='project'
            ORDER BY r.project,r.bookmark
        ''')]
    return jsonify(links=links, folders=folders, references=references, trash=trash)


@bookmarks.post('')
def add_link():
    value = data()
    item_id = uuid.uuid4().hex
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        values = bookmark_values(db, value)
        exists = db.execute('SELECT id,removed FROM bookmarks WHERE url=?', (values[1],)).fetchone()
        if exists and exists['removed'] is None:
            abort(409, '这个网址已经收藏')
        if exists:
            item_id = exists['id']
            db.execute('UPDATE bookmarks SET title=?,url=?,folder=?,position=?,note=?,updated=?,removed=NULL WHERE id=?',
                       (*values, item_id))
        else:
            db.execute('INSERT INTO bookmarks(id,title,url,folder,position,note,updated) VALUES (?,?,?,?,?,?,?)',
                       (item_id, *values))
        save_appearance(db, 'bookmarks', item_id, value)
        return jsonify(link=dict(read_link(db, item_id))), 201


@bookmarks.patch('/<item_id>')
def edit_link(item_id):
    value = data()
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        current = read_link(db, item_id)
        if 'expected' in value and value['expected'] != current['updated']:
            abort(409, '这条收藏已更新，请重新打开后编辑')
        values = bookmark_values(db, value, current)
        if db.execute('SELECT 1 FROM bookmarks WHERE url=? AND id<>?', (values[1], item_id)).fetchone():
            abort(409, '这个网址已经收藏')
        db.execute('UPDATE bookmarks SET title=?,url=?,folder=?,position=?,note=?,updated=? WHERE id=?', (*values, item_id))
        save_appearance(db, 'bookmarks', item_id, value)
        return jsonify(link=dict(read_link(db, item_id)))


@bookmarks.post('/<item_id>/visit')
def record_visit(item_id):
    now = time.time()
    with database() as db:
        if not db.execute('UPDATE bookmarks SET visits=visits+1, last_opened=? WHERE id=? AND removed IS NULL',
                          (now, item_id)).rowcount:
            abort(404, '找不到这条网站收藏')
        row = db.execute('SELECT visits, last_opened FROM bookmarks WHERE id=?', (item_id,)).fetchone()
    return jsonify(ok=True, visits=row['visits'], last_opened=row['last_opened'])


@bookmarks.post('/batch')
def batch_links():
    value = data()
    action = value.get('action')
    ids = value.get('ids')
    if action not in ('move', 'delete', 'restore', 'pin', 'unpin'):
        abort(400, '批量操作无效')
    if not isinstance(ids, list) or not 1 <= len(ids) <= BATCH_LIMIT or not all(isinstance(i, str) and i for i in ids):
        abort(400, '请选择要操作的网站')
    unique_ids = list(dict.fromkeys(ids))
    now = time.time()
    affected = []
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        if action in ('pin', 'unpin'):
            for key in unique_ids:
                current = read_link(db, key)
                if (current['position'] is not None) == (action == 'pin'):
                    continue
                position = append_position(db) if action == 'pin' else None
                if action == 'pin' and position is None:
                    abort(409, f'工作台最多置顶 {MAX_PINS} 个网站，请减少选择')
                db.execute("UPDATE bookmarks SET position=?,updated=? WHERE id=?", (position, now, key))
                affected.append(key)
        elif action == 'move':
            folder = check_folder(db, value.get('folder'))
            for item_id in unique_ids:
                if db.execute('UPDATE bookmarks SET folder=?, updated=? WHERE id=? AND removed IS NULL',
                              (folder, now, item_id)).rowcount:
                    affected.append(item_id)
        elif action == 'delete':
            for item_id in unique_ids:
                if db.execute('UPDATE bookmarks SET removed=? WHERE id=? AND removed IS NULL',
                              (now, item_id)).rowcount:
                    affected.append(item_id)
        elif action == 'restore':
            for item_id in unique_ids:
                row = db.execute('SELECT position FROM bookmarks WHERE id=? AND removed IS NOT NULL', (item_id,)).fetchone()
                if not row:
                    continue
                position = append_position(db) if row['position'] is not None else None
                db.execute('UPDATE bookmarks SET removed=NULL, position=?, updated=? WHERE id=?',
                           (position, now, item_id))
                affected.append(item_id)
    return jsonify(ok=True, count=len(affected), ids=affected)


@bookmarks.get('/export')
def export_links():
    with database() as db:
        db.execute('BEGIN')
        folders = [dict(row) for row in db.execute('SELECT id,name FROM bookmark_folders ORDER BY name,id')]
        links = [dict(row) for row in db.execute('SELECT * FROM bookmarks WHERE removed IS NULL ORDER BY updated DESC,id')]
    by_folder = {}
    ungrouped = []
    for item in links:
        if item['folder']:
            by_folder.setdefault(item['folder'], []).append(item)
        else:
            ungrouped.append(item)
    out = [
        '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
        '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
        '<TITLE>工作站网站收藏</TITLE>',
        '<H1>工作站网站收藏</H1>',
        '<DL><p>',
    ]
    for folder in folders:
        items = by_folder.get(folder['id'])
        if not items:
            continue
        out.append(f'    <DT><H3>{html_escape(folder["name"])}</H3>')
        out.append('    <DL><p>')
        for item in items:
            ts = int(item['updated'])
            out.append(f'        <DT><A HREF="{html_escape(item["url"], quote=True)}" ADD_DATE="{ts}">{html_escape(item["title"])}</A>')
            if item.get('note'):
                out.append(f'        <DD>{html_escape(item["note"])}')
        out.append('    </DL><p>')
    for item in ungrouped:
        ts = int(item['updated'])
        out.append(f'    <DT><A HREF="{html_escape(item["url"], quote=True)}" ADD_DATE="{ts}">{html_escape(item["title"])}</A>')
        if item.get('note'):
            out.append(f'    <DD>{html_escape(item["note"])}')
    out.append('</DL><p>')
    return Response(
        '\n'.join(out) + '\n',
        mimetype='text/html; charset=utf-8',
        headers={'Content-Disposition': 'attachment; filename="workstation-bookmarks.html"'},
    )


@bookmarks.delete('/<item_id>')
def remove_link(item_id):
    with database() as db:
        if not db.execute('UPDATE bookmarks SET removed=? WHERE id=? AND removed IS NULL', (time.time(), item_id)).rowcount:
            abort(404, '找不到这条网站收藏')
    return jsonify(ok=True)


@bookmarks.post('/<item_id>/restore')
def restore_link(item_id):
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        row = db.execute('SELECT position FROM bookmarks WHERE id=? AND removed IS NOT NULL', (item_id,)).fetchone()
        if not row:
            abort(404, '找不到这条已删除的收藏')
        position = append_position(db) if row['position'] is not None else None
        db.execute('UPDATE bookmarks SET removed=NULL,position=?,updated=? WHERE id=?',
                   (position, time.time(), item_id))
    return jsonify(ok=True)


@bookmarks.put('/pins')
def reorder_pins():
    value = data()
    order = value.get('order')
    expected = value.get('expected')
    if not isinstance(order, list) or len(order) > MAX_PINS or not all(isinstance(item, str) for item in order):
        abort(400, '置顶顺序无效')
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        current = [row[0] for row in db.execute(
            'SELECT id FROM bookmarks WHERE position IS NOT NULL AND removed IS NULL ORDER BY position,id'
        )]
        if expected != current or sorted(order) != sorted(current):
            abort(409, '置顶列表已更新，请重试')
        db.executemany('UPDATE bookmarks SET position=? WHERE id=?', enumerate(order, 1))
    return jsonify(ok=True)


@bookmarks.post('/folders')
def add_folder():
    name = label(data().get('name'), 100)
    with database() as db:
        folder = uuid.uuid4().hex
        if not db.execute('INSERT OR IGNORE INTO bookmark_folders(id,name) VALUES (?,?)', (folder, name)).rowcount:
            abort(409, '已经有同名收藏夹')
        save_appearance(db, 'bookmark_folders', folder, data())
    return jsonify(id=folder, name=name), 201


@bookmarks.patch('/folders/<folder_id>')
def rename_folder(folder_id):
    name = label(data().get('name'), 100)
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        if db.execute('SELECT 1 FROM bookmark_folders WHERE name=? AND id<>?', (name, folder_id)).fetchone():
            abort(409, '已经有同名收藏夹')
        if not db.execute('UPDATE bookmark_folders SET name=? WHERE id=?', (name, folder_id)).rowcount:
            abort(404, '找不到这个收藏夹')
        save_appearance(db, 'bookmark_folders', folder_id, data())
    return jsonify(ok=True)


@bookmarks.delete('/folders/<folder_id>')
def remove_folder(folder_id):
    with database() as db:
        if not db.execute('DELETE FROM bookmark_folders WHERE id=?', (folder_id,)).rowcount:
            abort(404, '找不到这个收藏夹')
    return jsonify(ok=True)


@bookmarks.route('/projects/<project>/<item_id>', methods=['PUT', 'DELETE'])
def project_reference(project, item_id):
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        if not db.execute("SELECT 1 FROM workspace_entries WHERE id=? AND kind='project' AND removed IS NULL",
                          (project,)).fetchone():
            abort(404, '找不到这个项目')
        if request.method == 'PUT':
            read_link(db, item_id)
            db.execute('INSERT OR IGNORE INTO bookmark_projects VALUES (?,?)', (project, item_id))
        else:
            db.execute('DELETE FROM bookmark_projects WHERE project=? AND bookmark=?', (project, item_id))
    return jsonify(ok=True)


class BrowserBookmarks(HTMLParser):
    """Read the Netscape bookmarks format used by browser export."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.folders = []
        self.pending_folder = ''
        self.capture = ''
        self.chunks = []
        self.url = ''

    def handle_starttag(self, tag, attrs):
        if tag == 'dl':
            self.folders.append(self.pending_folder)
            self.pending_folder = ''
        elif tag in ('h3', 'a'):
            self.capture, self.chunks = tag, []
            if tag == 'a':
                self.url = dict(attrs).get('href')
                self.pending_folder = ''

    def handle_data(self, text):
        if self.capture:
            self.chunks.append(text)

    def handle_endtag(self, tag):
        if tag == 'dl' and self.folders:
            self.folders.pop()
        if self.capture and tag == self.capture:
            text = ' '.join(''.join(self.chunks).split())
            if tag == 'h3':
                self.pending_folder = text
            else:
                folder = ' / '.join(part for part in self.folders if part)
                self.links.append((text[:120], self.url, folder[:100]))
            self.capture, self.chunks = '', []


@bookmarks.post('/import')
def import_links():
    if request.content_length is None or request.content_length > IMPORT_SIZE * 3:
        return jsonify(error='书签 HTML 文件最大 2 MB'), 413
    html = data().get('html')
    if not isinstance(html, str) or len(html.encode('utf-8', errors='replace')) > IMPORT_SIZE:
        abort(400, '请选择不超过 2 MB 的书签 HTML 文件')
    parser = BrowserBookmarks()
    try:
        parser.feed(html)
        parser.close()
    except (AssertionError, ValueError):
        abort(400, '无法读取这个书签文件')
    if not parser.links or len(parser.links) > 5000:
        abort(400, '书签文件需要包含 1–5000 个链接')
    added, skipped = 0, 0
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        for title, raw_url, folder in parser.links:
            try:
                url = normalized_url(raw_url)
            except ValueError:
                skipped += 1
                continue
            if db.execute('SELECT 1 FROM bookmarks WHERE url=?', (url,)).fetchone():
                skipped += 1
                continue
            folder_id = None
            if folder:
                db.execute('INSERT OR IGNORE INTO bookmark_folders(id,name) VALUES (?,?)', (uuid.uuid4().hex, folder))
                folder_id = db.execute('SELECT id FROM bookmark_folders WHERE name=?', (folder,)).fetchone()[0]
            db.execute('INSERT INTO bookmarks(id,title,url,folder,updated) VALUES (?,?,?,?,?)',
                       (uuid.uuid4().hex, title or urlsplit(url).hostname, url, folder_id, time.time()))
            added += 1
    return jsonify(added=added, skipped=skipped)


def import_library(db, groups, valid_id):
    """Preserve existing bookmarks, remap identical URLs and folder names."""
    added = 0
    folders, links = {}, {}
    for row in groups['bookmark_folders']:
        key, name = valid_id(row.get('id')), label(row.get('name'), 100)
        same = db.execute('SELECT id FROM bookmark_folders WHERE name=?', (name,)).fetchone()
        if same:
            folders[key] = same[0]
        else:
            target = uuid.uuid4().hex if db.execute('SELECT 1 FROM bookmark_folders WHERE id=?', (key,)).fetchone() else key
            db.execute('INSERT INTO bookmark_folders(id,name) VALUES (?,?)', (target, name))
            save_appearance(db, 'bookmark_folders', target, row)
            rank = row.get('rank')
            if type(rank) is int and 0 <= rank < 2**63:
                db.execute('UPDATE bookmark_folders SET rank=? WHERE id=?', (rank, target))
            folders[key] = target
            added += 1
    for row in groups['bookmarks']:
        key = valid_id(row.get('id'))
        folder = folders.get(valid_id(row['folder'])) if row.get('folder') else None
        title, url, _, _, note, updated = bookmark_values(db, {**row, 'folder': folder})
        same = db.execute('SELECT id,removed FROM bookmarks WHERE url=?', (url,)).fetchone()
        if same:
            if same['removed'] is None:
                links[key] = same['id']
            continue
        if db.execute('SELECT 1 FROM bookmarks WHERE id=?', (key,)).fetchone():
            continue
        position = append_position(db) if row.get('position') is not None else None
        visits, opened = row.get('visits', 0), row.get('last_opened')
        if type(visits) is not int or not 0 <= visits < 2**63 or (opened is not None and type(opened) not in (int,float)):
            abort(400, '网站访问记录格式错误')
        db.execute('''INSERT INTO bookmarks(id,title,url,folder,position,note,visits,last_opened,updated)
                      VALUES(?,?,?,?,?,?,?,?,?)''', (key,title,url,folder,position,note,visits,opened,updated))
        save_appearance(db, 'bookmarks', key, row)
        links[key] = key
        added += 1
    for row in groups['bookmark_projects']:
        project = valid_id(row.get('project'))
        link = links.get(valid_id(row.get('bookmark')))
        if link:
            added += db.execute("""INSERT OR IGNORE INTO bookmark_projects(project,bookmark)
                SELECT id,? FROM workspace_entries WHERE id=? AND kind='project' AND removed IS NULL""",
                (link,project)).rowcount
    return added
