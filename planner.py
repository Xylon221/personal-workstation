from datetime import date, datetime, timedelta
import json
import re
import time
import uuid
from zoneinfo import ZoneInfo

from flask import Blueprint, abort, current_app, jsonify, request

import planner_journal
import bookmarks


planner = Blueprint('planner', __name__, url_prefix='/api')
WORKSPACE_TZ = ZoneInfo('Asia/Shanghai')
NOTE_CATEGORIES = ('technology', 'life', 'reflection')
PROJECT_STATUSES = ('active', 'planned', 'paused', 'done')
PROJECT_PRIORITIES = ('high', 'medium', 'low')
PROJECT_COLORS = ('indigo', 'blue', 'emerald', 'amber', 'rose', 'slate')
BOARD_STATES = ('todo', 'doing', 'done')
UPDATE_HEALTHS = ('on_track', 'at_risk', 'milestone')
ENTRY_FIELDS = (
    'kind,title,content,status,pinned,category,content_rich,note_folder,note_top,'
    'due_day,project_type,priority,color,start_day,summary'
)


# SQL identifiers come exclusively from these fixed resource definitions.
PROJECT_SOURCES = {
    'task': ('agenda', "r.removed IS NULL AND r.kind='task'"),
    'event': ('agenda', "r.removed IS NULL AND r.kind='event'"),
    'note': ('workspace_entries', "r.removed IS NULL AND r.kind='note'"),
    'file': ('files', 'r.trashed IS NULL'),
}


def project_links(db):
    links = []
    for kind, (table, active) in PROJECT_SOURCES.items():
        extra = {
            'task': ',r.completed,r.day,r.due_day,r.title,r.important,r.board_state,r.at_time,r.detail,r.file_id,l.stage',
            'event': ',r.day,r.at_time,r.title',
        }.get(kind, '')
        links.extend(dict(row) for row in db.execute(f"""
            SELECT l.project,l.target,'{kind}' AS kind{extra}
            FROM project_{kind}s l JOIN {table} r ON r.id=l.target
            JOIN workspace_entries p ON p.id=l.project
            WHERE p.kind='project' AND p.removed IS NULL AND {active}
            ORDER BY l.project,l.target"""))
    return links


def link_project(db, project, kind, target):
    if kind not in PROJECT_SOURCES:
        abort(400, '未知资料类型')
    table, active = PROJECT_SOURCES[kind]
    return db.execute(f"""INSERT OR IGNORE INTO project_{kind}s(project,target)
        SELECT p.id,r.id FROM workspace_entries p JOIN {table} r ON r.id=?
        WHERE p.id=? AND p.kind='project' AND p.removed IS NULL AND {active}""",
        (target,project)).rowcount


@planner.route('/workspace/projects/<project>/<kind>/<target>',methods=['PUT','DELETE'])
def project_reference(project,kind,target):
    if kind not in PROJECT_SOURCES:
        abort(400, '未知资料类型')
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        if request.method == 'DELETE':
            db.execute(f'DELETE FROM project_{kind}s WHERE project=? AND target=?',(project,target))
            if kind == 'task':
                db.execute('UPDATE workspace_entries SET next_task=NULL,updated=? WHERE id=? AND next_task=?',
                           (time.time(),project,target))
        elif not link_project(db,project,kind,target) and not db.execute(
            f'SELECT 1 FROM project_{kind}s WHERE project=? AND target=?',(project,target)).fetchone():
            abort(404, '项目或资料不存在')
    return jsonify(ok=True)


@planner.get('/workspace/project-tasks')
def project_tasks():
    with database() as db:
        return jsonify(
            tasks=[dict(r) for r in db.execute("""SELECT id,kind,title,day,due_day,completed,board_state,important,detail,file_id,updated,at_time
                FROM agenda WHERE kind='task' AND removed IS NULL AND routine_id IS NULL ORDER BY completed,day DESC""")],
            events=[dict(r) for r in db.execute("""SELECT id,title,day,at_time,detail
                FROM agenda WHERE kind='event' AND removed IS NULL ORDER BY day,at_time""")])


def initialize(db):
    db.executescript('''
        CREATE TABLE IF NOT EXISTS agenda (
            id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('task','event')),
            title TEXT NOT NULL, day TEXT NOT NULL, at_time TEXT NOT NULL DEFAULT '',
            detail TEXT NOT NULL DEFAULT '', completed INTEGER NOT NULL DEFAULT 0,
            file_id TEXT REFERENCES files(id) ON DELETE SET NULL,
            updated REAL NOT NULL
        );
        CREATE INDEX IF NOT EXISTS agenda_day ON agenda(day, at_time);
        CREATE TABLE IF NOT EXISTS planner_preferences (
            key TEXT PRIMARY KEY, content TEXT NOT NULL, revision INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS workspace_entries (
            id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('project','note')),
            title TEXT NOT NULL, content TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active',
            pinned INTEGER NOT NULL DEFAULT 0, updated REAL NOT NULL, removed REAL
        );
        CREATE TABLE IF NOT EXISTS note_folders (
            id TEXT PRIMARY KEY, category TEXT NOT NULL, name TEXT NOT NULL COLLATE NOCASE,
            UNIQUE(category, name)
        );
    ''')
    columns = {row['name'] for row in db.execute('PRAGMA table_info(agenda)')}
    if 'removed' not in columns:
        db.execute('ALTER TABLE agenda ADD COLUMN removed REAL')
    if 'completed_day' not in columns:
        db.execute('ALTER TABLE agenda ADD COLUMN completed_day TEXT')
        db.execute('UPDATE agenda SET completed_day=day WHERE completed=1')
    if 'important' not in columns:
        db.execute('ALTER TABLE agenda ADD COLUMN important INTEGER NOT NULL DEFAULT 0')
    if 'due_day' not in columns:
        db.execute("ALTER TABLE agenda ADD COLUMN due_day TEXT NOT NULL DEFAULT ''")
    if 'board_state' not in columns:
        db.execute("ALTER TABLE agenda ADD COLUMN board_state TEXT NOT NULL DEFAULT 'todo'")
        db.execute("UPDATE agenda SET board_state='done' WHERE completed=1")
    entry_columns = {row['name'] for row in db.execute('PRAGMA table_info(workspace_entries)')}
    if 'category' not in entry_columns:
        db.execute("ALTER TABLE workspace_entries ADD COLUMN category TEXT NOT NULL DEFAULT ''")
        db.execute("UPDATE workspace_entries SET category='life' WHERE kind='note'")
    if 'content_rich' not in entry_columns:
        db.execute("ALTER TABLE workspace_entries ADD COLUMN content_rich TEXT NOT NULL DEFAULT ''")
    if 'note_folder' not in entry_columns:
        db.execute('ALTER TABLE workspace_entries ADD COLUMN note_folder TEXT REFERENCES note_folders(id)')
    if 'note_top' not in entry_columns:
        db.execute('ALTER TABLE workspace_entries ADD COLUMN note_top INTEGER NOT NULL DEFAULT 0')
    if 'due_day' not in entry_columns:
        db.execute("ALTER TABLE workspace_entries ADD COLUMN due_day TEXT NOT NULL DEFAULT ''")
    if 'project_type' not in entry_columns:
        db.execute("ALTER TABLE workspace_entries ADD COLUMN project_type TEXT NOT NULL DEFAULT 'project'")
    if 'next_task' not in entry_columns:
        db.execute('ALTER TABLE workspace_entries ADD COLUMN next_task TEXT REFERENCES agenda(id) ON DELETE SET NULL')
    if 'priority' not in entry_columns:
        db.execute("ALTER TABLE workspace_entries ADD COLUMN priority TEXT NOT NULL DEFAULT 'medium'")
    if 'color' not in entry_columns:
        db.execute("ALTER TABLE workspace_entries ADD COLUMN color TEXT NOT NULL DEFAULT 'indigo'")
    if 'start_day' not in entry_columns:
        db.execute("ALTER TABLE workspace_entries ADD COLUMN start_day TEXT NOT NULL DEFAULT ''")
    if 'summary' not in entry_columns:
        db.execute("ALTER TABLE workspace_entries ADD COLUMN summary TEXT NOT NULL DEFAULT ''")
    db.executescript('''
        CREATE TABLE IF NOT EXISTS project_stages (
            id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES workspace_entries(id) ON DELETE CASCADE,
            title TEXT NOT NULL, kind TEXT NOT NULL, due_day TEXT NOT NULL DEFAULT '',
            done INTEGER NOT NULL DEFAULT 0, rank INTEGER NOT NULL,
            note_id TEXT REFERENCES workspace_entries(id) ON DELETE SET NULL,
            file_id TEXT REFERENCES files(id) ON DELETE SET NULL
        );
        CREATE TABLE IF NOT EXISTS project_updates (
            id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES workspace_entries(id) ON DELETE CASCADE,
            health TEXT NOT NULL DEFAULT 'on_track' CHECK(health IN ('on_track','at_risk','milestone')),
            body TEXT NOT NULL, created REAL NOT NULL
        );
        CREATE INDEX IF NOT EXISTS updates_by_project ON project_updates(project, created DESC);
        CREATE TABLE IF NOT EXISTS routine_rules (
            id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES workspace_entries(id) ON DELETE CASCADE,
            title TEXT NOT NULL, weekdays INTEGER NOT NULL, at_time TEXT NOT NULL DEFAULT '',
            active INTEGER NOT NULL DEFAULT 1, starts_on TEXT NOT NULL, created REAL NOT NULL,
            generated_until TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS routine_rules_project ON routine_rules(project,created);
        CREATE INDEX IF NOT EXISTS stages_by_project ON project_stages(project,rank);
        CREATE INDEX IF NOT EXISTS agenda_active_day ON agenda(removed, day, at_time);
        CREATE INDEX IF NOT EXISTS agenda_completed_day ON agenda(removed, completed_day);
        CREATE INDEX IF NOT EXISTS entries_active_kind ON workspace_entries(removed, kind, pinned DESC, updated DESC);
        CREATE INDEX IF NOT EXISTS entries_note_folder ON workspace_entries(note_folder);
    ''')
    stage_columns = {row['name'] for row in db.execute('PRAGMA table_info(project_stages)')}
    if 'note_id' not in stage_columns:
        db.execute('ALTER TABLE project_stages ADD COLUMN note_id TEXT REFERENCES workspace_entries(id) ON DELETE SET NULL')
    if 'file_id' not in stage_columns:
        db.execute('ALTER TABLE project_stages ADD COLUMN file_id TEXT REFERENCES files(id) ON DELETE SET NULL')
    if 'archived' not in {row['name'] for row in db.execute('PRAGMA table_info(routine_rules)')}:
        db.execute('ALTER TABLE routine_rules ADD COLUMN archived INTEGER NOT NULL DEFAULT 0')
    if 'routine_id' not in columns:
        db.execute('ALTER TABLE agenda ADD COLUMN routine_id TEXT REFERENCES routine_rules(id) ON DELETE SET NULL')
    if 'routine_day' not in columns:
        db.execute("ALTER TABLE agenda ADD COLUMN routine_day TEXT NOT NULL DEFAULT ''")
    if 'routine_cancelled' not in columns:
        db.execute('ALTER TABLE agenda ADD COLUMN routine_cancelled INTEGER NOT NULL DEFAULT 0')
    db.execute('CREATE INDEX IF NOT EXISTS agenda_by_rule ON agenda(routine_id,routine_day)')
    for kind, (table, _) in PROJECT_SOURCES.items():
        db.execute(f"""CREATE TABLE IF NOT EXISTS project_{kind}s (
            project TEXT NOT NULL REFERENCES workspace_entries(id) ON DELETE CASCADE,
            target TEXT NOT NULL REFERENCES {table}(id) ON DELETE CASCADE,
            PRIMARY KEY(project,target))""")
    if 'stage' not in {row['name'] for row in db.execute('PRAGMA table_info(project_tasks)')}:
        db.execute('ALTER TABLE project_tasks ADD COLUMN stage TEXT REFERENCES project_stages(id) ON DELETE SET NULL')
    planner_journal.initialize(db)


def database():
    return current_app.extensions['workspace_database']()


def day_value(value):
    try:
        if isinstance(value, str) and date.fromisoformat(value).isoformat() == value:
            return value
    except ValueError:
        pass
    abort(400, '请选择有效的日期')


def text_value(value, maximum, required=False):
    if not isinstance(value, str) or len(value) > maximum or '\x00' in value:
        abort(400, f'内容最多 {maximum} 个字符')
    if required and not value.strip():
        abort(400, '请填写标题')
    return value.strip() if required else value


def body():
    value = request.get_json(silent=True)
    if not isinstance(value, dict):
        abort(400, '请检查输入内容')
    return value


def workspace_today():
    return datetime.now(WORKSPACE_TZ).date().isoformat()


def preference(db, key):
    row = db.execute('SELECT content,revision FROM planner_preferences WHERE key=?', (key,)).fetchone()
    return dict(row) if row else {'content': '', 'revision': 0}


@planner.get('/journal')
def journal_dates():
    start = day_value(request.args.get('start'))
    end = day_value(request.args.get('end'))
    if start > end:
        abort(400, '结束日期不能早于开始日期')
    with database() as db:
        result = dict(dates=planner_journal.saved_days(db, start, end))
        today = workspace_today()
        if start <= today <= end:
            entry = planner_journal.get_day(db, today)
            result['today'] = {k: entry[k].strip()[:140] for k in ('body','events','reflection','goals','notes','exercise')}
            result['today']['updated'] = entry['updated']
        return jsonify(result)


@planner.get('/journal/review')
def journal_review():
    month = request.args.get('month', workspace_today()[:7])
    start = day_value(month + '-01')
    end = month + '-31'
    days = []
    with database() as db:
        rows = db.execute("""SELECT j.day,j.content,w.code,w.degrees
            FROM planner_journal j LEFT JOIN planner_journal_weather w ON w.day=j.day
            WHERE j.day BETWEEN ? AND ? ORDER BY j.day DESC""", (start, end))
        for row in rows:
            record = json.loads(row['content'])
            excerpt = next((record[k].strip() for k in
                            ('body', 'events', 'reflection', 'goals', 'notes', 'exercise', 'mood')
                            if record.get(k, '').strip()), '')
            done = record.get('goal_status') == 'done'
            if not excerpt and not done and not record.get('body_rich'):
                continue
            days.append(dict(day=row['day'], excerpt=excerpt[:220], exercise=bool(record.get('exercise', '').strip()),
                             done=done, code=row['code'], degrees=row['degrees'], weather=record.get('weather', '')))
        tasks = db.execute("""SELECT COUNT(*) FROM agenda WHERE kind='task' AND removed IS NULL
            AND completed=1 AND completed_day BETWEEN ? AND ?""", (start, end)).fetchone()[0]
    return jsonify(days=days, tasks=tasks)


@planner.get('/journal/<day>')
def journal_day(day):
    day = day_value(day)
    with database() as db:
        record = planner_journal.get_day(db, day)
        record['weather_snapshot'] = planner_journal.get_weather(db, day)
        return jsonify(record)


@planner.put('/journal/<day>/weather')
def save_journal_weather(day):
    day = day_value(day)
    if day != workspace_today():
        abort(400, '天气只会在当天记录。')
    if request.content_length is not None and request.content_length > 4096:
        abort(400, '天气数据过长。')
    data = body()
    with database() as db:
        try:
            return jsonify(planner_journal.save_weather(db, day, data))
        except ValueError as error:
            abort(400, str(error))


def journal_changes(value):
    changes = {key: text_value(value[key], limit) for key, limit in planner_journal.TEXT_LIMITS.items()
               if key in value}
    if 'goal_status' in value:
        if value['goal_status'] not in planner_journal.GOAL_STATUSES:
            abort(400, '请选择有效的目标完成状态')
        changes['goal_status'] = value['goal_status']
    if 'body_rich' in value:
        try:
            rich = value['body_rich']
            changes['body_rich'] = rich
            if rich != '':
                changes['body'] = planner_journal.rich_body_text(rich)
        except ValueError as error:
            abort(400, str(error))

    return changes


@planner.put('/journal/<day>')
def save_journal_day(day):
    day = day_value(day)
    if request.content_length is not None and request.content_length > 1_500_000:
        return jsonify(error='这篇记录太长，请缩短内容后再保存。'), 413
    value = body()
    revision = value.get('revision')
    if type(revision) is not int or revision < 0:
        abort(400, '记录版本无效，请重新打开这一天')
    changes = journal_changes(value)
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        current = planner_journal.get_day(db, day)
        if revision != current['revision']:
            return jsonify(error='另一台设备更新了这一天的记录，请核对后再保存。', journal=current), 409
        if 'body_rich' not in changes and 'body' in changes and changes['body'] != current['body']:
            changes['body_rich'] = ''
        return jsonify(planner_journal.update_day(db, current, changes))


def optional_day(value):
    return '' if value in ('', None) else day_value(value)


def flag_value(value):
    if type(value) not in (bool, int) or value not in (0, 1):
        abort(400, '状态无效')
    return int(value)


def require_project(db, project_id):
    project = read_entry(db, project_id)
    if not project or project['kind'] != 'project' or project['removed'] is not None:
        abort(404, '项目不存在')
    return project


def project_stages(db):
    return [dict(row) for row in db.execute("""
        SELECT s.* FROM project_stages s JOIN workspace_entries p ON p.id=s.project
        WHERE p.kind='project' AND p.removed IS NULL ORDER BY s.rank,s.id
    """)]


def project_updates(db):
    if not db.execute("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='project_updates'").fetchone():
        return []
    return [dict(row) for row in db.execute("""
        SELECT u.* FROM project_updates u JOIN workspace_entries p ON p.id=u.project
        WHERE p.kind='project' AND p.removed IS NULL ORDER BY u.created DESC, u.id
    """)]


@planner.post('/workspace/projects/<project_id>/updates')
def add_project_update(project_id):
    value = body()
    health = value.get('health', 'on_track')
    if health not in UPDATE_HEALTHS:
        abort(400, '请选择有效的进展状态')
    text = text_value(value.get('body'), 4000, required=True)
    update_id = uuid.uuid4().hex
    now = time.time()
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        require_project(db, project_id)
        db.execute('INSERT INTO project_updates(id,project,health,body,created) VALUES(?,?,?,?,?)',
                   (update_id, project_id, health, text, now))
        db.execute('UPDATE workspace_entries SET updated=? WHERE id=?', (now, project_id))
    return jsonify(id=update_id, project=project_id, health=health, body=text, created=now), 201


@planner.delete('/workspace/projects/<project_id>/updates/<update_id>')
def delete_project_update(project_id, update_id):
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        require_project(db, project_id)
        if not db.execute('DELETE FROM project_updates WHERE id=? AND project=?', (update_id, project_id)).rowcount:
            abort(404, '找不到这条进展记录')
    return jsonify(ok=True)


def stage_values(db, value, strict=True):
    kind = value.get('kind', 'milestone')
    if kind not in ('milestone', 'group'):
        abort(400, '请选择分组或里程碑')
    due = optional_day(value.get('due_day')) if kind == 'milestone' else ''
    done = flag_value(value.get('done', False)) if kind == 'milestone' else 0
    references = []
    for key, query in (
        ('note_id', "SELECT 1 FROM workspace_entries WHERE id=? AND kind='note'"),
        ('file_id', 'SELECT 1 FROM files WHERE id=?'),
    ):
        target = value.get(key) if kind == 'milestone' else None
        if target and (not isinstance(target,str) or not db.execute(query,(target,)).fetchone()):
            if strict:
                abort(404, '里程碑的关联资料不存在')
            target = None
        references.append(target or None)
    return text_value(value.get('title'), 120, required=True), kind, due, done, *references


def set_project_stage(db, project_id, task_id, stage_id):
    if stage_id and not isinstance(stage_id, str):
        abort(400, '分组无效')
    if stage_id and not db.execute('SELECT 1 FROM project_stages WHERE project=? AND id=?',
                                   (project_id, stage_id)).fetchone():
        abort(404, '分组不存在')
    db.execute('UPDATE project_tasks SET stage=? WHERE project=? AND target=?',
               (stage_id or None, project_id, task_id))


@planner.post('/workspace/projects/<project_id>/stages')
def add_project_stage(project_id):
    value = body()
    stage_id = uuid.uuid4().hex
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        require_project(db, project_id)
        rank = db.execute('SELECT COALESCE(MAX(rank)+1,0) FROM project_stages WHERE project=?',
                          (project_id,)).fetchone()[0]
        db.execute('INSERT INTO project_stages(id,project,title,kind,due_day,done,note_id,file_id,rank) VALUES(?,?,?,?,?,?,?,?,?)',
                   (stage_id, project_id, *stage_values(db,value), rank))
    return jsonify(id=stage_id), 201


@planner.route('/workspace/projects/<project_id>/stages/<stage_id>', methods=['PATCH', 'DELETE'])
def change_project_stage(project_id, stage_id):
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        require_project(db, project_id)
        stage = db.execute('SELECT * FROM project_stages WHERE id=? AND project=?',
                           (stage_id, project_id)).fetchone()
        if not stage:
            abort(404, '分组不存在')
        if request.method == 'DELETE':
            db.execute('DELETE FROM project_stages WHERE id=?', (stage_id,))
        else:
            values = stage_values(db,{**dict(stage), **body()})
            db.execute('UPDATE project_stages SET title=?,kind=?,due_day=?,done=?,note_id=?,file_id=? WHERE id=?', (*values, stage_id))
    return jsonify(ok=True)


@planner.post('/workspace/projects/<project_id>/tasks')
def add_project_task(project_id):
    value = body()
    task_id = uuid.uuid4().hex
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        require_project(db, project_id)
        kind = value.get('kind', 'task')
        if kind not in ('task', 'event'):
            abort(400, '请选择待办或日程')
        insert_agenda(db, task_id, {**value, 'kind': kind})
        link_project(db, project_id, kind, task_id)
        if kind == 'task':
            set_project_stage(db, project_id, task_id, value.get('stage'))
    return jsonify(id=task_id), 201


@planner.patch('/workspace/projects/<project_id>/tasks/<task_id>')
def change_project_task(project_id, task_id):
    value = body()
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        require_project(db, project_id)
        link = db.execute("""SELECT a.completed FROM project_tasks l JOIN agenda a ON a.id=l.target
            WHERE l.project=? AND l.target=? AND a.kind='task' AND a.removed IS NULL""",
            (project_id, task_id)).fetchone()
        if not link:
            abort(404, '项目待办不存在')
        if 'stage' in value:
            set_project_stage(db, project_id, task_id, value['stage'])
        if 'next' in value:
            if flag_value(value['next']):
                if link['completed']:
                    abort(409, '请选择尚未完成的待办')
                db.execute('UPDATE workspace_entries SET next_task=?,updated=? WHERE id=?',
                           (task_id, time.time(), project_id))
            else:
                db.execute('UPDATE workspace_entries SET next_task=NULL,updated=? WHERE id=? AND next_task=?',
                           (time.time(), project_id, task_id))
    return jsonify(ok=True)


PROJECT_TEMPLATES = {
    'thesis': (
        ('milestone', '初稿', ('整理实验对比表', '完成一章初稿')),
        ('milestone', '导师反馈', ('整理修改意见',)),
        ('milestone', '送审与答辩', ('核对送审材料',)),
    ),
    'research': (
        ('milestone', '参考模型', ('确认实验指标与基线',)),
        ('milestone', '实验验证', ('跑通首个测试用例',)),
        ('milestone', '结果整理', ('记录结果与复现步骤',)),
    ),
    'trip': (
        ('group', '预订', ('确认交通与住宿',)),
        ('group', '行程', ('整理每天的安排',)),
        ('group', '行李', ('核对证件和充电设备',)),
    ),
    'learning': (
        ('milestone', '环境就绪', ('跑通官方示例',)),
        ('milestone', '动手练习', ('完成一个可演示的小实验',)),
        ('milestone', '归纳复盘', ('整理代码、结果和踩坑记录',)),
    ),
}


def apply_project_template(db, project_id, key):
    if not isinstance(key, str) or key not in PROJECT_TEMPLATES:
        abort(400, '请选择项目模板')
    for rank, (kind, title, tasks) in enumerate(PROJECT_TEMPLATES[key]):
        stage_id = uuid.uuid4().hex
        db.execute('INSERT INTO project_stages(id,project,title,kind,rank) VALUES(?,?,?,?,?)',
                   (stage_id, project_id, title, kind, rank))
        for title in tasks:
            task_id = uuid.uuid4().hex
            insert_agenda(db, task_id, {'kind': 'task', 'title': title})
            link_project(db, project_id, 'task', task_id)
            set_project_stage(db, project_id, task_id, stage_id)


def rule_values(value):
    weekdays = value.get('weekdays')
    if type(weekdays) is not int or not 1 <= weekdays <= 127:
        abort(400, '请至少选择一个星期')
    at_time = value.get('at_time', '')
    if not isinstance(at_time, str) or (at_time and not re.fullmatch(r'(?:[01][0-9]|2[0-3]):[0-5][0-9]', at_time)):
        abort(400, '请输入有效的时间')
    return text_value(value.get('title'), 160, required=True), weekdays, at_time, flag_value(value.get('active', True))


def cancel_routine_occurrences(db, rule_id=None, project_id=None):
    if rule_id is not None:
        scope, key = 'r.id', rule_id
    else:
        scope, key = 'r.project', project_id
    db.execute(f"""UPDATE agenda SET removed=?,routine_cancelled=1,updated=?
        WHERE routine_id IN (SELECT r.id FROM routine_rules r WHERE {scope}=?)
        AND removed IS NULL AND completed=0 AND routine_day>=?""",
        (time.time(), time.time(), key, workspace_today()))
    db.execute(f"UPDATE routine_rules AS r SET generated_until='' WHERE {scope}=?", (key,))


def populate_routine_tasks(db, rule, today, end):
    start = max(today, rule['starts_on'])
    if rule['generated_until']:
        start = max(start, (date.fromisoformat(rule['generated_until']) + timedelta(days=1)).isoformat())
    begin = date.fromisoformat(start)
    now = time.time()
    for offset in range((date.fromisoformat(end) - begin).days + 1):
        day = begin + timedelta(days=offset)
        if not rule['weekdays'] & (1 << day.weekday()):
            continue
        # This key is independent of the planned day, which can be moved in the calendar.
        item_id = uuid.uuid5(uuid.NAMESPACE_URL, f"workstation:repeat:{rule['id']}:{day}").hex
        db.execute("""INSERT INTO agenda(id,kind,title,day,at_time,updated,routine_id,routine_day)
            VALUES(?,'task',?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
            title=excluded.title,at_time=excluded.at_time,removed=NULL,routine_cancelled=0,updated=excluded.updated
            WHERE agenda.routine_cancelled=1""",
            (item_id, rule['title'], day.isoformat(), rule['at_time'], now, rule['id'], day.isoformat()))
    db.execute('UPDATE routine_rules SET generated_until=? WHERE id=?', (end, rule['id']))


def ensure_routine_tasks(db):
    today = workspace_today()
    # Generate a rolling window for Calendar and Today's tasks, even across devices.
    end = (date.fromisoformat(today) + timedelta(days=14)).isoformat()
    pending = """SELECT r.* FROM routine_rules r JOIN workspace_entries p ON p.id=r.project
        WHERE r.active=1 AND r.archived=0 AND r.generated_until<? AND p.status='active' AND p.removed IS NULL AND p.project_type='routine'"""
    if not db.execute(pending + ' LIMIT 1', (end,)).fetchone():
        return
    db.execute('BEGIN IMMEDIATE')
    for rule in db.execute(pending, (end,)).fetchall():
        populate_routine_tasks(db, rule, today, end)
    db.commit()


def require_routine(db, project_id):
    project = require_project(db, project_id)
    if project['project_type'] != 'routine':
        abort(404, '长期计划不存在')
    return project


@planner.get('/workspace/projects/<project_id>/routine')
def routine_overview(project_id):
    today = date.fromisoformat(workspace_today())
    monday = today - timedelta(days=today.weekday())
    sunday = monday + timedelta(days=6)
    with database() as db:
        require_routine(db, project_id)
        ensure_routine_tasks(db)
        rules = [dict(row) for row in db.execute('SELECT * FROM routine_rules WHERE project=? ORDER BY created,id', (project_id,))]
        week = [dict(row) for row in db.execute("""SELECT a.id,a.title,a.day,a.routine_day,a.routine_id,a.completed,a.at_time
            FROM agenda a JOIN routine_rules r ON r.id=a.routine_id
            WHERE r.project=? AND a.removed IS NULL AND a.routine_day BETWEEN ? AND ? ORDER BY a.routine_day,a.at_time""",
            (project_id, monday.isoformat(), sunday.isoformat()))]
        upcoming = db.execute("""SELECT a.id,a.title,a.day FROM agenda a JOIN routine_rules r ON r.id=a.routine_id
            WHERE r.project=? AND a.removed IS NULL AND a.completed=0 AND a.day>=? ORDER BY a.day,a.at_time LIMIT 1""",
            (project_id, today.isoformat())).fetchone()
        return jsonify(rules=rules,week=week,next=dict(upcoming) if upcoming else None,
                       week_start=monday.isoformat(),week_end=sunday.isoformat())


@planner.post('/workspace/projects/<project_id>/routine')
def add_routine_rule(project_id):
    value = body()
    rule_id = uuid.uuid4().hex
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        require_routine(db, project_id)
        db.execute("""INSERT INTO routine_rules(id,project,title,weekdays,at_time,active,starts_on,created)
            VALUES(?,?,?,?,?,?,?,?)""",
            (rule_id, project_id, *rule_values(value), workspace_today(), time.time()))
    return jsonify(id=rule_id), 201


@planner.route('/workspace/projects/<project_id>/routine/<rule_id>', methods=['PATCH', 'DELETE'])
def change_routine_rule(project_id, rule_id):
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        require_routine(db, project_id)
        rule = db.execute('SELECT * FROM routine_rules WHERE id=? AND project=? AND archived=0', (rule_id, project_id)).fetchone()
        if not rule:
            abort(404, '重复事项不存在')
        cancel_routine_occurrences(db, rule_id=rule_id)
        if request.method == 'DELETE':
            db.execute('UPDATE routine_rules SET active=0,archived=1 WHERE id=?', (rule_id,))
        else:
            values = rule_values({**dict(rule), **body()})
            db.execute('UPDATE routine_rules SET title=?,weekdays=?,at_time=?,active=? WHERE id=?',
                       (*values, rule_id))
    return jsonify(ok=True)


@planner.get('/planner')
def read():
    start = day_value(request.args.get('start'))
    end = day_value(request.args.get('end'))
    today = day_value(request.args.get('today'))
    if not 0 <= (date.fromisoformat(end) - date.fromisoformat(start)).days <= 70:
        abort(400, '请选择有效的日期范围')
    with database() as db:
        ensure_routine_tasks(db)
        items = db.execute('''SELECT a.*, f.name AS file_name FROM agenda a
            LEFT JOIN files f ON a.file_id=f.id AND f.trashed IS NULL
            WHERE a.removed IS NULL AND (a.day BETWEEN ? AND ? OR (a.kind='task' AND a.completed=0 AND a.routine_day='' AND a.day<>'' AND a.day<?)
            OR a.day BETWEEN ? AND date(?, '+14 days') OR a.completed_day=?
            OR (a.important=1 AND a.completed=0 AND a.day>=?))
            ORDER BY a.day, a.at_time, a.updated''', (start, end, today, today, today, today, today))
        note = preference(db, 'note')
        weather = preference(db, 'weather')
        return jsonify(items=[dict(row) for row in items], note=note, weather=weather)


def agenda_values(db, value, old=None):
    changes = value
    old = dict(old) if old else {}
    value = {**old, **changes}
    title = text_value(value.get('title'), 160, required=True)
    kind = value.get('kind')
    if kind not in ('task', 'event'):
        abort(400, '请选择待办或日程')
    day = optional_day(value.get('day')) if kind == 'task' else day_value(value.get('day'))
    due_day = optional_day(value.get('due_day')) if kind == 'task' else ''
    at_time = value.get('at_time', '')
    if not isinstance(at_time, str) or (at_time and not (
        len(at_time) == 5 and at_time[2] == ':' and at_time[:2].isascii()
        and at_time[:2].isdigit() and at_time[3:].isascii() and at_time[3:].isdigit()
        and int(at_time[:2]) < 24 and int(at_time[3:]) < 60
    )):
        abort(400, '请输入有效的时间')
    detail = text_value(value.get('detail', ''), 2000)
    completed = value.get('completed', False)
    if type(completed) not in (bool, int) or completed not in (True, False):
        abort(400, '完成状态无效')
    board_state = value.get('board_state', 'done' if completed else 'todo')
    if board_state not in BOARD_STATES:
        abort(400, '任务阶段无效')
    if 'board_state' in changes and 'completed' not in changes:
        completed = (board_state == 'done')
    elif 'completed' in changes and 'board_state' not in changes:
        if completed:
            board_state = 'done'
        elif board_state == 'done':
            board_state = 'todo'
    elif completed:
        board_state = 'done'
    elif board_state == 'done':
        board_state = 'todo'
    if kind != 'task':
        completed, board_state = False, 'todo'
    important = value.get('important', False)
    if type(important) not in (bool, int) or important not in (True, False):
        abort(400, '提醒状态无效')
    file_id = value.get('file_id') or None
    if file_id is not None and file_id != old.get('file_id'):
        if not isinstance(file_id, str) or not db.execute(
            'SELECT 1 FROM files WHERE id=? AND trashed IS NULL', (file_id,)
        ).fetchone():
            abort(404, '关联文件不存在或已移入回收站')
    return kind, title, day, at_time, detail, int(completed and kind == 'task'), file_id, time.time(), int(important), due_day, board_state


def insert_agenda(db, item_id, value):
    values = agenda_values(db, value)
    return db.execute('''INSERT INTO agenda(id,kind,title,day,at_time,detail,completed,file_id,updated,important,due_day,board_state,completed_day)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING''',
        (item_id, *values, workspace_today() if values[5] else None))


@planner.post('/agenda')
def add():
    value = body()
    item_id = uuid.uuid4().hex
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        insert_agenda(db, item_id, value)
        project_id = value.get('project_id')
        if project_id and isinstance(project_id, str):
            kind = value.get('kind', 'task')
            if kind in ('task', 'event'):
                link_project(db, project_id, kind, item_id)
    return jsonify(id=item_id), 201


@planner.patch('/agenda/<item_id>')
def change(item_id):
    value = body()
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        row = db.execute('SELECT * FROM agenda WHERE id=? AND removed IS NULL', (item_id,)).fetchone()
        if row is None:
            abort(404, '条目不存在')
        values = agenda_values(db, value, row)
        if row['routine_id'] is not None and values[0] != 'task':
            abort(400, '重复待办需要保留待办类型')
        completed_day = (row['completed_day'] or workspace_today()) if values[5] else None
        db.execute('''UPDATE agenda SET kind=?,title=?,day=?,at_time=?,detail=?,completed=?,file_id=?,updated=?,important=?,due_day=?,board_state=?,
                      completed_day=? WHERE id=?''', (*values, completed_day, item_id))
        if 'project_id' in value and values[0] in ('task', 'event'):
            table = f"project_{values[0]}s"
            target_proj = value.get('project_id') or None
            existing_links = [r[0] for r in db.execute(f'SELECT project FROM {table} WHERE target=?', (item_id,))]
            for old_proj in existing_links:
                if old_proj != target_proj:
                    db.execute(f'DELETE FROM {table} WHERE project=? AND target=?', (old_proj, item_id))
                    if values[0] == 'task':
                        db.execute('UPDATE workspace_entries SET next_task=NULL,updated=? WHERE id=? AND next_task=?',
                                   (time.time(), old_proj, item_id))
            if target_proj and isinstance(target_proj, str) and target_proj not in existing_links:
                if not link_project(db, target_proj, values[0], item_id):
                    abort(404, '目标项目不存在')
    return jsonify(ok=True)


@planner.delete('/agenda/<item_id>')
def remove(item_id):
    with database() as db:
        result = db.execute('UPDATE agenda SET removed=? WHERE id=? AND removed IS NULL', (time.time(), item_id))
        if not result.rowcount:
            abort(404, '条目不存在')
    return jsonify(ok=True)


@planner.post('/agenda/<item_id>/restore')
def restore_agenda(item_id):
    with database() as db:
        if not db.execute('UPDATE agenda SET removed=NULL WHERE id=? AND removed IS NOT NULL', (item_id,)).rowcount:
            abort(404, '找不到已删除的条目')
    return jsonify(ok=True)


def entry_values(db, value, existing=None):
    changes = value
    value = {**(dict(existing) if existing else {}), **changes}
    kind = value.get('kind')
    status = value.get('status', 'active')
    project_type = value.get('project_type', 'project') if kind == 'project' else 'project'
    if project_type not in ('project', 'routine'):
        abort(400, '请选择项目或长期计划')
    pinned = value.get('pinned', False)
    if kind not in ('project', 'note') or (kind == 'project' and status not in PROJECT_STATUSES) or (kind == 'note' and status not in ('active', 'planned', 'done')):
        abort(400, '项目或笔记状态无效')
    if type(pinned) not in (int, bool) or pinned not in (0, 1):
        abort(400, '收藏状态无效')
    priority = value.get('priority', 'medium') if kind == 'project' else 'medium'
    if priority not in PROJECT_PRIORITIES:
        abort(400, '项目优先级无效')
    color = value.get('color', 'indigo') if kind == 'project' else 'indigo'
    if color not in PROJECT_COLORS:
        abort(400, '项目色标无效')
    start_day = optional_day(value.get('start_day')) if kind == 'project' and project_type == 'project' else ''
    summary = text_value(value.get('summary', ''), 240).strip() if kind == 'project' else ''
    content = text_value(value.get('content', ''), 20000)
    category, rich, folder, top = '', '', None, 0
    if kind == 'note':
        old_category = existing['category'] if existing and existing['kind'] == 'note' else 'life'
        category = changes.get('category', old_category)
        if category not in NOTE_CATEGORIES:
            abort(400, '请选择技术文章、生活记录或格物思考')
        folder = changes.get('note_folder', value.get('note_folder') if category == old_category else None)
        if folder is not None and (not isinstance(folder, str) or not db.execute(
            'SELECT 1 FROM note_folders WHERE id=? AND category=?', (folder, category)
        ).fetchone()):
            abort(400, '请选择该分类下仍存在的笔记文件夹')
        top = value.get('note_top', 0)
        if type(top) not in (int, bool) or top not in (0, 1):
            abort(400, '置顶状态无效')
        if 'content_rich' in changes or (existing and content == existing['content']):
            rich = value.get('content_rich', '')
        if 'content_rich' in changes and rich != '':
            try:
                content = planner_journal.rich_body_text(rich, note_images=True)
            except ValueError as error:
                abort(400, str(error))
    return (kind, text_value(value.get('title'), 160, required=True), content,
            status if kind == 'project' else 'active', int(pinned), category, rich, folder, int(top),
            optional_day(value.get('due_day')) if kind == 'project' and project_type == 'project' else '', project_type,
            priority, color, start_day, summary)


def insert_entry(db, item_id, value):
    return db.execute(f'''INSERT INTO workspace_entries (id,{ENTRY_FIELDS},updated)
                          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING''',
                      (item_id, *entry_values(db, value), time.time()))


def read_entry(db, item_id):
    return db.execute('SELECT * FROM workspace_entries WHERE id=?', (item_id,)).fetchone()


@planner.get('/workspace/entries')
def workspace_entries():
    with database() as db:
        db.execute('BEGIN')
        rows = db.execute('SELECT * FROM workspace_entries WHERE removed IS NULL ORDER BY pinned DESC, updated DESC')
        trash = db.execute("SELECT * FROM workspace_entries WHERE kind='note' AND removed IS NOT NULL ORDER BY removed DESC")
        folders = db.execute('SELECT * FROM note_folders ORDER BY name, id')
        return jsonify(project_links=project_links(db), project_stages=project_stages(db),
                       project_updates=project_updates(db), entries=[dict(row) for row in rows],
                       note_folders=[dict(row) for row in folders], trashed_notes=[dict(row) for row in trash])


@planner.post('/workspace/entries')
def create_entry():
    value = body()
    requested_id = import_id(value['id']) if value.get('kind') == 'note' and 'id' in value else None
    item_id = requested_id or uuid.uuid4().hex
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        existing = read_entry(db, item_id) if requested_id else None
        if existing is not None:
            if existing['kind'] != 'note' or existing['removed'] is not None:
                abort(409, '这篇笔记已被移走，请先保留草稿。')
            return jsonify(id=item_id, entry=dict(existing), created=False)
        insert_entry(db, item_id, value)
        if value.get('kind') == 'project' and value.get('project_type') != 'routine' and value.get('template'):
            apply_project_template(db, item_id, value['template'])
        return jsonify(id=item_id, entry=dict(read_entry(db, item_id)), created=True), 201


@planner.patch('/workspace/entries/<item_id>')
def change_entry(item_id):
    value = body()
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        row = read_entry(db, item_id)
        if row is None or row['removed'] is not None:
            abort(404, '条目不存在')
        if 'expected' in value and row['updated'] != value['expected']:
            abort(409, '另一台设备更新了这条内容，请保留草稿后重新打开。')
        updated = time.time()
        if row['project_type'] == 'routine' and (value.get('status', row['status']) != 'active' or
                value.get('project_type', row['project_type']) != 'routine'):
            cancel_routine_occurrences(db, project_id=item_id)
        db.execute('''UPDATE workspace_entries SET kind=?,title=?,content=?,status=?,pinned=?,
                      category=?,content_rich=?,note_folder=?,note_top=?,due_day=?,project_type=?,
                      priority=?,color=?,start_day=?,summary=?,updated=? WHERE id=?''',
                   (*entry_values(db, value, row), updated, item_id))
        return jsonify(updated=updated, entry=dict(read_entry(db, item_id)))


@planner.delete('/workspace/entries/<item_id>')
def remove_entry(item_id):
    value = request.get_json(silent=True) or {}
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        row = read_entry(db, item_id)
        if isinstance(value, dict) and 'expected' in value and row and row['updated'] != value['expected']:
            abort(409, '这条内容已有新版本，请刷新后再删除。')
        if not db.execute('UPDATE workspace_entries SET removed=? WHERE id=? AND removed IS NULL',
                          (time.time(), item_id)).rowcount:
            abort(404, '条目不存在')
        if row['project_type'] == 'routine':
            cancel_routine_occurrences(db, project_id=item_id)
    return jsonify(ok=True)


@planner.post('/workspace/entries/<item_id>/restore')
def restore_entry(item_id):
    with database() as db:
        if not db.execute('UPDATE workspace_entries SET removed=NULL WHERE id=? AND removed IS NOT NULL',
                          (item_id,)).rowcount:
            abort(404, '找不到已删除的条目')
    return jsonify(ok=True)


def note_folder_name(value):
    name = text_value(value, 60, required=True)
    if any(ord(char) < 32 for char in name):
        abort(400, '文件夹名称不能包含控制字符')
    return name


@planner.post('/workspace/note-folders')
def create_note_folder():
    value = body()
    category = value.get('category')
    if category not in NOTE_CATEGORIES:
        abort(400, '请选择笔记分类')
    name = note_folder_name(value.get('name'))
    folder_id = uuid.uuid4().hex
    with database() as db:
        if not db.execute('INSERT INTO note_folders VALUES(?,?,?) ON CONFLICT(category,name) DO NOTHING',
                          (folder_id, category, name)).rowcount:
            abort(409, '此分类下已有同名文件夹')
    return jsonify(id=folder_id, category=category, name=name), 201


@planner.patch('/workspace/note-folders/<folder_id>')
def rename_note_folder(folder_id):
    name = note_folder_name(body().get('name'))
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        row = db.execute('SELECT category FROM note_folders WHERE id=?', (folder_id,)).fetchone()
        if row is None:
            abort(404, '找不到笔记文件夹')
        if db.execute('SELECT 1 FROM note_folders WHERE category=? AND name=? AND id<>?',
                      (row['category'], name, folder_id)).fetchone():
            abort(409, '此分类下已有同名文件夹')
        db.execute('UPDATE note_folders SET name=? WHERE id=?', (name, folder_id))
    return jsonify(ok=True)


@planner.delete('/workspace/note-folders/<folder_id>')
def delete_note_folder(folder_id):
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        db.execute('UPDATE workspace_entries SET note_folder=NULL, updated=? WHERE note_folder=?',
                   (time.time(), folder_id))
        if not db.execute('DELETE FROM note_folders WHERE id=?', (folder_id,)).rowcount:
            abort(404, '找不到笔记文件夹')
    return jsonify(ok=True)


@planner.get('/workspace/search')
def search_workspace():
    query = text_value(request.args.get('q', ''), 100).strip()
    if not query:
        return jsonify(results=[])
    with database() as db:
        groups = (
            ("SELECT id,kind,title,day AS hint FROM agenda WHERE removed IS NULL AND "
             "(instr(lower(title),lower(?)) OR instr(lower(detail),lower(?))) ORDER BY updated DESC LIMIT 8", 2),
            ("SELECT id,kind,title,COALESCE(NULLIF(summary,''),substr(content,1,90)) AS hint FROM workspace_entries WHERE removed IS NULL AND "
             "(instr(lower(title),lower(?)) OR instr(lower(summary),lower(?)) OR instr(lower(content),lower(?))) ORDER BY pinned DESC,updated DESC LIMIT 8", 3),
            ("SELECT id,'file' AS kind,name AS title,'' AS hint FROM files WHERE trashed IS NULL AND "
             "instr(lower(name),lower(?)) ORDER BY modified DESC LIMIT 8", 1),
            ("""SELECT day AS id,'journal' AS kind,day AS title,substr(json_extract(content,'$.body'),1,90) AS hint
                FROM planner_journal WHERE instr(day,?) OR EXISTS (
                SELECT 1 FROM json_each(content) WHERE key!='body_rich' AND instr(lower(value),lower(?)))
                ORDER BY day DESC LIMIT 8""", 2),
            ("""SELECT 'quick-note' AS id,'quick-note' AS kind,'速记' AS title,substr(content,1,90) AS hint
                FROM planner_preferences WHERE key='note' AND instr(lower(content),lower(?))""", 1),
        )
        if db.execute("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='bookmarks'").fetchone():
            bm_cols = {row['name'] for row in db.execute('PRAGMA table_info(bookmarks)')}
            if 'note' in bm_cols:
                groups += (("SELECT id,'bookmark' AS kind,title,url AS hint FROM bookmarks WHERE removed IS NULL AND "
                            "(instr(lower(title),lower(?)) OR instr(lower(url),lower(?)) OR instr(lower(note),lower(?))) "
                            "ORDER BY updated DESC LIMIT 8", 3),)
            else:
                groups += (("SELECT id,'bookmark' AS kind,title,url AS hint FROM bookmarks WHERE removed IS NULL AND "
                            "(instr(lower(title),lower(?)) OR instr(lower(url),lower(?))) ORDER BY updated DESC LIMIT 8", 2),)
        results = [dict(row) for sql, count in groups for row in db.execute(sql, (query,) * count)]
    return jsonify(results=results)


@planner.get('/agenda/<item_id>')
def read_agenda(item_id):
    with database() as db:
        row = db.execute('SELECT * FROM agenda WHERE id=? AND removed IS NULL', (item_id,)).fetchone()
        if not row:
            abort(404, '条目不存在')
        return jsonify(dict(row))


@planner.get('/workspace/export')
def export_workspace():
    with database() as db:
        db.execute('BEGIN')
        data = {'format': 'personal-workstation', 'version': 2}
        data['agenda'] = [dict(row) for row in db.execute('SELECT * FROM agenda WHERE removed IS NULL')]
        data['entries'] = [dict(row) for row in db.execute('SELECT * FROM workspace_entries WHERE removed IS NULL')]
        data['note_folders'] = [dict(row) for row in db.execute('SELECT * FROM note_folders')]
        data['journal'] = [
            {**json.loads(row['content']), 'day': row['day']}
            for row in db.execute('SELECT day,content FROM planner_journal ORDER BY day')
        ]
        data['weather'] = [dict(row) for row in db.execute('SELECT * FROM planner_journal_weather ORDER BY day')]
        data['project_links'] = project_links(db)
        data['project_stages'] = project_stages(db)
        data['project_updates'] = project_updates(db)
        data['routine_rules'] = [dict(row) for row in db.execute('''
            SELECT r.* FROM routine_rules r JOIN workspace_entries p ON p.id=r.project WHERE p.removed IS NULL
        ''')]
        data['bookmark_folders'] = [dict(r) for r in db.execute('SELECT * FROM bookmark_folders')]
        data['bookmarks'] = [dict(r) for r in db.execute(
            'SELECT * FROM bookmarks WHERE removed IS NULL ORDER BY position IS NULL,position,updated DESC')]
        data['bookmark_projects'] = [dict(r) for r in db.execute("""
            SELECT bp.* FROM bookmark_projects bp JOIN bookmarks b ON bp.bookmark=b.id
            JOIN workspace_entries p ON bp.project=p.id WHERE b.removed IS NULL AND p.removed IS NULL""")]
        data['quick_note'] = preference(db, 'note')['content']
    response = jsonify(data)
    response.headers['Content-Disposition'] = f'attachment; filename="workstation-{workspace_today()}.json"'
    return response


def import_id(value):
    if not isinstance(value, str) or not re.fullmatch('[a-f0-9]{32}', value):
        abort(400, '导入文件包含无效的条目编号')
    return value


@planner.post('/workspace/import')
def import_workspace():
    if request.content_length is None or request.content_length > 16 * 1024**2:
        return jsonify(error='导入文件最多 16 MB'), 413
    data = body()
    if data.get('format') != 'personal-workstation' or data.get('version') not in (1, 2):
        abort(400, '请选择工作站导出的 JSON 文件')
    groups = {key: data.get(key, []) for key in ('agenda', 'entries', 'journal', 'weather', 'note_folders',
        'bookmark_folders', 'bookmarks', 'bookmark_projects', 'project_links', 'project_stages', 'project_updates', 'routine_rules')}
    for rows in groups.values():
        if not isinstance(rows, list) or len(rows) > 10000 or not all(isinstance(row, dict) for row in rows):
            abort(400, '导入文件中有无效或过多的记录')
    note = text_value(data.get('quick_note', ''), 20000)
    added = 0
    skipped = 0
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        new_occurrences = []
        for row in groups['agenda']:
            item_id = import_id(row.get('id'))
            file_id = row.get('file_id')
            if not isinstance(file_id, str) or not db.execute(
                'SELECT 1 FROM files WHERE id=? AND trashed IS NULL', (file_id,)
            ).fetchone():
                row = {**row, 'file_id': None}
            values = agenda_values(db, row)
            completion = day_value(row.get('completed_day') or row.get('day') or workspace_today()) if values[5] else None
            inserted = db.execute('''INSERT INTO agenda(id,kind,title,day,at_time,detail,completed,file_id,updated,important,due_day,board_state,completed_day)
                                  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING''',
                                (item_id, *values, completion)).rowcount
            added += inserted
            if inserted and row.get('routine_day'):
                rule = import_id(row['routine_id']) if row.get('routine_id') else None
                new_occurrences.append((rule, day_value(row['routine_day']), item_id))
        folder_ids = {}
        for row in groups['note_folders']:
            folder_id = import_id(row.get('id'))
            category, name = row.get('category'), note_folder_name(row.get('name'))
            if category not in NOTE_CATEGORIES:
                abort(400, '导入文件包含无效的笔记分类')
            existing = db.execute('SELECT * FROM note_folders WHERE category=? AND name=?',
                                  (category, name)).fetchone()
            if existing:
                folder_ids[folder_id] = existing['id']
                continue
            if db.execute('SELECT 1 FROM note_folders WHERE id=?', (folder_id,)).fetchone():
                folder_ids[folder_id] = uuid.uuid4().hex
            target = folder_ids.setdefault(folder_id, folder_id)
            db.execute('INSERT INTO note_folders VALUES(?,?,?)', (target, category, name))
            added += 1
        for row in groups['entries']:
            folder = row.get('note_folder')
            if folder is not None:
                row = {**row, 'note_folder': folder_ids.get(import_id(folder))}
            added += insert_entry(db, import_id(row.get('id')), row).rowcount
        for row in groups['journal']:
            current = planner_journal.get_day(db, day_value(row.get('day')))
            if not current['revision']:
                planner_journal.update_day(db, current, journal_changes(row))
                added += 1
        for row in groups['weather']:
            day = day_value(row.get('day'))
            if not planner_journal.get_weather(db, day):
                try:
                    planner_journal.save_weather(db, day, row)
                except ValueError as error:
                    abort(400, str(error))
                added += 1
        added += bookmarks.import_library(db, groups, import_id)
        for row in groups['routine_rules']:
            key, project = import_id(row.get('id')), import_id(row.get('project'))
            added += db.execute('''INSERT INTO routine_rules(id,project,title,weekdays,at_time,active,starts_on,generated_until,created,archived)
                SELECT ?,id,?,?,?,?,?,?,?,? FROM workspace_entries WHERE id=? AND project_type='routine'
                AND kind='project' AND removed IS NULL ON CONFLICT(id) DO NOTHING''',
                (key, *rule_values(row), day_value(row.get('starts_on')), optional_day(row.get('generated_until')),
                 time.time(), flag_value(row.get('archived',False)), project)).rowcount
        for rule, day, item_id in new_occurrences:
            if rule and not db.execute('SELECT 1 FROM routine_rules WHERE id=?',(rule,)).fetchone():
                rule = None
            db.execute('UPDATE agenda SET routine_id=?,routine_day=? WHERE id=?',(rule,day,item_id))
        for row in groups['project_stages']:
            project, stage_id = import_id(row.get('project')), import_id(row.get('id'))
            rank = row.get('rank', 0)
            if type(rank) is not int or not 0 <= rank < 2**31:
                abort(400, '分组顺序无效')
            added += db.execute("""INSERT INTO project_stages(id,project,title,kind,due_day,done,note_id,file_id,rank)
                SELECT ?, id, ?, ?, ?, ?, ?, ?, ? FROM workspace_entries
                WHERE id=? AND kind='project' AND removed IS NULL ON CONFLICT(id) DO NOTHING""",
                (stage_id, *stage_values(db,row,strict=False), rank, project)).rowcount
        for row in groups['project_links']:
            project, kind, task = import_id(row.get('project')), row.get('kind'), import_id(row.get('target'))
            created = link_project(db, project, kind, task)
            if created and kind == 'task' and row.get('stage'):
                set_project_stage(db, project, task, import_id(row['stage']))
            added += created
        for row in groups['project_updates']:
            uid, project = import_id(row.get('id')), import_id(row.get('project'))
            health = row.get('health', 'on_track')
            if health not in UPDATE_HEALTHS:
                abort(400, '导入文件包含无效的进展状态')
            created_at = row.get('created')
            if type(created_at) not in (int, float) or created_at <= 0:
                created_at = time.time()
            added += db.execute("""INSERT INTO project_updates(id,project,health,body,created)
                SELECT ?,id,?,?,? FROM workspace_entries WHERE id=? AND kind='project' AND removed IS NULL
                ON CONFLICT(id) DO NOTHING""",
                (uid, health, text_value(row.get('body'), 4000, required=True), created_at, project)).rowcount
        for row in groups['entries']:
            if row.get('kind') == 'project' and row.get('next_task'):
                project, task = import_id(row.get('id')), import_id(row['next_task'])
                db.execute("""UPDATE workspace_entries SET next_task=? WHERE id=? AND next_task IS NULL
                    AND EXISTS(SELECT 1 FROM project_tasks WHERE project=? AND target=?)""",
                    (task, project, project, task))
        skipped = sum(map(len, groups.values())) - added
        if note:
            imported_note = db.execute(
                "INSERT INTO planner_preferences VALUES ('note',?,1) ON CONFLICT(key) DO NOTHING", (note,)
            ).rowcount
            added += imported_note
            skipped += 1 - imported_note
    return jsonify(added=added, skipped=skipped)


@planner.put('/planner/note')
def save_note():
    value = body()
    content = text_value(value.get('content'), 20000)
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        current = preference(db, 'note')
        if value.get('revision') != current['revision']:
            return jsonify(error='另一台设备更新了速记。复制当前草稿后，可载入最新内容。', note=current), 409
        revision = current['revision'] + 1
        db.execute("INSERT OR REPLACE INTO planner_preferences VALUES ('note',?,?)", (content, revision))
    return jsonify(content=content, revision=revision)


@planner.put('/planner/weather')
def save_weather():
    value = body()
    name = text_value(value.get('name'), 100, required=True)
    lat, lon = value.get('lat'), value.get('lon')
    if not all(type(n) in (int, float) for n in (lat, lon)) or not (-90 <= lat <= 90 and -180 <= lon <= 180):
        abort(400, '城市坐标无效')
    data = {'name': name, 'lat': round(lat, 4), 'lon': round(lon, 4)}
    with database() as db:
        db.execute("INSERT OR REPLACE INTO planner_preferences VALUES ('weather',?,1)", (json.dumps(data),))
    return jsonify(city=data)


@planner.post('/workspace/note-trash/purge')
def purge_notes():
    rows = body().get('notes')
    if not isinstance(rows,list) or not rows or not all(isinstance(r,dict) for r in rows):
        abort(400, '请选择回收站中的笔记')
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        for row in rows:
            if not db.execute("""DELETE FROM workspace_entries
                    WHERE id=? AND kind='note' AND removed IS NOT NULL AND removed=?""",
                    (import_id(row.get('id')),row.get('removed'))).rowcount:
                abort(409, '回收站内容已变更，请刷新后重试')
    return jsonify(count=len(rows))
