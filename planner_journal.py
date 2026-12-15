"""Storage for the workspace's date-based journal."""

import json
import math
import re
import time
from urllib.parse import urlsplit


TEXT_LIMITS = {
    'weather': 120,
    'mood': 80,
    'events': 8000,
    'reflection': 8000,
    'goals': 8000,
    'exercise': 4000,
    'notes': 8000,
    'body': 20000,
}
GOAL_STATUSES = ('unstarted', 'in_progress', 'done')
DEFAULT_CONTENT = dict.fromkeys(TEXT_LIMITS, '') | {'goal_status': GOAL_STATUSES[0], 'body_rich': ''}

RICH_LIMIT = 240_000
MAX_DELTA_OPS = 6000
DECORATIONS = {'bold', 'italic', 'underline', 'strike', 'blockquote'}
CHOICES = {
    'font': {'serif', 'monospace'},
    'size': {f'{number}px' for number in (12, 14, 16, 18, 20, 22, 24, 28, 32)},
    'list': {'bullet', 'ordered', 'checked', 'unchecked'},
    'align': {'center', 'right', 'justify'},
    'lineheight': {'1-4', '1-7', '2', '2-4'},
}
CLOUD_IMAGE = re.compile(r'/api/files/[a-f0-9]{32}/view')
CLOUD_DOWNLOAD = re.compile(r'/api/files/[a-f0-9]{32}/download')
HEX_COLOR = re.compile(r'#[a-fA-F0-9]{6}')
WEATHER_CODES = {0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67,
                 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99}


def safe_link(value):
    if not isinstance(value, str) or len(value) > 2048 or re.search(r'[\x00-\x20\x7f\\]', value):
        return False
    if CLOUD_DOWNLOAD.fullmatch(value):
        return True
    try:
        url = urlsplit(value)
        return (url.scheme in {'http', 'https'} and bool(url.hostname) and not url.username and not url.password) or (
            url.scheme == 'mailto' and bool(url.path) and not url.netloc
        )
    except ValueError:
        return False


def valid_attribute(key, value):
    if key in DECORATIONS:
        return value is True
    if key in CHOICES:
        return isinstance(value, str) and value in CHOICES[key]
    if key in {'header', 'indent'}:
        return type(value) is int and 1 <= value <= (3 if key == 'header' else 8)
    if key in {'color', 'background'}:
        return isinstance(value, str) and bool(HEX_COLOR.fullmatch(value))
    if key == 'link':
        return safe_link(value)
    if key == 'code-block':
        return value is True or value == 'plain'
    if key == 'table':
        return isinstance(value, str) and bool(re.fullmatch(r'row-[a-z0-9]{1,32}', value))
    return False


def valid_note_image(image):
    if not isinstance(image, dict) or set(image) != {'src', 'align', 'width'}:
        return False
    source = image['src']
    return (isinstance(source, str) and CLOUD_IMAGE.fullmatch(source)
            and image['align'] in ('left', 'center', 'right')
            and type(image['width']) is int and image['width'] in (25, 50, 75, 100))


def rich_body_text(value, *, note_images=False):
    """Validate a Quill document without accepting HTML, URLs for remote images, or arbitrary formats."""
    if not isinstance(value, str) or len(value) > RICH_LIMIT:
        raise ValueError('正文格式过多，请减少部分内容后再保存。')
    try:
        operations = json.loads(value)
    except (ValueError, RecursionError) as error:
        raise ValueError('无法保存这份正文格式，请刷新后重试。') from error
    if not isinstance(operations, list) or not 1 <= len(operations) <= MAX_DELTA_OPS:
        raise ValueError('正文格式过多，请减少部分内容后再保存。')
    text = []
    for op in operations:
        if not isinstance(op, dict) or set(op) - {'insert', 'attributes'} or 'insert' not in op:
            raise ValueError('正文含有无法保存的内容。')
        attributes = op.get('attributes', {})
        if not isinstance(attributes, dict) or not all(valid_attribute(key, fmt) for key, fmt in attributes.items()):
            raise ValueError('正文含有无法保存的格式。')
        inserted = op['insert']
        if isinstance(inserted, str) and inserted and '\x00' not in inserted:
            text.append(inserted)
        elif isinstance(inserted, dict) and set(inserted) == {'divider'} and inserted['divider'] is True and not attributes:
            text.append('［分隔线］\n')
        elif isinstance(inserted, dict) and set(inserted) == {'image'} and not attributes:
            image = inserted['image']
            if not isinstance(image, str) or not CLOUD_IMAGE.fullmatch(image):
                raise ValueError('只能插入云文件里的图片。')
            text.append('［图片］')
        elif note_images and isinstance(inserted, dict) and set(inserted) == {'noteImage'} and not attributes:
            if not valid_note_image(inserted['noteImage']):
                raise ValueError('请使用云文件图片并选择有效的对齐方式和宽度。')
            text.append('［图片］\n')
        else:
            raise ValueError('正文含有无法保存的内容。')
    plain = ''.join(text).removesuffix('\n')
    if len(plain) > TEXT_LIMITS['body']:
        raise ValueError('正文最多 20000 个字符。')
    return plain


def initialize(db):
    db.execute('''CREATE TABLE IF NOT EXISTS planner_journal (
        day TEXT PRIMARY KEY NOT NULL,
        content TEXT NOT NULL,
        revision INTEGER NOT NULL CHECK(revision > 0),
        updated REAL NOT NULL
    )''')
    db.execute('''CREATE TABLE IF NOT EXISTS planner_journal_weather (
        day TEXT PRIMARY KEY NOT NULL,
        source TEXT NOT NULL CHECK(source IN ('location','city')),
        place TEXT NOT NULL,
        code INTEGER NOT NULL,
        degrees REAL NOT NULL
    )''')


def get_weather(db, day):
    row = db.execute('SELECT source,place,code,degrees FROM planner_journal_weather WHERE day=?', (day,)).fetchone()
    return dict(row) if row else None


def save_weather(db, day, data):
    source, code, degrees = data.get('source'), data.get('code'), data.get('degrees')
    place = data.get('place')
    if source not in ('location', 'city'):
        raise ValueError('无法识别天气来源。')
    if type(code) is not int or code not in WEATHER_CODES or type(degrees) not in (int, float) or not (
        -100 <= degrees <= 85 and math.isfinite(degrees)
    ):
        raise ValueError('天气数据不完整。')
    if source == 'location':
        place = '当前位置'
    elif not isinstance(place, str) or not 1 <= len(place.strip()) <= 100 or any(ord(c) < 32 for c in place):
        raise ValueError('请设置有效的天气城市。')
    db.execute('''INSERT INTO planner_journal_weather (day,source,place,code,degrees) VALUES (?,?,?,?,?)
                  ON CONFLICT(day) DO UPDATE SET source=excluded.source, place=excluded.place,
                      code=excluded.code, degrees=excluded.degrees
                  WHERE excluded.source='location' AND planner_journal_weather.source='city' ''',
               (day, source, place.strip(), code, round(degrees, 1)))
    return get_weather(db, day)


def get_day(db, day):
    row = db.execute('SELECT content,revision,updated FROM planner_journal WHERE day=?', (day,)).fetchone()
    if row is None:
        return {**DEFAULT_CONTENT, 'day': day, 'revision': 0, 'updated': None}
    return {
        **DEFAULT_CONTENT,
        **json.loads(row['content']),
        'day': day,
        'revision': row['revision'],
        'updated': row['updated'],
    }


def saved_days(db, start, end):
    rows = db.execute(
        'SELECT day FROM planner_journal WHERE day BETWEEN ? AND ? ORDER BY day', (start, end)
    )
    return [row['day'] for row in rows]


def update_day(db, current, changes):
    """Save a validated revision while the caller holds a write transaction."""
    previous = {key: current[key] for key in DEFAULT_CONTENT}
    content = previous | changes
    if content == previous:
        return current

    revision = current['revision'] + 1
    updated = time.time()
    db.execute('''INSERT INTO planner_journal (day,content,revision,updated) VALUES (?,?,?,?)
                  ON CONFLICT(day) DO UPDATE SET content=excluded.content,
                      revision=excluded.revision, updated=excluded.updated''',
               (current['day'], json.dumps(content, ensure_ascii=False), revision, updated))
    return {**content, 'day': current['day'], 'revision': revision, 'updated': updated}
