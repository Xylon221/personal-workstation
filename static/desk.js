"use strict";

const plannerTimeZone = "Asia/Shanghai";
const plannerDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: plannerTimeZone, year: "numeric", month: "2-digit", day: "2-digit"
});
const longDate = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "UTC", year: "numeric", month: "long", day: "numeric", weekday: "long"
});
const dashboardDate = new Intl.DateTimeFormat("zh-CN", {timeZone:"UTC",month:"long",day:"numeric",weekday:"long"});
const monthFormat = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "UTC", year: "numeric", month: "long"
});
const versionDate = new Intl.DateTimeFormat("zh-CN", {
  timeZone: plannerTimeZone, dateStyle: "medium", timeStyle: "short"
});

function todayKey() {
  const parts = Object.fromEntries(plannerDate.formatToParts(new Date()).map(part => [part.type, part.value]));
  return [parts.year, parts.month, parts.day].join("-");
}

function dayAsDate(day) { return new Date(day + "T12:00:00Z"); }
function dateKey(value) { return value.toISOString().slice(0, 10); }
function monthOf(day) { return day.slice(0, 7) + "-01"; }
function nextDay(day, offset) {
  const value = dayAsDate(day);
  value.setUTCDate(value.getUTCDate() + offset);
  return dateKey(value);
}
function monthDays(start) {
  const offset = (dayAsDate(start).getUTCDay() + 6) % 7;
  const first = nextDay(start, -offset);
  const date = dayAsDate(start);
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  const total = Math.max(35,Math.ceil((offset + date.getUTCDate())/7)*7);
  return Array.from({length:total}, (_, index) => nextDay(first, index));
}

const workPages = ["desk", "calendar", "projects", "journal", "notes", "cloud", "bookmarks"];
let activePage = "desk";
let selectedDay = todayKey();
let monthStart = monthOf(selectedDay);
let items = [];
let todayExpanded = false;
let plannerRequest = 0;
let draggedItem = null;
let noteRevision = 0;
let noteContent = "";
let pendingNote = null;
let noteSaving = false;
let noteTimer;
let currentWeatherCity = null;
let weatherRequest = 0;
let weatherFetched = 0;
let weatherFetchDay = "";
let cachedWeather = null;
let journalCityReading = null;
let cityRequest = 0;
let versionFile = null;
let versionRequest = 0;
let journalDates = new Set();
let journalDateRequest = 0;
let lastPlannerSignature = "";
let lastJournalDatesKey = "";

function pageFromHash() {
  const slug = location.hash.slice(1).split("/")[0];
  if (!slug || slug === "home") return "home";
  return workPages.includes(slug) ? slug : "home";
}

function journalDayFromHash() {
  const day = /^#journal\/(\d{4}-\d{2}-\d{2})$/.exec(location.hash)?.[1];
  if (!day || day < "0001-01-01") return todayKey();
  const candidate = dayAsDate(day);
  return Number.isNaN(candidate.getTime()) || dateKey(candidate) !== day ? todayKey() : day;
}

function showPage(page, updateHash=true, focus=false, day=null) {
  if (!workPages.includes(page)) return;
  const previous = activePage;
  if (page!==previous && !$("#workspace").hidden) rememberPageScroll(previous);
  activePage = page;
  for (const section of workPages) {
    $("#" + section + "-view").hidden = section !== page;
  }
  $$(":is(.workspace-nav,.mobile-work-nav,.more-work-nav) [data-page]").forEach(button => {
    if (button.dataset.page === page) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  const journalDay = page === "journal" ? day || (updateHash ? todayKey() : journalDayFromHash()) : null;
  const projectSlug = page === "projects" && !updateHash && typeof projectIdFromHash === "function" ? projectIdFromHash() : null;
  const hash = "#" + page + (journalDay ? "/" + journalDay : projectSlug ? "/" + projectSlug : "");
  if (updateHash && location.hash !== hash) history.pushState(null, "", hash);
  workspacePreferences.set("page", hash);
  if (page === "projects" && updateHash && typeof closeProjectWorkspace === "function" && activeProjectId) {
    closeProjectWorkspace(false);
  }
  if (journalDay) openJournal(journalDay);
  document.dispatchEvent(new CustomEvent("workspace:page", {detail:{page}}));
  if (focus) {
    $((page === "notes" ? "#notes-page" : "#" + page) + "-title")?.focus({preventScroll:true});
  }
  if (page === "calendar") {
    if (day && journalValidDay(day)) {
      selectedDay = day;
      monthStart = monthOf(day);
      workspacePreferences.set("calendarDay",day);
    }
    renderCalendar();
    if (updateHash) refreshPlanner(true);
  }
  if (page!==previous || focus) restorePageScroll(page,!day);
}

function pageScroller(page) {
  if (!deskFitsViewport.matches) return window;
  const selectors = {calendar:"#day-items",cloud:".files-body",projects:"#project-list",
    bookmarks:"#bookmark-results-list",notes:".note-reading",journal:"#journal-view"};
  return $(selectors[page] || "#desk-view");
}

function rememberPageScroll(page) {
  workspacePreferences.set("scroll:"+page,Math.round(pageScroller(page).scrollTop ?? window.scrollY));
}

function restorePageScroll(page,restore=true) {
  requestAnimationFrame(()=>{
    if (activePage===page) pageScroller(page).scrollTo({top:restore ? workspacePreferences.get("scroll:"+page,0) : 0,behavior:"instant"});
  });
}

$$("[data-page]").forEach(button => button.addEventListener("click", () => showPage(button.dataset.page, true, true)));
$(".skip-link").addEventListener("click", event => {
  event.preventDefault();
  $("#main-content").focus();
});

function resetDesk() {
  plannerRequest++;
  weatherRequest++;
  cityRequest++;
  versionRequest++;
  journalDateRequest++;
  items = [];
  todayExpanded = false;
  journalDates.clear();
  renderDeskExcerpt({});
  lastPlannerSignature = "";
  lastJournalDatesKey = "";
  resetJournal();
  draggedItem = null;
  noteRevision = 0;
  noteContent = "";
  pendingNote = null;
  noteSaving = false;
  clearTimeout(noteTimer);
  currentWeatherCity = null;
  weatherFetched = 0;
  weatherFetchDay = "";
  cachedWeather = null;
  journalCityReading = null;
  versionFile = null;
  selectedDay = todayKey();
  monthStart = monthOf(selectedDay);
  for (const id of ["today-tasks", "upcoming-items", "month-grid", "day-items", "versions-list", "city-results"]) {
    $("#" + id).replaceChildren();
  }
  delete $("#month-grid").dataset.month;
  $("#note-text").value = "";
  if ($("#quick-note-dialog-text")) $("#quick-note-dialog-text").value = "";
  updateQuickNoteMeta();
  $("#reload-note").hidden = true;
  $("#note-status").textContent = "";
  $("#save-note").disabled = true;
  for (const id of ["today-tasks", "attention-items", "work-summary"]) {
    $("#"+id).replaceChildren(el("div","work-skeleton"));
  }
  $("#day-summary").textContent = "";
  $("#planner-warning").hidden = true;
  $("#calendar-status").hidden = true;
  $("#upcoming-count").textContent = "";
  renderJournalStatus();
  renderWeatherEmpty();
  document.dispatchEvent(new Event("workspace:reset"));
}

async function refreshPlanner(quiet=false, { includeJournal=true }={}) {
  if (!csrf || mandatoryPassword) return;
  const requestId = ++plannerRequest;
  const days = monthDays(monthStart);
  const today = todayKey();
  const query = new URLSearchParams({start:days[0], end:days.at(-1), today});
  if (includeJournal) refreshJournalDates(days);
  try {
    const data = await api("/planner?" + query);
    if (!csrf || requestId !== plannerRequest) return;
    const sig = today + "|" + JSON.stringify(data.items);
    const itemsChanged = sig !== lastPlannerSignature;
    items = data.items;
    syncQuickNote(data.note);
    let city = null;
    if (data.weather?.content) {
      try { city = JSON.parse(data.weather.content); } catch {}
    }
    if (city && (!sameCity(city, currentWeatherCity) || weatherFetchDay !== today || Date.now() - weatherFetched > 20*60*1000)) {
      updateWeather(city);
    }
    $("#planner-warning").hidden = true;
    $("#calendar-status").hidden = true;
    if (itemsChanged || !quiet) {
      lastPlannerSignature = sig;
      renderAgenda();
    }
  } catch (error) {
    if (!quiet && csrf && requestId === plannerRequest) {
      for (const id of ["planner-warning", "calendar-status"]) {
        $("#" + id).textContent = "暂时无法读取待办和日程。请刷新重试。";
        $("#" + id).hidden = false;
      }
      for (const id of ["today-tasks", "attention-items", "work-summary"]) {
        const target = $("#"+id);
        if ($(".work-skeleton",target)) target.replaceChildren(
          iconButton("restore","重新读取",()=>refreshPlanner())
        );
      }
    }
  }
}

function renderAgenda() {
  renderDayDashboard();
  if (!$("#calendar-view").hidden) renderCalendar();
}

async function refreshJournalDates(days) {
  const requestId = ++journalDateRequest;
  const today = todayKey();
  const ranges = [[days[0], days.at(-1)]];
  if (!days.includes(today) || days[0]>nextDay(today,-6)) ranges.push([nextDay(today,-6),today]);
  try {
    const replies = await Promise.all(ranges.map(([start,end]) =>
      api("/journal?" + new URLSearchParams({start,end}))));
    if (!csrf || requestId !== journalDateRequest) return;
    const nextDates = [...new Set(replies.flatMap(result=>result.dates))];
    const entry = replies.find(result=>result.today)?.today;
    if (entry) renderDeskExcerpt(entry);
    const nextKey = today + "|" + nextDates.join(",");
    journalDates = new Set(nextDates);
    if (nextKey !== lastJournalDatesKey) {
      lastJournalDatesKey = nextKey;
      renderJournalStatus();
    }
  } catch {
    // Calendar and the workbench stay usable while the record markers retry.
  }
}

function renderDeskExcerpt(entry) {
  const text = [entry.body,entry.events,entry.reflection,entry.goals,entry.notes,entry.exercise].find(v=>v?.trim());
  const excerpt = $("#journal-excerpt");
  excerpt.textContent = text?.trim().slice(0,140) || "";
  excerpt.hidden = !text;
  $("#desk-journal-action").title = entry.updated ? "最后编辑 "+versionDate.format(new Date(entry.updated*1000)) : "";
}

function renderJournalStatus() {
  const days = Array.from({length:7},(_,i)=>nextDay(todayKey(),i-6));
  const week = $("#journal-week");
  week.replaceChildren(...days.map(day=>{
    const label = "日一二三四五六"[dayAsDate(day).getUTCDay()];
    const button = el("button",journalDates.has(day) ? "recorded" : "",label);
    button.title = day + (journalDates.has(day) ? " 已记录" : " 未记录");
    button.setAttribute("aria-label",button.title);
    button.onclick = ()=>showPage("journal",true,true,day);
    return button;
  }));
  week.append(el("span",null,"近 7 天 · "+days.filter(day=>journalDates.has(day)).length+" 天"));
  const saved = journalDates.has(todayKey());
  $("#desk-journal-status").textContent = saved ? "今天已记录" : "";
  $("#desk-journal-action").textContent = saved ? "继续写今天的记录" : "写今日记录";
  for (const cell of $$(".month-cell")) renderJournalMark(cell);
  updateDayJournalButton();
}

function renderJournalMark(cell) {
  const day = cell.dataset.day;
  const saved = journalDates.has(day);
  const mark = $(".journal-day-mark", cell);
  if (saved && !mark) {
    const indicator = el("span", "journal-day-mark");
    indicator.setAttribute("aria-hidden", "true");
    indicator.innerHTML = icon("book");
    cell.append(indicator);
  }
  if (!saved) mark?.remove();
  const number = $(".day-number", cell);
  number.setAttribute("aria-label", number.dataset.dateLabel + (saved ? "，已写每日记录" : ""));
}

function updateDayJournalButton() {
  $("#day-journal-label").textContent = journalDates.has(selectedDay) ? "打开当天记录" : "写当天记录";
}

document.addEventListener("journal:saved", event => {
  journalDateRequest++;
  const {day, saved=true} = event.detail;
  if (day===todayKey() && event.detail.record) renderDeskExcerpt(event.detail.record);
  if (saved) journalDates.add(day);
  else journalDates.delete(day);
  lastJournalDatesKey = todayKey() + "|" + [...journalDates].sort().join(",");
  renderJournalStatus();
});
document.addEventListener("journal:date", event => {
  if (activePage === "journal") {
    const hash = "#journal/" + event.detail.day;
    history.replaceState(null, "", hash);
    workspacePreferences.set("page", hash);
    rememberWorkVisit("journal", event.detail.day);
  }
});
$("#desk-journal-open").addEventListener("click", () => showPage("journal", true, true));
$("#day-journal").addEventListener("click", () => showPage("journal", true, true, selectedDay));

function emptyLine(message) { return el("p", "empty-line", message); }

function linkedFile(item) {
  return item.file_id && item.file_name && files.find(file => file.id === item.file_id && !file.trashed);
}

function parseQuickAgenda(raw, baseDay = todayKey()) {
  let text = raw.trim();
  let day = baseDay;
  let dayLabel = "";
  let at_time = "";
  let important = false;
  if (/(?:^|\s)[!！]+$|[!！]+$/.test(text)) {
    important = true;
    text = text.replace(/\s*[!！]+$/, "").trim();
  } else if (/^[!！]+\s*/.test(text)) {
    important = true;
    text = text.replace(/^[!！]+\s*/, "").trim();
  }
  const timeMatch = text.match(/(?:^|\s)([01]?\d|2[0-3])[:：]([0-5]\d)(?=\s|$)/);
  if (timeMatch) {
    at_time = timeMatch[1].padStart(2, "0") + ":" + timeMatch[2];
    text = (text.slice(0, timeMatch.index) + " " + text.slice(timeMatch.index + timeMatch[0].length)).trim();
  }
  const relMap = { "今天": 0, "明天": 1, "后天": 2, "大后天": 3 };
  const relMatch = text.match(/(?:^|\s)(今天|明天|后天|大后天)(?=\s|$)/);
  if (relMatch) {
    day = nextDay(todayKey(), relMap[relMatch[1]]);
    dayLabel = relMatch[1];
    text = (text.slice(0, relMatch.index) + " " + text.slice(relMatch.index + relMatch[0].length)).trim();
  } else {
    const wdMatch = text.match(/(?:^|\s)(下)?(?:周|星期)([一二三四五六日天])(?=\s|$)/);
    if (wdMatch) {
      const map = { "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "日": 7, "天": 7 };
      const targetDow = map[wdMatch[2]];
      const today = todayKey();
      const todayDow = ((dayAsDate(today).getUTCDay() + 6) % 7) + 1;
      let delta = targetDow - todayDow;
      if (wdMatch[1] === "下") delta += 7;
      else if (delta < 0) delta += 7;
      day = nextDay(today, delta);
      dayLabel = wdMatch[0].trim();
      text = (text.slice(0, wdMatch.index) + " " + text.slice(wdMatch.index + wdMatch[0].length)).trim();
    } else {
      const mdMatch = text.match(/(?:^|\s)(\d{1,2})(?:月(\d{1,2})[日号]?|-(\d{1,2}))(?=\s|$)/);
      if (mdMatch) {
        const m = Number(mdMatch[1]), d = Number(mdMatch[2] || mdMatch[3]);
        if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
          const today = todayKey();
          let year = Number(today.slice(0, 4));
          let cand = `${year}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
          if (journalValidDay(cand)) {
            if (cand < today) {
              const nextY = `${year + 1}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
              if (journalValidDay(nextY)) cand = nextY;
            }
            day = cand;
            dayLabel = `${m}月${d}日`;
            text = (text.slice(0, mdMatch.index) + " " + text.slice(mdMatch.index + mdMatch[0].length)).trim();
          }
        }
      }
    }
  }
  const title = text.replace(/\s{2,}/g, " ").trim() || raw.trim();
  const badges = [];
  if (dayLabel && day !== baseDay) badges.push({ label: dayLabel, urgent: false });
  if (at_time) badges.push({ label: at_time, urgent: false });
  if (important) badges.push({ label: "重要", urgent: true });
  return { title, day, at_time, important, badges };
}

async function deleteAgendaItem(item) {
  await api("/agenda/" + item.id, { method: "DELETE" });
  await refreshPlanner(false, { includeJournal: false });
  toast("条目已删除", async () => {
    await api("/agenda/" + item.id + "/restore", { method: "POST" });
    await refreshPlanner(false, { includeJournal: false });
  });
}

function openAgendaContextMenu(item, contextEvent) {
  $$(".file-menu").forEach(m => m.remove());
  const today = todayKey();
  const tomorrow = nextDay(today, 1);
  const menu = el("div", "file-menu context-menu");
  function add(label, symbol, fn, red = false) {
    const b = el("button", red ? "red" : "");
    b.type = "button";
    b.innerHTML = icon(symbol);
    b.append(document.createTextNode(label));
    b.addEventListener("click", () => {
      menu.remove();
      void Promise.resolve(fn()).catch(err => toast(err.message));
    });
    menu.append(b);
  }
  if (item.kind === "task") {
    add(item.completed ? "重新打开" : "标记完成", "check", () => changeAgenda(item.id, { completed: !item.completed }));
  }
  add(item.important ? "取消重要标记" : "标记为重要", "flag", () => changeAgenda(item.id, { important: !item.important }));
  if (item.day !== today) {
    add("移到今天", "calendar", async () => {
      const prev = item.day;
      if (await changeAgenda(item.id, { day: today })) {
        toast("已移到今天", () => changeAgenda(item.id, { day: prev }));
      }
    });
  }
  if (item.day !== tomorrow) {
    add("推迟到明天", "right", async () => {
      const prev = item.day;
      if (await changeAgenda(item.id, { day: tomorrow })) {
        toast("已推迟到明天", () => changeAgenda(item.id, { day: prev }));
      }
    });
  }
  add("编辑详情", "edit", () => editAgenda(item));
  add("删除条目", "trash", () => deleteAgendaItem(item), true);
  document.body.append(menu);
  const rect = menu.getBoundingClientRect();
  menu.style.left = Math.max(8, Math.min(contextEvent.clientX, window.innerWidth - rect.width - 10)) + "px";
  menu.style.top = Math.max(8, Math.min(contextEvent.clientY, window.innerHeight - rect.height - 10)) + "px";
  menu.addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); menu.remove(); } });
  $("button", menu)?.focus();
}

function agendaRow(item, showDate=false, region="date") {
  const row = el("div", "agenda-row" + (item.completed ? " completed" : ""));
  row.dataset.agenda = item.id;
  if (item.kind === "task") {
    const check = iconButton("check", item.completed ? "重新打开「" + item.title + "」" : "完成「" + item.title + "」",
      async () => {
        check.disabled = true;
        const changed = await changeAgenda(item.id, {completed:!item.completed});
        check.disabled = false;
        const updated = document.getElementById(check.id);
        if (updated && updated.offsetParent) {
          if (changed && !item.completed) updated.classList.add("just-completed");
          updated.focus();
        }
        if (changed && !item.completed) toast("已完成",async()=>{
          await api("/agenda/" + item.id,{method:"PATCH",body:{completed:false}});
          await refreshPlanner(false, { includeJournal: false });
        });
      }, "task-check");
    check.id = "task-" + region + "-" + item.id;
    check.setAttribute("aria-pressed", String(Boolean(item.completed)));
    row.append(check);
  } else {
    const marker = el("span", "event-mark");
    marker.innerHTML = icon("calendar");
    row.append(marker);
  }
  const titleButton = el("button", "agenda-label");
  titleButton.type = "button";
  const title = el("strong", "agenda-title", item.title);
  const details = [
    showDate ? item.day.slice(5).replace("-", "月") + "日" : "",
    item.at_time || (item.kind === "event" ? "全天" : ""),
    item.kind === "task" && !item.completed && !item.routine_day && item.day && item.day < todayKey() ? "已逾期" : ""
  ].filter(Boolean).join(" · ");
  titleButton.append(title);
  if (details) titleButton.append(el("small", null, details));
  titleButton.addEventListener("click", () => editAgenda(item));
  row.append(titleButton);
  const pTag = typeof projectTagForAgenda === "function" ? projectTagForAgenda(item) : null;
  if (pTag) row.append(pTag);
  if (item.important) {
    const mark = el("span","agenda-important");
    mark.innerHTML = icon("flag");
    mark.title = "重要";
    mark.setAttribute("role","img");
    mark.setAttribute("aria-label","重要");
    row.append(mark);
  }
  const quick = el("div", "agenda-quick-actions");
  const flagBtn = iconButton("flag", item.important ? "取消重要" : "标记重要", () => {
    void changeAgenda(item.id, { important: !item.important });
  });
  flagBtn.setAttribute("aria-pressed", String(Boolean(item.important)));
  quick.append(flagBtn);
  const today = todayKey();
  if (item.kind === "task" && !item.completed) {
    if (item.day < today) {
      quick.append(iconButton("calendar", "移到今天", async () => {
        const prev = item.day;
        if (await changeAgenda(item.id, { day: today })) toast("已移到今天", () => changeAgenda(item.id, { day: prev }));
      }));
    } else if (item.day === today) {
      quick.append(iconButton("right", "推迟到明天", async () => {
        const prev = item.day;
        if (await changeAgenda(item.id, { day: nextDay(today, 1) })) toast("已推迟到明天", () => changeAgenda(item.id, { day: prev }));
      }));
    }
  }
  row.append(quick);
  const file = linkedFile(item);
  if (file) row.append(iconButton("link", "打开关联文件 " + file.name, () => openPreview(file)));
  row.addEventListener("contextmenu", event => {
    event.preventDefault();
    event.stopPropagation();
    openAgendaContextMenu(item, event);
  });
  return row;
}

function renderDayDashboard() {
  const today = todayKey();
  $("#desk-date").textContent = dashboardDate.format(dayAsDate(today));
  const todayItems = items.filter(item=>item.day===today);
  const tasks = todayItems.filter(item=>item.kind==="task");
  const incomplete = tasks.filter(item=>!item.completed);
  const scheduled = todayItems.sort((a,b) => a.completed - b.completed || Number(Boolean(b.important)) - Number(Boolean(a.important)) || a.at_time.localeCompare(b.at_time));
  setDeskPreview("today-tasks",scheduled,(item,expanded)=>
    agendaRow(item,false,expanded ? "today-all" : "today"),"今天还没有安排");
  const attention = items.filter(item=>item.kind==="task" && !item.completed &&
    (!item.routine_day && item.day && item.day<today || (item.important && item.day>today)));
  const overdueTasks = attention.filter(item => item.day < today);
  const rescheduleBtn = $("#attention-reschedule");
  if (rescheduleBtn) {
    rescheduleBtn.hidden = overdueTasks.length === 0;
    rescheduleBtn.onclick = async () => {
      rescheduleBtn.disabled = true;
      try {
        await Promise.all(overdueTasks.map(t => api("/agenda/" + t.id, { method: "PATCH", body: { day: today } })));
        await refreshPlanner(false, { includeJournal: false });
        toast("已将 " + overdueTasks.length + " 项逾期待办移至今天");
      } catch (err) { toast(err.message); }
      finally { rescheduleBtn.disabled = false; }
    };
  }
  setDeskPreview("attention-items",attention,(item,expanded)=>
    agendaRow(item,true,expanded ? "attention-all" : "attention"),"暂无待处理事项");
  const attentionPanel = moduleNodes.get("attention");
  attentionPanel.dataset.urgent = String(overdueTasks.length > 0);
  attentionPanel.classList.toggle("module-empty",!attention.length);
  $("#attention-count").textContent = attention.length || "";
  $(".attention-icon").innerHTML = icon(attention.length ? "flag" : "check");
  renderDailySummary(tasks.filter(item=>item.completed), incomplete);

  const horizon = nextDay(today,14);
  const upcoming = items.filter(item => item.kind === "event" && item.day > today && (item.day <= horizon || item.important));
  $("#upcoming-count").textContent = upcoming.length ? upcoming.length + " 项" : "";
  setDeskPreview("upcoming-items",upcoming,(item,expanded)=>
    agendaRow(item,true,expanded ? "upcoming-all" : "upcoming"),"近期没有日程");
}

const captureHint = $("#dashboard-capture-hint");
function updateCaptureHint(raw) {
  if (!captureHint) return;
  const trimmed = raw.trim();
  if (!trimmed) { captureHint.hidden = true; captureHint.replaceChildren(); return; }
  const parsed = parseQuickAgenda(trimmed, todayKey());
  if (!parsed.badges.length) { captureHint.hidden = true; captureHint.replaceChildren(); return; }
  captureHint.hidden = false;
  captureHint.replaceChildren(
    el("span", null, "将创建："),
    ...parsed.badges.map(b => el("span", "capture-pill" + (b.urgent ? " urgent" : ""), b.label))
  );
}

async function submitQuickCapture(form, baseDay) {
  const input = form.elements.title;
  const value = input.value;
  const raw = value.trim();
  if (!raw) { input.setCustomValidity("请输入待办名称"); input.reportValidity(); return; }
  const submit = $('button[type="submit"]', form);
  if (submit.disabled) return;
  submit.disabled = true;
  try {
    const parsed = parseQuickAgenda(raw, baseDay);
    await api("/agenda", {
      method: "POST",
      body: { title: parsed.title, day: parsed.day, at_time: parsed.at_time, important: parsed.important, kind: "task" }
    });
    if (input.value === value) input.value = "";
    if (form.id === "dashboard-capture") updateCaptureHint("");
    await refreshPlanner(false, { includeJournal: false });
    const extra = parsed.badges.length ? "（" + parsed.badges.map(b => b.label).join(" · ") + "）" : "";
    toast("已添加待办" + extra);
  } catch (error) { toast(error.message); }
  finally { submit.disabled = false; }
}

$("#dashboard-capture").addEventListener("submit", event => {
  event.preventDefault();
  void submitQuickCapture(event.currentTarget, todayKey());
});
$("#dashboard-capture input").addEventListener("input", event => {
  event.target.setCustomValidity("");
  updateCaptureHint(event.target.value);
});
$("#day-capture")?.addEventListener("submit", event => {
  event.preventDefault();
  void submitQuickCapture(event.currentTarget, selectedDay);
});
$("#day-capture input")?.addEventListener("input", event => event.target.setCustomValidity(""));

function deskFileRow(file) {
  const button = el("button", "desk-file");
  const mark = el("span", "section-icon " + file.kind);
  if (file.thumbnail) {
    const thumbnail = el("img");
    thumbnail.loading = "lazy";
    thumbnail.decoding = "async";
    thumbnail.alt = "";
    thumbnail.width = 32;
    thumbnail.height = 32;
    thumbnail.addEventListener("error",()=>mark.innerHTML=icon(kindIcons[file.kind]),{once:true});
    thumbnail.src = file.thumbnail;
    mark.append(thumbnail);
  } else mark.innerHTML = icon(kindIcons[file.kind]);
  const detail = el("span", "desk-file-text");
  detail.append(el("strong",null,file.name),el("small",null,[file.starred ? "星标" : "",formatSize(file.size)].filter(Boolean).join(" · ")));
  button.append(mark, detail);
  button.title = file.name;
  button.addEventListener("click", () => openPreview(file));
  return button;
}

function renderCalendar() {
  const today = todayKey();
  const grid = $("#month-grid");
  const previousMonth = grid.dataset.month;
  const focusDay = document.activeElement?.matches(".day-number") ? document.activeElement.closest(".month-cell").dataset.day : null;
  $("#calendar-month").textContent = monthFormat.format(dayAsDate(monthStart));
  const byDate = new Map();
  items.forEach(item => {
    if (item.routine_id || item.routine_day) return;
    if (!byDate.has(item.day)) byDate.set(item.day,[]);
    byDate.get(item.day).push(item);
  });
  const tiles = monthDays(monthStart).map(day => {
    const dayItems = byDate.get(day) || [];
    const cell = el("div","month-cell");
    cell.dataset.day = day;
    cell.classList.toggle("outside", monthOf(day) !== monthStart);
    cell.classList.toggle("is-selected", day === selectedDay);
    const number = el("button","day-number",String(Number(day.slice(8))));
    number.type = "button";
    number.dataset.dateLabel = longDate.format(dayAsDate(day)) + "，" + dayItems.length + " 个条目";
    number.setAttribute("aria-pressed", String(day === selectedDay));
    if (day === today) number.setAttribute("aria-current","date");
    number.addEventListener("click", () => selectDay(day,true));
    cell.addEventListener("click",event=>{if(event.target===cell) selectDay(day,true);});
    cell.append(number);
    dayItems.slice(0,2).forEach(item => {
      const chip = el("button","calendar-chip " + item.kind + (item.completed ? " completed" : ""));
      const metric = el("span","calendar-kind",item.kind==="event" ? (item.at_time || "全天") : undefined);
      if (item.kind==="task") metric.innerHTML = icon(item.completed ? "check-square" : "square");
      chip.append(metric,el("span","calendar-chip-title",item.title));
      chip.title = item.title;
      chip.setAttribute("aria-label",(item.kind==="task" ? "待办" : "日程，"+(item.at_time||"全天"))+"，"+item.title);
      chip.draggable = true;
      chip.addEventListener("click", () => editAgenda(item));
      chip.addEventListener("dragstart", event => {
        draggedItem = item.id;
        event.dataTransfer.setData("application/x-workstation-agenda", item.id);
        event.dataTransfer.effectAllowed = "move";
      });
      chip.addEventListener("dragend", () => {
        draggedItem = null;
        $$(".drop-day").forEach(target => target.classList.remove("drop-day"));
      });
      cell.append(chip);
    });
    if (dayItems.length > 2) {
      const more = el("button","calendar-more","+" + (dayItems.length-2));
      more.addEventListener("click", () => {
        selectDay(day);
        $("#day-title").focus();
      });
      cell.append(more);
    }
    if (dayItems.length) {
      const indicators = el("span","day-indicators");
      indicators.setAttribute("aria-hidden","true");
      for (const kind of new Set(dayItems.map(item=>item.kind))) indicators.append(el("span","day-dot "+kind));
      cell.append(indicators);
    }
    renderJournalMark(cell);
    cell.addEventListener("dragover", event => {
      if (!draggedItem) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      cell.classList.add("drop-day");
    });
    cell.addEventListener("dragleave", event => {
      if (!cell.contains(event.relatedTarget)) cell.classList.remove("drop-day");
    });
    cell.addEventListener("drop", event => {
      const id = event.dataTransfer.getData("application/x-workstation-agenda");
      if (!draggedItem || id !== draggedItem) return;
      event.preventDefault();
      draggedItem = null;
      cell.classList.remove("drop-day");
      const item = items.find(entry => entry.id === id);
      if (item && item.day !== day) changeAgenda(id,{day}).then(ok => {if(ok)selectDay(day);});
    });
    return cell;
  });
  grid.replaceChildren(...tiles);
  grid.dataset.month = monthStart;
  if (previousMonth && previousMonth!==monthStart) revealWorkspaceContent(grid,monthStart>previousMonth ? 1 : -1);
  if (focusDay) $('.month-cell[data-day="' + focusDay + '"] .day-number')?.focus({preventScroll:true});
  const dayItems = byDate.get(selectedDay) || [];
  $("#day-title").textContent = longDate.format(dayAsDate(selectedDay));
  $("#day-title").tabIndex = -1;
  $("#day-summary").textContent = dayItems.length + " 个条目";
  $("#day-items").replaceChildren(...(dayItems.length ? dayItems.map(item=>agendaRow(item)) : [emptyLine("这一天还没有待办或日程。")]));
  updateDayJournalButton();
}

function selectDay(day, keepFocus=false) {
  selectedDay = day;
  workspacePreferences.set("calendarDay",day);
  const changedMonth = monthStart !== monthOf(day);
  monthStart = monthOf(day);
  renderCalendar();
  if (keepFocus) $('.month-cell[data-day="' + day + '"] .day-number')?.focus();
  if (changedMonth) refreshPlanner();
}

function restoreCalendarDay() {
  const saved = workspacePreferences.get("calendarDay","");
  if (journalValidDay(saved)) {
    selectedDay = saved;
    monthStart = monthOf(saved);
  }
}

function moveMonth(offset) {
  const date = dayAsDate(monthStart);
  date.setUTCMonth(date.getUTCMonth()+offset);
  selectDay(dateKey(date));
}
$("#month-prev").addEventListener("click", () => moveMonth(-1));
$("#month-next").addEventListener("click", () => moveMonth(1));
$("#month-today").addEventListener("click", () => selectDay(todayKey()));
$("#month-grid").addEventListener("keydown", event => {
  if (!event.target.matches(".day-number")) return;
  const offsets = {ArrowLeft:-1, ArrowRight:1, ArrowUp:-7, ArrowDown:7};
  if (!(event.key in offsets)) return;
  event.preventDefault();
  selectDay(nextDay(event.target.closest(".month-cell").dataset.day, offsets[event.key]), true);
});

async function changeAgenda(id, changes) {
  try {
    await api("/agenda/" + id, {method:"PATCH",body:changes});
    await refreshPlanner(false, { includeJournal: false });
    if (projectRefs.some(ref=>ref.kind==="task" && ref.target===id)) await reloadWorkEntries(true);
    return true;
  } catch (error) {
    toast(error.message);
    return false;
  }
}

function editAgenda(item=null, kind="task", day=todayKey(), title="") {
  if (item) rememberWorkVisit(item.kind, item.id);
  const options = [{value:"",label:"无关联文件"}];
  for (const file of files.filter(file => !file.trashed)) {
    options.push({value:file.id,label:folderPath(file.folder) + " / " + file.name});
  }
  if (item?.file_id && !options.some(option => option.value === item.file_id)) {
    options.push({value:item.file_id,label:"原关联文件暂不可用"});
  }
  const projectOptions = [{value:"",label:"无所属项目"}];
  for (const proj of workEntries.filter(e => e.kind === "project" && e.status !== "done")) {
    projectOptions.push({value:proj.id,label:proj.title});
  }
  const currentProjectId = item ? (projectRefs.find(r => r.kind === item.kind && r.target === item.id)?.project || "") : "";
  if (currentProjectId && !projectOptions.some(o => o.value === currentProjectId)) {
    const p = workEntries.find(e => e.id === currentProjectId);
    if (p) projectOptions.push({value:p.id,label:p.title});
  }
  const name = (item?.kind || kind) === "event" ? "日程" : "待办";
  openForm((item ? "编辑" : "新建") + name, "",
    [{name:"title",label:"标题",value:item?.title || title,maxLength:160},
     {name:"day",label:"计划日",type:"date",required:false,value:item ? item.day : day},
     {name:"due_day",label:"截止日",type:"date",required:false,value:item?.due_day},
     {name:"at_time",label:"时间（可留空）",type:"time",required:false,value:item?.at_time},
     {name:"kind",label:"类型",options:[{value:"task",label:"待办"},{value:"event",label:"日程"}],value:item?.kind || kind},
     {name:"important",label:"提醒",options:[{value:"0",label:"普通"},{value:"1",label:"重要"}],value:item?.important ? "1" : "0"},
     {name:"project_id",label:"所属项目",options:projectOptions,value:currentProjectId},
     {name:"file_id",label:"关联文件",options,value:item?.file_id},
     {name:"detail",label:"备注",type:"textarea",value:item?.detail}],
    async value => {
      await api("/agenda" + (item ? "/" + item.id : ""), {method:item?"PATCH":"POST",body:{...value,important:value.important==="1"}});
      await refreshPlanner(false, { includeJournal: false });
      if (value.project_id || currentProjectId || (item && projectRefs.some(ref=>(ref.kind==="task" || ref.kind==="event") && ref.target===item.id))) {
        await reloadWorkEntries(true);
      }
      toast(item ? "已保存更改" : "已添加");
    }, "保存");
  $("#form-dialog").classList.add("agenda-form");
  if (item) $("#dialog-fields").prepend(projectBadges(item.kind,item.id));
  const schedule = el("div","agenda-field-pair");
  $("[for=dialog-field-day]").before(schedule);
  for (const key of ["day","at_time","due_day"]) {
    const pair = el("div");
    pair.append($("[for=dialog-field-"+key+"]"),$("#dialog-field-"+key));
    schedule.append(pair);
  }
  const typeField = $("#dialog-field-kind");
  if (item?.routine_id) $("[value=event]",typeField).disabled=true;
  const updateSchedule = ()=>{
    $("#dialog-field-day").required=typeField.value==="event";
    $("#dialog-field-due_day").parentElement.hidden=typeField.value==="event";
  };
  typeField.addEventListener("change",updateSchedule);
  updateSchedule();
  const more = el("details","agenda-options");
  more.append(el("summary",null,"更多选项"));
  more.open = Boolean(item?.important || item?.detail || item?.file_id || currentProjectId);
  $("#dialog-fields").append(more);
  for (const key of ["kind","important","project_id","file_id","detail"]) {
    more.append($("[for=dialog-field-"+key+"]"),$("#dialog-field-"+key));
  }
  const attachment = $("#dialog-field-file_id");
  if (options.length>8) {
    const search = el("input","attachment-search");
    search.type = "search";
    search.placeholder = "搜索可关联的文件";
    search.setAttribute("aria-label","搜索可关联的文件");
    const original = [...attachment.options];
    attachment.before(search);
    search.addEventListener("input",()=>{
      const selected = attachment.value;
      const query = search.value.trim().toLocaleLowerCase("zh-CN");
      attachment.replaceChildren(...original.filter(option=>!option.value || option.value===selected ||
        option.textContent.toLocaleLowerCase("zh-CN").includes(query)));
      attachment.value = selected;
    });
    search.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();attachment.focus();}});
  }
  if (item) {
    const remove = el("button","text-button destructive","删除条目");
    remove.type = "button";
    remove.addEventListener("click",async()=>{
      remove.disabled = true;
      try {
        await api("/agenda/" + item.id,{method:"DELETE"});
        closeForm();
        await refreshPlanner(false, { includeJournal: false });
        toast("条目已删除",async()=>{await api("/agenda/" + item.id + "/restore",{method:"POST"});await refreshPlanner(false, { includeJournal: false });});
      } catch(error) { $("#dialog-error").textContent=error.message; }
      finally { remove.disabled = false; }
    });
    const actions = el("details","agenda-actions-menu");
    const toggle = el("summary","icon-button");
    toggle.setAttribute("aria-label","条目操作");
    toggle.title = "条目操作";
    toggle.innerHTML = icon("more");
    const menu = el("div","work-popover");
    menu.append(remove);
    actions.append(toggle,menu);
    $("#dialog-tools").append(actions);
  }
}

$("#new-event").addEventListener("click",()=>editAgenda(null,"event",selectedDay));

const quickNoteInput = $("#note-text");
const quickNoteDialog = $("#quick-note-dialog");
const quickNoteDialogInput = $("#quick-note-dialog-text");

function setNoteStatusText(text) {
  const status = $("#note-status");
  status.textContent = text;
  status.classList.toggle("sr-only",text==="已同步");
  if ($("#quick-note-dialog-status")) $("#quick-note-dialog-status").textContent = text;
}

const deskFitsViewport = matchMedia("(min-width: 768px) and (min-height: 520px)");
deskFitsViewport.addEventListener("change",autoSizeQuickNote);
function autoSizeQuickNote() {
  if (!quickNoteInput) return;
  if (deskFitsViewport.matches) {
    quickNoteInput.style.removeProperty("height");
    return;
  }
  quickNoteInput.style.height = "auto";
  const next = Math.max(98, Math.min(quickNoteInput.scrollHeight + 2, 280));
  quickNoteInput.style.height = next + "px";
}

function updateQuickNoteMeta() {
  const val = quickNoteInput.value;
  const chars = Array.from(val).length;
  const label = chars ? chars.toLocaleString("zh-CN") + " 字" : "";
  if ($("#note-char-count")) $("#note-char-count").textContent = label;
  if ($("#quick-note-dialog-count")) $("#quick-note-dialog-count").textContent = label;
  if ($("#note-clear")) $("#note-clear").hidden = !val.trim();
  autoSizeQuickNote();
}

function syncQuickNote(note) {
  if (!note || note.revision <= noteRevision) return;
  if (quickNoteInput.value !== noteContent || noteSaving) {
    pendingNote = note;
    $("#reload-note").hidden = false;
    setNoteStatusText("另一台设备更新了速记");
    return;
  }
  noteRevision = note.revision;
  noteContent = note.content;
  quickNoteInput.value = noteContent;
  if (quickNoteDialogInput) quickNoteDialogInput.value = noteContent;
  setNoteStatusText("已同步");
  $("#save-note").disabled = true;
  updateQuickNoteMeta();
}

function onQuickNoteChanged(sourceInput, isComposing = false) {
  const val = sourceInput.value;
  if (sourceInput !== quickNoteInput) quickNoteInput.value = val;
  if (quickNoteDialogInput && sourceInput !== quickNoteDialogInput) quickNoteDialogInput.value = val;
  $("#save-note").disabled = noteSaving || val === noteContent;
  setNoteStatusText(pendingNote ? "另一台设备更新了速记" : "有未保存的更改");
  updateQuickNoteMeta();
  clearTimeout(noteTimer);
  if (!isComposing) noteTimer = setTimeout(saveQuickNote, 900);
}

function handleQuickNoteKeydown(event) {
  const area = event.currentTarget;
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "s") {
    event.preventDefault();
    void saveQuickNote();
    return;
  }
  if (event.key === "Enter" && !event.isComposing && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
    const start = area.selectionStart;
    const end = area.selectionEnd;
    if (start !== end) return;
    const val = area.value;
    const lineStart = val.lastIndexOf("\n", start - 1) + 1;
    const lineText = val.slice(lineStart, start);
    const bullet = /^(\s*(?:[-*•]|\d+\.)\s+)/.exec(lineText);
    if (!bullet) return;
    event.preventDefault();
    if (lineText === bullet[1]) {
      // Empty bullet line -> exit list cleanly
      area.value = val.slice(0, lineStart) + val.slice(end);
      area.setSelectionRange(lineStart, lineStart);
    } else {
      let nextPrefix = bullet[1];
      const numMatch = /^(\s*)(\d+)\.(\s+)$/.exec(nextPrefix);
      if (numMatch) nextPrefix = numMatch[1] + (Number(numMatch[2]) + 1) + "." + numMatch[3];
      const insert = "\n" + nextPrefix;
      area.value = val.slice(0, start) + insert + val.slice(end);
      area.setSelectionRange(start + insert.length, start + insert.length);
    }
    onQuickNoteChanged(area, false);
  }
}

function insertQuickNoteTime(area) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: plannerTimeZone, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date()).map(p => [p.type, p.value]));
  const stamp = `[${parts.month}-${parts.day} ${parts.hour}:${parts.minute}] `;
  const start = area.selectionStart ?? area.value.length;
  const end = area.selectionEnd ?? area.value.length;
  const prefix = start > 0 && area.value[start - 1] !== "\n" ? "\n" : "";
  const inserted = prefix + stamp;
  area.value = area.value.slice(0, start) + inserted + area.value.slice(end);
  area.focus();
  area.setSelectionRange(start + inserted.length, start + inserted.length);
  onQuickNoteChanged(area, false);
}

async function quickNoteLineToTodo(area) {
  const val = area.value;
  if (!val.trim()) { area.focus(); toast("先在速记里写点内容"); return; }
  const start = area.selectionStart ?? 0;
  const end = area.selectionEnd ?? 0;
  let snippet = "";
  if (end > start) {
    snippet = val.slice(start, end).split("\n")[0];
  } else {
    const lineStart = val.lastIndexOf("\n", start - 1) + 1;
    const lineEnd = val.indexOf("\n", start);
    snippet = val.slice(lineStart, lineEnd === -1 ? val.length : lineEnd);
  }
  snippet = snippet.replace(/^\s*(?:[-*•]|\[[ xX]?\]|\d+\.)\s*/, "").replace(/^\[[\d-]+\s+[\d:]+\]\s*/, "").trim();
  if (!snippet) { toast("当前行没有可转为待办的文字"); return; }
  try {
    const parsed = parseQuickAgenda(snippet.slice(0, 160), todayKey());
    await api("/agenda", {
      method: "POST",
      body: { title: parsed.title, day: parsed.day, at_time: parsed.at_time, important: parsed.important, kind: "task" }
    });
    await refreshPlanner(false, { includeJournal: false });
    toast("已转为待办：" + parsed.title);
  } catch (err) { toast(err.message); }
}

async function copyQuickNoteAll() {
  const val = quickNoteInput.value;
  if (!val.trim()) { quickNoteInput.focus(); return; }
  try {
    await navigator.clipboard.writeText(val);
    toast("已复制速记全文");
  } catch { toast("无法访问剪贴板"); }
}

function clearQuickNote() {
  const previous = quickNoteInput.value;
  if (!previous) return;
  quickNoteInput.value = "";
  if (quickNoteDialogInput) quickNoteDialogInput.value = "";
  onQuickNoteChanged(quickNoteInput, false);
  void saveQuickNote();
  toast("已清空速记", async () => {
    quickNoteInput.value = previous;
    if (quickNoteDialogInput) quickNoteDialogInput.value = previous;
    onQuickNoteChanged(quickNoteInput, false);
    await saveQuickNote();
  });
}

for (const area of [quickNoteInput, quickNoteDialogInput].filter(Boolean)) {
  area.addEventListener("compositionstart", () => clearTimeout(noteTimer));
  area.addEventListener("compositionend", () => onQuickNoteChanged(area, false));
  area.addEventListener("input", event => onQuickNoteChanged(area, event.isComposing));
  area.addEventListener("keydown", handleQuickNoteKeydown);
}

$("#note-insert-time")?.addEventListener("click", () => insertQuickNoteTime(quickNoteInput));
$("#note-to-todo")?.addEventListener("click", () => void quickNoteLineToTodo(quickNoteInput));
$("#note-copy-all")?.addEventListener("click", () => void copyQuickNoteAll());
$("#note-clear")?.addEventListener("click", clearQuickNote);

$("#expand-quick-note")?.addEventListener("click", () => {
  if (!quickNoteDialog) return;
  quickNoteDialogInput.value = quickNoteInput.value;
  updateQuickNoteMeta();
  setNoteStatusText($("#note-status").textContent || "已同步");
  quickNoteDialog.showModal();
  quickNoteDialogInput.focus();
  quickNoteDialogInput.setSelectionRange(quickNoteDialogInput.value.length, quickNoteDialogInput.value.length);
});
$("#close-quick-note-dialog")?.addEventListener("click", () => quickNoteDialog?.close());
$("#dialog-note-time")?.addEventListener("click", () => insertQuickNoteTime(quickNoteDialogInput));
$("#dialog-note-todo")?.addEventListener("click", () => void quickNoteLineToTodo(quickNoteDialogInput));
$("#dialog-note-copy")?.addEventListener("click", () => void copyQuickNoteAll());
$("#dialog-note-to-notes")?.addEventListener("click", () => {
  const val = quickNoteDialogInput.value;
  if (!val.trim()) { quickNoteDialogInput.focus(); return; }
  quickNoteDialog.close();
  editWorkEntry("note", null, val);
});

$("#reload-note").addEventListener("click",()=>{
  if (!pendingNote) return;
  openForm("载入服务器上的速记","当前输入的草稿会被替换。可以先复制要保留的内容。",[],async()=>{
    noteRevision=pendingNote.revision;
    noteContent=pendingNote.content;
    quickNoteInput.value=noteContent;
    if (quickNoteDialogInput) quickNoteDialogInput.value=noteContent;
    pendingNote=null;
    $("#reload-note").hidden=true;
    $("#save-note").disabled=true;
    setNoteStatusText("已同步");
    updateQuickNoteMeta();
  },"载入");
});
async function saveQuickNote() {
  clearTimeout(noteTimer);
  if (!csrf || noteSaving || pendingNote || quickNoteInput.value===noteContent) return;
  const session = csrf;
  const value=quickNoteInput.value;
  let saved = false;
  noteSaving=true;
  $("#save-note").disabled=true;
  setNoteStatusText("正在保存…");
  try {
    const result=await api("/planner/note",{method:"PUT",body:{content:value,revision:noteRevision}});
    if (csrf!==session) return;
    saved = true;
    noteRevision=result.revision;
    noteContent=result.content;
    if (!pendingNote || pendingNote.revision<=noteRevision) {
      pendingNote=null;
      $("#reload-note").hidden=true;
    }
    setNoteStatusText(quickNoteInput.value===noteContent?"已同步":"有未保存的更改");
  } catch(error) {
    if (csrf!==session) return;
    if(error.data?.note)syncQuickNote(error.data.note);
    setNoteStatusText(error.message);
  } finally {
    if (csrf===session) {
      noteSaving=false;
      $("#save-note").disabled=Boolean(pendingNote) || quickNoteInput.value===noteContent;
      if (saved && !pendingNote && quickNoteInput.value!==noteContent) {
        clearTimeout(noteTimer);
        noteTimer = setTimeout(saveQuickNote, 900);
      }
    }
  }
}
$("#save-note").addEventListener("click",saveQuickNote);
window.addEventListener("beforeunload",event=>{
  if (csrf && quickNoteInput.value!==noteContent) { event.preventDefault(); event.returnValue=""; }
});

const commonCities = [
  ["重庆",29.563,106.552],["成都",30.659,104.066],["北京",39.904,116.407],
  ["上海",31.230,121.474],["深圳",22.543,114.058],["广州",23.129,113.264],
  ["杭州",30.274,120.155],["武汉",30.593,114.305],["西安",34.342,108.939],
  ["南京",32.060,118.797],["长沙",28.228,112.939],["天津",39.084,117.201],
].map(([name,lat,lon])=>({name,lat,lon}));

function sameCity(a,b) { return a && b && a.name===b.name && a.lat===b.lat && a.lon===b.lon; }

function condition(code) {
  if(code===0)return "晴";
  if(code===1)return "大部晴朗";
  if(code===2)return "多云";
  if(code===3)return "阴";
  if(code===45||code===48)return "雾";
  if(code>=95)return "雷雨";
  if((code>=71&&code<=77)||code>=85)return "雪";
  if(code>=51)return "雨";
  return "天气未知";
}

function degrees(value) { return value == null || !Number.isFinite(value) ? "—" : Math.round(value) + "°"; }
function journalCityWeather(day) {
  return journalCityReading?.day === day ? journalCityReading.snapshot : null;
}
function renderWeatherEmpty() {
  $(".weather-panel").dataset.conditions = "cloudy";
  $("#weather-title").textContent="天气";
  $("#weather-updated").textContent="";
  $("#choose-city").title="选择天气城市";
  $("#choose-city").setAttribute("aria-label","选择天气城市");
  $("#weather-content").replaceChildren(el("p","weather-empty","选择常用城市，查看当地天气。"));
  $(".weather-attribution").hidden=true;
}
async function weatherFetch(url) {
  const response=await fetch(url,{credentials:"omit",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw new Error("天气服务暂时不可用");
  return response.json();
}
function forecastIcon(code,isDay) {
  const symbol = el("span","forecast-symbol");
  const name = code == null ? "dot" : isDay === 0 && code <= 1 ? "moon" :
    isDay === 0 && code === 2 ? "cloud" : journalWeatherIcon(code);
  symbol.innerHTML = icon(name);
  return symbol;
}

function renderDeskWeather(city,data,at) {
  const {current,daily,hourly} = data;
  const code = current.weather_code;
  const content = $("#weather-content");
  $("#weather-title").textContent = city.name;
  const updated = $("#weather-updated");
  updated.textContent = at ? "上次更新 " + new Intl.DateTimeFormat("zh-CN",{
    timeZone:plannerTimeZone,hour:"2-digit",minute:"2-digit"
  }).format(at) : "";
  $(".weather-panel").dataset.conditions =
    code >= 51 ? "rain" : current.is_day === 0 ? "night" : code < 2 ? "sun" : "cloudy";

  const reading = el("div","weather-reading");
  const detail = el("div","weather-detail");
  const conditionLabel = el("strong","weather-condition",condition(code));
  conditionLabel.prepend(forecastIcon(code,current.is_day));
  detail.append(conditionLabel,el("span",null,
    "高 " + degrees(daily.temperature_2m_max[0]) + " · 低 " + degrees(daily.temperature_2m_min[0])));
  reading.append(el("strong","temperature",degrees(current.temperature_2m)),detail);

  const hours = [];
  const currentHour = hourly?.time?.findIndex(time=>time>=current.time) ?? -1;
  if (currentHour >= 0) {
    for (let offset=0; offset<6 && currentHour+offset<hourly.time.length; offset++) {
      const index = currentHour+offset;
      hours.push({
        time:hourly.time[index].slice(11,16),
        code:hourly.weather_code[index],
        isDay:hourly.is_day[index],
        temperature:hourly.temperature_2m[index],
        rain:hourly.precipitation_probability[index]
      });
    }
  }
  const rain = hours.map(hour=>hour.rain).filter(Number.isFinite);
  const metrics = el("dl","weather-metrics");
  for (const [label,value] of [
    ["体感",Number.isFinite(current.apparent_temperature) ? degrees(current.apparent_temperature) : ""],
    ["降水",rain.length ? Math.round(Math.max(...rain))+"%" : ""],
    ["湿度",Number.isFinite(current.relative_humidity_2m) ? Math.round(current.relative_humidity_2m)+"%" : ""],
    ["风速",Number.isFinite(current.wind_speed_10m) ? Math.round(current.wind_speed_10m)+" km/h" : ""]
  ]) {
    if (!value) continue;
    const item = el("div","weather-metric");
    const name = el("dt",null,label);
    if (label === "降水") {
      name.setAttribute("aria-label","未来六小时最高降水概率");
      item.title = "未来六小时最高降水概率";
    }
    item.append(name,el("dd",null,value));
    metrics.append(item);
  }

  const hourStrip = el("ul","weather-hours");
  hourStrip.setAttribute("aria-label","逐小时预报");
  for (const hour of hours) {
    const cell = el("li","weather-hour");
    const temperature = degrees(hour.temperature);
    cell.setAttribute("aria-label",[hour.time,condition(hour.code),temperature,
      Number.isFinite(hour.rain) ? "降水概率 "+hour.rain+"%" : ""].filter(Boolean).join("，"));
    cell.title = cell.getAttribute("aria-label");
    cell.append(el("time",null,hour.time),forecastIcon(hour.code,hour.isDay),el("strong",null,temperature));
    hourStrip.append(cell);
  }

  const forecast = el("ul","weather-forecast");
  forecast.setAttribute("aria-label","未来三天");
  const shortDay = new Intl.DateTimeFormat("zh-CN",{weekday:"short",timeZone:"UTC"});
  for (let index=1; index<daily.time.length; index++) {
    const cell = el("li","forecast-day");
    const day = shortDay.format(dayAsDate(daily.time[index]));
    const high = degrees(daily.temperature_2m_max[index]);
    const low = degrees(daily.temperature_2m_min[index]);
    const code = daily.weather_code[index];
    cell.setAttribute("aria-label",day+"，"+condition(code)+"，高 "+high+"，低 "+low);
    const temperatures = el("span","forecast-range");
    temperatures.append(el("span",null,low),el("strong",null,high));
    cell.append(el("span",null,day),forecastIcon(code),temperatures);
    forecast.append(cell);
  }
  const conditions = el("div","weather-now");
  conditions.append(reading);
  if (metrics.childElementCount) conditions.append(metrics);
  content.replaceChildren(conditions);
  if (hours.length) content.append(hourStrip);
  if (forecast.childElementCount) content.append(forecast);
}
async function updateWeather(city) {
  const requestId=++weatherRequest;
  const requestDay=todayKey();
  currentWeatherCity=city;
  setSolarLocation(city);
  weatherFetched=Date.now();
  weatherFetchDay=requestDay;
  const cached = sameCity(cachedWeather?.city,city) ? cachedWeather : null;
  if (!cached || journalCityReading?.day!==requestDay) journalCityReading=null;
  $("#choose-city").title="更换天气城市";
  $("#choose-city").setAttribute("aria-label","更换天气城市");
  $("#weather-title").textContent=city.name;
  $("#weather-updated").textContent="";
  if (cached) renderDeskWeather(city,cached.data,cached.at);
  else $("#weather-content").replaceChildren(el("p","weather-empty","正在读取天气…"));
  $(".weather-attribution").hidden=false;
  const query=new URLSearchParams({
    latitude:city.lat,longitude:city.lon,timezone:"auto",forecast_days:4,
    current:"temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day",
    hourly:"temperature_2m,precipitation_probability,weather_code,is_day",
    daily:"temperature_2m_max,temperature_2m_min,weather_code,sunrise,sunset"
  });
  try {
    const data=await weatherFetch("https://api.open-meteo.com/v1/forecast?"+query);
    if (requestId!==weatherRequest || !csrf) return;
    const current=data.current;
    renderDeskWeather(city,data);
    cachedWeather = {city,data,at:Date.now()};
    const offsetSec = Number.isFinite(data.utc_offset_seconds) ? data.utc_offset_seconds : 28800;
    const rawRise = data.daily?.sunrise?.[0];
    const rawSet = data.daily?.sunset?.[0];
    if (typeof rawRise === "string" && typeof rawSet === "string") {
      const srMs = Date.parse(rawRise + "Z") - offsetSec * 1000;
      const ssMs = Date.parse(rawSet + "Z") - offsetSec * 1000;
      if (Number.isFinite(srMs) && Number.isFinite(ssMs)) {
        setSolarLocation(city, { day: data.daily?.time?.[0] || requestDay, sunrise: srMs, sunset: ssMs, city: city.name });
      }
    }
    if (requestDay === todayKey() && Number.isInteger(current.weather_code) && Number.isFinite(current.temperature_2m)) {
      journalCityReading = {
        day:requestDay,
        snapshot:{source:"city", place:city.name, code:current.weather_code, degrees:current.temperature_2m}
      };
      document.dispatchEvent(new Event("journal:weather"));
    }
  } catch {
    if(requestId!==weatherRequest || !csrf) return;
    const retry=el("button","weather-button","重试");
    retry.addEventListener("click",()=>updateWeather(city));
    if (cached) $("#weather-content").append(retry);
    else $("#weather-content").replaceChildren(el("p","weather-empty","暂时无法连接天气服务。"),retry);
  }
}

function showCityResults(results) {
  $("#city-results").replaceChildren(...results.map(city=>{
    const button=el("button","city-option",city.name);
    button.addEventListener("click",async()=>{
      button.disabled=true;
      try {
        const result=await api("/planner/weather",{method:"PUT",body:city});
        $("#city-dialog").close();
        updateWeather(result.city);
      } catch(error) { $("#city-status").textContent=error.message; }
      finally { button.disabled=false; }
    });
    return button;
  }));
}
$("#choose-city").addEventListener("click",()=>{
  $("#city-search").value="";
  $("#city-status").textContent="选择常用城市，或搜索其他城市。";
  showCityResults(commonCities);
  $("#city-dialog").showModal();
});
$("#close-city").addEventListener("click",()=>$("#city-dialog").close());
$("#city-dialog").addEventListener("close",()=>{cityRequest++;});
$("#city-search-form").addEventListener("submit",async event=>{
  event.preventDefault();
  const name=$("#city-search").value.trim();
  if(name.length<2)return;
  const requestId=++cityRequest;
  $("#city-status").textContent="正在搜索…";
  try {
    const query=new URLSearchParams({name,count:10,language:"zh"});
    const data=await weatherFetch("https://geocoding-api.open-meteo.com/v1/search?"+query);
    if(requestId!==cityRequest)return;
    const matching=commonCities.filter(city=>city.name.includes(name));
    const found=(data.results||[]).map(place=>({
      name:[...new Set([place.name,place.admin1,place.country].filter(Boolean))].join(" · ").slice(0,100),
      lat:place.latitude,lon:place.longitude
    }));
    const all=[...matching,...found];
    $("#city-status").textContent=all.length?"选择要显示的城市。":"没有匹配结果。可尝试拼音或英文名。";
    showCityResults(all);
  } catch {
    if(requestId!==cityRequest)return;
    $("#city-status").textContent="在线搜索暂不可用，仍可选择常用城市。";
    showCityResults(commonCities);
  }
});

async function openVersions(file, fromPreview=$("#preview-dialog").open) {
  const requestId=++versionRequest;
  versionFile=file;
  $("#versions-file").textContent=file.name;
  $("#back-to-preview").hidden=!fromPreview;
  $("#versions-list").replaceChildren(emptyLine("正在读取历史版本…"));
  if(!$("#version-dialog").open)$("#version-dialog").showModal();
  try {
    const path="/files/"+file.id+"/versions";
    const data=await api(path);
    if(requestId!==versionRequest || !$("#version-dialog").open)return;
    const current=fileVersionRow("当前版本",data.current);
    const past=data.versions.map(version=>{
      const row=fileVersionRow("历史版本",version);
      const buttons=el("div","version-actions");
      const download=el("a","text-button","下载");
      download.href="/api"+path+"/"+version.id+"/download";
      const restore=el("button","text-button","恢复");
      restore.addEventListener("click",()=>openForm("恢复此版本","现在的版本会保留在历史记录中。",[],async()=>{
        await api(path+"/"+version.id+"/restore",{method:"POST"});
        await refresh();
        await openVersions(file);
        toast("已恢复历史版本");
      },"恢复"));
      const remove=el("button","text-button destructive","删除");
      remove.addEventListener("click",()=>openForm("删除此历史版本","删除后，工作站中将无法恢复这个版本。",[],async()=>{
        await api(path+"/"+version.id,{method:"DELETE"});
        await refresh();
        await openVersions(file);
      },"删除",true));
      buttons.append(download,restore,remove);
      row.append(buttons);
      return row;
    });
    $("#versions-list").replaceChildren(current,...past,...(past.length?[]:[emptyLine("上传新版本后，当前文件会保留为历史版本。")]));
  } catch(error) {
    if(requestId===versionRequest)$("#versions-list").replaceChildren(emptyLine(error.message));
  }
}

function fileVersionRow(label,version) {
  const row=el("div","version-row");
  const detail=el("div");
  detail.append(el("strong",null,label),el("p",null,versionDate.format(new Date(version.saved*1000))+" · "+formatSize(version.size)));
  row.append(detail);
  return row;
}
$("#close-versions").addEventListener("click",()=>$("#version-dialog").close());
$("#back-to-preview").addEventListener("click",()=>$("#version-dialog").close());
$("#version-dialog").addEventListener("close",()=>{versionRequest++;});
$("#upload-version").addEventListener("click",()=>{
  if(!versionFile)return;
  const input=$("#version-input");
  input.accept=versionFile.ext || "";
  input.click();
});
$("#version-input").addEventListener("change",event=>{
  const file=event.target.files[0];
  event.target.value="";
  if(!file || !versionFile)return;
  const target=versionFile;
  $("#version-dialog").close();
  uploadFiles([file],target);
});

