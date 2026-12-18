"""Authenticated writing assistance and confirmed task creation."""
from calendar import monthrange
from datetime import date, datetime, time
import http.client
import json
import os
from pathlib import Path
import re
import socket
from threading import BoundedSemaphore
import uuid

from flask import Blueprint, abort, jsonify, g, request
from werkzeug.exceptions import BadRequest

import planner


editor_ai = Blueprint("editor_ai", __name__, url_prefix="/api/editor-ai")
SOCKET = os.environ.get("WORKSTATION_EDITOR_AI_SOCKET", "")
CONTEXT_LIMIT = 360_000
DRAFT_LIMIT = 62_000
MAX_TASKS = 15
SLOTS = BoundedSemaphore(2)
JOURNAL_LABELS = {
    "body": "正文", "events": "事件", "reflection": "反思", "goals": "目标",
    "exercise": "运动", "notes": "随记", "mood": "心情", "weather": "天气"
}
ACTIONS = {
    "polish": "润色选中的文字或当前文档，保留作者口吻、事实和技术细节，输出可直接复制的正文。",
    "organize": "梳理结构，提炼有用的要点。区分事实、想法和行动。需要时输出可执行待办。",
    "ask": "回答用户的问题，必要时指出无法从写作资料中得出的信息。仅在用户需要时提供待办。",
    "tasks": "提取具体、可执行且尚未完成的行动，合并重复项，输出简明的待办建议。"
}


def enabled():
    return bool(SOCKET and not g.get("workspace_account") and Path(SOCKET).is_socket())


def require_enabled():
    if not enabled():
        abort(403, "当前账号未启用 AI 助手")


def month_dates(value):
    start = date.fromisoformat(planner.day_value(value + "-01"))
    return start, start.replace(day=monthrange(start.year, start.month)[1])


def journal_text(record):
    return "\n\n".join(label + "\n" + record[key].strip()
                       for key, label in JOURNAL_LABELS.items() if isinstance(record.get(key), str) and record[key].strip())


def month_context(db, month, source):
    start, end = month_dates(month)
    start_ts, end_ts = (datetime.combine(start, time.min, planner.WORKSPACE_TZ).timestamp(),
                        datetime.combine(end, time.max, planner.WORKSPACE_TZ).timestamp())
    journal_count = note_count = 0
    segments = []
    for row in db.execute("""SELECT day,content FROM planner_journal
                            WHERE day BETWEEN ? AND ? ORDER BY day""", (start.isoformat(), end.isoformat())):
        if source["kind"] == "journal" and row["day"] == source["key"] and source["text"].strip():
            continue
        record = json.loads(row["content"])
        content = journal_text(record)
        if content:
            segments.append(f"每日记录 {row['day']}\n{content}")
            journal_count += 1
    for row in db.execute("""SELECT id,title,content,updated FROM workspace_entries
                            WHERE kind='note' AND removed IS NULL AND updated BETWEEN ? AND ?
                            ORDER BY updated,id""", (start_ts, end_ts)):
        if source["kind"] == "note" and row["id"] == source["key"] and source["text"].strip():
            continue
        updated = datetime.fromtimestamp(row["updated"], planner.WORKSPACE_TZ).date()
        segments.append(f"笔记 {row['title']}（{updated}）\n{row['content']}")
        note_count += 1
    return "\n\n".join(segments), {"journals": journal_count, "notes": note_count}


class BrokerConnection(http.client.HTTPConnection):
    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout)
        self.sock.connect(SOCKET)


def consult_broker(payload):
    with_socket = BrokerConnection("localhost", timeout=88)
    try:
        with_socket.request("POST", "/consult", json.dumps(payload, ensure_ascii=False).encode(),
                            {"Content-Type": "application/json"})
        reply = with_socket.getresponse()
        result = json.loads(reply.read(180_000))
    except (OSError, http.client.HTTPException, ValueError):
        abort(503, "暂时无法连接 AI 服务，请稍后重试")
    finally:
        with_socket.close()
    if reply.status != 200:
        abort(reply.status if reply.status in (429, 503, 504) else 502, result.get("error", "AI 暂时无法回答"))
    return result


def task_suggestions(value):
    if not isinstance(value, list):
        return []
    rows = []
    used = set()
    for task in value[:MAX_TASKS]:
        if not isinstance(task, dict) or not isinstance(task.get("title"), str):
            continue
        title = task["title"].replace("\x00", "").strip()[:160]
        if not title or title in used:
            continue
        used.add(title)
        try:
            day = planner.optional_day(task.get("day"))
            due = planner.optional_day(task.get("due_day"))
        except BadRequest:
            day = due = ""
        clock = task.get("at_time")
        clock = clock if isinstance(clock, str) and re.fullmatch(r"([01][0-9]|2[0-3]):[0-5][0-9]", clock) else ""
        rows.append({"id": uuid.uuid4().hex, "title": title, "day": day, "due_day": due, "at_time": clock})
    return rows


@editor_ai.post("/consult")
def consult():
    require_enabled()
    if request.content_length is None or request.content_length > 480_000:
        abort(400, '提交的草稿太长')
    value = planner.body()
    action = value.get("action")
    if not isinstance(action, str) or action not in ACTIONS:
        abort(400, "请选择 AI 操作")
    scope, kind = value.get("scope"), value.get("kind")
    if scope not in ("selection", "document", "month") or kind not in ("journal", "note"):
        abort(400, "请选择阅读范围")
    source = {
        "kind": kind, "key": planner.text_value(value.get("key", ""), 40),
        "label": planner.text_value(value.get("label", ""), 200),
        "text": planner.text_value(value.get("text", ""), DRAFT_LIMIT),
    }
    question = planner.text_value(value.get("question", ""), 2500).strip()
    previous = planner.text_value(value.get("previous", ""), 6000).strip()
    if action == "ask" and not question:
        abort(400, "请输入你的问题")
    if scope != "month" and not source["text"].strip():
        abort(400, "所选范围没有可读文字")
    counts = {"journals": 0, "notes": 0}
    context = ""
    if scope == "month":
        month = planner.text_value(value.get("month", ""), 7)
        with planner.database() as db:
            context, counts = month_context(db, month, source)
    if len(context) + len(source["text"]) > CONTEXT_LIMIT:
        abort(400, "这个月的正文太长，超出单次分析上限。可改用当前文档或选中文字。")
    if not context and not source["text"].strip():
        abort(400, "这个月还没有可读的记录或笔记")
    if not SLOTS.acquire(blocking=False):
        abort(429, "AI 正在处理其他请求，请稍后再试")
    try:
        result = consult_broker({
            "instruction": ACTIONS[action],
            "today": planner.workspace_today(),
            "scope": scope,
            "question": question,
            "previous": previous,
            "source": source,
            "month_context": context,
        })
    finally:
        SLOTS.release()
    answer = result.get("answer")
    if not isinstance(answer, str):
        abort(502, "AI 回复格式异常，请重试")
    tasks = task_suggestions(result.get("tasks"))
    if scope == "month" and source["text"].strip():
        inside = kind == "journal" and source["key"].startswith(value["month"] + "-")
        if kind == "note":
            with planner.database() as db:
                row = db.execute("SELECT updated FROM workspace_entries WHERE id=? AND kind='note' AND removed IS NULL",
                                 (source["key"],)).fetchone()
                inside = bool(row and datetime.fromtimestamp(row["updated"], planner.WORKSPACE_TZ).strftime("%Y-%m") == value["month"])
        if inside:
            counts["journals" if kind == "journal" else "notes"] += 1
    return jsonify(answer=answer, tasks=tasks, counts=counts)


@editor_ai.post("/tasks")
def create_tasks():
    require_enabled()
    if request.content_length is None or request.content_length > 24_000:
        abort(400, '建议待办超出长度上限')
    tasks = planner.body().get("tasks")
    if not isinstance(tasks, list) or not 1 <= len(tasks) <= MAX_TASKS:
        abort(400, "请勾选要加入待办的条目")
    created = 0
    with planner.database() as db:
        db.execute("BEGIN IMMEDIATE")
        for task in tasks:
            if not isinstance(task, dict):
                abort(400, "待办格式无效")
            item_id = planner.import_id(task.get("id"))
            fields = {
                "kind": "task", "title": task.get("title"),
                "day": task.get("day") or planner.workspace_today(),
                "due_day": task.get("due_day") or "", "at_time": task.get("at_time") or "",
            }
            created += planner.insert_agenda(db, item_id, fields).rowcount
    return jsonify(created=created)
