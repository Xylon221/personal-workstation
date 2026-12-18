"use strict";

const projectPickerDialog = $("#project-picker-dialog");
const projectLobby = $("#project-lobby");
const projectWorkspaceEl = $("#project-workspace");
const projectFileUpload = $("#project-file-upload");

const PROJECT_STATUS_ORDER = ["planned", "active", "paused", "done"];
const PROJECT_STATUS_LABELS = { planned: "计划中", active: "进行中", paused: "已暂停", done: "已完成" };
const PROJECT_PRIO_LABELS = { high: "高优先", medium: "中优先", low: "低优先" };
const PROJECT_PRIO_WEIGHT = { high: 3, medium: 2, low: 1 };
const PROJECT_COLOR_LIST = [
  ["indigo", "靛蓝"], ["blue", "海蓝"], ["emerald", "翠绿"],
  ["amber", "琥珀"], ["rose", "绯红"], ["slate", "岩灰"]
];
const BOARD_STATE_ORDER = ["todo", "doing", "done"];
const BOARD_STATE_LABELS = { todo: "待办", doing: "进行中", done: "已完成" };
const UPDATE_HEALTH_LABELS = { on_track: "正常推进", at_risk: "遇到卡点", milestone: "里程碑达成" };
const resourceNames = { task: "待办", event: "日程", note: "笔记", file: "云文件" };

let projectStages = [];
let projectRefs = [];
let projectUpdates = [];
let activeProjectId = null;
let activeProjectTab = "tasks";
let projectTaskView = workspacePreferences.get("projectTaskView", "list") === "board" ? "board" : "list";
let projectTaskFilter = "all";
let projectLobbyView = workspacePreferences.get("projectLobbyView", "kanban");
if (!["kanban", "cards", "table"].includes(projectLobbyView)) projectLobbyView = "kanban";
let projectLobbyFilter = workspacePreferences.get("projectLobbyFilter", "all");
if (!["all", ...PROJECT_STATUS_ORDER].includes(projectLobbyFilter)) projectLobbyFilter = "all";
let projectLobbyHighOnly = false;
let projectLobbySort = workspacePreferences.get("projectLobbySort", "updated");
let projectSearchTerm = "";
let hubTasks = [];
let hubEvents = [];
let hubKind = null;
let hubRoutine = null;
let hubFetchSeq = 0;
let draggedProjectId = null;
let draggedProjectTaskId = null;
let updateDraftHealth = "on_track";

function projectIdFromHash() {
  const m = /^#projects\/([a-f0-9]{32})$/.exec(location.hash);
  return m ? m[1] : null;
}

function projectColorOf(project) {
  return project?.color && PROJECT_COLOR_LIST.some(([c]) => c === project.color) ? project.color : "indigo";
}

function projectPrioOf(project) {
  return project?.priority && Object.hasOwn(PROJECT_PRIO_LABELS, project.priority) ? project.priority : "medium";
}

function shortProjectDay(day) {
  return day ? day.slice(5).replace("-", "/") : "";
}

function daysBetween(fromDay, toDay) {
  if (!fromDay || !toDay) return null;
  return Math.round((dayAsDate(toDay) - dayAsDate(fromDay)) / 86400000);
}

function formatDueBadge(dueDay, isDone = false) {
  if (!dueDay) return null;
  const diff = daysBetween(todayKey(), dueDay);
  if (isDone) return { text: shortProjectDay(dueDay), cls: "" };
  if (diff < 0) return { text: "逾期 " + Math.abs(diff) + " 天", cls: "is-late" };
  if (diff === 0) return { text: "今天截止", cls: "is-soon" };
  if (diff <= 3) return { text: "剩 " + diff + " 天", cls: "is-soon" };
  return { text: shortProjectDay(dueDay) + " · 剩" + diff + "天", cls: "" };
}

function projectDeadline(project) {
  const dates = projectStages.filter(s => s.project === project.id && !s.done && s.due_day);
  dates.push(...projectRefs.filter(t => t.project === project.id && t.kind === "task" && !t.completed && t.due_day));
  if (project.due_day) dates.push({ title: "项目截止", due_day: project.due_day });
  return dates.sort((a, b) => a.due_day.localeCompare(b.due_day))[0];
}

function nextProjectTask(project) {
  if (project.status === "done") return null;
  const pending = projectRefs.filter(r => r.project === project.id && r.kind === "task" && !r.completed);
  return pending.find(t => t.target === project.next_task) || pending.sort((a, b) =>
    Number(b.board_state === "doing") - Number(a.board_state === "doing") ||
    (a.day || a.due_day || "9999").localeCompare(b.day || b.due_day || "9999") ||
    Number(b.important) - Number(a.important)
  )[0] || null;
}

function projectStats(project) {
  const refs = projectRefs.filter(r => r.project === project.id);
  const taskRefs = refs.filter(r => r.kind === "task");
  const total = taskRefs.length;
  const done = taskRefs.filter(t => t.completed).length;
  const doing = taskRefs.filter(t => !t.completed && t.board_state === "doing").length;
  const todo = total - done - doing;
  const today = todayKey();
  const overdue = taskRefs.filter(t => !t.completed && ((t.due_day && t.due_day < today) || (t.day && t.day < today))).length;
  const progress = total > 0 ? Math.round((100 * done) / total) : (project.status === "done" ? 100 : 0);
  const stages = projectStages.filter(s => s.project === project.id);
  const milestones = stages.filter(s => s.kind === "milestone");
  const doneMilestones = milestones.filter(s => s.done).length;
  const notes = refs.filter(r => r.kind === "note").length;
  const filesCount = refs.filter(r => r.kind === "file").length;
  const eventsCount = refs.filter(r => r.kind === "event").length;
  const bookmarksCount = (typeof bookmarkLibrary !== "undefined" ? bookmarkLibrary.references.filter(r => r.project === project.id).length : 0);
  const updates = projectUpdates.filter(u => u.project === project.id);
  return {
    total, done, doing, todo, overdue, progress,
    stages, milestones: milestones.length, doneMilestones,
    notes, files: filesCount, events: eventsCount, bookmarks: bookmarksCount,
    updatesCount: updates.length, latestUpdate: updates[0] || null,
    next: nextProjectTask(project),
    deadline: projectDeadline(project)
  };
}

function projectPath(project) {
  return "/workspace/projects/" + (project?.id || activeProjectId);
}

function projectBadges(kind, id) {
  const badge = el("span", "project-badges");
  badge.dataset.resource = kind;
  badge.dataset.id = id;
  updateProjectBadges(badge);
  return badge;
}

function updateProjectBadges(badge) {
  const ids = projectRefs.filter(r => r.kind === badge.dataset.resource && r.target === badge.dataset.id).map(r => r.project);
  const titles = workEntries.filter(e => ids.includes(e.id)).map(e => e.title);
  badge.hidden = !titles.length;
  badge.title = badge.textContent = titles.length ? "项目 · " + titles.join("、") : "";
}

function projectTagForAgenda(item) {
  const ref = projectRefs.find(r => r.kind === item.kind && r.target === item.id);
  if (!ref) return null;
  const proj = workEntries.find(e => e.id === ref.project && e.kind === "project");
  if (!proj) return null;
  const tag = el("button", "agenda-proj-tag");
  tag.type = "button";
  tag.dataset.projColor = projectColorOf(proj);
  tag.title = "打开项目：" + proj.title;
  tag.append(el("i"), document.createTextNode(proj.title));
  tag.addEventListener("click", event => {
    event.stopPropagation();
    openProjectHub(proj);
  });
  return tag;
}

function deskProjectRow(entry) {
  const stats = projectStats(entry);
  const color = projectColorOf(entry);
  const wrap = el("div", "desk-proj-row");
  wrap.dataset.projColor = color;
  const main = el("button", "desk-proj-main");
  main.type = "button";
  const top = el("div", "desk-proj-top");
  top.append(el("span", "proj-dot"), el("strong", null, entry.title));
  const due = formatDueBadge(entry.due_day || stats.deadline?.due_day, entry.status === "done");
  if (due) {
    const dueEl = el("span", "proj-due " + due.cls, due.text);
    top.append(dueEl);
  }
  const bottom = el("div", "desk-proj-bottom");
  if (stats.total > 0) {
    const bar = el("span", "proj-bar");
    const fill = el("i");
    fill.style.width = stats.progress + "%";
    bar.append(fill);
    bottom.append(bar, el("span", "proj-bar-text", stats.done + "/" + stats.total));
  }
  const subText = stats.next?.title || entry.summary || (stats.latestUpdate ? stats.latestUpdate.body.slice(0, 48) : PROJECT_STATUS_LABELS[entry.status] || "");
  if (subText) bottom.append(el("span", "desk-proj-next", subText));
  main.append(top, bottom);
  main.addEventListener("click", () => openProjectHub(entry));

  const star = iconButton("star", entry.pinned ? "取消收藏" : "收藏", async () => {
    star.disabled = true;
    try {
      await api("/workspace/entries/" + entry.id, { method: "PATCH", body: { pinned: !entry.pinned } });
      await reloadWorkEntries();
    } catch (error) { toast(error.message); }
    finally { star.disabled = false; }
  }, "icon-button proj-card-star");
  star.setAttribute("aria-pressed", String(Boolean(entry.pinned)));
  wrap.append(main, star);
  return wrap;
}

/* ===== Lobby Controls & Rendering ===== */
function syncLobbyControls() {
  for (const btn of $$("[data-project-mode]")) {
    btn.setAttribute("aria-pressed", String(btn.dataset.projectMode === projectMode));
  }
  for (const btn of $$("[data-project-view]")) {
    btn.setAttribute("aria-pressed", String(btn.dataset.projectView === projectLobbyView));
  }
  const addBtn = $("#add-project");
  const addLabel = projectMode === "routine" ? "新建长期计划" : "新建项目";
  addBtn.title = addLabel;
  addBtn.setAttribute("aria-label", addLabel);
  const span = $("span:last-child", addBtn);
  if (span) span.textContent = addLabel;

  const statusFilters = $("#project-status-filters");
  if (statusFilters) statusFilters.hidden = projectLobbyView === "kanban";
  const prioBtn = $("#project-prio-high");
  if (prioBtn) prioBtn.setAttribute("aria-pressed", String(projectLobbyHighOnly));
  const sortSel = $("#project-sort");
  if (sortSel) sortSel.value = projectLobbySort;
}

function filteredProjects(ignoreStatus = false) {
  const q = projectSearchTerm.trim().toLocaleLowerCase("zh-CN");
  let list = workEntries.filter(e => e.kind === "project" && (e.project_type || "project") === projectMode);
  if (!ignoreStatus && projectLobbyFilter !== "all") {
    list = list.filter(e => e.status === projectLobbyFilter);
  }
  if (projectLobbyHighOnly) {
    list = list.filter(e => projectPrioOf(e) === "high");
  }
  if (q) {
    list = list.filter(e => (e.title + "\n" + (e.summary || "") + "\n" + (e.content || "")).toLocaleLowerCase("zh-CN").includes(q));
  }
  list.sort((a, b) => {
    if (Boolean(b.pinned) !== Boolean(a.pinned)) return Number(b.pinned) - Number(a.pinned);
    if (projectLobbySort === "due") {
      return (a.due_day || "9999-99-99").localeCompare(b.due_day || "9999-99-99") || b.updated - a.updated;
    }
    if (projectLobbySort === "priority") {
      return PROJECT_PRIO_WEIGHT[projectPrioOf(b)] - PROJECT_PRIO_WEIGHT[projectPrioOf(a)] || b.updated - a.updated;
    }
    if (projectLobbySort === "progress") {
      return projectStats(b).progress - projectStats(a).progress || b.updated - a.updated;
    }
    return b.updated - a.updated;
  });
  return list;
}

function updateFilterCounts() {
  const base = workEntries.filter(e => e.kind === "project" && (e.project_type || "project") === projectMode);
  const counts = { all: base.length, active: 0, planned: 0, paused: 0, done: 0 };
  for (const p of base) counts[p.status] = (counts[p.status] || 0) + 1;
  for (const btn of $$("[data-project-filter]")) {
    const key = btn.dataset.projectFilter;
    btn.setAttribute("aria-pressed", String(key === projectLobbyFilter));
    const label = key === "all" ? "全部" : PROJECT_STATUS_LABELS[key];
    btn.replaceChildren(document.createTextNode(label), el("span", "proj-filter-count", String(counts[key] || 0)));
  }
}

async function quickPatchProject(project, changes, silent = false) {
  try {
    await api("/workspace/entries/" + project.id, { method: "PATCH", body: changes });
    await reloadWorkEntries();
    if (!silent) toast("已更新项目");
  } catch (error) {
    toast(error.message);
  }
}

function buildProjectCard(entry, { draggable = false, showStatus = false } = {}) {
  const stats = projectStats(entry);
  const color = projectColorOf(entry);
  const prio = projectPrioOf(entry);
  const card = el("article", "proj-card");
  card.dataset.projColor = color;
  card.dataset.projectId = entry.id;
  if (draggable) {
    card.draggable = true;
    card.addEventListener("dragstart", event => {
      draggedProjectId = entry.id;
      card.classList.add("is-dragging");
      event.dataTransfer.setData("application/x-workstation-project", entry.id);
      event.dataTransfer.effectAllowed = "move";
    });
    card.addEventListener("dragend", () => {
      draggedProjectId = null;
      card.classList.remove("is-dragging");
      $$(".kanban-col.is-drop").forEach(c => c.classList.remove("is-drop"));
    });
  }
  card.addEventListener("click", event => {
    if (event.target.closest("button, a, select, input")) return;
    openProjectHub(entry);
  });

  const top = el("div", "proj-card-top");
  top.append(el("h3", "proj-card-title", entry.title));
  const star = iconButton("star", entry.pinned ? "取消收藏" : "收藏", () => {
    void quickPatchProject(entry, { pinned: !entry.pinned }, true);
  }, "icon-button proj-card-star");
  star.setAttribute("aria-pressed", String(Boolean(entry.pinned)));
  top.append(star);
  card.append(top);

  const summary = entry.summary || (entry.content ? entry.content.split("\n")[0].slice(0, 90) : "");
  if (summary) card.append(el("p", "proj-card-summary", summary));

  const tags = el("div", "proj-card-tags");
  if (showStatus) {
    const st = el("span", "proj-pill", PROJECT_STATUS_LABELS[entry.status] || entry.status);
    st.dataset.status = entry.status;
    tags.append(st);
  }
  if (prio !== "medium" || showStatus) {
    const pr = el("span", "proj-prio", PROJECT_PRIO_LABELS[prio]);
    pr.dataset.prio = prio;
    tags.append(pr);
  }
  const due = formatDueBadge(entry.due_day || stats.deadline?.due_day, entry.status === "done");
  if (due) {
    const dueEl = el("span", "proj-due " + due.cls);
    dueEl.innerHTML = icon("calendar");
    dueEl.append(document.createTextNode(due.text));
    tags.append(dueEl);
  }
  if (tags.childElementCount) card.append(tags);

  if (stats.total > 0 || entry.status === "done") {
    const prog = el("div", "proj-bar-wrap");
    const bar = el("span", "proj-bar");
    const fill = el("i");
    fill.style.width = stats.progress + "%";
    bar.append(fill);
    const label = stats.total > 0 ? `${stats.done}/${stats.total} · ${stats.progress}%` : "100%";
    prog.append(bar, el("span", "proj-bar-text", label));
    card.append(prog);
  }

  if (stats.next) {
    const nextEl = el("div", "proj-card-next");
    nextEl.innerHTML = icon("right");
    nextEl.append(el("span", null, stats.next.title));
    card.append(nextEl);
  } else if (stats.latestUpdate) {
    const updEl = el("div", "proj-card-next");
    updEl.innerHTML = icon("pulse");
    updEl.append(el("span", null, stats.latestUpdate.body.split("\n")[0]));
    card.append(updEl);
  }

  const foot = el("div", "proj-card-foot");
  const counts = el("div", "proj-card-counts");
  const addCount = (sym, n, title) => {
    if (!n) return;
    const sp = el("span");
    sp.title = title;
    sp.innerHTML = icon(sym);
    sp.append(document.createTextNode(String(n)));
    counts.append(sp);
  };
  addCount("checklist", stats.total, "待办");
  addCount("flag", stats.milestones, "里程碑");
  addCount("file-text", stats.notes, "笔记");
  addCount("folder", stats.files, "云文件");
  addCount("bookmark", stats.bookmarks, "网站");
  foot.append(counts, el("span", null, formatDate(entry.updated)));
  card.append(foot);
  return card;
}

function renderKanbanView(host) {
  const list = filteredProjects(true);
  const cols = PROJECT_STATUS_ORDER.map(status => {
    const col = el("section", "kanban-col");
    col.dataset.col = status;
    const itemsInCol = list.filter(p => p.status === status);
    const head = el("header", "kanban-col-head");
    head.append(
      el("span", "kanban-status-dot"),
      el("h2", null, PROJECT_STATUS_LABELS[status]),
      el("span", "kanban-col-count", String(itemsInCol.length)),
      iconButton("plus", "在「" + PROJECT_STATUS_LABELS[status] + "」中新建", () => openCreateProjectForm(status), "icon-button kanban-col-add")
    );
    const body = el("div", "kanban-col-body");
    if (itemsInCol.length) {
      body.append(...itemsInCol.map(p => buildProjectCard(p, { draggable: true, showStatus: false })));
    } else {
      body.append(el("p", "kanban-empty", "拖入或点击 + 新建"));
    }
    col.addEventListener("dragover", event => {
      if (!draggedProjectId) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      col.classList.add("is-drop");
    });
    col.addEventListener("dragleave", event => {
      if (!col.contains(event.relatedTarget)) col.classList.remove("is-drop");
    });
    col.addEventListener("drop", event => {
      const id = event.dataTransfer.getData("application/x-workstation-project") || draggedProjectId;
      col.classList.remove("is-drop");
      if (!id) return;
      event.preventDefault();
      const proj = workEntries.find(e => e.id === id && e.kind === "project");
      if (proj && proj.status !== status) {
        void quickPatchProject(proj, { status }, false);
      }
    });
    col.append(head, body);
    return col;
  });
  host.replaceChildren(...cols);
}

function renderCardsView(host) {
  const list = filteredProjects(false);
  if (!list.length) {
    const empty = el("div", "proj-empty-state");
    empty.append(
      el("p", null, projectSearchTerm ? "没有匹配的项目" : "当前筛选下还没有" + (projectMode === "routine" ? "长期计划" : "项目")),
      iconButton("plus", "新建", () => openCreateProjectForm(projectLobbyFilter === "all" ? "active" : projectLobbyFilter), "button primary")
    );
    $("button", empty).append(el("span", null, projectMode === "routine" ? "新建长期计划" : "新建项目"));
    host.replaceChildren(empty);
    return;
  }
  host.replaceChildren(...list.map(p => buildProjectCard(p, { draggable: false, showStatus: true })));
}

function renderTableView(host) {
  const list = filteredProjects(false);
  if (!list.length) {
    const empty = el("div", "proj-empty-state");
    empty.append(el("p", null, projectSearchTerm ? "没有匹配的项目" : "还没有项目，点击右上角「新建项目」开始"));
    host.replaceChildren(empty);
    return;
  }
  const table = el("table", "proj-table");
  const thead = el("thead");
  const hr = el("tr");
  for (const label of ["项目名称", "状态", "优先级", "进度", "目标日期", "资料", "收藏"]) {
    hr.append(el("th", null, label));
  }
  thead.append(hr);
  const tbody = el("tbody");
  for (const entry of list) {
    const stats = projectStats(entry);
    const color = projectColorOf(entry);
    const prio = projectPrioOf(entry);
    const tr = el("tr");
    tr.dataset.projColor = color;
    tr.addEventListener("click", event => {
      if (event.target.closest("select, button, a")) return;
      openProjectHub(entry);
    });

    // Name
    const tdName = el("td");
    const nameBox = el("div", "proj-table-name");
    const text = el("div", "proj-table-name-text");
    text.append(el("strong", null, entry.title));
    if (entry.summary || stats.next?.title) {
      text.append(el("small", null, entry.summary || "下一步：" + stats.next.title));
    }
    nameBox.append(el("span", "proj-dot"), text);
    tdName.append(nameBox);

    // Status inline select
    const tdStatus = el("td");
    const stSel = el("select", "proj-inline-select");
    stSel.dataset.status = entry.status;
    stSel.setAttribute("aria-label", "修改项目状态");
    for (const k of PROJECT_STATUS_ORDER) {
      const opt = el("option", null, PROJECT_STATUS_LABELS[k]);
      opt.value = k;
      stSel.append(opt);
    }
    stSel.value = entry.status;
    stSel.addEventListener("change", () => {
      stSel.dataset.status = stSel.value;
      void quickPatchProject(entry, { status: stSel.value }, true);
    });
    tdStatus.append(stSel);

    // Priority inline select
    const tdPrio = el("td");
    const prSel = el("select", "proj-inline-select");
    prSel.dataset.prio = prio;
    prSel.setAttribute("aria-label", "修改项目优先级");
    for (const [k, v] of Object.entries(PROJECT_PRIO_LABELS)) {
      const opt = el("option", null, v);
      opt.value = k;
      prSel.append(opt);
    }
    prSel.value = prio;
    prSel.addEventListener("change", () => {
      prSel.dataset.prio = prSel.value;
      void quickPatchProject(entry, { priority: prSel.value }, true);
    });
    tdPrio.append(prSel);

    // Progress
    const tdProg = el("td", "proj-table-progress");
    const prog = el("div", "proj-bar-wrap");
    const bar = el("span", "proj-bar");
    const fill = el("i");
    fill.style.width = stats.progress + "%";
    bar.append(fill);
    prog.append(bar, el("span", "proj-bar-text", stats.total ? `${stats.done}/${stats.total}` : `${stats.progress}%`));
    tdProg.append(prog);

    // Due
    const tdDue = el("td");
    const due = formatDueBadge(entry.due_day || stats.deadline?.due_day, entry.status === "done");
    tdDue.append(due ? el("span", "proj-due " + due.cls, due.text) : el("span", "hub-muted", "—"));

    // Resources
    const tdRes = el("td");
    const resCounts = el("div", "proj-card-counts");
    const addR = (sym, n, tip) => {
      if (!n) return;
      const s = el("span"); s.title = tip; s.innerHTML = icon(sym); s.append(document.createTextNode(String(n)));
      resCounts.append(s);
    };
    addR("file-text", stats.notes, "笔记");
    addR("folder", stats.files, "云文件");
    addR("bookmark", stats.bookmarks, "网站");
    addR("pulse", stats.updatesCount, "进展");
    if (!resCounts.childElementCount) resCounts.append(el("span", "hub-muted", "—"));
    tdRes.append(resCounts);

    // Star
    const tdStar = el("td");
    const star = iconButton("star", entry.pinned ? "取消收藏" : "收藏", () => {
      void quickPatchProject(entry, { pinned: !entry.pinned }, true);
    }, "icon-button proj-card-star");
    star.setAttribute("aria-pressed", String(Boolean(entry.pinned)));
    tdStar.append(star);

    tr.append(tdName, tdStatus, tdPrio, tdProg, tdDue, tdRes, tdStar);
    tbody.append(tr);
  }
  table.append(thead, tbody);
  host.replaceChildren(table);
}

function renderProjectList() {
  syncLobbyControls();
  updateFilterCounts();
  const host = $("#project-list");
  if (!host) return;
  host.dataset.view = projectLobbyView;
  if (projectLobbyView === "kanban") renderKanbanView(host);
  else if (projectLobbyView === "cards") renderCardsView(host);
  else renderTableView(host);

  if (activeProjectId && activePage === "projects") {
    const current = workEntries.find(e => e.id === activeProjectId && e.kind === "project");
    if (current) renderProjectWorkspace(current);
    else closeProjectWorkspace(false);
  }
}

/* ===== Create Project Modal (Rich, with Template, Priority, Color, Summary) ===== */
function openCreateProjectForm(defaultStatus = "active", existing = null) {
  const type = existing?.project_type || projectMode;
  const fields = [
    { name: "title", label: "名称", value: existing?.title || "", maxLength: 160 },
    { name: "summary", label: "一句话目标（选填）", value: existing?.summary || "", maxLength: 240, required: false },
    { name: "status", label: "状态", value: existing?.status || defaultStatus,
      options: PROJECT_STATUS_ORDER.map(v => ({ value: v, label: PROJECT_STATUS_LABELS[v] })) },
    { name: "priority", label: "优先级", value: projectPrioOf(existing),
      options: Object.entries(PROJECT_PRIO_LABELS).map(([value, label]) => ({ value, label })) },
    { name: "color", label: "色标", value: projectColorOf(existing),
      options: PROJECT_COLOR_LIST.map(([value, label]) => ({ value, label })) },
    ...(type === "project" ? [
      { name: "start_day", label: "开始日期（选填）", type: "date", required: false, value: existing?.start_day || "" },
      { name: "due_day", label: "目标截止日（选填）", type: "date", required: false, value: existing?.due_day || "" }
    ] : []),
    ...(!existing && type === "project" ? [{
      name: "template", label: "初始阶段模板",
      options: [
        { value: "", label: "空白项目" },
        { value: "research", label: "科研实验（参考模型 / 实验验证 / 结果整理）" },
        { value: "thesis", label: "毕业论文（初稿 / 导师反馈 / 送审答辩）" },
        { value: "learning", label: "技术学习（环境就绪 / 动手练习 / 归纳复盘）" },
        { value: "trip", label: "出行旅行（预订 / 行程 / 行李）" }
      ]
    }] : []),
    { name: "content", label: "详细说明（选填）", type: "textarea", required: false, value: existing?.content || "", maxLength: 20000 }
  ];
  openForm(
    (existing ? "编辑" : "新建") + (type === "routine" ? "长期计划" : "项目"),
    "",
    fields,
    async value => {
      const result = await api("/workspace/entries" + (existing ? "/" + existing.id : ""), {
        method: existing ? "PATCH" : "POST",
        body: { kind: "project", project_type: type, ...value, ...(existing ? { expected: existing.updated } : {}) }
      });
      const id = existing?.id || result.id;
      rememberWorkVisit("project", id);
      await reloadWorkEntries();
      toast(existing ? "项目已更新" : "项目已创建");
      if (!existing) {
        const created = workEntries.find(e => e.id === id);
        if (created) {
          $("#form-dialog").addEventListener("close", () => openProjectHub(created), { once: true });
        }
      }
    },
    "保存"
  );
  $("#form-dialog").classList.add("project-form");
}

/* ===== Full-Screen Immersive Project Workspace ===== */
function openProjectHub(entry) {
  if (!entry) return;
  const id = typeof entry === "string" ? entry : entry.id;
  const proj = workEntries.find(e => e.id === id && e.kind === "project") || (typeof entry === "object" ? entry : null);
  if (!proj) { toast("找不到该项目"); return; }
  rememberWorkVisit("project", proj.id);
  if (previewDialog?.open) previewDialog.close();
  activeProjectId = proj.id;
  activeProjectTab = proj.project_type === "routine" ? "routine" : "tasks";
  if (activePage !== "projects") {
    showPage("projects", false, false);
  }
  const hash = "#projects/" + proj.id;
  if (location.hash !== hash) history.pushState(null, "", hash);
  workspacePreferences.set("page", hash);
  projectLobby.hidden = true;
  projectWorkspaceEl.hidden = false;
  renderProjectWorkspace(proj);
  void refreshProjectDetailData(proj.id);
}

function closeProjectWorkspace(updateHash = true) {
  activeProjectId = null;
  hubRoutine = null;
  projectWorkspaceEl.hidden = true;
  projectWorkspaceEl.replaceChildren();
  projectLobby.hidden = false;
  if (updateHash && activePage === "projects" && location.hash !== "#projects") {
    history.pushState(null, "", "#projects");
    workspacePreferences.set("page", "#projects");
  }
  renderProjectList();
}

function syncProjectRoute() {
  if (activePage !== "projects") return;
  const hashId = projectIdFromHash();
  if (hashId) {
    const proj = workEntries.find(e => e.id === hashId && e.kind === "project");
    if (proj) {
      const changed = activeProjectId !== proj.id;
      activeProjectId = proj.id;
      if (changed) activeProjectTab = proj.project_type === "routine" ? "routine" : "tasks";
      projectLobby.hidden = true;
      projectWorkspaceEl.hidden = false;
      renderProjectWorkspace(proj);
      if (changed) void refreshProjectDetailData(proj.id);
    } else if (entriesLoaded) {
      closeProjectWorkspace(true);
    }
  } else if (activeProjectId) {
    closeProjectWorkspace(false);
  } else {
    projectLobby.hidden = false;
    projectWorkspaceEl.hidden = true;
    renderProjectList();
  }
}

async function refreshProjectDetailData(projectId = activeProjectId) {
  if (!projectId || !csrf) return;
  const seq = ++hubFetchSeq;
  const proj = workEntries.find(e => e.id === projectId && e.kind === "project");
  try {
    const [taskData, routineData] = await Promise.all([
      api("/workspace/project-tasks"),
      proj?.project_type === "routine" ? api("/workspace/projects/" + projectId + "/routine") : Promise.resolve(null),
      reloadBookmarks(true)
    ]);
    if (seq !== hubFetchSeq || activeProjectId !== projectId) return;
    hubTasks = taskData.tasks || [];
    hubEvents = taskData.events || [];
    hubRoutine = routineData;
    const latest = workEntries.find(e => e.id === projectId && e.kind === "project");
    if (latest && !projectWorkspaceEl.hidden) renderProjectWorkspace(latest);
    if (projectPickerDialog.open && hubKind) renderHubOptions();
  } catch (error) {
    if (seq === hubFetchSeq) toast(error.message);
  }
}

function currentProjectTasks(project) {
  const refMap = new Map(projectRefs.filter(r => r.project === project.id && r.kind === "task").map(r => [r.target, r]));
  // Prefer enriched hubTasks if loaded, otherwise fall back immediately to projectRefs (zero loading flash!)
  const byId = new Map(hubTasks.map(t => [t.id, t]));
  const result = [];
  for (const [tid, ref] of refMap) {
    const full = byId.get(tid);
    result.push({
      id: tid,
      kind: "task",
      title: full?.title ?? ref.title,
      day: full?.day ?? ref.day ?? "",
      due_day: full?.due_day ?? ref.due_day ?? "",
      at_time: full?.at_time ?? ref.at_time ?? "",
      detail: full?.detail ?? ref.detail ?? "",
      file_id: full?.file_id ?? ref.file_id ?? null,
      completed: Boolean(full ? full.completed : ref.completed),
      important: Boolean(full ? full.important : ref.important),
      board_state: full?.board_state ?? ref.board_state ?? (ref.completed ? "done" : "todo"),
      stage: ref.stage || null
    });
  }
  result.sort((a, b) =>
    Number(a.completed) - Number(b.completed) ||
    Number(b.board_state === "doing") - Number(a.board_state === "doing") ||
    Number(b.important) - Number(a.important) ||
    (a.day || a.due_day || "9999").localeCompare(b.day || b.due_day || "9999")
  );
  return result;
}

async function runProjectMutation(fn, { calendar = false, reloadDetail = true } = {}) {
  try {
    await fn();
    const jobs = [reloadWorkEntries()];
    if (calendar) jobs.push(refreshPlanner(false, { includeJournal: false }));
    await Promise.all(jobs);
    if (reloadDetail && activeProjectId) await refreshProjectDetailData(activeProjectId);
  } catch (error) {
    toast(error.message);
  }
}

function renderProjectWorkspace(project) {
  const stats = projectStats(project);
  const color = projectColorOf(project);
  const prio = projectPrioOf(project);
  const tasks = currentProjectTasks(project);
  const stages = stats.stages;
  const updates = projectUpdates.filter(u => u.project === project.id);

  // Preserve scroll positions if re-rendering same project
  const prevMainScroll = $(".pw-main-scroll", projectWorkspaceEl)?.scrollTop || 0;
  const prevInspScroll = $(".pw-inspector", projectWorkspaceEl)?.scrollTop || 0;
  const sameProject = projectWorkspaceEl.dataset.projectId === project.id;

  projectWorkspaceEl.dataset.projColor = color;
  projectWorkspaceEl.dataset.projectId = project.id;

  /* 1. Sticky Header */
  const header = el("header", "pw-header");
  const backBtn = iconButton("left", "返回项目列表", () => closeProjectWorkspace(true), "text-button pw-back");
  backBtn.append(el("span", null, "项目"));

  const emblem = el("span", "pw-emblem");
  emblem.innerHTML = icon("layers");

  const titleInput = el("input", "pw-title-input");
  titleInput.type = "text";
  titleInput.maxLength = 160;
  titleInput.value = project.title;
  titleInput.setAttribute("aria-label", "项目名称");
  const commitTitle = () => {
    const next = titleInput.value.trim();
    if (!next) { titleInput.value = project.title; return; }
    if (next !== project.title) void quickPatchProject(project, { title: next }, true);
  };
  titleInput.addEventListener("blur", commitTitle);
  titleInput.addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) titleInput.blur(); });

  const headerActions = el("div", "pw-header-actions");
  const statusSel = el("select", "proj-inline-select");
  statusSel.dataset.status = project.status;
  statusSel.setAttribute("aria-label", "项目状态");
  for (const k of PROJECT_STATUS_ORDER) {
    const opt = el("option", null, PROJECT_STATUS_LABELS[k]);
    opt.value = k;
    statusSel.append(opt);
  }
  statusSel.value = project.status;
  statusSel.addEventListener("change", () => {
    statusSel.dataset.status = statusSel.value;
    void quickPatchProject(project, { status: statusSel.value }, true);
  });

  const prioSel = el("select", "proj-inline-select");
  prioSel.dataset.prio = prio;
  prioSel.setAttribute("aria-label", "项目优先级");
  for (const [k, v] of Object.entries(PROJECT_PRIO_LABELS)) {
    const opt = el("option", null, v);
    opt.value = k;
    prioSel.append(opt);
  }
  prioSel.value = prio;
  prioSel.addEventListener("change", () => {
    prioSel.dataset.prio = prioSel.value;
    void quickPatchProject(project, { priority: prioSel.value }, true);
  });

  const starBtn = iconButton("star", project.pinned ? "取消收藏" : "收藏项目", () => {
    void quickPatchProject(project, { pinned: !project.pinned }, true);
  }, "icon-button proj-card-star");
  starBtn.setAttribute("aria-pressed", String(Boolean(project.pinned)));

  const delBtn = iconButton("trash", "删除项目", async () => {
    await api("/workspace/entries/" + project.id, { method: "DELETE" });
    closeProjectWorkspace(true);
    await reloadWorkEntries();
    toast("已删除项目「" + project.title + "」", async () => {
      await api("/workspace/entries/" + project.id + "/restore", { method: "POST" });
      await reloadWorkEntries();
    });
  }, "icon-button destructive");

  headerActions.append(statusSel, prioSel, starBtn, delBtn);

  const rail = el("div", "pw-progress-rail");
  const railFill = el("i");
  railFill.style.width = stats.progress + "%";
  rail.append(railFill);

  header.append(backBtn, emblem, titleInput, headerActions, rail);

  /* 2. Split Body */
  const body = el("div", "pw-body");
  const main = el("div", "pw-main");

  // Tabs
  const tabs = el("nav", "pw-tabs");
  tabs.setAttribute("role", "tablist");
  const tabDefs = [
    ...(project.project_type === "routine" ? [{ id: "routine", label: "本周重复", icon: "calendar", count: hubRoutine?.week?.length || 0 }] : []),
    { id: "tasks", label: "任务与里程碑", icon: "checklist", count: stats.total },
    { id: "resources", label: "项目资料", icon: "folder", count: stats.notes + stats.files + stats.bookmarks + stats.events },
    { id: "updates", label: "进展日志", icon: "pulse", count: stats.updatesCount }
  ];
  if (!tabDefs.some(t => t.id === activeProjectTab)) activeProjectTab = tabDefs[0].id;
  for (const t of tabDefs) {
    const btn = el("button", "pw-tab");
    btn.type = "button";
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(activeProjectTab === t.id));
    btn.innerHTML = icon(t.icon);
    btn.append(el("span", null, t.label));
    if (t.count > 0) btn.append(el("span", "pw-tab-count", String(t.count)));
    btn.addEventListener("click", () => {
      activeProjectTab = t.id;
      renderProjectWorkspace(project);
    });
    tabs.append(btn);
  }

  const mainScroll = el("div", "pw-main-scroll");
  if (activeProjectTab === "routine") {
    mainScroll.append(hubRoutine ? routineSection(project, hubRoutine) : emptyLine("正在读取本周计划…"));
  } else if (activeProjectTab === "tasks") {
    renderProjectTasksTab(mainScroll, project, tasks, stages);
  } else if (activeProjectTab === "resources") {
    renderProjectResourcesTab(mainScroll, project);
  } else if (activeProjectTab === "updates") {
    renderProjectUpdatesTab(mainScroll, project, updates);
  }
  main.append(tabs, mainScroll);

  /* 3. Right Inspector */
  const inspector = renderProjectInspector(project, stats);

  body.append(main, inspector);
  projectWorkspaceEl.replaceChildren(header, body);

  if (sameProject) {
    mainScroll.scrollTop = prevMainScroll;
    inspector.scrollTop = prevInspScroll;
  }
}

/* ===== Tab 1: Tasks & Milestones (Grouped List + Task Kanban) ===== */
function buildProjectTaskRow(project, task, stages) {
  const row = el("div", "pw-task-row" + (task.completed ? " completed" : ""));
  row.draggable = true;
  row.dataset.taskId = task.id;
  row.addEventListener("dragstart", event => {
    draggedProjectTaskId = task.id;
    event.dataTransfer.setData("application/x-workstation-ptask", task.id);
    event.dataTransfer.effectAllowed = "move";
  });
  row.addEventListener("dragend", () => {
    draggedProjectTaskId = null;
    $$(".pw-stage-card.is-drop, .pw-tcol.is-drop").forEach(n => n.classList.remove("is-drop"));
  });

  const check = iconButton("check", task.completed ? "重新打开" : "完成任务", () => {
    const nextDone = !task.completed;
    void runProjectMutation(
      () => api("/agenda/" + task.id, { method: "PATCH", body: { completed: nextDone } }),
      { calendar: true }
    );
  }, "task-check");
  check.setAttribute("aria-pressed", String(task.completed));

  const main = el("button", "pw-task-main");
  main.type = "button";
  main.append(el("span", "pw-task-title", task.title));
  const sub = el("div", "pw-task-sub");
  if (task.day) {
    const late = !task.completed && task.day < todayKey();
    sub.append(el("span", late ? "proj-due is-late" : "", "计划 " + shortProjectDay(task.day) + (task.at_time ? " " + task.at_time : "")));
  }
  if (task.due_day) {
    const late = !task.completed && task.due_day < todayKey();
    sub.append(el("span", late ? "proj-due is-late" : "", "截止 " + shortProjectDay(task.due_day)));
  }
  if (!task.day && !task.due_day) sub.append(el("span", null, "未排期（排期后自动同步月历）"));
  if (task.important) sub.append(el("span", "proj-prio", "重要"));
  if (project.next_task === task.id && !task.completed) sub.append(el("span", "pw-next-tag", "下一步"));
  main.append(sub);
  main.addEventListener("click", () => openWorkTarget({ kind: "task", id: task.id }));

  const stateOrder = ["todo", "doing", "done"];
  const curState = task.completed ? "done" : (task.board_state || "todo");
  const stateChip = el("button", "pw-state-chip", BOARD_STATE_LABELS[curState]);
  stateChip.type = "button";
  stateChip.dataset.state = curState;
  stateChip.title = "点击切换状态（待办 → 进行中 → 已完成）";
  stateChip.addEventListener("click", () => {
    const nextState = stateOrder[(stateOrder.indexOf(curState) + 1) % stateOrder.length];
    void runProjectMutation(
      () => api("/agenda/" + task.id, { method: "PATCH", body: { board_state: nextState } }),
      { calendar: true }
    );
  });

  const ops = el("div", "pw-task-ops");
  if (!task.completed && task.day !== todayKey()) {
    const todayBtn = el("button", "text-button", "今天");
    todayBtn.type = "button";
    todayBtn.title = "排期到今天（同步至工作台今日计划）";
    todayBtn.addEventListener("click", () => {
      void runProjectMutation(
        () => api("/agenda/" + task.id, { method: "PATCH", body: { day: todayKey() } }),
        { calendar: true }
      ).then(() => toast("已排期到今天并同步工作台"));
    });
    ops.append(todayBtn);
  }
  ops.append(
    iconButton("sliders", "安排阶段与下一步", () => hubTaskActions(project, task, stages)),
    iconButton("trash", "删除任务", async () => {
      await runProjectMutation(() => api("/agenda/" + task.id, { method: "DELETE" }), { calendar: true });
      toast("任务已删除", async () => {
        await runProjectMutation(() => api("/agenda/" + task.id + "/restore", { method: "POST" }), { calendar: true });
      });
    }, "icon-button destructive")
  );

  row.append(check, main, stateChip, ops);
  return row;
}

function installStageDrop(container, project, stageId) {
  container.addEventListener("dragover", event => {
    if (!draggedProjectTaskId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    container.classList.add("is-drop");
  });
  container.addEventListener("dragleave", event => {
    if (!container.contains(event.relatedTarget)) container.classList.remove("is-drop");
  });
  container.addEventListener("drop", event => {
    const tid = event.dataTransfer.getData("application/x-workstation-ptask") || draggedProjectTaskId;
    container.classList.remove("is-drop");
    if (!tid) return;
    event.preventDefault();
    void runProjectMutation(() =>
      api(projectPath(project) + "/tasks/" + tid, { method: "PATCH", body: { stage: stageId || "" } })
    );
  });
}

function renderProjectTasksTab(host, project, tasks, stages) {
  // Sub-toolbar
  const toolbar = el("div", "pw-task-toolbar");
  const left = el("div", "pw-task-toolbar-left");
  const viewSeg = el("div", "pw-seg");
  for (const [v, sym, label] of [["list", "list", "分组清单"], ["board", "columns", "任务看板"]]) {
    const b = el("button", "");
    b.type = "button";
    b.setAttribute("aria-pressed", String(projectTaskView === v));
    b.innerHTML = icon(sym);
    b.append(el("span", null, label));
    b.addEventListener("click", () => {
      projectTaskView = v;
      workspacePreferences.set("projectTaskView", v);
      renderProjectWorkspace(project);
    });
    viewSeg.append(b);
  }
  const filterSeg = el("div", "pw-seg");
  if (projectTaskView === "list") {
    for (const [f, label] of [["all", "全部"], ["open", "未完成"], ["done", "已完成"]]) {
      const b = el("button", "", label);
      b.type = "button";
      b.setAttribute("aria-pressed", String(projectTaskFilter === f));
      b.addEventListener("click", () => {
        projectTaskFilter = f;
        renderProjectWorkspace(project);
      });
      filterSeg.append(b);
    }
  }
  left.append(viewSeg);
  if (projectTaskView === "list") left.append(filterSeg);

  const right = el("div", "pw-task-toolbar-right");
  const addStageBtn = iconButton("flag", "新建里程碑或分组", () => editProjectStage(project), "button secondary");
  addStageBtn.append(el("span", null, "阶段/里程碑"));
  const linkTaskBtn = iconButton("link", "关联已有待办", () => showHubPicker(project, "task"), "button secondary");
  linkTaskBtn.append(el("span", null, "关联待办"));
  right.append(addStageBtn, linkTaskBtn);
  toolbar.append(left, right);
  host.append(toolbar);

  // Inline Quick-Add Task Bar
  const quickForm = el("form", "pw-quick-task");
  const plusIcon = el("span");
  plusIcon.dataset.icon = "plus";
  plusIcon.innerHTML = icon("plus");
  const titleInput = el("input");
  titleInput.name = "title";
  titleInput.type = "text";
  titleInput.maxLength = 160;
  titleInput.required = true;
  titleInput.autocomplete = "off";
  titleInput.placeholder = "添加项目任务（支持「明天 15:00 评审 !」，填日期将同步至工作台与月历）";
  const stageSel = el("select");
  stageSel.name = "stage";
  stageSel.setAttribute("aria-label", "所属阶段");
  stageSel.append(el("option", null, "未分组"));
  stageSel.firstChild.value = "";
  for (const s of stages) {
    const opt = el("option", null, (s.kind === "milestone" ? "⚑ " : "") + s.title);
    opt.value = s.id;
    stageSel.append(opt);
  }
  const dayInput = el("input");
  dayInput.name = "day";
  dayInput.type = "date";
  dayInput.title = "计划日期（选填，填写后同步至工作台/月历）";
  dayInput.setAttribute("aria-label", "计划日期");
  const submitBtn = el("button", "button primary", "添加");
  submitBtn.type = "submit";
  quickForm.append(plusIcon, titleInput, stageSel, dayInput, submitBtn);
  quickForm.addEventListener("submit", async event => {
    event.preventDefault();
    const raw = titleInput.value.trim();
    if (!raw) return;
    submitBtn.disabled = true;
    try {
      const parsed = parseQuickAgenda(raw, "");
      const chosenDay = dayInput.value || parsed.day || "";
      await runProjectMutation(
        () => api(projectPath(project) + "/tasks", {
          method: "POST",
          body: {
            kind: "task",
            title: parsed.title,
            day: chosenDay,
            at_time: parsed.at_time,
            important: parsed.important,
            stage: stageSel.value || null,
            board_state: "todo"
          }
        }),
        { calendar: Boolean(chosenDay) }
      );
      toast(chosenDay ? "已添加任务并同步至工作台/月历" : "已添加项目任务");
    } finally {
      submitBtn.disabled = false;
    }
  });
  host.append(quickForm);

  // Task Kanban View (3 columns)
  if (projectTaskView === "board") {
    const board = el("div", "pw-task-board");
    const stageMap = new Map(stages.map(s => [s.id, s]));
    for (const st of BOARD_STATE_ORDER) {
      const col = el("section", "pw-tcol");
      col.dataset.state = st;
      const colTasks = tasks.filter(t => (t.completed ? "done" : (t.board_state || "todo")) === st);
      const head = el("header", "pw-tcol-head");
      head.append(
        el("h4", null, BOARD_STATE_LABELS[st]),
        el("span", "kanban-col-count", String(colTasks.length)),
        iconButton("plus", "添加到「" + BOARD_STATE_LABELS[st] + "」", () => createHubTask(project, null, st), "icon-button kanban-col-add")
      );
      const body = el("div", "pw-tcol-body");
      if (colTasks.length) {
        for (const task of colTasks) {
          const card = el("article", "pw-tcard" + (task.completed ? " completed" : ""));
          card.draggable = true;
          card.addEventListener("dragstart", event => {
            draggedProjectTaskId = task.id;
            event.dataTransfer.setData("application/x-workstation-ptask", task.id);
            event.dataTransfer.effectAllowed = "move";
          });
          card.addEventListener("dragend", () => {
            draggedProjectTaskId = null;
            $$(".pw-tcol.is-drop").forEach(c => c.classList.remove("is-drop"));
          });
          const ch = el("div", "pw-tcard-head");
          const chk = iconButton("check", task.completed ? "重新打开" : "完成", () => {
            void runProjectMutation(() => api("/agenda/" + task.id, { method: "PATCH", body: { completed: !task.completed } }), { calendar: true });
          }, "task-check");
          chk.setAttribute("aria-pressed", String(task.completed));
          const titleBtn = el("button", "pw-tcard-title", task.title);
          titleBtn.type = "button";
          titleBtn.addEventListener("click", () => openWorkTarget({ kind: "task", id: task.id }));
          ch.append(chk, titleBtn);
          const meta = el("div", "pw-tcard-meta");
          if (task.stage && stageMap.has(task.stage)) meta.append(el("span", "pw-stage-chip", stageMap.get(task.stage).title));
          if (task.day) meta.append(el("span", !task.completed && task.day < todayKey() ? "proj-due is-late" : "", shortProjectDay(task.day)));
          if (task.important) meta.append(el("span", "proj-prio", "重要"));
          card.append(ch);
          if (meta.childElementCount) card.append(meta);
          body.append(card);
        }
      } else {
        body.append(el("p", "kanban-empty", "拖入任务"));
      }
      col.addEventListener("dragover", event => {
        if (!draggedProjectTaskId) return;
        event.preventDefault();
        col.classList.add("is-drop");
      });
      col.addEventListener("dragleave", event => {
        if (!col.contains(event.relatedTarget)) col.classList.remove("is-drop");
      });
      col.addEventListener("drop", event => {
        const tid = event.dataTransfer.getData("application/x-workstation-ptask") || draggedProjectTaskId;
        col.classList.remove("is-drop");
        if (!tid) return;
        event.preventDefault();
        void runProjectMutation(() => api("/agenda/" + tid, { method: "PATCH", body: { board_state: st } }), { calendar: true });
      });
      col.append(head, body);
      board.append(col);
    }
    host.append(board);
    return;
  }

  // Grouped List View
  const next = nextProjectTask(project);
  if (next && projectTaskFilter !== "done") {
    const nextTask = tasks.find(t => t.id === next.target);
    if (nextTask && !nextTask.completed) {
      const banner = el("div", "pw-next-banner");
      banner.append(el("span", "pw-next-tag", "下一步"));
      const row = buildProjectTaskRow(project, nextTask, stages);
      row.style.flex = "1";
      row.style.padding = "0";
      banner.append(row);
      host.append(banner);
    }
  }

  const visibleTasks = tasks.filter(t =>
    projectTaskFilter === "open" ? !t.completed :
    projectTaskFilter === "done" ? t.completed : true
  );

  // Stage / Milestone Cards
  for (const stage of stages) {
    const stageTasks = visibleTasks.filter(t => t.stage === stage.id);
    const allStageTasks = tasks.filter(t => t.stage === stage.id);
    const doneCount = allStageTasks.filter(t => t.completed).length;
    const card = el("section", "pw-stage-card");
    installStageDrop(card, project, stage.id);

    const head = el("div", "pw-stage-head");
    if (stage.kind === "milestone") {
      const flag = iconButton("flag", stage.done ? "重新打开里程碑" : "标记里程碑达成", () => {
        void runProjectMutation(() => api(projectPath(project) + "/stages/" + stage.id, { method: "PATCH", body: { done: !stage.done } }));
      }, "icon-button pw-stage-flag");
      flag.setAttribute("aria-pressed", String(Boolean(stage.done)));
      head.append(flag);
    }
    head.append(el("h4", null, stage.title));
    const meta = el("div", "pw-stage-meta");
    if (stage.due_day) {
      const d = formatDueBadge(stage.due_day, Boolean(stage.done));
      if (d) meta.append(el("span", "proj-due " + d.cls, d.text));
    }
    if (allStageTasks.length) {
      meta.append(el("span", "proj-bar-text", doneCount + "/" + allStageTasks.length));
    }
    const actions = el("div", "pw-stage-actions");
    actions.append(
      iconButton("plus", "添加任务到「" + stage.title + "」", () => createHubTask(project, stage)),
      iconButton("more", "编辑阶段", () => editProjectStage(project, stage))
    );
    meta.append(actions);
    head.append(meta);
    card.append(head);

    // Stage evidence links (note / file)
    const ev = el("div", "pw-stage-evidence");
    for (const [kind, id] of [["note", stage.note_id], ["file", stage.file_id]]) {
      const item = hubCandidates(kind).find(entry => entry.id === id);
      if (!item) continue;
      const btn = iconButton(workIcons[kind], item.title, () => void openWorkTarget({ kind, id }), "text-button");
      btn.append(document.createTextNode(item.title));
      ev.append(btn);
    }
    if (ev.childElementCount) card.append(ev);

    const listEl = el("div", "pw-stage-tasks");
    if (stageTasks.length) {
      listEl.append(...stageTasks.map(t => buildProjectTaskRow(project, t, stages)));
    } else {
      listEl.append(emptyLine("此阶段暂无任务，可拖入或点击 + 添加"));
    }
    card.append(listEl);
    host.append(card);
  }

  // Ungrouped Tasks
  const ungrouped = visibleTasks.filter(t => !t.stage);
  if (ungrouped.length || !stages.length) {
    const card = el("section", "pw-stage-card");
    installStageDrop(card, project, "");
    if (stages.length) {
      const head = el("div", "pw-stage-head");
      head.append(el("h4", null, "未分组任务"), el("span", "proj-bar-text", String(ungrouped.length)));
      card.append(head);
    }
    const listEl = el("div", "pw-stage-tasks");
    if (ungrouped.length) {
      listEl.append(...ungrouped.map(t => buildProjectTaskRow(project, t, stages)));
    } else {
      listEl.append(emptyLine("在上方输入框直接回车添加第一条项目任务"));
    }
    card.append(listEl);
    host.append(card);
  }
}

/* ===== Tab 2: Unified Resource Hub (Notes, Files, Bookmarks, Events) ===== */
function renderProjectResourcesTab(host, project) {
  const grid = el("div", "pw-resources-grid");

  // 1. Notes
  const noteIds = new Set(projectRefs.filter(r => r.project === project.id && r.kind === "note").map(r => r.target));
  const linkedNotes = workEntries.filter(e => e.kind === "note" && !e.removed && noteIds.has(e.id));
  const noteCard = el("section", "pw-res-card");
  const noteHead = el("div", "pw-res-head");
  const nh3 = el("h3"); nh3.innerHTML = icon("file-text"); nh3.append(document.createTextNode("关联笔记 · " + linkedNotes.length));
  const noteActs = el("div", "pw-res-actions");
  const newNoteBtn = iconButton("plus", "新建项目笔记", async () => {
    try {
      const created = await api("/workspace/entries", {
        method: "POST",
        body: { kind: "note", title: project.title + " · 笔记", category: "technology", content: "" }
      });
      await api(projectPath(project) + "/note/" + created.id, { method: "PUT" });
      await reloadWorkEntries();
      const note = workEntries.find(e => e.id === created.id);
      if (note) selectWorkNote(note, true);
    } catch (error) { toast(error.message); }
  }, "text-button");
  newNoteBtn.append(document.createTextNode("新建"));
  const linkNoteBtn = iconButton("link", "关联已有笔记", () => showHubPicker(project, "note"), "text-button");
  linkNoteBtn.append(document.createTextNode("关联"));
  noteActs.append(newNoteBtn, linkNoteBtn);
  noteHead.append(nh3, noteActs);
  const noteList = el("div", "pw-res-list");
  if (linkedNotes.length) {
    for (const note of linkedNotes) {
      const item = el("div", "pw-res-item");
      item.append(
        workspaceRow("file-text", note.title, (noteCategories[note.category] || "笔记") + " · " + formatDate(note.updated), () => openWorkTarget({ kind: "note", id: note.id })),
        iconButton("x", "取消关联", () => void runProjectMutation(() => api(projectPath(project) + "/note/" + note.id, { method: "DELETE" })), "icon-button pw-unlink")
      );
      noteList.append(item);
    }
  } else noteList.append(emptyLine("还没有关联笔记，可直接新建或关联已有笔记"));
  noteCard.append(noteHead, noteList);

  // 2. Cloud Files
  const fileIds = new Set(projectRefs.filter(r => r.project === project.id && r.kind === "file").map(r => r.target));
  const linkedFiles = files.filter(f => !f.trashed && fileIds.has(f.id));
  const fileCard = el("section", "pw-res-card");
  const fileHead = el("div", "pw-res-head");
  const fh3 = el("h3"); fh3.innerHTML = icon("folder"); fh3.append(document.createTextNode("关联云文件 · " + linkedFiles.length));
  const fileActs = el("div", "pw-res-actions");
  const upBtn = iconButton("upload", "上传文件并关联到项目", () => {
    projectFileUpload.dataset.project = project.id;
    projectFileUpload.click();
  }, "text-button");
  upBtn.append(document.createTextNode("上传"));
  const linkFileBtn = iconButton("link", "关联已有云文件", () => showHubPicker(project, "file"), "text-button");
  linkFileBtn.append(document.createTextNode("关联"));
  fileActs.append(upBtn, linkFileBtn);
  fileHead.append(fh3, fileActs);
  const fileList = el("div", "pw-res-list");
  if (linkedFiles.length) {
    for (const file of linkedFiles) {
      const item = el("div", "pw-res-item");
      item.append(
        workspaceRow(kindIcons[file.kind] || "file", file.name, folderPath(file.folder) + " · " + formatSize(file.size), () => openPreview(file)),
        iconButton("x", "取消关联", () => void runProjectMutation(() => api(projectPath(project) + "/file/" + file.id, { method: "DELETE" })), "icon-button pw-unlink")
      );
      fileList.append(item);
    }
  } else fileList.append(emptyLine("还没有关联云文件，可点击「上传」或关联已有文件"));
  fileCard.append(fileHead, fileList);

  // 3. Bookmarks
  const bmCard = el("section", "pw-res-card");
  const bmItems = typeof projectSavedLinks === "function" ? projectSavedLinks(project.id) : [];
  const bmHead = el("div", "pw-res-head");
  const bh3 = el("h3"); bh3.innerHTML = icon("bookmark"); bh3.append(document.createTextNode("关联网站 · " + bmItems.length));
  const bmActs = el("div", "pw-res-actions");
  const manageBm = iconButton("link", "管理关联网站", () => openProjectBookmarks(project), "text-button");
  manageBm.append(document.createTextNode("管理"));
  bmActs.append(manageBm);
  bmHead.append(bh3, bmActs);
  const bmBox = el("div", "project-saved-links");
  if (bmItems.length) {
    bmBox.append(...bmItems.map(link => bookmarkAnchor(link, "project-site-link")));
  } else bmBox.append(emptyLine("还没有关联网站收藏"));
  bmCard.append(bmHead, bmBox);

  // 4. Calendar Events
  const evIds = new Set(projectRefs.filter(r => r.project === project.id && r.kind === "event").map(r => r.target));
  const linkedEvents = hubEvents.filter(ev => evIds.has(ev.id));
  const evCard = el("section", "pw-res-card");
  const evHead = el("div", "pw-res-head");
  const eh3 = el("h3"); eh3.innerHTML = icon("calendar"); eh3.append(document.createTextNode("项目日程 · " + linkedEvents.length));
  const evActs = el("div", "pw-res-actions");
  const newEvBtn = iconButton("plus", "新建项目日程", () => createHubEvent(project), "text-button");
  newEvBtn.append(document.createTextNode("新建"));
  const linkEvBtn = iconButton("link", "关联已有日程", () => showHubPicker(project, "event"), "text-button");
  linkEvBtn.append(document.createTextNode("关联"));
  evActs.append(newEvBtn, linkEvBtn);
  evHead.append(eh3, evActs);
  const evList = el("div", "pw-res-list");
  if (linkedEvents.length) {
    for (const ev of linkedEvents) {
      const item = el("div", "pw-res-item");
      item.append(
        workspaceRow("calendar", ev.title, ev.day + " · " + (ev.at_time || "全天"), () => openWorkTarget({ kind: "event", id: ev.id })),
        iconButton("x", "取消关联", () => void runProjectMutation(() => api(projectPath(project) + "/event/" + ev.id, { method: "DELETE" })), "icon-button pw-unlink")
      );
      evList.append(item);
    }
  } else evList.append(emptyLine("还没有关联日程，新建日程将同步出现在月历"));
  evCard.append(evHead, evList);

  grid.append(noteCard, fileCard, bmCard, evCard);
  host.append(grid);
}

/* ===== Tab 3: Progress Updates Timeline ===== */
function renderProjectUpdatesTab(host, project, updates) {
  const composer = el("form", "pw-update-composer");
  const pills = el("div", "pw-health-pills");
  for (const [key, label] of Object.entries(UPDATE_HEALTH_LABELS)) {
    const btn = el("button", "pw-health-btn");
    btn.type = "button";
    btn.dataset.health = key;
    btn.setAttribute("aria-pressed", String(updateDraftHealth === key));
    btn.append(el("i"), document.createTextNode(label));
    btn.addEventListener("click", () => {
      updateDraftHealth = key;
      for (const b of $$(".pw-health-btn", pills)) b.setAttribute("aria-pressed", String(b.dataset.health === key));
    });
    pills.append(btn);
  }
  const textarea = el("textarea");
  textarea.name = "body";
  textarea.maxLength = 4000;
  textarea.required = true;
  textarea.placeholder = "记录阶段进展、实验结论、遇到的卡点或下一步计划…";
  const foot = el("div", "pw-update-foot");
  const postBtn = el("button", "button primary", "发布进展");
  postBtn.type = "submit";
  foot.append(el("small", null, platformKey + " + Enter 快速发布"), postBtn);
  composer.append(pills, textarea, foot);

  const submitUpdate = async () => {
    const text = textarea.value.trim();
    if (!text) return;
    postBtn.disabled = true;
    try {
      await runProjectMutation(
        () => api(projectPath(project) + "/updates", { method: "POST", body: { health: updateDraftHealth, body: text } }),
        { reloadDetail: false }
      );
      toast("已发布进展记录");
    } finally {
      postBtn.disabled = false;
    }
  };
  composer.addEventListener("submit", e => { e.preventDefault(); void submitUpdate(); });
  textarea.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); void submitUpdate(); }
  });
  host.append(composer);

  if (!updates.length) {
    host.append(emptyLine("还没有进展日志。每次推进或复盘随手记一条，隔周回来一秒接上思路。"));
    return;
  }
  const timeline = el("div", "pw-timeline");
  for (const u of updates) {
    const item = el("article", "pw-update-item");
    item.dataset.health = u.health;
    const head = el("div", "pw-update-head");
    const tag = el("span", "pw-health-btn");
    tag.dataset.health = u.health;
    tag.setAttribute("aria-pressed", "true");
    tag.append(el("i"), document.createTextNode(UPDATE_HEALTH_LABELS[u.health] || u.health));
    const t = el("time", null, versionDate.format(new Date(u.created * 1000)));
    const del = iconButton("trash", "删除这条进展", () => {
      void runProjectMutation(() => api(projectPath(project) + "/updates/" + u.id, { method: "DELETE" }), { reloadDetail: false });
    }, "icon-button pw-update-del");
    head.append(tag, t, del);
    item.append(head, el("p", "pw-update-body", u.body));
    timeline.append(item);
  }
  host.append(timeline);
}

/* ===== Right Inspector Sidebar ===== */
function renderProjectInspector(project, stats) {
  const aside = el("aside", "pw-inspector");
  aside.setAttribute("aria-label", "项目属性");

  // 1. Progress Ring Card
  const progCard = el("section", "pw-insp-card");
  progCard.append(el("h3", null, "进度概览"));
  const progBox = el("div", "pw-progress-box");
  const ring = el("div", "pw-ring");
  ring.style.setProperty("--progress", stats.progress + "%");
  ring.append(el("span", null, stats.progress + "%"));
  const kpis = el("div", "pw-kpi-grid");
  for (const [val, label] of [
    [stats.done, "已完成"],
    [stats.doing, "进行中"],
    [stats.todo, "待办"],
    [stats.milestones ? `${stats.doneMilestones}/${stats.milestones}` : "0", "里程碑"]
  ]) {
    const k = el("div", "pw-kpi");
    k.append(el("strong", null, String(val)), el("small", null, label));
    kpis.append(k);
  }
  progBox.append(ring, kpis);
  progCard.append(progBox);
  aside.append(progCard);

  // 2. Properties Card
  const propCard = el("section", "pw-insp-card");
  propCard.append(el("h3", null, "项目属性"));
  const grid = el("div", "pw-prop-grid");

  // Color swatches
  const colorRow = el("div", "pw-prop-row");
  colorRow.append(el("label", null, "主题色标"));
  const swatches = el("div", "pw-swatches");
  for (const [c, label] of PROJECT_COLOR_LIST) {
    const sw = el("button", "pw-swatch");
    sw.type = "button";
    sw.dataset.projColor = c;
    sw.title = label;
    sw.setAttribute("aria-label", "色标：" + label);
    sw.setAttribute("aria-pressed", String(projectColorOf(project) === c));
    sw.addEventListener("click", () => void quickPatchProject(project, { color: c }, true));
    swatches.append(sw);
  }
  colorRow.append(swatches);
  grid.append(colorRow);

  // Dates (for project type)
  if (project.project_type !== "routine") {
    const dates = el("div", "pw-prop-dates");
    for (const [key, label] of [["start_day", "开始日期"], ["due_day", "目标截止"]]) {
      const row = el("div", "pw-prop-row");
      const inp = el("input");
      inp.type = "date";
      inp.value = project[key] || "";
      inp.setAttribute("aria-label", label);
      inp.addEventListener("change", () => {
        if (inp.value !== (project[key] || "")) void quickPatchProject(project, { [key]: inp.value }, true);
      });
      row.append(el("label", null, label), inp);
      dates.append(row);
    }
    grid.append(dates);
    const dueBadge = formatDueBadge(project.due_day, project.status === "done");
    if (dueBadge) {
      const hint = el("span", "proj-due " + dueBadge.cls, "截止状态：" + dueBadge.text);
      grid.append(hint);
    }
  }
  propCard.append(grid);
  aside.append(propCard);

  // 3. Goal & Description Card (auto-save on blur)
  const descCard = el("section", "pw-insp-card");
  descCard.append(el("h3", null, "目标与说明"));
  const sumRow = el("div", "pw-prop-row");
  sumRow.append(el("label", null, "一句话目标"));
  const sumInput = el("input");
  sumInput.type = "text";
  sumInput.maxLength = 240;
  sumInput.placeholder = "例如：完成论文核心模块仿真与写作";
  sumInput.value = project.summary || "";
  sumInput.addEventListener("blur", () => {
    const next = sumInput.value.trim();
    if (next !== (project.summary || "")) void quickPatchProject(project, { summary: next }, true);
  });
  sumRow.append(sumInput);

  const contentRow = el("div", "pw-prop-row");
  contentRow.append(el("label", null, "详细说明"));
  const contentArea = el("textarea", "pw-desc-input");
  contentArea.maxLength = 20000;
  contentArea.placeholder = "背景、范围、关键约束或交付标准…";
  contentArea.value = project.content || "";
  const saveDesc = () => {
    if (contentArea.value !== (project.content || "")) {
      void quickPatchProject(project, { content: contentArea.value }, true);
    }
  };
  contentArea.addEventListener("blur", saveDesc);
  contentArea.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); saveDesc(); toast("已保存说明"); }
  });
  contentRow.append(contentArea);
  descCard.append(sumRow, contentRow);
  aside.append(descCard);

  return aside;
}

/* ===== Direct File Upload to Project ===== */
projectFileUpload?.addEventListener("change", async event => {
  const pid = projectFileUpload.dataset.project || activeProjectId;
  const selected = [...event.target.files];
  event.target.value = "";
  if (!pid || !selected.length) return;
  let linked = 0;
  for (const file of selected) {
    if (file.size > 500 * 1024 ** 2) { toast(file.name + " 超过 500 MB"); continue; }
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("folder", "root");
      const res = await api("/upload", { method: "POST", body });
      await api("/workspace/projects/" + pid + "/file/" + res.file.id, { method: "PUT" });
      linked++;
    } catch (error) {
      toast(file.name + "：" + error.message);
    }
  }
  if (linked) {
    await Promise.all([refresh(true), reloadWorkEntries()]);
    toast("已上传并关联 " + linked + " 个云文件");
  }
});

/* ===== Task / Stage / Event / Routine Helper Modals ===== */
function hubCandidates(kind) {
  if (kind === "task") return hubTasks;
  if (kind === "event") return hubEvents;
  if (kind === "note") return workEntries.filter(e => e.kind === "note" && !e.removed);
  return files.filter(f => !f.trashed).map(f => ({ ...f, title: f.name, updated: f.modified }));
}

function hubHint(kind, item) {
  if (kind === "task") return [item.completed ? "已完成" : "待办", item.day || "未排期"].join(" · ");
  if (kind === "event") return item.day + " · " + (item.at_time || "全天");
  if (kind === "file") return folderPath(item.folder) + " · " + formatSize(item.size);
  return noteCategories[item.category] || "笔记";
}

function showHubPicker(project, kind) {
  hubKind = kind;
  $("#picker-title").textContent = "关联" + resourceNames[kind];
  $("#hub-query").value = "";
  projectPickerDialog.dataset.project = project.id;
  if (!projectPickerDialog.open) projectPickerDialog.showModal();
  renderHubOptions();
  $("#hub-query").focus();
  if ((kind === "task" || kind === "event") && !hubTasks.length && !hubEvents.length) {
    void refreshProjectDetailData(project.id);
  }
}

function renderHubOptions() {
  const pid = projectPickerDialog.dataset.project || activeProjectId;
  if (!pid || !hubKind) return;
  const kind = hubKind;
  const linked = new Set(projectRefs.filter(r => r.project === pid && r.kind === kind).map(r => r.target));
  const query = $("#hub-query").value.trim().toLocaleLowerCase("zh-CN");
  const rows = hubCandidates(kind)
    .filter(e => e.title.toLocaleLowerCase("zh-CN").includes(query))
    .sort((a, b) => Number(linked.has(b.id)) - Number(linked.has(a.id)))
    .slice(0, 120)
    .map(entry => {
      const selected = linked.has(entry.id);
      const row = workspaceRow(selected ? "check-square" : "square", entry.title, hubHint(kind, entry), async () => {
        row.disabled = true;
        try {
          await api("/workspace/projects/" + pid + "/" + kind + "/" + entry.id, { method: selected ? "DELETE" : "PUT" });
          await reloadWorkEntries();
          renderHubOptions();
        } catch (error) { toast(error.message); }
        finally { row.disabled = false; }
      });
      row.setAttribute("aria-pressed", String(selected));
      return row;
    });
  $("#hub-options").replaceChildren(...(rows.length ? rows : [emptyLine("没有匹配的" + resourceNames[kind])]));
}

function hubTaskActions(project, task, stages) {
  openForm("安排项目任务", task.title, [
    { name: "stage", label: "阶段 / 里程碑", value: task.stage || "", options: [
      { value: "", label: "未分组" }, ...stages.map(s => ({ value: s.id, label: s.title }))
    ] },
    { name: "board_state", label: "执行阶段", value: task.completed ? "done" : (task.board_state || "todo"),
      options: BOARD_STATE_ORDER.map(v => ({ value: v, label: BOARD_STATE_LABELS[v] })) },
    ...(!task.completed ? [{ name: "next", label: "下一步聚焦", value: project.next_task === task.id ? "yes" : "no",
      options: [{ value: "no", label: "自动选择" }, { value: "yes", label: "设为项目下一步" }] }] : [])
  ], async value => {
    await Promise.all([
      api(projectPath(project) + "/tasks/" + task.id, {
        method: "PATCH",
        body: { stage: value.stage, ...(value.next ? { next: value.next === "yes" } : {}) }
      }),
      api("/agenda/" + task.id, { method: "PATCH", body: { board_state: value.board_state } })
    ]);
    await Promise.all([reloadWorkEntries(), refreshPlanner(false, { includeJournal: false })]);
    await refreshProjectDetailData(project.id);
    toast("已更新任务安排");
  }, "保存");
}

function createHubTask(project, stage = null, boardState = "todo") {
  openForm("新建项目任务", stage?.title || "", [
    { name: "title", label: "任务名称", maxLength: 160 },
    { name: "day", label: "计划日期（选填，填后同步工作台与月历）", type: "date", required: false },
    { name: "due_day", label: "截止日期（选填）", type: "date", required: false }
  ], async value => {
    await api(projectPath(project) + "/tasks", {
      method: "POST",
      body: { ...value, kind: "task", stage: stage?.id || null, board_state: boardState }
    });
    await reloadWorkEntries();
    if (value.day || boardState === "done") await refreshPlanner(false, { includeJournal: false });
    await refreshProjectDetailData(project.id);
    toast("已添加项目任务");
  }, "添加");
}

function createHubEvent(project) {
  openForm("新建项目日程", "", [
    { name: "title", label: "标题", maxLength: 160 },
    { name: "day", label: "日期", type: "date", value: todayKey() },
    { name: "at_time", label: "时间（选填）", type: "time", required: false }
  ], async value => {
    await api(projectPath(project) + "/tasks", { method: "POST", body: { ...value, kind: "event" } });
    await Promise.all([reloadWorkEntries(), refreshPlanner(false, { includeJournal: false })]);
    await refreshProjectDetailData(project.id);
    toast("已添加项目日程");
  }, "添加");
}

function stageResourceField(key, label, value, list) {
  const options = [{ value: "", label: "无" }, ...list.map(item => ({ value: item.id, label: item.title }))];
  if (value && !list.some(item => item.id === value)) options.push({ value, label: "原资料暂不可用" });
  return { name: key, label, value: value || "", options };
}

function editProjectStage(project, stage = null) {
  const path = projectPath(project) + "/stages" + (stage ? "/" + stage.id : "");
  openForm(stage ? "编辑阶段 / 里程碑" : "新建阶段或里程碑", "", [
    { name: "title", label: "名称", value: stage?.title || "", maxLength: 120 },
    { name: "kind", label: "类型", value: stage?.kind || "milestone",
      options: [{ value: "milestone", label: "里程碑" }, { value: "group", label: "任务分组" }] },
    { name: "due_day", label: "目标日期（选填）", type: "date", required: false, value: stage?.due_day || "" },
    stageResourceField("note_id", "关联成果笔记", stage?.note_id, hubCandidates("note")),
    stageResourceField("file_id", "关联成果文件", stage?.file_id, hubCandidates("file"))
  ], async value => {
    await api(path, { method: stage ? "PATCH" : "POST", body: value });
    await reloadWorkEntries();
    toast(stage ? "已更新阶段" : "已新建阶段");
  }, "保存");
  const kindSel = $("#dialog-field-kind");
  const toggle = () => {
    for (const name of ["due_day", "note_id", "file_id"]) {
      $("#dialog-field-" + name).hidden = $("[for=dialog-field-" + name + "]").hidden = kindSel.value === "group";
    }
  };
  kindSel.addEventListener("change", toggle);
  toggle();
  if (stage) {
    const remove = el("button", "text-button destructive", "删除此阶段");
    remove.type = "button";
    remove.onclick = () => {
      openForm("删除阶段", "该阶段下的任务会移至「未分组」。", [], async () => {
        await api(path, { method: "DELETE" });
        await reloadWorkEntries();
        toast("已删除阶段");
      }, "删除", true);
    };
    $("#dialog-fields").append(remove);
  }
}

/* ===== Routine (长期计划) Weekly Matrix preserved & upgraded ===== */
function routineSection(project, routine) {
  const section = el("section", "habit-panel");
  const header = el("div", "dialog-heading");
  header.append(
    el("h3", null, "本周重复打卡"),
    el("span", "hub-muted", shortProjectDay(routine.week_start) + " – " + shortProjectDay(routine.week_end)),
    iconButton("plus", "新增每周事项", () => editRoutineRule(project))
  );
  section.append(header);
  const progress = el("div", "habit-progress");
  progress.append(
    el("strong", null, routine.week.filter(item => item.completed).length + " / " + routine.week.length),
    el("span", "hub-muted", "次已完成")
  );
  section.append(progress);
  if (routine.next) {
    const next = el("button", "habit-next");
    next.type = "button";
    next.append(el("small", null, "下次"), el("span", null, routine.next.title), el("time", null, shortProjectDay(routine.next.day)));
    next.onclick = () => openWorkTarget({ kind: "task", id: routine.next.id });
    section.append(next);
  }
  const visibleRules = routine.rules.filter(rule => !rule.archived || routine.week.some(item => item.routine_id === rule.id));
  for (const rule of visibleRules) section.append(routineRuleRow(project, rule, routine));
  if (!visibleRules.length) section.append(el("p", "empty-line", "添加每周事项，选好星期后会自动同步到月历与工作台。"));
  const actions = el("div", "habit-footer");
  const journal = iconButton("book", "打开今日记录", () => showPage("journal", true, true, todayKey()), "text-button");
  journal.append(document.createTextNode("每日记录"));
  const task = iconButton("plus", "添加单次待办", () => createHubTask(project), "text-button");
  task.append(document.createTextNode("单次待办"));
  actions.append(journal, task);
  section.append(actions);
  return section;
}

function routineRuleRow(project, rule, routine) {
  const row = el("section", "habit-rule");
  const byDay = new Map(routine.week.filter(item => item.routine_id === rule.id).map(item => [item.routine_day, item]));
  const heading = el("div", "habit-rule-head");
  heading.append(el("h4", null, rule.title));
  if (!rule.active) heading.append(el("small", "hub-muted", rule.archived ? "已归档" : "已暂停"));
  if (!rule.archived) heading.append(iconButton("more", "编辑重复事项", () => editRoutineRule(project, rule)));
  const week = el("div", "habit-week");
  for (let i = 0; i < 7; i++) {
    const day = nextDay(routine.week_start, i);
    const occ = byDay.get(day);
    const cell = el("div", "habit-day");
    cell.append(el("small", null, "一二三四五六日"[i]));
    if (occ) {
      const check = iconButton("check", (occ.completed ? "取消完成 " : "完成 ") + rule.title + " " + day, () => {
        void runProjectMutation(() => api("/agenda/" + occ.id, { method: "PATCH", body: { completed: !occ.completed } }), { calendar: true });
      }, "task-check");
      check.setAttribute("aria-pressed", String(Boolean(occ.completed)));
      check.disabled = Boolean(rule.archived) || (occ.day || day) > todayKey() && !occ.completed;
      cell.append(check);
    } else {
      cell.append(el("span", "habit-off"));
    }
    week.append(cell);
  }
  row.append(heading, week);
  return row;
}

function editRoutineRule(project, rule = null) {
  const path = projectPath(project) + "/routine" + (rule ? "/" + rule.id : "");
  openForm(rule ? "编辑每周事项" : "新增每周事项", "", [
    { name: "title", label: "名称", value: rule?.title || "", maxLength: 160 },
    { name: "at_time", label: "时间（选填）", type: "time", required: false, value: rule?.at_time || "" },
    { name: "active", label: "状态", value: rule && !rule.active ? "paused" : "active",
      options: [{ value: "active", label: "启用" }, { value: "paused", label: "暂停" }] }
  ], async value => {
    const weekdays = $$("input:checked", $("#repeat-days")).reduce((mask, input) => mask | Number(input.value), 0);
    await api(path, { method: rule ? "PATCH" : "POST", body: { ...value, weekdays, active: value.active === "active" } });
    await refreshPlanner(false, { includeJournal: false });
    await refreshProjectDetailData(project.id);
  }, "保存");
  const days = el("fieldset", "repeat-days");
  days.id = "repeat-days";
  days.append(el("legend", null, "每周重复"));
  for (let i = 0; i < 7; i++) {
    const label = el("label");
    const input = el("input");
    input.type = "checkbox";
    input.value = String(1 << i);
    input.checked = Boolean((rule?.weekdays || 0) & (1 << i));
    label.append(input, el("span", null, "一二三四五六日"[i]));
    days.append(label);
  }
  $("#dialog-fields").append(days);
  if (rule) {
    const remove = el("button", "text-button destructive", "归档重复事项");
    remove.type = "button";
    remove.onclick = () => {
      openForm("归档重复事项", "已完成的记录会保留，接下来的待办将取消。", [], async () => {
        await api(path, { method: "DELETE" });
        await refreshPlanner(false, { includeJournal: false });
        await refreshProjectDetailData(project.id);
      }, "归档", true);
    };
    $("#dialog-fields").append(remove);
  }
}

/* ===== Event Wiring ===== */
for (const btn of $$("[data-project-view]")) {
  btn.addEventListener("click", () => {
    projectLobbyView = btn.dataset.projectView;
    workspacePreferences.set("projectLobbyView", projectLobbyView);
    renderProjectList();
  });
}
for (const btn of $$("[data-project-filter]")) {
  btn.addEventListener("click", () => {
    projectLobbyFilter = btn.dataset.projectFilter;
    workspacePreferences.set("projectLobbyFilter", projectLobbyFilter);
    renderProjectList();
  });
}
for (const btn of $$("[data-project-mode]")) {
  btn.addEventListener("click", () => {
    projectMode = btn.dataset.projectMode;
    renderProjectList();
  });
}
$("#project-prio-high")?.addEventListener("click", () => {
  projectLobbyHighOnly = !projectLobbyHighOnly;
  renderProjectList();
});
$("#project-sort")?.addEventListener("change", event => {
  projectLobbySort = event.target.value;
  workspacePreferences.set("projectLobbySort", projectLobbySort);
  renderProjectList();
});
$("#project-search")?.addEventListener("input", event => {
  if (!event.isComposing) { projectSearchTerm = event.target.value; renderProjectList(); }
});
$("#project-search")?.addEventListener("compositionend", event => {
  projectSearchTerm = event.target.value;
  renderProjectList();
});
$("#picker-done")?.addEventListener("click", () => projectPickerDialog.close());
$("#hub-query")?.addEventListener("input", renderHubOptions);
projectPickerDialog?.addEventListener("close", () => { hubKind = null; });
$("#form-dialog")?.addEventListener("close", () => {
  if (activeProjectId && activePage === "projects" && !projectWorkspaceEl.hidden) {
    void refreshProjectDetailData(activeProjectId);
  }
});
$("#project-bookmarks-dialog")?.addEventListener("close", () => {
  if (activeProjectId && activePage === "projects" && !projectWorkspaceEl.hidden) {
    const p = workEntries.find(e => e.id === activeProjectId);
    if (p) renderProjectWorkspace(p);
  }
});

document.addEventListener("workspace:page", event => {
  if (event.detail.page === "projects") syncProjectRoute();
});
document.addEventListener("workspace:reset", () => {
  projectStages = [];
  projectRefs = [];
  projectUpdates = [];
  hubTasks = [];
  hubEvents = [];
  hubRoutine = null;
  activeProjectId = null;
  hubKind = null;
  projectSearchTerm = "";
  if ($("#project-search")) $("#project-search").value = "";
  projectWorkspaceEl.hidden = true;
  projectWorkspaceEl.replaceChildren();
  projectLobby.hidden = false;
  $("#hub-options")?.replaceChildren();
});
