"use strict";

const journalDeltaPrefix = "\u001edelta:";
function journalBodyValue(record) {
  return record.body_rich ? journalDeltaPrefix + record.body_rich : record.body || "";
}
function journalBodyOperations(value) {
  if (!value.startsWith(journalDeltaPrefix)) return null;
  try {
    const operations = JSON.parse(value.slice(journalDeltaPrefix.length));
    return Array.isArray(operations) ? operations : null;
  } catch { return null; }
}
function journalBodyText(value) {
  const operations = journalBodyOperations(value);
  if (!operations) return value;
  return operations.map(op => typeof op.insert === "string" ? op.insert :
    op.insert?.noteImage ? "［图片］\n" : op.insert?.image ? "［图片］" : "［分隔线］\n").join("").replace(/\n$/, "");
}
function journalBodyRequest(value) {
  if (journalBodyOperations(value)) {
    return {body:journalBodyText(value),body_rich:value.slice(journalDeltaPrefix.length)};
  }
  return {body:value,body_rich:""};
}

const journalFields = [
  {key:"events", label:"事件记录", max:8000},
  {key:"reflection", label:"反思总结", max:8000},
  {key:"goals", label:"目标追踪", max:8000},
  {key:"exercise", label:"运动打卡", max:4000},
  {key:"notes", label:"随手记", max:8000},
  {key:"body", label:"正文"}
];
const journalRecords = new Map();
let journalCurrentDay = null;

const journalHost = $("#journal-view");
journalHost.setAttribute("aria-labelledby", "journal-title");
journalHost.innerHTML = `
  <header class="journal-hero glass-controls">
    <h1 id="journal-title" tabindex="-1">每日记录</h1>
    <button type="button" class="text-button" id="journal-review" aria-expanded="false" aria-controls="journal-timeline">月度回顾</button>
    <div class="journal-navigation">
      <label class="sr-only" for="journal-day">查看哪一天的记录</label>
      <input type="date" id="journal-day" required min="0001-01-01" max="9999-12-31">
      <button type="button" class="icon-button" id="journal-previous" aria-label="前一天"><span data-icon="left"></span></button>
      <button type="button" class="icon-button" id="journal-today" aria-label="回到今天" title="回到今天"><span data-icon="calendar"></span></button>
      <button type="button" class="icon-button" id="journal-next" aria-label="后一天"><span data-icon="right"></span></button>
    </div>
  </header>
  <section id="journal-timeline" aria-label="月度回顾" hidden>
    <div id="review-bar" class="glass-controls">
      <button class="icon-button" id="review-prev" aria-label="上个月"><span data-icon="left"></span></button>
      <h2 id="review-month"></h2>
      <button class="icon-button" id="review-next" aria-label="下个月"><span data-icon="right"></span></button>
      <button class="text-button" id="review-now">本月</button>
    </div>
    <div id="review-summary" aria-live="polite"></div>
    <div id="review-days"></div>
  </section>
  <div class="journal-paper">
    <div class="journal-paper-header">
      <div class="journal-date-heading">
        <h2 id="journal-record-date"><span id="journal-full-date"></span><span id="journal-short-date"></span></h2>
        <span class="journal-weather-reading" hidden>
          <span class="journal-weather-icon" aria-hidden="true"></span>
          <span class="journal-weather-temperature" aria-hidden="true"></span>
          <span class="journal-weather-description sr-only"></span>
        </span>
        <button type="button" class="icon-button journal-locate" aria-label="使用当前位置记录天气" title="使用当前位置记录天气" hidden><span data-icon="locate"></span></button>
      </div>
      <div class="journal-record-actions">
        <p id="journal-state" role="status" aria-atomic="true">
          <span class="journal-state-icon" aria-hidden="true" hidden></span>
          <span class="journal-state-text"></span>
        </p>
        <button type="button" class="text-button" id="journal-retry" aria-label="重新读取" title="重新读取" hidden><span data-icon="restore"></span>重试</button>
        <button type="button" class="icon-button" id="journal-ai" aria-label="写作助手" title="写作助手" hidden><span data-icon="spark"></span></button>
        <button type="submit" form="journal-form" class="button secondary" id="journal-save" aria-label="保存记录" title="保存记录" disabled><span data-icon="save"></span><span id="journal-save-label">保存</span></button>
      </div>
    </div>
    <div id="journal-conflict" class="journal-conflict" hidden>
      <p id="journal-conflict-message" role="alert"></p>
      <details id="journal-conflict-details">
        <summary>查看服务器改动</summary>
        <dl id="journal-conflict-fields"></dl>
      </details>
      <div class="journal-conflict-actions">
        <button type="button" class="button secondary" id="journal-use-server">放弃草稿并载入服务器版本</button>
        <button type="button" class="button primary" id="journal-merge">合并更改</button>
      </div>
    </div>
    <form id="journal-form">
      <fieldset id="journal-form-fields" class="journal-fields" disabled>
        <legend class="sr-only">这一天的自我记录</legend>
        <section class="journal-body" aria-labelledby="journal-body-title">
          <h3 id="journal-body-title">正文</h3>
          <input type="hidden" id="journal-body" name="body">
          <div id="journal-editor-host"></div>
        </section>
        <section class="journal-review" aria-labelledby="journal-review-title">
          <h3 id="journal-review-title">今日回顾</h3>
          <div class="journal-writing">
            <div class="journal-field">
              <label for="journal-events"><span data-icon="list"></span>事件</label>
              <textarea id="journal-events" name="events" rows="3"></textarea>
            </div>
            <div class="journal-field">
              <label for="journal-reflection"><span data-icon="restore"></span>反思</label>
              <textarea id="journal-reflection" name="reflection" rows="3"></textarea>
            </div>
            <div class="journal-field">
              <label for="journal-goals"><span data-icon="checklist"></span>目标</label>
              <textarea id="journal-goals" name="goals" rows="3"></textarea>
            </div>
            <div class="journal-field">
              <label for="journal-exercise"><span data-icon="exercise"></span>运动</label>
              <textarea id="journal-exercise" name="exercise" rows="3"></textarea>
            </div>
            <div class="journal-field journal-wide">
              <label for="journal-notes"><span data-icon="edit"></span>随记</label>
              <textarea id="journal-notes" name="notes" rows="2"></textarea>
            </div>
          </div>
        </section>
      </fieldset>
    </form>
  </div>`;
hydrate(journalHost);

const journalForm = $("#journal-form");
const journalControls = Object.fromEntries(journalFields.map(field => {
  const control = journalForm.elements.namedItem(field.key);
  if (field.max) control.maxLength = field.max;
  return [field.key, control];
}));
const journalDayInput = $("#journal-day");
const journalSave = $("#journal-save");
const journalState = $("#journal-state");
const journalStateIcon = $(".journal-state-icon", journalState);
const journalStateText = $(".journal-state-text", journalState);
const journalWeather = createJournalWeather(
  journalHost, journalEntry, entry => csrf && journalRecords.get(entry.day) === entry
);
let journalAiField = null;
let journalEditor = null;
let journalEditorRequest = null;
let richEditorResources = null;
let journalEditorError = "";

function updateJournalBody(value) {
  const entry = journalEntry();
  if (!entry?.loaded || entry.conflict) return;
  journalControls.body.value = value;
  entry.values.body = value;
  entry.validBody = journalEditor.validLength;
  if (!entry.loadError) entry.error = "";
  scheduleJournalSave(entry);
  journalRenderStatus(entry);
}

function loadRichEditorResources() {
  if (richEditorResources) return richEditorResources;
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = "/static/quill-2.0.3.css";
  const errorMessage = "暂时无法打开正文编辑器";
  const load = asset=>new Promise((resolve,reject)=>{
    asset.onload = resolve;
    asset.onerror = ()=>reject(new Error(errorMessage));
    if (asset === stylesheet) $("link[href^='/static/journal.css']").before(asset);
    else document.head.append(asset);
  });
  const resources = [stylesheet];
  const addScript = source=>{
    const script = document.createElement("script");
    script.src = source;
    resources.push(script);
  };
  if (!window.Quill) addScript("/static/quill-2.0.3.js");
  if (typeof createJournalEditor!=="function") addScript("/static/journal-editor.js?v=7.2");
  if (typeof installNoteImages!=="function") addScript("/static/note-images.js?v=4.3");
  richEditorResources = Promise.allSettled(resources.map(load)).then(results=>{
    if (results.some(result=>result.status==="rejected")) throw new Error(errorMessage);
  }).catch(error=>{
    richEditorResources = null;
    for (const asset of resources) asset.remove();
    throw error;
  });
  return richEditorResources;
}

function loadJournalEditor() {
  if (journalEditor || journalEditorRequest) return;
  journalEditorError = "";
  journalEditorRequest = loadRichEditorResources().then(()=>{
    journalEditor = createJournalEditor($("#journal-editor-host"),updateJournalBody);
  }).catch(error=>{
    journalEditorError = error.message || "暂时无法打开正文编辑器";
  }).finally(()=>{
    journalEditorRequest = null;
    if (journalEntry()) journalRender(journalEntry());
  });
}
const journalTime = new Intl.DateTimeFormat("zh-CN", {timeZone:"Asia/Shanghai", hour:"2-digit", minute:"2-digit"});

function journalViewDate() { return journalCurrentDay; }

function journalHasDraft() {
  return [...journalRecords.values()].some(entry => entry.saving || journalDirty(entry));
}

function journalValidDay(day) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day < "0001-01-01") return false;
  const parsed = dayAsDate(day);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}

function journalValues(data={}) {
  const values = Object.fromEntries(journalFields.map(field => [field.key, data[field.key] ?? ""]));
  values.body = journalBodyValue(data);
  return values;
}

function journalDirty(entry) {
  return entry.loaded && journalFields.some(({key}) => entry.values[key] !== entry.baseline[key]);
}

function journalEntry() { return journalRecords.get(journalCurrentDay); }

function scheduleJournalSave(entry) {
  clearTimeout(entry.saveTimer);
  if (journalDirty(entry) && entry.validBody !== false && !entry.conflict) {
    entry.saveTimer = setTimeout(() => saveJournalEntry(entry), 1100);
  }
}

function journalSetBaseline(entry, server) {
  entry.baseline = journalValues(server);
  entry.revision = server.revision;
  entry.updated = server.updated;
}

function journalRenderStatus(entry) {
  const retry = $("#journal-retry");
  retry.hidden = !entry?.loadError && !journalEditorError;
  const editable = Boolean(journalEditor && entry?.loaded && !entry.loading && !entry.conflict);
  $("#journal-form-fields").disabled = !editable;
  journalEditor?.setEnabled(editable);
  journalSave.disabled = !editable || !journalDirty(entry) || entry.saving || !journalEditor.validLength;
  const failed = entry?.error && !entry.loadError && journalDirty(entry);
  const saveLabel = entry?.saving ? "保存中" : failed ? "重试保存" : "保存记录";
  journalSave.setAttribute("aria-label", saveLabel);
  journalSave.title = saveLabel;
  $("#journal-save-label").textContent = entry?.saving ? "保存中" : failed ? "重试" : "保存";
  let message = "";
  let symbol = "";
  if (entry?.error) message = entry.error;
  else if (entry && journalEditorError) message = journalEditorError;
  else if (entry?.conflict) message = "等待处理保存冲突";
  else if (journalEditor?.validLength === false) message = "正文超出长度或格式上限";
  else if (entry && (entry.loading || entry.saving || !journalEditor)) {
    message = entry.saving ? "正在保存…" : "正在读取…";
    symbol = "clock";
  } else if (entry && journalDirty(entry)) {
    message = "有未保存的更改";
    symbol = "dot";
  } else if (entry?.updated) {
    const saved = new Date(entry.updated * 1000);
    message = entry.day === todayKey() ? "已保存 · " + journalTime.format(saved) : "已保存";
    symbol = "check";
  }
  journalState.classList.toggle("journal-error", Boolean(message && !symbol));
  journalState.title = symbol ? message : "";
  journalStateIcon.hidden = !symbol;
  if (journalStateIcon.dataset.symbol !== symbol) {
    journalStateIcon.dataset.symbol = symbol;
    journalStateIcon.innerHTML = symbol ? icon(symbol) : "";
  }
  journalStateText.classList.toggle("sr-only", symbol==="dot" || Boolean(entry?.saving));
  const statusText = symbol==="check" ? "已保存" : message;
  if (journalStateText.textContent !== statusText) journalStateText.textContent = statusText;
}

function journalChangedOnBoth(entry, remote, key) {
  return entry.values[key] !== entry.baseline[key] && remote[key] !== entry.baseline[key] &&
    entry.values[key] !== remote[key];
}

function journalRenderConflict(entry) {
  const banner = $("#journal-conflict");
  const conflict = entry?.conflict;
  banner.hidden = !conflict;
  if (!conflict) return;

  const remote = journalValues(conflict);
  const overlapping = journalFields.filter(({key}) => journalChangedOnBoth(entry, remote, key));
  $("#journal-conflict-message").textContent = "服务器上的记录有更新。" + (overlapping.length
    ? "两边都改过的栏目有" + overlapping.map(field => field.label).join("、") + "。"
    : "可以合并两边的更改后再保存。");
  $("#journal-merge").textContent = overlapping.length ? "合并并保留我的冲突内容" : "合并更改";
  $("#journal-conflict-details").open = false;
  const remoteFields = journalFields.filter(({key}) => remote[key] !== entry.baseline[key]);
  $("#journal-conflict-fields").replaceChildren(...(remoteFields.length ? remoteFields.flatMap(({key,label}) => [
    el("dt", null, label), el("dd", null, (key === "body" ? journalBodyText(remote[key]) : remote[key]) || "空白")
  ]) : [el("dd", null, "服务器内容没有变化。")]));
}

function journalRender(entry) {
  const values = entry?.values || journalValues();
  for (const {key} of journalFields) journalControls[key].value = values[key];
  journalEditor?.setValue(values.body);
  if (entry && journalEditor) entry.validBody = journalEditor.validLength;
  journalDayInput.value = entry?.day || "";
  const date = entry && dayAsDate(entry.day);
  $("#journal-full-date").textContent = date ? longDate.format(date) : "";
  $("#journal-short-date").textContent = date ? dashboardDate.format(date) : "";
  $("#journal-previous").disabled = !entry || entry.day <= "0001-01-01";
  $("#journal-next").disabled = !entry || entry.day >= "9999-12-31";
  $("#journal-today").disabled = entry?.day === todayKey();
  journalWeather.render(entry);
  journalRenderConflict(entry);
  journalRenderStatus(entry);
}

async function journalLoad(entry) {
  if (entry.loading || entry.saving || journalDirty(entry) || entry.conflict) return;
  entry.loading = true;
  entry.error = "";
  entry.loadError = false;
  if (entry === journalEntry()) journalRenderStatus(entry);
  try {
    const server = await api("/journal/" + entry.day);
    if (journalRecords.get(entry.day) !== entry) return;
    journalSetBaseline(entry, server);
    if (server.weather_snapshot?.source === "location" || !entry.weather) entry.weather = server.weather_snapshot;
    entry.legacyWeather = server.weather;
    entry.values = {...entry.baseline};
    entry.loaded = true;
  } catch (error) {
    if (journalRecords.get(entry.day) !== entry) return;
    entry.error = error.message || "读取失败，请重试。";
    entry.loadError = true;
  } finally {
    entry.loading = false;
    if (entry === journalEntry()) {
      journalRender(entry);
      journalWeather.sync(entry);
    }
  }
}

function openJournal(day=todayKey()) {
  setReviewMode(false);
  if (!journalValidDay(day)) day = todayKey();
  loadJournalEditor();
  let entry = journalRecords.get(day);
  if (!entry) {
    entry = {day, values:journalValues(), baseline:journalValues(), revision:0, updated:null,
      error:"", loadError:false, loaded:false, loading:false, saving:false, conflict:null};
    journalRecords.set(day, entry);
  }
  const previous = journalCurrentDay;
  if (day!==previous) {
    journalAiField = null;
    $("#editor-ai-dialog")?.close();
  }
  const changedDay = previous !== day;
  journalCurrentDay = day;
  journalRender(entry);
  if (previous && changedDay) revealWorkspaceContent(journalForm,day>previous ? 1 : -1);
  if (changedDay) document.dispatchEvent(new CustomEvent("journal:date", {detail:{day}}));
  journalLoad(entry);
  journalWeather.sync(entry);
}

function resetJournal() {
  setReviewMode(false);
  $("#review-days").replaceChildren();
  $("#review-summary").replaceChildren();
  for (const entry of journalRecords.values()) clearTimeout(entry.saveTimer);
  journalRecords.clear();
  journalCurrentDay = null;
  journalRender(null);
}

function journalAdjustDay(offset) {
  const day = nextDay(journalCurrentDay || todayKey(), offset);
  if (journalValidDay(day)) openJournal(day);
}

journalDayInput.addEventListener("change", () => {
  if (journalValidDay(journalDayInput.value)) openJournal(journalDayInput.value);
  else journalDayInput.value = journalCurrentDay || todayKey();
});
$("#journal-previous").addEventListener("click", () => journalAdjustDay(-1));
$("#journal-next").addEventListener("click", () => journalAdjustDay(1));
$("#journal-today").addEventListener("click", () => openJournal(todayKey()));
$("#journal-retry").addEventListener("click", () => {
  const entry = journalEntry();
  loadJournalEditor();
  if (entry?.loadError) journalLoad(entry);
  if (entry) journalRenderStatus(entry);
});
journalForm.addEventListener("focusin",event=>{
  journalAiField=event.target.matches(".journal-field textarea") ? event.target : null;
});
$("#journal-ai").addEventListener("click",()=>openJournalAi());
journalForm.addEventListener("input", event => {
  const entry = journalEntry();
  const key = event.target.name;
  if (!entry?.loaded || !Object.hasOwn(journalControls, key)) return;
  entry.values[key] = event.target.value;
  if (!entry.loadError) entry.error = "";
  if (event.isComposing) clearTimeout(entry.saveTimer);
  else scheduleJournalSave(entry);
  journalRenderStatus(entry);
});

function journalResolveConflict(merge) {
  const entry = journalEntry();
  if (!entry?.conflict) return;
  const remote = journalValues(entry.conflict);
  if (merge) {
    for (const {key} of journalFields) {
      if (entry.values[key] === entry.baseline[key]) entry.values[key] = remote[key];
    }
  } else entry.values = {...remote};
  journalSetBaseline(entry, entry.conflict);
  entry.conflict = null;
  entry.error = "";
  journalRender(entry);
  if (merge && journalDirty(entry)) {
    scheduleJournalSave(entry);
    journalSave.focus();
  }
  else journalDayInput.focus();
}

$("#journal-use-server").addEventListener("click", () => journalResolveConflict(false));
$("#journal-merge").addEventListener("click", () => journalResolveConflict(true));

async function saveJournalEntry(entry) {
  if (!csrf || !entry || journalRecords.get(entry.day)!==entry || !journalDirty(entry) ||
      entry.conflict || entry.saving || entry.validBody === false) return;
  clearTimeout(entry.saveTimer);
  entry.saving = true;
  entry.error = "";
  const submitted = {...entry.values};
  let saved = false;
  if (entry === journalEntry()) journalRenderStatus(entry);
  try {
    const server = await api("/journal/" + entry.day, {method:"PUT", body:{...submitted, ...journalBodyRequest(submitted.body), revision:entry.revision}});
    if (journalRecords.get(entry.day) !== entry) return;
    saved = true;
    const accepted = journalValues(server);
    for (const {key} of journalFields) {
      if (entry.values[key] === submitted[key] && entry.values[key] !== accepted[key]) {
        entry.values[key] = accepted[key];
        if (entry === journalEntry()) {
          journalControls[key].value = accepted[key];
          if (key === "body") journalEditor.setValue(accepted[key]);
        }
      }
    }
    journalSetBaseline(entry, server);
    document.dispatchEvent(new CustomEvent("journal:saved", {detail:{day:entry.day,record:server}}));
  } catch (error) {
    if (journalRecords.get(entry.day) !== entry) return;
    if (error.data?.journal) {
      entry.conflict = error.data.journal;
      if (entry === journalEntry()) journalRenderConflict(entry);
    } else entry.error = error.message || "保存失败，请重试。";
  } finally {
    entry.saving = false;
    if (saved && journalRecords.get(entry.day) === entry) scheduleJournalSave(entry);
    if (entry === journalEntry()) journalRenderStatus(entry);
  }
}

journalForm.addEventListener("submit", event => {
  event.preventDefault();
  void saveJournalEntry(journalEntry());
});

document.addEventListener("keydown", event => {
  if (journalHost.hidden || $("dialog[open]") || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
  event.preventDefault();
  if (!journalSave.disabled) journalForm.requestSubmit();
});

window.addEventListener("beforeunload", event => {
  if (journalHasDraft()) {
    event.preventDefault();
    event.returnValue = "";
  }
});

const reviewPane = $("#journal-timeline");
let reviewMonth, reviewRequest = 0;
function setReviewMode(show) {
  if (reviewPane.hidden === !show) return;
  ++reviewRequest;
  reviewPane.hidden = !show;
  $(".journal-paper",journalHost).hidden = $(".journal-navigation",journalHost).hidden = show;
  $("#journal-review").textContent = show ? "返回记录" : "月度回顾";
  $("#journal-review").setAttribute("aria-expanded",String(show));
  journalHost.scrollTop = 0;
  if (!journalHost.hidden) window.scrollTo(0,0);
}

function reviewCard(record) {
  const card = el("button","review-card");
  const head = el("span","review-date",dashboardDate.format(dayAsDate(record.day)));
  const weather = record.code == null ? record.weather : condition(record.code)+" · "+degrees(record.degrees)+"C";
  if (weather) head.append(el("small",null,weather));
  card.append(head,el("span","review-excerpt",record.excerpt || "查看记录"));
  const badges = [record.exercise && "已运动",record.done && "目标达成"].filter(Boolean);
  if (badges.length) card.append(el("small","review-check",badges.join(" · ")));
  card.onclick = ()=>openJournal(record.day);
  return card;
}
async function loadReview(day) {
  reviewMonth = monthOf(day);
  const seq = ++reviewRequest;
  const list = $("#review-days"), summary = $("#review-summary");
  $("#review-month").textContent = monthFormat.format(dayAsDate(reviewMonth));
  summary.replaceChildren();
  list.replaceChildren(emptyLine("正在读取…"));
  try {
    const {days,tasks} = await api("/journal/review?month="+reviewMonth.slice(0,7));
    if (seq !== reviewRequest) return;
    for (const [label,count] of [["记录天数",days.length],["运动天数",days.filter(d=>d.exercise).length],["完成待办",tasks]]) {
      const item = el("div",null,label);
      item.prepend(el("strong",null,String(count)));
      summary.append(item);
    }
    list.replaceChildren(...(days.length ? days.map(reviewCard) : [emptyLine("这个月还没有记录")]));
  } catch (error) {
    if (seq === reviewRequest) list.replaceChildren(emptyLine(error.message));
  }
}
$("#journal-review").onclick = ()=>{
  if (!reviewPane.hidden) return setReviewMode(false);
  setReviewMode(true);
  void saveJournalEntry(journalEntry());
  void loadReview(journalCurrentDay || todayKey());
};
$("#review-now").onclick = ()=>loadReview(todayKey());
$("#review-prev").onclick = ()=>{ if (reviewMonth>"0001-01-01") void loadReview(nextDay(reviewMonth,-1)); };
$("#review-next").onclick = ()=>{ if (reviewMonth<"9999-12-01") void loadReview(nextDay(reviewMonth,31)); };
document.addEventListener("journal:saved",event=>{
  if (!reviewPane.hidden && reviewMonth === monthOf(event.detail.day)) void loadReview(reviewMonth);
});
