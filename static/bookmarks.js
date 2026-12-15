"use strict";

const bookmarkResults = $("#bookmark-results-list");
const bookmarkQuery = $("#bookmark-query");
const bookmarkSort = $("#bookmark-sort");
const bookmarkNavigation = $("#bookmark-folders");
const bookmarkDashboard = $("#bookmark-quick-links");
const bookmarkDirect = $("#bookmark-direct");
const bookmarkQuickAdd = $("#bookmark-quick-add");
const bookmarkBatchToggle = $("#bookmark-batch-toggle");
const bookmarkBatchBar = $("#bookmark-batch-bar");
const bookmarkBatchCount = $("#bookmark-batch-count");
const bookmarkBatchAll = $("#bookmark-batch-all");
const bookmarkBatchMove = $("#bookmark-batch-move");
const bookmarkBatchDelete = $("#bookmark-batch-delete");
const bookmarkBatchDone = $("#bookmark-batch-done");
const projectBookmarkDialog = $("#project-bookmarks-dialog");
const projectBookmarkQuery = $("#project-bookmark-query");
const projectBookmarkList = $("#project-bookmark-list");
const bookmarkCollator = new Intl.Collator("zh-CN",{numeric:true});
const bookmarkDragType = "application/x-workstation-bookmark";
let bookmarkLibrary = {links:[],folders:[],references:[]};
let bookmarkSignature = "";
let bookmarkRequest = 0;
let bookmarkInFlight = null;
let bookmarkLastFetched = 0;
let bookmarkLoaded = false;
let bookmarkScope = workspacePreferences.get("bookmarkScope","all");
let bookmarkSortBy = workspacePreferences.get("bookmarkSort","recent");
if (!["recent","visits","title","domain"].includes(bookmarkSortBy)) bookmarkSortBy = "recent";
if (bookmarkSort) bookmarkSort.value = bookmarkSortBy;
let bookmarkReorderBusy = false;
let bookmarkDragging = null;
let bookmarkBatchMode = false;
const bookmarkSelected = new Set();
let projectBookmarkTarget = null;
let bookmarkVisibleLimit = 80;

function bookmarkFolder(id) {
  return bookmarkLibrary.folders.find(folder=>folder.id===id);
}

function safeBookmarkAddress(value) {
  try {
    const url = new URL(value);
    if (["http:","https:"].includes(url.protocol) && !url.username && !url.password) return url;
  } catch {}
  return null;
}

function openBookmarkUrl(value) {
  const url = safeBookmarkAddress(value);
  if (url) window.open(url.href,"_blank","noopener,noreferrer");
  else toast("网址无效");
}

function hostTone(host) {
  let hash = 0;
  for (let i = 0; i < host.length; i++) hash = ((hash << 5) - hash + host.charCodeAt(i)) | 0;
  return String(Math.abs(hash) % 6);
}

function bookmarkMark(item) {
  const host = (safeBookmarkAddress(item.url)?.hostname || "").toLowerCase();
  const mark = el("span","bookmark-mark");
  mark.setAttribute("aria-hidden","true");
  if (/(?:^|\.)zhihu\.com$/.test(host)) { mark.dataset.site = "zhihu"; mark.textContent = "知"; }
  else if (/(?:^|\.)bilibili\.com$/.test(host)) { mark.dataset.site = "bilibili"; mark.textContent = "B"; }
  else if (/(?:^|\.)deepseek\.com$/.test(host)) { mark.dataset.site = "deepseek"; mark.textContent = "DS"; }
  else if (/(?:^|\.)(?:chatgpt|openai)\.com$/.test(host)) { mark.dataset.site = "chatgpt"; mark.textContent = "GPT"; }
  else if (host==="gemini.google.com") { mark.dataset.site = "gemini"; mark.textContent = "✦"; }
  else if (/(?:^|\.)claude\.ai$/.test(host)) { mark.dataset.site = "claude"; mark.textContent = "CL"; }
  else if (/(?:^|\.)github\.com$/.test(host)) { mark.dataset.site = "github"; mark.textContent = "GH"; }
  else if (host==="scholar.google.com" || host==="scholar.google.com.hk") { mark.dataset.site = "scholar"; mark.textContent = "GS"; }
  else if (/(?:^|\.)arxiv\.org$/.test(host)) { mark.dataset.site = "arxiv"; mark.textContent = "arX"; }
  else if (/(?:^|\.)ieee\.org$/.test(host)) { mark.dataset.site = "ieee"; mark.textContent = "IEEE"; }
  else if (/(?:^|\.)notion\.(?:so|site)$/.test(host)) { mark.dataset.site = "notion"; mark.textContent = "N"; }
  else if (/(?:^|\.)(?:youtube\.com|youtu\.be)$/.test(host)) { mark.dataset.site = "youtube"; mark.textContent = "YT"; }
  else if (/(?:^|\.)wikipedia\.org$/.test(host)) { mark.dataset.site = "wiki"; mark.textContent = "W"; }
  else if (/(?:^|\.)huggingface\.co$/.test(host)) { mark.dataset.site = "huggingface"; mark.textContent = "HF"; }
  else if (/(?:^|\.)juejin\.cn$/.test(host)) { mark.dataset.site = "juejin"; mark.textContent = "掘"; }
  else if (/(?:^|\.)weread\.qq\.com$/.test(host)) { mark.dataset.site = "weread"; mark.textContent = "读"; }
  else if (/(?:^|\.)douban\.com$/.test(host)) { mark.dataset.site = "douban"; mark.textContent = "豆"; }
  else if (/邮箱|邮件|mail/i.test(item.title) || /(^|\.)mail\./.test(host)) {
    mark.dataset.site = "mail";
    mark.innerHTML = icon("mail");
  } else {
    mark.dataset.tone = hostTone(host || item.title);
    mark.textContent = Array.from(host.replace(/^www\./i,"") || item.title)[0]?.toUpperCase() || "•";
  }
  return mark;
}

function recordBookmarkVisit(item) {
  if (!item?.id || !csrf) return;
  item.visits = (item.visits || 0) + 1;
  item.last_opened = Date.now() / 1000;
  void api("/bookmarks/" + item.id + "/visit", { method: "POST" }).catch(() => {});
  renderBookmarkDirect();
}

function bookmarkProjectsFor(bookmarkId) {
  const projectIds = new Set(bookmarkLibrary.references.filter(r => r.bookmark === bookmarkId).map(r => r.project));
  if (!projectIds.size) return [];
  return workEntries.filter(entry => entry.kind === "project" && projectIds.has(entry.id));
}

function bookmarkAnchor(item, className, details = false) {
  const link = el("a", className);
  const address = safeBookmarkAddress(item.url);
  if (address) link.href = address.href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.draggable = false;
  link.title = item.title + (item.note ? " — " + item.note : "");
  link.addEventListener("click", event => {
    if (bookmarkBatchMode && link.closest("#bookmark-results-list")) {
      event.preventDefault();
      return;
    }
    recordBookmarkVisit(item);
  });
  link.append(bookmarkMark(item));
  const label = el("span", "bookmark-item-label");
  label.append(el("strong", null, item.title));
  if (details && address) {
    label.append(el("small", null, address.hostname.replace(/^www\./i,"") +
      (address.pathname === "/" ? "" : address.pathname)));
  }
  if (details && item.note) {
    label.append(el("span", "bookmark-item-note", item.note));
  }
  if (details) {
    const badges = el("span", "bookmark-item-badges");
    const folder = item.folder && bookmarkFolder(item.folder);
    if (folder && !bookmarkFolder(bookmarkScope)) {
      badges.append(el("span", "bookmark-badge", folder.name));
    }
    for (const project of bookmarkProjectsFor(item.id).slice(0, 2)) {
      badges.append(el("span", "bookmark-badge project", project.title));
    }
    if ((item.visits || 0) > 0) {
      badges.append(el("span", "bookmark-badge visits", item.visits + " 次"));
    }
    if (badges.childElementCount) label.append(badges);
  }
  link.append(label);
  return link;
}

function pinnedBookmarks() {
  return bookmarkLibrary.links.filter(item=>item.position!==null)
    .sort((first,second)=>first.position-second.position);
}

function renderBookmarkDirect() {
  const visited = bookmarkLibrary.links.filter(item => (item.visits || 0) > 0)
    .sort((a, b) => (b.visits || 0) - (a.visits || 0) || (b.last_opened || 0) - (a.last_opened || 0))
    .slice(0, 8);
  const picks = visited.length ? visited : pinnedBookmarks().slice(0, 8);
  bookmarkDirect.hidden = !picks.length;
  if (!picks.length) {
    bookmarkDirect.replaceChildren();
    return;
  }
  const heading = el("span", "bookmark-direct-label");
  heading.innerHTML = icon(visited.length ? "clock" : "pin");
  heading.append(document.createTextNode(visited.length ? "高频直达" : "置顶直达"));
  bookmarkDirect.replaceChildren(heading, ...picks.map(item => {
    const tile = el("div", "bookmark-direct-tile");
    tile.append(bookmarkAnchor(item, "bookmark-quick-link bookmark-direct-link"));
    return tile;
  }));
}

async function reloadBookmarks(quiet=false) {
  const session = csrf;
  if (!session) return;
  if (quiet && bookmarkInFlight) return bookmarkInFlight;
  if (quiet && bookmarkLoaded && Date.now() - bookmarkLastFetched < 2500) return;
  const request = ++bookmarkRequest;
  const task = (async () => {
    try {
      const result = await api("/bookmarks");
      if (request!==bookmarkRequest || csrf!==session) return;
      bookmarkLibrary = result;
      bookmarkLoaded = true;
      bookmarkLastFetched = Date.now();
      if (!["all","pinned","ungrouped"].includes(bookmarkScope) && !bookmarkFolder(bookmarkScope)) setBookmarkScope("all");
      const validIds = new Set(bookmarkLibrary.links.map(l => l.id));
      for (const id of [...bookmarkSelected]) if (!validIds.has(id)) bookmarkSelected.delete(id);
      const signature = JSON.stringify(result);
      if (signature!==bookmarkSignature) {
        bookmarkSignature = signature;
        renderBookmarkDashboard();
        renderBookmarkDirect();
        renderBookmarkNavigation();
        renderBookmarkResults();
        refreshProjectBookmarks();
      }
    } catch(error) {
      if (request!==bookmarkRequest || csrf!==session) return;
      if (!bookmarkLoaded) bookmarkResults.replaceChildren(emptyLine("暂时无法读取网站收藏"),
        iconButton("restore","重新加载网站收藏",()=>reloadBookmarks()));
      else if (!quiet) toast(error.message);
    } finally {
      if (bookmarkInFlight === task) bookmarkInFlight = null;
    }
  })();
  bookmarkInFlight = task;
  return task;
}

function setBookmarkScope(scope) {
  bookmarkScope = scope;
  workspacePreferences.set("bookmarkScope",scope);
}

function chooseBookmarkScope(scope) {
  setBookmarkScope(scope);
  bookmarkQuery.value = "";
  bookmarkVisibleLimit = 80;
  bookmarkSelected.clear();
  updateBatchUI();
  renderBookmarkNavigation();
  renderBookmarkResults();
  $$("[data-bookmark-scope]",bookmarkNavigation).find(button=>button.dataset.bookmarkScope===scope)?.focus({preventScroll:true});
}

function installFolderDropTarget(button, folderId, folderName) {
  button.addEventListener("dragover", event => {
    if (!bookmarkDragging || !event.dataTransfer?.types.includes(bookmarkDragType)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    button.classList.add("folder-drop-target");
  });
  button.addEventListener("dragleave", event => {
    if (!(event.relatedTarget instanceof Node) || !button.contains(event.relatedTarget)) {
      button.classList.remove("folder-drop-target");
    }
  });
  button.addEventListener("drop", async event => {
    const source = event.dataTransfer?.getData(bookmarkDragType);
    button.classList.remove("folder-drop-target");
    if (!source || source !== bookmarkDragging) return;
    event.preventDefault();
    event.stopPropagation();
    const item = bookmarkLibrary.links.find(l => l.id === source);
    if (!item || (item.folder || "") === (folderId || "")) return;
    try {
      await api("/bookmarks/" + source, { method: "PATCH", body: { folder: folderId || "", expected: item.updated } });
      await reloadBookmarks();
      toast("已移入「" + folderName + "」");
    } catch (error) {
      toast(error.message);
      if (error.status === 409) void reloadBookmarks(true);
    }
  });
}

function renderBookmarkNavigation() {
  const counts = new Map();
  let ungroupedCount = 0;
  let pinnedCount = 0;
  for (const link of bookmarkLibrary.links) {
    if (link.position !== null) pinnedCount++;
    if (link.folder) counts.set(link.folder, (counts.get(link.folder) || 0) + 1);
    else ungroupedCount++;
  }
  const nodes = [];
  function makeNavItem(scope, title, symbol, count, dropFolderId = undefined) {
    const button = iconButton(symbol, title, () => chooseBookmarkScope(scope), "nav-item");
    button.dataset.bookmarkScope = scope;
    button.classList.toggle("active", scope === bookmarkScope);
    if (scope === bookmarkScope) button.setAttribute("aria-current", "true");
    button.append(el("span", "folder-name", title));
    if (bookmarkLoaded) button.append(el("span", "nav-count", String(count)));
    if (dropFolderId !== undefined) installFolderDropTarget(button, dropFolderId, title);
    return button;
  }
  nodes.push(
    makeNavItem("all", "全部网站", "bookmark", bookmarkLibrary.links.length),
    makeNavItem("pinned", "工作台置顶", "pin", pinnedCount),
    makeNavItem("ungrouped", "未分组", "layers", ungroupedCount, "")
  );
  const sortedFolders = [...bookmarkLibrary.folders].sort((a,b) => bookmarkCollator.compare(a.name, b.name));
  if (sortedFolders.length) {
    nodes.push(el("div", "bookmark-nav-divider"));
    for (const folder of sortedFolders) {
      nodes.push(makeNavItem(folder.id, folder.name, "folder", counts.get(folder.id) || 0, folder.id));
    }
  }
  bookmarkNavigation.replaceChildren(...nodes);
}

function matchingBookmarks(links, query) {
  const term = query.trim().toLocaleLowerCase("zh-CN");
  if (!term) return [...links];
  return links.filter(item =>
    (item.title + "\n" + item.url + "\n" + (item.note || "")).toLocaleLowerCase("zh-CN").includes(term)
  );
}

function sortBookmarks(links) {
  if (bookmarkScope === "pinned" && !bookmarkQuery.value.trim()) return links;
  const copy = [...links];
  if (bookmarkSortBy === "visits") {
    copy.sort((a, b) => (b.visits || 0) - (a.visits || 0) || (b.last_opened || 0) - (a.last_opened || 0) || b.updated - a.updated);
  } else if (bookmarkSortBy === "title") {
    copy.sort((a, b) => bookmarkCollator.compare(a.title, b.title));
  } else if (bookmarkSortBy === "domain") {
    const hostOf = item => (safeBookmarkAddress(item.url)?.hostname || "").replace(/^www\./i, "");
    copy.sort((a, b) => bookmarkCollator.compare(hostOf(a), hostOf(b)) || bookmarkCollator.compare(a.title, b.title));
  } else {
    copy.sort((a, b) => b.updated - a.updated);
  }
  return copy;
}

function currentScopeRows() {
  const folder = bookmarkFolder(bookmarkScope);
  const query = bookmarkQuery.value.trim();
  const links = bookmarkScope === "pinned" ? pinnedBookmarks() :
    bookmarkScope === "ungrouped" ? bookmarkLibrary.links.filter(item => !item.folder) :
    folder ? bookmarkLibrary.links.filter(item => item.folder === folder.id) : bookmarkLibrary.links;
  return sortBookmarks(matchingBookmarks(links, query));
}

function updateBatchUI() {
  if (!bookmarkBatchBar) return;
  bookmarkBatchBar.hidden = !bookmarkBatchMode;
  bookmarkBatchToggle?.setAttribute("aria-pressed", String(bookmarkBatchMode));
  const count = bookmarkSelected.size;
  bookmarkBatchCount.textContent = "已选 " + count + " 个网站";
  bookmarkBatchMove.disabled = count === 0;
  bookmarkBatchDelete.disabled = count === 0;
}

function setBatchMode(enabled) {
  bookmarkBatchMode = Boolean(enabled);
  if (!bookmarkBatchMode) bookmarkSelected.clear();
  updateBatchUI();
  renderBookmarkResults();
}

async function copyBookmarkUrl(item) {
  try {
    await navigator.clipboard.writeText(item.url);
    toast("已复制网址");
  } catch {
    toast("无法访问剪贴板");
  }
}

async function deleteBookmarkItem(item) {
  await api("/bookmarks/" + item.id, { method: "DELETE" });
  await reloadBookmarks();
  toast("已删除收藏", async () => {
    await api("/bookmarks/" + item.id + "/restore", { method: "POST" });
    await reloadBookmarks();
  });
}

function openBookmarkMoveDialog(ids) {
  openForm(ids.length > 1 ? "移动 " + ids.length + " 个网站" : "移动网站", "", [
    { name: "folder", label: "目标收藏夹", value: "",
      options: [{ value: "", label: "未分组" }, ...bookmarkLibrary.folders.map(f => ({ value: f.id, label: f.name }))] }
  ], async value => {
    await api("/bookmarks/batch", { method: "POST", body: { action: "move", ids, folder: value.folder } });
    bookmarkSelected.clear();
    updateBatchUI();
    await reloadBookmarks();
    toast("已移动 " + ids.length + " 个网站");
  }, "移动");
}

function openBookmarkContextMenu(item, contextEvent) {
  $$(".file-menu").forEach(m => m.remove());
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
  add("新标签页打开", "link", () => { recordBookmarkVisit(item); openBookmarkUrl(item.url); });
  add("复制网址", "copy", () => copyBookmarkUrl(item));
  add(item.position !== null ? "取消工作台置顶" : "置顶到工作台", "pin", async () => {
    await api("/bookmarks/" + item.id, { method: "PATCH", body: { pinned: item.position === null, expected: item.updated } });
    await reloadBookmarks();
  });
  add("移动到收藏夹", "folder", () => openBookmarkMoveDialog([item.id]));
  add("编辑网站", "edit", () => editBookmark(item));
  add("删除收藏", "trash", () => deleteBookmarkItem(item), true);
  document.body.append(menu);
  const rect = menu.getBoundingClientRect();
  menu.style.left = Math.max(8, Math.min(contextEvent.clientX, window.innerWidth - rect.width - 10)) + "px";
  menu.style.top = Math.max(8, Math.min(contextEvent.clientY, window.innerHeight - rect.height - 10)) + "px";
  menu.addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); menu.remove(); } });
  $("button", menu)?.focus();
}

function renderBookmarkResults() {
  const folder = bookmarkFolder(bookmarkScope);
  const query = bookmarkQuery.value.trim();
  const rows = currentScopeRows();
  $("#bookmark-scope-name").textContent = folder?.name ||
    (bookmarkScope === "pinned" ? "工作台置顶" : bookmarkScope === "ungrouped" ? "未分组" : "全部网站");
  $("#bookmark-folder-settings").hidden = !folder;
  $("#bookmark-result-count").textContent = bookmarkLoaded ? rows.length + " 个网站" : "";
  if (bookmarkSort) bookmarkSort.hidden = bookmarkScope === "pinned" && !query;
  if (!bookmarkLoaded) return;
  if (rows.length) {
    bookmarkResults.replaceChildren(...rows.slice(0, bookmarkVisibleLimit)
      .map(item => bookmarkRow(item, bookmarkScope === "pinned" && !query, query)));
    if (rows.length > bookmarkVisibleLimit) {
      const more = el("button", "button secondary bookmark-show-more", "显示更多（剩余 " + (rows.length - bookmarkVisibleLimit) + " 个）");
      more.type = "button";
      more.addEventListener("click", () => {
        const next = rows[bookmarkVisibleLimit].id;
        bookmarkVisibleLimit += 80;
        renderBookmarkResults();
        $("[data-bookmark-id='" + next + "'] a", bookmarkResults)?.focus();
      });
      bookmarkResults.append(more);
    }
    return;
  }
  const empty = query ? "没有匹配的网站" :
    bookmarkScope === "pinned" ? "还没有置顶网站" :
    bookmarkScope === "ungrouped" ? "所有网站都已整理到收藏夹" : "还没有收藏网站，粘贴上方网址即可添加";
  bookmarkResults.replaceChildren(el("p", "bookmark-empty", empty));
}

function bookmarkRow(item, reorder, query = "") {
  const selected = bookmarkSelected.has(item.id);
  const row = el("div", "bookmark-row" + (selected ? " is-selected" : ""));
  row.dataset.bookmarkId = item.id;
  if (bookmarkBatchMode) {
    const check = el("input", "bookmark-select-check");
    check.type = "checkbox";
    check.checked = selected;
    check.setAttribute("aria-label", "选择 " + item.title);
    check.addEventListener("change", () => {
      if (check.checked) bookmarkSelected.add(item.id);
      else bookmarkSelected.delete(item.id);
      row.classList.toggle("is-selected", check.checked);
      updateBatchUI();
    });
    row.append(check);
    row.addEventListener("click", event => {
      if (event.target === check || event.target.closest("button")) return;
      check.checked = !check.checked;
      check.dispatchEvent(new Event("change"));
    });
  }
  const link = bookmarkAnchor(item, "bookmark-row-link", true);
  if (query) {
    for (const node of $$("strong, small, .bookmark-item-note", link)) highlightText(node, query);
  }
  const copyBtn = iconButton("copy", "复制网址", () => void copyBookmarkUrl(item), "icon-button bookmark-copy");
  const pin = iconButton("pin", item.position !== null ? "取消置顶" : "置顶到工作台", async () => {
    pin.disabled = true;
    try {
      await api("/bookmarks/" + item.id, { method: "PATCH", body: { pinned: item.position === null, expected: item.updated } });
      await reloadBookmarks();
      $("[data-bookmark-id='" + item.id + "'] .bookmark-pin", bookmarkResults)?.focus({ preventScroll: true });
    } catch (error) {
      toast(error.message);
      if (error.status === 409) void reloadBookmarks(true);
    } finally { pin.disabled = false; }
  }, "icon-button bookmark-pin");
  pin.setAttribute("aria-pressed", String(item.position !== null));
  const edit = iconButton("more", "编辑网站 " + item.title, () => editBookmark(item));
  const actions = el("div", "bookmark-row-actions");
  if (reorder && !bookmarkBatchMode) {
    const order = pinnedBookmarks();
    const index = order.findIndex(entry => entry.id === item.id);
    for (const [step, label] of [[-1, "上移"], [1, "下移"]]) {
      const target = order[index + step];
      const control = iconButton("down", label + item.title, () => {
        if (target) void movePinnedBookmark(item.id, target.id, step > 0);
      }, "icon-button bookmark-step");
      control.dataset.step = String(step);
      control.disabled = !target;
      actions.append(control);
    }
  }
  if (!bookmarkBatchMode) {
    installBookmarkDrag(row, item.id, reorder);
    row.addEventListener("contextmenu", event => {
      event.preventDefault();
      event.stopPropagation();
      openBookmarkContextMenu(item, event);
    });
  }
  actions.append(copyBtn, pin, edit);
  row.append(link, actions);
  return row;
}

function renderBookmarkDashboard() {
  const items = pinnedBookmarks();
  $("#bookmark-quickbar").hidden = !items.length;
  bookmarkDashboard.replaceChildren(...items.map(item => {
    const tile = el("div", "bookmark-quick-tile");
    tile.dataset.bookmarkId = item.id;
    tile.append(bookmarkAnchor(item, "bookmark-quick-link"));
    installBookmarkDrag(tile, item.id, true);
    return tile;
  }));
}

function installBookmarkDrag(tile, id, allowReorder = true) {
  tile.draggable = true;
  tile.addEventListener("dragstart", event => {
    if (event.target !== tile || !event.dataTransfer) return;
    bookmarkDragging = id;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(bookmarkDragType, id);
    tile.classList.add("bookmark-dragging");
  });
  if (allowReorder) {
    tile.addEventListener("dragover", event => {
      if (!bookmarkDragging || bookmarkDragging === id || !event.dataTransfer?.types.includes(bookmarkDragType)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      tile.classList.add("bookmark-drop");
    });
    tile.addEventListener("dragleave", event => {
      if (!(event.relatedTarget instanceof Node) || !tile.contains(event.relatedTarget)) tile.classList.remove("bookmark-drop");
    });
    tile.addEventListener("drop", event => {
      const source = event.dataTransfer?.getData(bookmarkDragType);
      if (!source || source !== bookmarkDragging || source === id) return;
      event.preventDefault();
      event.stopPropagation();
      tile.classList.remove("bookmark-drop");
      const area = tile.getBoundingClientRect();
      const after = tile.classList.contains("bookmark-row") ?
        event.clientY > area.top + area.height / 2 : event.clientX > area.left + area.width / 2;
      void movePinnedBookmark(source, id, after);
    });
  }
  tile.addEventListener("dragend", () => {
    bookmarkDragging = null;
    tile.classList.remove("bookmark-dragging");
    $$(".bookmark-drop, .folder-drop-target").forEach(node => node.classList.remove("bookmark-drop", "folder-drop-target"));
  });
}

async function movePinnedBookmark(source, target, after) {
  if (bookmarkReorderBusy || source === target) return;
  const expected = pinnedBookmarks().map(item => item.id);
  if (!expected.includes(source) || !expected.includes(target)) return;
  const order = expected.filter(id => id !== source);
  order.splice(order.indexOf(target) + Number(after), 0, source);
  if (order.every((id, index) => id === expected[index])) return;
  bookmarkReorderBusy = true;
  const focusStep = document.activeElement?.dataset.step;
  try {
    await api("/bookmarks/pins", { method: "PUT", body: { expected, order } });
    await reloadBookmarks();
    if (focusStep) {
      const row = $("[data-bookmark-id='" + source + "']", bookmarkResults);
      if (row) ($("[data-step='" + focusStep + "']:enabled", row) || $(".bookmark-row-link", row)).focus({ preventScroll: true });
    }
  } catch (error) {
    toast(error.message);
    if (error.status === 409) await reloadBookmarks(true);
  } finally { bookmarkReorderBusy = false; }
}

function editBookmark(existing = null, initial = {}) {
  const folder = bookmarkFolder(bookmarkScope);
  openForm(existing ? "编辑网站" : "添加链接", "", [
    { name: "url", label: "网址", value: existing?.url || initial.url, maxLength: 2048 },
    { name: "title", label: "名称（留空自动取域名）", value: existing?.title || initial.title, maxLength: 120, required: false },
    { name: "folder", label: "收藏夹", value: existing ? existing.folder || "" : folder?.id || "",
      options: [{ value: "", label: "未分组" }, ...bookmarkLibrary.folders.map(item => ({ value: item.id, label: item.name }))] },
    { name: "note", label: "备注（选填）", type: "textarea", value: existing?.note || "", maxLength: 400, required: false }
  ], async value => {
    const changes = existing ? { expected: existing.updated } : { pinned: bookmarkScope === "pinned" };
    await api("/bookmarks" + (existing ? "/" + existing.id : ""), {
      method: existing ? "PATCH" : "POST", body: { ...value, ...changes }
    });
    await reloadBookmarks();
    toast(existing ? "收藏已更新" : "已添加网站");
  }, "保存");
  if (!existing) return;
  $("#dialog-fields").append(iconButton("trash", "删除网站收藏", async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      closeForm();
      await deleteBookmarkItem(existing);
    } catch (error) { toast(error.message); }
    finally { button.disabled = false; }
  }, "icon-button destructive bookmark-form-remove"));
}

function editBookmarkFolder(folder = null) {
  const path = "/bookmarks/folders" + (folder ? "/" + folder.id : "");
  openForm(folder ? "收藏夹设置" : "新建收藏夹", "",
    [{ name: "name", label: "收藏夹名称", value: folder?.name, maxLength: 100 }], async value => {
      const result = await api(path, { method: folder ? "PATCH" : "POST", body: value });
      if (!folder) {
        setBookmarkScope(result.id);
        bookmarkQuery.value = "";
        bookmarkVisibleLimit = 80;
      }
      await reloadBookmarks();
      toast(folder ? "收藏夹已更新" : "已新建收藏夹");
    }, "保存");
  if (!folder) return;
  $("#dialog-fields").append(iconButton("trash", "删除收藏夹", async event => {
    if (!window.confirm("删除这个收藏夹？其中的网站将移到「未分组」。")) return;
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await api(path, { method: "DELETE" });
      setBookmarkScope("all");
      bookmarkQuery.value = "";
      closeForm();
      await reloadBookmarks();
      toast("已删除收藏夹");
    } catch (error) { $("#dialog-error").textContent = error.message; }
    finally { button.disabled = false; }
  }, "icon-button destructive bookmark-form-remove"));
}

function projectSavedLinks(project) {
  const ids = new Set(bookmarkLibrary.references.filter(item => item.project === project).map(item => item.bookmark));
  return bookmarkLibrary.links.filter(link => ids.has(link.id));
}

function renderProjectBookmarkSummary(summary) {
  const items = projectSavedLinks(summary.dataset.projectBookmarks);
  const list = $(".project-saved-links", summary);
  list.hidden = !items.length;
  list.replaceChildren(...items.map(link => bookmarkAnchor(link, "project-site-link")));
}

function projectBookmarkSummary(project) {
  const summary = el("section", "project-bookmark-summary");
  summary.dataset.projectBookmarks = project.id;
  const head = el("div", "project-bookmark-summary-head");
  head.append(el("h3", null, "相关网站"));
  const manage = iconButton("link", "管理项目网站", () => openProjectBookmarks(project), "button secondary");
  manage.append(el("span", null, "关联网站"));
  head.append(manage);
  summary.append(head, el("div", "project-saved-links"));
  renderProjectBookmarkSummary(summary);
  return summary;
}

function renderProjectBookmarkPicker() {
  if (!projectBookmarkTarget || !projectBookmarkDialog.open) return;
  const project = projectBookmarkTarget.id;
  const associated = new Set(projectSavedLinks(project).map(link => link.id));
  const matches = matchingBookmarks(bookmarkLibrary.links, projectBookmarkQuery.value);
  matches.sort((first, second) => Number(associated.has(second.id)) - Number(associated.has(first.id)));
  if (!matches.length) {
    projectBookmarkList.replaceChildren(emptyLine(bookmarkLibrary.links.length ? "没有匹配的网站" : "先添加网站收藏，再关联到项目"));
    return;
  }
  const active = document.activeElement?.closest("[data-bookmark-reference]")?.dataset.bookmarkReference;
  const rows = matches.slice(0, 100).map(item => {
    const row = el("div", "bookmark-row project-bookmark-row");
    const linked = associated.has(item.id);
    const button = iconButton(linked ? "check" : "plus", (linked ? "取消关联 " : "关联 ") + item.title, async () => {
      button.disabled = true;
      try {
        await api("/bookmarks/projects/" + project + "/" + item.id, { method: linked ? "DELETE" : "PUT" });
        await reloadBookmarks();
      } catch (error) { toast(error.message); }
      finally { button.disabled = false; }
    });
    button.dataset.bookmarkReference = item.id;
    button.setAttribute("aria-pressed", String(linked));
    row.append(bookmarkAnchor(item, "bookmark-row-link", true), button);
    return row;
  });
  if (matches.length > 100) rows.push(emptyLine("搜索名称或网址可继续查找"));
  projectBookmarkList.replaceChildren(...rows);
  if (active) $("[data-bookmark-reference='" + active + "']", projectBookmarkList)?.focus({ preventScroll: true });
}

function refreshProjectBookmarks() {
  $$(".project-bookmark-summary").forEach(renderProjectBookmarkSummary);
  renderProjectBookmarkPicker();
}

function openProjectBookmarks(project) {
  projectBookmarkTarget = project;
  $("#project-bookmarks-name").textContent = project.title;
  projectBookmarkQuery.value = "";
  if (!projectBookmarkDialog.open) projectBookmarkDialog.showModal();
  renderProjectBookmarkPicker();
  projectBookmarkQuery.focus();
  void reloadBookmarks(true);
}

// Inline quick-add form
bookmarkQuickAdd?.addEventListener("submit", async event => {
  event.preventDefault();
  const urlInput = bookmarkQuickAdd.elements.url;
  const titleInput = bookmarkQuickAdd.elements.title;
  const rawUrl = urlInput.value.trim();
  if (!rawUrl) { urlInput.focus(); return; }
  const submit = $(".bookmark-quick-submit", bookmarkQuickAdd);
  if (submit.disabled) return;
  submit.disabled = true;
  try {
    const folder = bookmarkFolder(bookmarkScope);
    await api("/bookmarks", {
      method: "POST",
      body: {
        url: rawUrl,
        title: titleInput.value.trim(),
        folder: folder?.id || "",
        pinned: bookmarkScope === "pinned"
      }
    });
    urlInput.value = "";
    titleInput.value = "";
    await reloadBookmarks();
    toast("已快速收藏");
  } catch (error) {
    toast(error.message);
  } finally {
    submit.disabled = false;
  }
});

// Global Ctrl+V on Bookmarks page prefills quick-add when pasting a URL
document.addEventListener("paste", event => {
  if (activePage !== "bookmarks" || $("#workspace").hidden || $("dialog[open]")) return;
  const active = document.activeElement;
  if (active && (active.isContentEditable || active.closest("input, textarea, select"))) return;
  const text = event.clipboardData?.getData("text/plain")?.trim();
  if (!text || text.includes("\n") || !/^https?:\/\/\S+/i.test(text)) return;
  event.preventDefault();
  if (bookmarkQuickAdd) {
    bookmarkQuickAdd.elements.url.value = text;
    bookmarkQuickAdd.elements.title.focus();
    toast("已填入剪贴板网址，按回车即可收藏");
  }
});

// Batch actions
bookmarkBatchToggle?.addEventListener("click", () => setBatchMode(!bookmarkBatchMode));
bookmarkBatchDone?.addEventListener("click", () => setBatchMode(false));
bookmarkBatchAll?.addEventListener("click", () => {
  const visible = currentScopeRows().slice(0, bookmarkVisibleLimit);
  const allSelected = visible.length > 0 && visible.every(item => bookmarkSelected.has(item.id));
  for (const item of visible) {
    if (allSelected) bookmarkSelected.delete(item.id);
    else bookmarkSelected.add(item.id);
  }
  updateBatchUI();
  renderBookmarkResults();
});
bookmarkBatchMove?.addEventListener("click", () => {
  if (bookmarkSelected.size) openBookmarkMoveDialog([...bookmarkSelected]);
});
bookmarkBatchDelete?.addEventListener("click", async () => {
  const ids = [...bookmarkSelected];
  if (!ids.length) return;
  bookmarkBatchDelete.disabled = true;
  try {
    const result = await api("/bookmarks/batch", { method: "POST", body: { action: "delete", ids } });
    bookmarkSelected.clear();
    updateBatchUI();
    await reloadBookmarks();
    toast("已删除 " + result.count + " 个网站", async () => {
      await api("/bookmarks/batch", { method: "POST", body: { action: "restore", ids: result.ids } });
      await reloadBookmarks();
    });
  } catch (error) { toast(error.message); }
  finally { updateBatchUI(); }
});

$("#add-bookmark").addEventListener("click", () => editBookmark());
$("#add-bookmark-folder").addEventListener("click", () => editBookmarkFolder());
$("#bookmark-folder-settings").addEventListener("click", () => {
  const folder = bookmarkFolder(bookmarkScope);
  if (folder) editBookmarkFolder(folder);
});
bookmarkSort?.addEventListener("change", () => {
  bookmarkSortBy = bookmarkSort.value;
  workspacePreferences.set("bookmarkSort", bookmarkSortBy);
  bookmarkVisibleLimit = 80;
  renderBookmarkResults();
});
bookmarkQuery.addEventListener("input", event => {
  if (event.isComposing) return;
  bookmarkVisibleLimit = 80;
  renderBookmarkResults();
});
bookmarkQuery.addEventListener("compositionend", () => {
  bookmarkVisibleLimit = 80;
  renderBookmarkResults();
});
projectBookmarkQuery.addEventListener("input", event => { if (!event.isComposing) renderProjectBookmarkPicker(); });
projectBookmarkQuery.addEventListener("compositionend", renderProjectBookmarkPicker);
$("#close-project-bookmarks").addEventListener("click", () => projectBookmarkDialog.close());
projectBookmarkDialog.addEventListener("close", () => { projectBookmarkTarget = null; });
const bookmarkImport = $("#bookmark-import-file");
const bookmarkImportButton = $("#import-bookmarks");
bookmarkImportButton.addEventListener("click", () => bookmarkImport.click());
bookmarkImport.addEventListener("change", async () => {
  const file = bookmarkImport.files[0];
  bookmarkImport.value = "";
  if (!file) return;
  if (file.size > 2 * 1024 ** 2) { toast("书签文件最大 2 MB"); return; }
  bookmarkImportButton.disabled = true;
  try {
    const result = await api("/bookmarks/import", { method: "POST", body: { html: await file.text() } });
    setBookmarkScope("all");
    bookmarkQuery.value = "";
    bookmarkVisibleLimit = 80;
    await reloadBookmarks();
    renderBookmarkNavigation();
    renderBookmarkResults();
    toast("已导入 " + result.added + " 个网站，跳过 " + result.skipped + " 个");
  } catch (error) { toast(error.message); }
  finally { bookmarkImportButton.disabled = false; }
});

document.addEventListener("workspace:page", event => {
  if (event.detail.page === "bookmarks") {
    renderBookmarkDirect();
    renderBookmarkNavigation();
    if (bookmarkLoaded) renderBookmarkResults();
    else if (!bookmarkResults.childElementCount) bookmarkResults.append(el("div", "work-skeleton"));
    void reloadBookmarks(true);
  } else if (bookmarkBatchMode) {
    setBatchMode(false);
  }
});
document.addEventListener("workspace:reset", () => {
  bookmarkRequest++;
  bookmarkInFlight = null;
  bookmarkLastFetched = 0;
  bookmarkLibrary = { links: [], folders: [], references: [] };
  bookmarkSignature = "";
  bookmarkLoaded = false;
  bookmarkVisibleLimit = 80;
  bookmarkDragging = null;
  bookmarkBatchMode = false;
  bookmarkSelected.clear();
  updateBatchUI();
  bookmarkQuery.value = "";
  bookmarkNavigation.replaceChildren();
  bookmarkResults.replaceChildren();
  bookmarkDirect.replaceChildren();
  bookmarkDirect.hidden = true;
  renderBookmarkDashboard();
});
