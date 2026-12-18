"use strict";

const entryPages = {
  home: $("#portal-view"),
  loading: $("#entry-loading"),
  login: $("#login-view"),
  workspace: $("#workspace")
};
const entryLabels = { desk: "工作台", calendar: "月历", journal: "每日记录", cloud: "云文件", projects:"项目", notes:"笔记", bookmarks:"网站收藏" };

let entrySessionResolved = false;
let checkingEntrySession = null;
let workspaceStarted = false;
let lastWorkspaceReveal = 0;
let entryRequiresPassword = false;
const lockDate = new Intl.DateTimeFormat("zh-CN",{timeZone:plannerTimeZone,month:"long",day:"numeric",weekday:"long"});
const lockTime = new Intl.DateTimeFormat("zh-CN",{timeZone:plannerTimeZone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const entryMotion = matchMedia("(prefers-reduced-motion: reduce)");
let clockTimer;
let sceneArrivalTimer;

function updateLockClock() {
  const now = new Date();
  $("#portal-date").textContent = lockDate.format(now);
  const face = lockTime.format(now);
  $("#portal-time").textContent = face;
  $(".portal-clock-face").textContent = face;
  $("#portal-time").dateTime = now.toISOString();
}

function showEntryScreen(screen, focus = false) {
  const changed = entryPages[screen].hidden;
  if (changed && !entryPages.workspace.hidden && screen!=="workspace") rememberPageScroll(activePage);
  if (changed) {
    clearTimeout(sceneArrivalTimer);
    delete entryPages.workspace.dataset.arriving;
    if (screen==="workspace" && !entryMotion.matches && (!entryPages.home.hidden || !entryPages.login.hidden)) {
      entryPages.workspace.dataset.arriving = "";
      sceneArrivalTimer = setTimeout(()=>{ delete entryPages.workspace.dataset.arriving; },460);
    }
  }
  for (const [key, node] of Object.entries(entryPages)) node.hidden = key !== screen;
  if (!changed) return;
  clearInterval(clockTimer);
  if (screen === "home") {
    updateLockClock();
    clockTimer = setInterval(updateLockClock,15000);
    $$("dialog[open]").forEach(dialog => dialog.close());
    $("#upload-tray").hidden = true;
    $("#drop-overlay").hidden = true;
  }
  window.scrollTo({ top: 0, behavior: "instant" });
  if (focus && screen === "home") $("#portal-title").focus({ preventScroll: true });
  if (focus && screen === "login") $("#signin-title").focus({ preventScroll: true });
}

function showEntryLogin(page, focus) {
  $("#signin-destination").textContent = "登录后进入" + entryLabels[page];
  showEntryScreen("login", focus);
}

function resetEntrySession() {
  entrySessionResolved = true;
  workspaceStarted = false;
  entryRequiresPassword = false;
  const page = pageFromHash();
  if (page === "home") showEntryScreen("home");
  else showEntryLogin(page, false);
}

async function acceptEntrySession(mustChange) {
  entrySessionResolved = true;
  entryRequiresPassword = mustChange;
  await routeEntry(true);
}

async function routeEntry(focus = false) {
  const page = pageFromHash();
  if (page === "home") {
    showEntryScreen("home", focus);
    return;
  }
  if (csrf && entryRequiresPassword) {
    showEntryLogin(page, focus);
    if (!$("#form-dialog").open) changePassword(true);
    return;
  }
  if (csrf) {
    const revealing = entryPages.workspace.hidden;
    if (!workspaceStarted) restoreCalendarDay();
    showEntryScreen("workspace");
    if (revealing || page !== activePage ||
        (page === "journal" && journalViewDate() !== journalDayFromHash()) ||
        (page === "projects" && typeof projectIdFromHash === "function" && activeProjectId !== projectIdFromHash())) {
      showPage(page, false, focus);
    }
    if (!workspaceStarted) {
      workspaceStarted = true;
      lastWorkspaceReveal = Date.now();
      await startWorkspace();
    } else if (revealing && Date.now() - lastWorkspaceReveal > 10000) {
      lastWorkspaceReveal = Date.now();
      await checkPulse(true);
    }
    return;
  }
  if (entrySessionResolved) {
    showEntryLogin(page, focus);
    return;
  }
  if (checkingEntrySession) return checkingEntrySession;

  if (entryPages.home.hidden) showEntryScreen("loading");
  checkingEntrySession = api("/session")
    .then(data => enter(data))
    .catch(error => {
      if (pageFromHash() === "home") {
        showEntryScreen("home");
        return;
      }
      entrySessionResolved = error.status === 401;
      showEntryLogin(pageFromHash(), true);
      if (!entrySessionResolved) $("#login-error").textContent = "暂时无法确认登录状态。请重试或重新登录。";
    })
    .finally(() => { checkingEntrySession = null; });
  return checkingEntrySession;
}

function routeEntryFromBrowser() { void routeEntry(true); }
window.addEventListener("hashchange", routeEntryFromBrowser);
window.addEventListener("popstate", routeEntryFromBrowser);
document.addEventListener("DOMContentLoaded", () => {
  void routeEntry();
});

entryPages.home.addEventListener("click", event => {
  if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey ||
      event.metaKey || event.shiftKey || event.target.closest("a, button, .left-inscription, .poem-appreciation")) return;
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed && entryPages.home.contains(selection.anchorNode)) return;
  location.hash = "#desk";
});
