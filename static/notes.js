"use strict";

const noteCategories = {technology:"技术文章",life:"生活记录",reflection:"格物思考"};
const noteViews = {recent:"最近",favorite:"收藏",trash:"回收站"};
const noteWorkspace = $("#note-workspace");
const noteNavigation = $("#note-categories");
const noteList = $("#note-list");
const noteSearch = $("#local-note-query");
const noteReading = $("#note-reading");
const noteSort = $("#note-sort");
const notesTime = new Intl.DateTimeFormat("zh-CN",{
  timeZone:plannerTimeZone,month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"
});
const noteCollator = new Intl.Collator("zh-CN",{numeric:true});
const noteIdPattern = /^[a-f0-9]{32}$/;
const noteRecords = new Map();
let noteFolders = [];
let trashedNotes = [];
let noteScope = workspacePreferences.get("noteScope","recent");
let noteDefaultCategory = workspacePreferences.get("noteCategory","life");
if (!Object.hasOwn(noteCategories,noteDefaultCategory)) noteDefaultCategory = "life";
let noteDraftOwner = "";
let notePane = null;
let noteNavKey = "";
let noteListKey = "";
noteSort.value = workspacePreferences.get("noteSort","updated")==="title" ? "title" : "updated";

function noteFolder(id) {
  return noteFolders.find(folder=>folder.id===id);
}

function notePosition(scope=noteScope) {
  if (Object.hasOwn(noteCategories,scope)) return {category:scope,note_folder:null};
  const folder = noteFolder(scope);
  return {category:folder?.category || noteDefaultCategory,note_folder:folder?.id || null};
}

function noteScopeName(scope) {
  return noteViews[scope] || noteCategories[scope] || noteFolder(scope)?.name || noteViews.recent;
}

function setNoteStage(stage) {
  const previous = noteWorkspace.dataset.stage;
  if (previous===stage) return;
  const steps = {collections:0,list:1,editor:2};
  noteWorkspace.dataset.direction = steps[stage]>steps[previous] ? "in" : "out";
  noteWorkspace.dataset.stage = stage;
}

function setNoteScope(scope) {
  noteScope = scope;
  workspacePreferences.set("noteScope",scope);
  if (!Object.hasOwn(noteViews,scope)) {
    noteDefaultCategory = notePosition().category;
    workspacePreferences.set("noteCategory",noteDefaultCategory);
  }
}

function updateNoteLibrary(result) {
  noteFolders = result.note_folders || [];
  trashedNotes = result.trashed_notes || [];
  if (!Object.hasOwn(noteViews,noteScope) && !Object.hasOwn(noteCategories,noteScope) && !noteFolder(noteScope)) {
    setNoteScope("recent");
  }
}

function chooseNoteScope(scope) {
  if (!leaveNotePane()) return;
  noteSearch.value = "";
  setNoteScope(scope);
  setNoteStage("list");
  renderNotes();
  if (compactLayout.matches) $("#note-scope-title").focus({preventScroll:true});
}

function renderNoteNavigation() {
  const key = JSON.stringify([noteScope,noteFolders]);
  if (key===noteNavKey) return;
  noteNavKey = key;
  const focused = document.activeElement?.closest("[data-note-scope]")?.dataset.noteScope;
  const rows = [];
  function button(scope,label,symbol,extra="") {
    const row = iconButton(symbol,label,()=>chooseNoteScope(scope),"note-nav-row "+extra);
    row.append(el("span",null,label));
    row.dataset.noteScope = scope;
    if (scope===noteScope) row.setAttribute("aria-current","true");
    return row;
  }
  rows.push(button("recent",noteViews.recent,"clock"),button("favorite",noteViews.favorite,"star"));
  rows.push(el("div","note-nav-divider"));
  for (const [category,label] of Object.entries(noteCategories)) {
    const group = el("div","note-nav-group");
    const header = el("div","note-nav-group-header");
    header.append(button(category,label,"folder"),
      iconButton("plus","在"+label+"中新建文件夹",()=>editNoteFolder(category),"icon-button note-folder-add"));
    group.append(header);
    for (const folder of noteFolders.filter(item=>item.category===category)) {
      group.append(button(folder.id,folder.name,"folder","note-nav-child"));
    }
    rows.push(group);
  }
  rows.push(el("div","note-nav-divider"),button("trash",noteViews.trash,"trash"));
  noteNavigation.replaceChildren(...rows);
  if (focused) $$("[data-note-scope]",noteNavigation).find(row=>row.dataset.noteScope===focused)?.focus({preventScroll:true});
}

function editNoteFolder(category,folder=null) {
  if (notePane?.editor?.pendingImages) { toast("请先处理正在上传的图片"); return; }
  const path = "/workspace/note-folders"+(folder ? "/"+folder.id : "");
  openForm(folder ? "文件夹设置" : "新建笔记文件夹",noteCategories[category],
    [{name:"name",label:"名称",maxLength:60,value:folder?.name}],async value=>{
      const result = await api(path,{method:folder ? "PATCH" : "POST",body:{category,name:value.name}});
      if (!folder) {
        leaveNotePane();
        setNoteScope(result.id);
        noteSearch.value = "";
        setNoteStage("list");
      }
      await reloadWorkEntries();
    },"保存");
  if (!folder) return;
  $("#dialog-fields").append(iconButton("trash","删除文件夹",async ()=>{
    if (!window.confirm("删除这个文件夹？其中的笔记会移回「"+noteCategories[category]+"」。")) return;
    try {
      if (notePane?.record.dirty && !await noteReadyForAction(notePane.record)) return;
      await api(path,{method:"DELETE"});
      closeForm();
      chooseNoteScope(category);
      await reloadWorkEntries();
      toast("文件夹已删除");
    } catch(error) { $("#dialog-error").textContent = error.message; }
  },"icon-button destructive"));
}

function storedNoteDraftKey(id) {
  return "workstation:note-draft:"+encodeURIComponent(noteDraftOwner)+":"+id;
}

function openStoredNoteDrafts() {
  if (!csrf || noteDraftOwner===username) return;
  noteDraftOwner = username;
  try {
    const prefix = storedNoteDraftKey("");
    for (let index=0; index<localStorage.length; index++) {
      const key = localStorage.key(index);
      if (!key?.startsWith(prefix)) continue;
      const id = key.slice(prefix.length);
      if (!noteIdPattern.test(id)) continue;
      let draft;
      try { draft = JSON.parse(localStorage.getItem(key)); } catch { continue; }
      if (typeof draft?.title!=="string" || typeof draft.value!=="string" || !Object.hasOwn(noteCategories,draft.category)) continue;
      if (draft.expected!==null && !Number.isFinite(draft.expected)) continue;
      const record = {...draft,id,dirty:true,valid:draft.valid!==false,local:true,revision:0,
        localSnapshot:localStorage.getItem(key)};
      noteRecords.set(id,record);
      queueNoteSave(record);
    }
  } catch {}
}

function saveNoteDraft(record) {
  try {
    const key = storedNoteDraftKey(record.id);
    if (record.dirty) {
      const snapshot = JSON.stringify({
        title:record.title,value:record.value,category:record.category,note_folder:record.note_folder,
        expected:record.expected,valid:record.valid,changed:record.changed
      });
      localStorage.setItem(key,snapshot);
      record.localSnapshot = snapshot;
    } else if (record.localSnapshot===localStorage.getItem(key)) {
      localStorage.removeItem(key);
    }
    record.local = true;
  } catch { record.local = false; }
}

function noteText(entry) {
  return journalBodyValue({body:entry.content,body_rich:entry.content_rich});
}

function noteSummary(entry) {
  return entry.content.replace(/［(?:图片|分隔线)］/g," ").replace(/\s+/g," ").trim();
}

function noteImagePreview(entry) {
  let operations;
  try { operations = entry.content_rich && JSON.parse(entry.content_rich); } catch { return null; }
  if (!Array.isArray(operations)) return null;
  for (const operation of operations) {
    const url = operation.insert?.noteImage?.src || operation.insert?.image;
    const match = typeof url==="string" && /^\/api\/files\/([a-f0-9]{32})\/view$/.exec(url);
    if (match) {
      const matchedFile = files.find(file => file.id === match[1] && !file.trashed);
      return matchedFile?.thumbnail || ("/api/files/"+match[1]+"/thumbnail");
    }
  }
  return null;
}

function noteListRows() {
  if (noteScope==="trash") return trashedNotes;
  const map = new Map(workEntries.filter(entry=>entry.kind==="note").map(entry=>[entry.id,entry]));
  for (const record of noteRecords.values()) {
    if (!record.dirty) continue;
    const source = map.get(record.id);
    const payload = journalBodyRequest(record.value);
    map.set(record.id,{...source,id:record.id,title:record.title.trim() || "无标题笔记",category:record.category,
      note_folder:record.note_folder,content:payload.body,content_rich:payload.body_rich,dirty:true,
      changed:record.changed,updated:source?.updated || record.changed || Date.now()/1000});
  }
  const query = noteSearch.value.trim().toLocaleLowerCase("zh-CN");
  const rows = [...map.values()].filter(entry=>{
    if (query) return (entry.title+"\n"+entry.content).toLocaleLowerCase("zh-CN").includes(query);
    if (noteScope==="favorite") return entry.pinned;
    if (Object.hasOwn(noteCategories,noteScope)) return entry.category===noteScope;
    if (noteFolder(noteScope)) return entry.note_folder===noteScope;
    return true;
  });
  return rows.sort((first,second)=>Number(Boolean(second.note_top))-Number(Boolean(first.note_top)) ||
    (noteSort.value==="title" ? noteCollator.compare(first.title,second.title) : second.updated-first.updated));
}

let noteZen = workspacePreferences.get("noteZen", false) === true;
noteWorkspace.dataset.zen = String(noteZen);

function toggleNoteZen(next = !noteZen) {
  noteZen = Boolean(next);
  noteWorkspace.dataset.zen = String(noteZen);
  workspacePreferences.set("noteZen", noteZen);
  if (notePane?.zen) {
    notePane.zen.setAttribute("aria-pressed", String(noteZen));
    const label = noteZen ? "恢复三栏视图" : "宽屏专注写作";
    notePane.zen.title = label;
    notePane.zen.setAttribute("aria-label", label);
  }
}

function noteToMarkdown(title, value) {
  const operations = journalBodyOperations(value || "");
  const header = title ? "# " + title.trim() + "\n\n" : "";
  if (!operations) return header + (value || "");
  const lines = [];
  let current = "";
  let inCode = false;
  let orderedNum = 1;
  function flush(attrs = {}) {
    const isCode = Boolean(attrs["code-block"]);
    if (isCode && !inCode) { lines.push("```"); inCode = true; }
    else if (!isCode && inCode) { lines.push("```"); inCode = false; }
    const indent = attrs.indent ? "  ".repeat(attrs.indent) : "";
    let line = current;
    if (isCode) {
      lines.push(line);
      orderedNum = 1;
    } else if (attrs.header) {
      lines.push("#".repeat(attrs.header) + " " + line);
      orderedNum = 1;
    } else if (attrs.blockquote) {
      lines.push("> " + line);
      orderedNum = 1;
    } else if (attrs.list === "bullet") {
      lines.push(indent + "- " + line);
      orderedNum = 1;
    } else if (attrs.list === "ordered") {
      lines.push(indent + (orderedNum++) + ". " + line);
    } else if (attrs.list === "unchecked") {
      lines.push(indent + "- [ ] " + line);
      orderedNum = 1;
    } else if (attrs.list === "checked") {
      lines.push(indent + "- [x] " + line);
      orderedNum = 1;
    } else {
      lines.push(line);
      orderedNum = 1;
    }
    current = "";
  }
  for (const op of operations) {
    const a = op.attributes || {};
    if (typeof op.insert === "string") {
      const parts = op.insert.split("\n");
      for (let i = 0; i < parts.length; i++) {
        let seg = parts[i];
        if (seg && !a["code-block"]) {
          if (a.bold) seg = "**" + seg + "**";
          if (a.italic) seg = "*" + seg + "*";
          if (a.strike) seg = "~~" + seg + "~~";
          if (a.link) seg = "[" + seg + "](" + a.link + ")";
        }
        current += seg;
        if (i < parts.length - 1) flush(a);
      }
    } else if (op.insert?.divider) {
      if (current) flush();
      if (inCode) { lines.push("```"); inCode = false; }
      lines.push("", "---", "");
    } else if (op.insert?.noteImage || op.insert?.image) {
      const src = op.insert.noteImage?.src || op.insert.image;
      current += "![](" + src + ")";
    }
  }
  if (current) flush();
  if (inCode) lines.push("```");
  return (header + lines.join("\n").replace(/\n{3,}/g, "\n\n")).trim() + "\n";
}

function exportNoteMarkdown(record) {
  const title = (record.title || "无标题笔记").trim();
  const md = noteToMarkdown(title, record.value ?? noteText(record));
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = el("a");
  link.href = url;
  link.download = title.replace(/[\\/:*?"<>|]/g, "_") + ".md";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("已导出 Markdown");
}

async function copyNoteMarkdown(record) {
  const title = (record.title || "无标题笔记").trim();
  const md = noteToMarkdown(title, record.value ?? noteText(record));
  try {
    await navigator.clipboard.writeText(md);
    toast("已复制 Markdown 全文");
  } catch {
    toast("无法访问剪贴板，请使用导出功能");
  }
}

function duplicateWorkspaceNote(record) {
  if (!leaveNotePane()) return;
  const baseTitle = (record.title || "无标题笔记").trim();
  setNoteScope(noteFolder(record.note_folder)?.id || record.category);
  newWorkspaceNote(record.value || "");
  notePane.record.title = baseTitle.slice(0, 155) + "（副本）";
  notePane.title.value = notePane.record.title;
  markNoteChanged(notePane.record);
  toast("已创建笔记副本");
}

function openNoteRowMenu(entry, contextEvent) {
  if (entry.removed) return;
  $$(".file-menu").forEach(m => m.remove());
  const record = recordFromNote(entry);
  const menu = el("div", "file-menu context-menu");
  function item(label, symbol, fn, red = false) {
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
  item(entry.note_top ? "取消置顶" : "置顶笔记", "pin", () => changeNoteMetadata(record, { note_top: !entry.note_top }));
  item(entry.pinned ? "取消收藏" : "收藏笔记", "star", () => changeNoteMetadata(record, { pinned: !entry.pinned }));
  item("移动到文件夹", "folder", () => moveWorkspaceNote(record));
  item("复制为 Markdown", "copy", () => copyNoteMarkdown(record));
  item("导出 Markdown", "download", () => exportNoteMarkdown(record));
  item("移到回收站", "trash", () => trashWorkspaceNote(record), true);
  document.body.append(menu);
  const rect = menu.getBoundingClientRect();
  menu.style.left = Math.max(8, Math.min(contextEvent.clientX, window.innerWidth - rect.width - 10)) + "px";
  menu.style.top = Math.max(8, Math.min(contextEvent.clientY, window.innerHeight - rect.height - 10)) + "px";
  menu.addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); menu.remove(); } });
  $("button", menu)?.focus();
}

function noteListRow(entry,query) {
  const row = el("button","note-list-row");
  row.type = "button";
  row.dataset.note = entry.id;
  row.setAttribute("aria-pressed",String(notePane?.record.id===entry.id));
  row.addEventListener("click",()=>selectWorkNote(entry));
  row.addEventListener("contextmenu",event=>{ if (!entry.removed) { event.preventDefault(); event.stopPropagation(); openNoteRowMenu(entry,event); } });
  const title = el("strong","note-card-title",entry.title);
  const titleLine = el("span","note-card-title-line");
  titleLine.append(title);
  if (entry.note_top) {
    const pin = el("span","note-card-pin");
    pin.innerHTML = icon("pin");
    pin.setAttribute("role","img");
    pin.setAttribute("aria-label","已置顶");
    titleLine.append(pin);
  }
  row.append(titleLine);
  const summary = noteSummary(entry);
  const excerpt = el("span","note-card-summary");
  if (summary) {
    const match = query ? summary.toLocaleLowerCase("zh-CN").indexOf(query.toLocaleLowerCase("zh-CN")) : -1;
    const start = Math.max(0,match-24);
    excerpt.textContent = (start ? "…" : "")+summary.slice(start,start+128);
  }
  const thumbnail = noteImagePreview(entry);
  if (thumbnail || summary) {
    const content = el("span","note-card-preview");
    if (summary) content.append(excerpt);
    if (thumbnail) {
      const image = el("img","note-card-image");
      image.src = thumbnail;
      image.alt = "";
      image.loading = "lazy";
      image.addEventListener("error",()=>{ image.hidden = true; },{once:true});
      content.append(image);
    }
    row.append(content);
  }
  const date = notesTime.format(new Date((entry.removed || entry.updated)*1000));
  const info = [entry.dirty ? "本机草稿" : date];
  if (noteScope==="recent" || noteScope==="favorite" || query) {
    info.push(noteFolder(entry.note_folder)?.name || noteCategories[entry.category]);
  }
  row.append(el("small","note-card-meta",info.filter(Boolean).join(" · ")));
  highlightText(title,query);
  highlightText(excerpt,query);
  return row;
}

function renderNoteList(rows) {
  $("#note-scope-title").textContent = noteScopeName(noteScope);
  $("#empty-note-trash").hidden = noteScope!=="trash" || !trashedNotes.length;
  noteSort.hidden = noteScope==="trash";
  $("#note-folder-manage").hidden = !noteFolder(noteScope);
  if (!entriesLoaded) return;
  const query = noteSearch.value.trim();
  const visible = noteScope==="trash" && query ?
    rows.filter(entry=>(entry.title+"\n"+entry.content).toLocaleLowerCase("zh-CN").includes(query.toLocaleLowerCase("zh-CN"))) : rows;
  const key = JSON.stringify([noteScope,query,noteSort.value,notePane?.record.id,noteNavKey,
    visible.map(entry=>[entry.id,entry.updated,entry.removed,entry.changed])]);
  if (key===noteListKey) return;
  noteListKey = key;
  const focusedId = document.activeElement?.closest("[data-note]")?.dataset.note;
  const scroll = noteList.scrollTop;
  const empty = query ? "没有匹配的笔记" : noteScope==="trash" ? "回收站为空" :
    noteScope==="favorite" ? "还没有收藏" : "还没有笔记";
  noteList.replaceChildren(...(visible.length ? visible.map(entry=>noteListRow(entry,query)) : [emptyLine(empty)]));
  noteList.scrollTop = scroll;
  if (focusedId) $("[data-note='"+focusedId+"']",noteList)?.focus({preventScroll:true});
}

function renderNotes() {
  if (activePage!=="notes" || !csrf) return;
  openStoredNoteDrafts();
  renderNoteNavigation();
  const rows = noteListRows();
  if (notePane && !notePane.entry.removed) {
    const record = notePane.record;
    const current = workEntries.find(entry=>entry.id===record.id);
    if (current && !record.dirty && !record.saving && current.updated!==record.expected) {
      loadNoteVersion(record,current);
    } else if (record.expected!==null && !record.dirty && !record.saving && !current) {
      leaveNotePane(true);
      setNoteStage("list");
    }
  }
  if (!notePane && !compactLayout.matches && entriesLoaded) {
    const selected = workspacePreferences.get("selectedNote","");
    const entry = rows.find(row=>row.id===selected) || rows[0];
    if (entry) mountNotePane(entry);
  }
  if (!notePane && !noteReading.firstChild) {
    noteReading.append(el("p","note-reader-empty","选择一篇笔记"));
  }
  renderNoteList(rows);
}

function recordFromNote(entry) {
  let record = noteRecords.get(entry.id);
  if (!record) {
    record = {id:entry.id,title:entry.title,value:noteText(entry),category:entry.category,
      note_folder:entry.note_folder,expected:entry.updated,valid:true,revision:0};
    noteRecords.set(entry.id,record);
  }
  if (!record.dirty && !record.saving && entry.updated!==record.expected) loadNoteVersion(record,entry);
  return record;
}

function loadNoteVersion(record,entry) {
  record.expected = entry.updated;
  record.category = entry.category;
  record.note_folder = entry.note_folder;
  const next = noteText(entry);
  const pane = notePane?.record===record ? notePane : null;
  record.title = entry.title;
  if (pane?.title) {
    if (pane.title.value!==record.title && document.activeElement!==pane.title) pane.title.value = record.title;
    if (record.value!==next) pane.editor?.setValue(next);
    pane.entry = entry;
    updateNoteHeader(pane);
  }
  record.value = next;
}

function selectWorkNote(entry,fromOutside=false) {
  if (notePane?.record.id!==entry.id && !leaveNotePane()) return;
  if (fromOutside) {
    setNoteScope(entry.note_folder || entry.category);
    noteSearch.value = "";
  }
  if (activePage!=="notes") showPage("notes",true,true);
  if (notePane?.record.id!==entry.id) {
    $("#editor-ai-dialog")?.close();
    leaveNotePane(true);
    mountNotePane(entry);
  }
  setNoteStage("editor");
  workspacePreferences.set("selectedNote",entry.id);
  if (!entry.removed && !entry.dirty) rememberWorkVisit("note",entry.id);
  renderNotes();
  if (compactLayout.matches) notePane?.header.focus({preventScroll:true});
}

function newWorkspaceNote(draft="") {
  if (!leaveNotePane()) return;
  if (activePage!=="notes") showPage("notes",true,true);
  openStoredNoteDrafts();
  leaveNotePane(true);
  const id = crypto.randomUUID().replaceAll("-","");
  const position = notePosition();
  if (Object.hasOwn(noteViews,noteScope) && noteScope!=="recent") setNoteScope(position.category);
  noteSearch.value = "";
  mountNotePane({id,...position,title:"",content:draft,content_rich:"",updated:null});
  setNoteStage("editor");
  workspacePreferences.set("selectedNote",id);
  if (draft) markNoteChanged(notePane.record);
  renderNotes();
  notePane.title.focus({preventScroll:true});
}

function leaveNotePane(force=false) {
  if (!notePane) return true;
  if (!force && notePane.editor?.pendingImages) {
    toast("请先完成图片上传，或移除失败的图片");
    return false;
  }
  const {record,editor} = notePane;
  notePane = null;
  editor?.dispose();
  noteReading.replaceChildren();
  if (record.dirty && !force) void syncWorkNote(record);
  return true;
}

function noteStatus(pane,status,label) {
  pane.status.textContent = label;
  pane.status.dataset.state = status;
}

function updateNoteHeader(pane) {
  if (!pane.title) return;
  const record = pane.record;
  const folder = noteFolder(record.note_folder);
  pane.location.textContent = folder ? noteCategories[record.category]+" / "+folder.name : noteCategories[record.category];
  pane.location.title = pane.location.textContent;
  pane.conflict.hidden = !record.conflict;
  pane.retry.hidden = !record.error || Boolean(record.conflict);
  if (record.conflict) noteStatus(pane,"error","有同步冲突");
  else if (pane.editor?.pendingImages) noteStatus(pane,"pending","图片待上传");
  else if (!record.valid) noteStatus(pane,"error","正文超出限制");
  else if (record.saving) noteStatus(pane,"pending","正在保存");
  else if (record.error || (!navigator.onLine && record.dirty)) {
    noteStatus(pane,"error",record.local ? "草稿已存本机" : "草稿未能写入本机");
  } else if (record.dirty) noteStatus(pane,"pending",record.local ? "待同步" : "等待保存");
  else if (record.expected!==null) noteStatus(pane,"saved","已保存 · "+notesTime.format(new Date(record.expected*1000)));
  else noteStatus(pane,"","");

  const current = workEntries.find(entry=>entry.id===record.id);
  pane.star.disabled = !current;
  pane.actions.disabled = !current;
  pane.star.setAttribute("aria-pressed",String(Boolean(current?.pinned)));
  const starLabel = current?.pinned ? "取消收藏" : "收藏";
  pane.star.setAttribute("aria-label",starLabel);
  pane.star.title = starLabel;
  if (record.error) pane.retry.title = record.error;
}

function noteEditorBack() {
  setNoteStage("list");
  if (notePane?.record.dirty) void syncWorkNote(notePane.record);
  const id = notePane?.record.id;
  (id && $("[data-note='"+id+"']",noteList) || $("#note-scope-title")).focus({preventScroll:true});
}

function mountNotePane(entry) {
  const header = el("header","note-reader-header");
  header.tabIndex = -1;
  const back = iconButton("left","返回笔记列表",noteEditorBack,"icon-button note-back");
  if (entry.removed) {
    const title = el("h2","note-trash-title",entry.title);
    const restore = el("button","button secondary","恢复笔记");
    restore.type = "button";
    restore.addEventListener("click",()=>void restoreWorkspaceNote(entry));
    header.append(back,title,restore,iconButton("trash","彻底删除",()=>purgeTrash([entry])));
    const body = el("div","note-editor-surface note-trash-body");
    body.textContent = entry.content;
    notePane = {record:{id:entry.id},entry,header};
    noteReading.replaceChildren(header,body);
    noteReading.scrollTop = 0;
    if (entry.content_rich) {
      loadRichEditorResources().then(()=>{
        if (!body.isConnected) return;
        body.replaceChildren();
        renderWorkspaceNote(body,noteText(entry));
      }).catch(()=>{});
    }
    return;
  }

  const record = recordFromNote(entry);
  const title = el("input","note-editor-title");
  title.type = "text";
  title.maxLength = 160;
  title.placeholder = "无标题笔记";
  title.value = record.title;
  title.setAttribute("aria-label","笔记标题");
  const status = el("span","note-save-status");
  status.setAttribute("role","status");
  const locationLabel = el("span","note-editor-location");
  const star = iconButton("star","收藏",async ()=>{
    try { await changeNoteMetadata(record,{pinned:!workEntries.find(item=>item.id===record.id)?.pinned}); }
    catch(error) {
      toast(error.message);
      if (error.status===409) void reloadWorkEntries(true);
    }
  });
  const actions = iconButton("more","笔记操作",()=>showNoteActions(record));
  const retry = iconButton("restore","重试同步",()=>void syncWorkNote(record));
  retry.hidden = true;
  const zen = iconButton("maximize", noteZen ? "恢复三栏视图" : "宽屏专注写作", () => toggleNoteZen(), "icon-button note-zen-toggle");
  zen.setAttribute("aria-pressed", String(noteZen));
  const outlineToggle = iconButton("list","文章目录",()=>toggleNoteOutline(pane));
  outlineToggle.setAttribute("aria-expanded","false");
  const outline = el("nav","note-outline");
  outline.setAttribute("aria-label","文章目录");
  outline.hidden = true;
  const top = el("div","note-reader-titlebar");
  const ai = iconButton("spark","写作助手",()=>openNoteAi(pane));
  ai.hidden = !editorAiAvailable;
  top.append(back,title,ai,zen,outlineToggle,star,actions);
  const meta = el("div","note-reader-meta");
  meta.append(locationLabel,projectBadges("note",entry.id),status,retry);
  header.append(top,meta,outline);
  const conflict = el("div","note-conflict");
  conflict.hidden = true;
  conflict.append(el("p",null,"云端已有新版本，当前草稿已保留。"));
  const copy = el("button","button secondary","保留为副本");
  const reload = el("button","button secondary","载入云端");
  copy.type = reload.type = "button";
  copy.addEventListener("click",()=>void resolveNoteConflict(record,true));
  reload.addEventListener("click",()=>void resolveNoteConflict(record,false));
  conflict.append(copy,reload);
  const bodyLabel = el("span","sr-only","笔记正文");
  bodyLabel.id = "note-writing-label";
  const body = el("div","note-library-editor");
  const pane = {record,entry,header,title,status,location:locationLabel,star,actions,retry,conflict,
    zen,outline,outlineToggle,body,editor:null};
  notePane = pane;
  noteReading.replaceChildren(header,conflict,bodyLabel,body);
  noteReading.scrollTop = 0;
  title.addEventListener("input",()=>{
    record.title = title.value;
    markNoteChanged(record);
  });
  title.addEventListener("keydown",event=>{
    if (event.key==="Enter" && !event.isComposing) { event.preventDefault(); pane.editor?.focus(); }
  });
  const load = async ()=>{
    body.replaceChildren(el("div","work-skeleton"));
    try {
      await loadRichEditorResources();
      if (notePane!==pane) return;
      pane.editor = createJournalEditor(body,value=>{
        record.value = value;
        record.valid = pane.editor.validLength;
        markNoteChanged(record);
        if (!outline.hidden) renderNoteOutline(pane);
      },{labelledBy:bodyLabel.id,noteImages:true,onImagesChange:()=>{
        updateNoteHeader(pane);
        if (!pane.editor?.pendingImages && record.dirty) queueNoteSave(record);
      }});
      pane.editor.setValue(record.value);
      record.valid = pane.editor.validLength;
      updateNoteHeader(pane);
    } catch(error) {
      if (notePane===pane) body.replaceChildren(workspaceRow("restore","重新加载编辑器","",load));
    }
  };
  updateNoteHeader(pane);
  void load();
}

function renderNoteOutline(pane) {
  const headings = $$(".ql-editor :is(h1,h2,h3)",pane.body).filter(node=>node.textContent.trim());
  pane.outline.replaceChildren(...(headings.length ? headings.map(heading=>{
    const row = el("button","note-outline-row",heading.textContent.trim());
    row.type = "button";
    row.dataset.level = heading.tagName.slice(1);
    row.addEventListener("click",()=>{
      toggleNoteOutline(pane,false);
      heading.scrollIntoView({block:"start",behavior:"smooth"});
      heading.classList.remove("note-heading-flash");
      void heading.offsetWidth;
      heading.classList.add("note-heading-flash");
    });
    return row;
  }) : [emptyLine("正文暂无标题")]));
}

function toggleNoteOutline(pane,open=pane.outline.hidden) {
  pane.outline.hidden = !open;
  pane.outlineToggle.setAttribute("aria-expanded",String(open));
  if (open) {
    renderNoteOutline(pane);
    $("button",pane.outline)?.focus();
  } else pane.outlineToggle.focus({preventScroll:true});
}

function markNoteChanged(record) {
  record.dirty = true;
  record.changed = Date.now()/1000;
  record.revision++;
  record.error = "";
  record.retryDelay = 0;
  saveNoteDraft(record);
  if (notePane?.record===record) updateNoteHeader(notePane);
  queueNoteSave(record);
}

function queueNoteSave(record,delay=850) {
  clearTimeout(record.timer);
  record.timer = setTimeout(()=>void syncWorkNote(record),delay);
}

function sameNoteText(entry,fields) {
  return entry?.title===fields.title &&
    (fields.content_rich ? entry.content_rich===fields.content_rich :
      !entry.content_rich && entry.content===fields.content);
}

function applySavedNote(entry) {
  entriesRequest++;
  const index = workEntries.findIndex(item=>item.id===entry.id);
  if (index>=0) workEntries[index] = entry;
  else workEntries.unshift(entry);
  renderWorkRecent();
  renderNotes();
  if (!entriesLoaded) void reloadWorkEntries(true);
}

async function syncWorkNote(record) {
  const session = csrf;
  const pane = notePane?.record===record ? notePane : null;
  if (record.saving) return record.saving;
  if (!record.dirty || !session || !record.valid || record.conflict || record.mutating || pane?.editor?.pendingImages) return;
  if (!navigator.onLine) {
    if (pane) updateNoteHeader(pane);
    return;
  }
  clearTimeout(record.timer);
  const first = record.expected===null;
  if (first && !record.title.trim() && !record.value) {
    record.dirty = false;
    saveNoteDraft(record);
    if (pane) updateNoteHeader(pane);
    return;
  }
  const revision = record.revision;
  const payload = journalBodyRequest(record.value);
  const fields = {title:record.title.trim() || "无标题笔记",content:payload.body,content_rich:payload.body_rich};
  const placement = {category:record.category,note_folder:record.note_folder};
  record.error = "";
  record.saving = (async ()=>{
    try {
      const path = "/workspace/entries"+(first ? "" : "/"+record.id);
      let result;
      try {
        result = await api(path,{method:first ? "POST" : "PATCH",body:first ?
          {kind:"note",id:record.id,...placement,...fields} : {...fields,expected:record.expected}});
      } catch(error) {
        if (error.status!==409 || first || csrf!==session) throw error;
        const library = await api("/workspace/entries");
        if (csrf!==session) return;
        entriesRequest++;
        updateNoteLibrary(library);
        workEntries = library.entries;
        renderWorkEntries();
        const current = library.entries.find(entry=>entry.id===record.id);
        if (!sameNoteText(current,fields)) throw error;
        result = {entry:current};
      }
      if (csrf!==session) return;
      const entry = result.entry;
      if (first && result.created===false && (!sameNoteText(entry,fields) ||
        entry.category!==placement.category || entry.note_folder!==placement.note_folder)) {
        record.conflict = true;
        return;
      }
      record.expected = entry.updated;
      record.category = entry.category;
      record.note_folder = entry.note_folder;
      record.retryDelay = 0;
      if (record.revision===revision) record.dirty = false;
      saveNoteDraft(record);
      applySavedNote(entry);
      if (first) rememberWorkVisit("note",entry.id);
    } catch(error) {
      if (csrf!==session) return;
      if (error.status===409 || error.status===404) record.conflict = true;
      else {
        record.error = error.message;
        if (!error.status || error.status>=500 || error.status===429) {
          record.retryDelay = Math.min(30000,(record.retryDelay || 1000)*2);
          queueNoteSave(record,record.retryDelay);
        }
      }
    } finally {
      record.saving = null;
      if (csrf===session && notePane?.record===record) updateNoteHeader(notePane);
      if (csrf===session && record.dirty && !record.conflict && !record.error && record.revision!==revision) queueNoteSave(record);
    }
  })();
  if (pane) updateNoteHeader(pane);
  return record.saving;
}

async function resolveNoteConflict(record,keepCopy) {
  if (notePane?.record!==record || notePane.editor?.pendingImages) return;
  if (keepCopy) {
    setNoteScope(noteFolder(record.note_folder)?.id || record.category);
    newWorkspaceNote(record.value);
    const copy = notePane.record;
    copy.title = record.title ? (record.title.slice(0,155)+"（副本）") : "无标题笔记（副本）";
    notePane.title.value = copy.title;
    markNoteChanged(copy);
    if (!copy.local) {
      await syncWorkNote(copy);
      if (copy.dirty) { toast("副本未能同步，原草稿仍保留"); return; }
    }
  } else {
    if (!window.confirm("载入云端版本会丢弃当前这份草稿。继续吗？")) return;
    try {
      const library = await api("/workspace/entries");
      if (notePane?.record!==record) return;
      updateNoteLibrary(library);
      workEntries = library.entries;
      leaveNotePane(true);
    } catch(error) { toast(error.message); return; }
  }
  record.dirty = record.conflict = false;
  saveNoteDraft(record);
  noteRecords.delete(record.id);
  if (!keepCopy) {
    const current = workEntries.find(entry=>entry.id===record.id);
    if (current) selectWorkNote(current,true);
    else { setNoteStage("list"); renderNotes(); }
  }
}

async function noteReadyForAction(record) {
  await syncWorkNote(record);
  if (record.dirty || record.mutating || (notePane?.record===record && notePane.editor?.pendingImages)) {
    toast("请先处理尚未同步的修改");
    return false;
  }
  return workEntries.some(entry=>entry.id===record.id);
}

async function changeNoteMetadata(record,changes) {
  if (!await noteReadyForAction(record)) return false;
  const session = csrf;
  record.mutating = true;
  try {
    const result = await api("/workspace/entries/"+record.id,{method:"PATCH",body:{...changes,expected:record.expected}});
    if (csrf!==session) return false;
    record.expected = result.updated;
    record.category = result.entry.category;
    record.note_folder = result.entry.note_folder;
    if (record.dirty) saveNoteDraft(record);
    applySavedNote(result.entry);
    if (notePane?.record===record) updateNoteHeader(notePane);
    return true;
  } finally {
    record.mutating = false;
    if (csrf===session && record.dirty) queueNoteSave(record);
  }
}

function showNoteActions(record) {
  const current = workEntries.find(entry=>entry.id===record.id);
  if (!current) return;
  const dialog = $("#note-actions-dialog");
  const action = (symbol,label,handler)=>workspaceRow(symbol,label,"",()=>{
    dialog.close();
    void Promise.resolve(handler()).catch(error=>{
      toast(error.message);
      if (error.status===409) void reloadWorkEntries(true);
    });
  });
  $("#note-actions-list").replaceChildren(
    action("pin",current.note_top ? "取消置顶" : "置顶",()=>changeNoteMetadata(record,{note_top:!current.note_top})),
    action("folder","移动到",()=>moveWorkspaceNote(record)),
    action("copy","创建副本",()=>duplicateWorkspaceNote(record)),
    action("file-text","复制为 Markdown",()=>copyNoteMarkdown(record)),
    action("download","导出 Markdown (.md)",()=>exportNoteMarkdown(record)),
    action("trash","移到回收站",()=>trashWorkspaceNote(record))
  );
  dialog.showModal();
  $("button.work-row",dialog)?.focus();
}

function moveWorkspaceNote(record) {
  const locations = Object.entries(noteCategories).flatMap(([category,label])=>[
    {value:category,label},
    ...noteFolders.filter(folder=>folder.category===category).map(folder=>({value:folder.id,label:label+" / "+folder.name}))
  ]);
  openForm("移动笔记","",[{name:"destination",label:"位置",options:locations,value:record.note_folder || record.category}],
    async value=>{
      if (!Object.hasOwn(noteCategories,value.destination) && !noteFolder(value.destination)) {
        throw new Error("该文件夹已被移走，请重新选择位置。");
      }
      if (!await changeNoteMetadata(record,notePosition(value.destination))) return;
      setNoteScope(record.note_folder || record.category);
      noteSearch.value = "";
      renderNotes();
    },"移动");
}

async function trashWorkspaceNote(record) {
  if (!await noteReadyForAction(record)) return;
  const pane = notePane?.record===record ? notePane : null;
  if (pane) { pane.title.disabled = true; pane.editor?.setEnabled(false); }
  try {
    await api("/workspace/entries/"+record.id,{method:"DELETE",body:{expected:record.expected}});
    if (notePane===pane) leaveNotePane(true);
    if (noteZen) toggleNoteZen(false);
    noteRecords.delete(record.id);
    setNoteStage("list");
    await reloadWorkEntries();
    toast("已移到回收站",()=>restoreWorkspaceNote(record));
  } finally {
    if (pane && notePane===pane) { pane.title.disabled = false; pane.editor?.setEnabled(true); }
  }
}

async function restoreWorkspaceNote(entry) {
  try {
    await api("/workspace/entries/"+entry.id+"/restore",{method:"POST"});
    if (notePane?.record.id===entry.id) leaveNotePane(true);
    setNoteStage("list");
    await reloadWorkEntries();
    toast("已恢复笔记");
  } catch(error) { toast(error.message); }
}

const manageNoteFolder = iconButton("more","文件夹设置",()=>{
  const folder = noteFolder(noteScope);
  if (folder) editNoteFolder(folder.category,folder);
});
manageNoteFolder.id = "note-folder-manage";
manageNoteFolder.hidden = true;
$(".note-list-header").append(manageNoteFolder);
$(".note-list-header").append(iconButton("plus","新建笔记",()=>newWorkspaceNote(),"icon-button note-list-add"));

$("#note-collections-back").addEventListener("click",()=>{
  setNoteStage("collections");
  ($("[aria-current=true]",noteNavigation) || $("#add-note")).focus({preventScroll:true});
});
$("#close-note-actions").addEventListener("click",()=>$("#note-actions-dialog").close());
noteSearch.addEventListener("input",event=>{ if (!event.isComposing) renderNoteList(noteListRows()); });
noteSearch.addEventListener("compositionend",()=>renderNoteList(noteListRows()));
noteSort.addEventListener("change",()=>{
  workspacePreferences.set("noteSort",noteSort.value);
  renderNoteList(noteListRows());
});
document.addEventListener("workspace:page",event=>{
  if (event.detail.page==="notes") renderNotes();
  else if (notePane?.record.dirty) void syncWorkNote(notePane.record);
});
document.addEventListener("workspace:reset",()=>{
  leaveNotePane(true);
  for (const record of noteRecords.values()) clearTimeout(record.timer);
  noteRecords.clear();
  noteDraftOwner = noteNavKey = noteListKey = "";
  noteFolders = [];
  trashedNotes = [];
  noteSearch.value = "";
  noteNavigation.replaceChildren();
  noteReading.replaceChildren();
  setNoteStage("collections");
});
window.addEventListener("online",()=>{
  for (const record of noteRecords.values()) if (record.dirty) queueNoteSave(record,0);
});
window.addEventListener("offline",()=>{
  if (notePane?.title) updateNoteHeader(notePane);
});
window.addEventListener("beforeunload",event=>{
  if (!notePane?.editor?.pendingImages && ![...noteRecords.values()].some(record=>record.dirty && !record.local)) return;
  event.preventDefault();
  event.returnValue = true;
});
document.addEventListener("keydown",event=>{
  if (activePage!=="notes" || $("#workspace").hidden || $("dialog[open]") || event.isComposing) return;
  if (event.key==="Escape" && notePane?.outline && !notePane.outline.hidden) toggleNoteOutline(notePane,false);
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
  if (event.shiftKey && event.code==="KeyF") {
    event.preventDefault();
    setNoteStage("list");
    noteSearch.focus();
    noteSearch.select();
  } else if (!event.shiftKey && event.code==="KeyS" && notePane?.title) {
    event.preventDefault();
    void syncWorkNote(notePane.record);
  }
});

async function purgeTrash(entries) {
  const targets = entries.map(({id,removed})=>({id,removed}));
  if (!targets.length) return;
  openForm("彻底删除笔记", (targets.length===1?"“"+entries[0].title+"”":"回收站中的 "+targets.length+" 篇笔记")+"将永久删除，无法撤销。",[],async()=>{
    await api("/workspace/note-trash/purge",{method:"POST",body:{notes:targets}});
    if (targets.some(item=>item.id===notePane?.record.id)) leaveNotePane(true);
    for (const item of targets) noteRecords.delete(item.id);
    setNoteStage("list");
    await reloadWorkEntries();
    toast("已彻底删除 "+targets.length+" 篇笔记");
  },"彻底删除",true);
}
$("#empty-note-trash").onclick=()=>purgeTrash(trashedNotes);

// Convert common Markdown blocks directly to the existing, validated editor format.
// Keep unsupported syntax as text. No HTML insertion or external image fetches.
function markdownNote(source,filename) {
  const lines=source.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n").split("\n");
  const heading=lines[0].match(/^#\s+(.+)/);
  const title=(heading?.[1] || filename.replace(/\.(md|markdown)$/i,"")).trim() || "导入的笔记";
  if (heading) { lines.shift(); if (lines[0]==="")lines.shift(); }
  const ops=[];
  function add(text,attributes) {
    if (text) ops.push(attributes?{insert:text,attributes}:{insert:text});
  }
  let code=false;
  for(let line of lines) {
    if (/^\x60{3}/.test(line)) {code=!code;continue;}
    let fmt;
    if (code) {add(line); add("\n",{"code-block":"plain"}); continue;}
    const prefix=line.match(/^(#{1,3}|>|[-*+] \[[ xX]\]|[-*+]|\d+\.)\s+/);
    if (prefix) {
      const mark=prefix[1];
      line=line.slice(prefix[0].length);
      if(mark[0]==="#")fmt={header:mark.length};
      else if(mark===">")fmt={blockquote:true};
      else fmt={list:mark.includes("[")?(/x/i.test(mark)?"checked":"unchecked"):/^\d/.test(mark)?"ordered":"bullet"};
    }
    let offset=0;
    for (const match of line.matchAll(/\*\*([^*]+)\*\*|\*([^*]+)\*|(?<!!)\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g)) {
      add(line.slice(offset,match.index));
      add(match[1]||match[2]||match[3],match[1]?{bold:true}:match[2]?{italic:true}:{link:match[4]});
      offset=match.index+match[0].length;
    }
    add(line.slice(offset)); add("\n",fmt);
  }
  return {kind:"note",title,content_rich:ops.length?JSON.stringify(ops):""};
}
async function importMarkdown(incoming) {
  const position=notePosition();
  let added=0;
  const failed=[];
  for (const file of incoming) {
    try {
      if (file.size>240000) throw new Error("文件过大");
      const text=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());
      await api("/workspace/entries",{method:"POST",body:{...position,...markdownNote(text,file.name)}});
      added++;
    } catch(e) { failed.push(file.name+" · "+e.message); }
  }
  if (added) {
    setNoteScope(position.note_folder || position.category);
    noteSearch.value="";
    await reloadWorkEntries();setNoteStage("list");
  }
  toast("已导入 "+added+" 篇笔记"+(failed.length?"，失败 "+failed.length+" 篇，"+failed[0]:""));
}
$("#import-md").onclick=()=>$("#md-picker").click();
$("#md-picker").onchange=e=>{
  const incoming=[...e.target.files]; e.target.value="";
  void importMarkdown(incoming);
};
document.addEventListener("drop",event=>{
  if (activePage!=="notes" || $("#workspace").hidden || $("dialog[open]"))return;
  const incoming=[...(event.dataTransfer?.files||[])];
  if (!incoming.length || !incoming.some(file=>/\.(md|markdown)$/i.test(file.name)))return;
  event.preventDefault();event.stopImmediatePropagation();resetFileDrop();
  if (!incoming.every(file=>/\.(md|markdown)$/i.test(file.name)))return toast("请单独拖入 Markdown 文件");
  void importMarkdown(incoming);
},true);
