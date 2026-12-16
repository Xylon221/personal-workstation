"use strict";

const workLabels = {task:"待办", event:"日程", project:"项目", note:"笔记", journal:"每日记录", file:"文件", bookmark:"网站收藏", "quick-note":"速记"};
const workIcons = {task:"checklist", event:"calendar", project:"layers", note:"file-text", journal:"edit", file:"folder", bookmark:"bookmark", "quick-note":"edit"};
const projectStates = {active:"进行中", planned:"计划中", done:"已完成"};
const moduleLabels = {
  today:"今日计划", weather:"天气", quicknote:"速记", journal:"每日记录",
  summary:"今日小结", recent:"最近与收藏", attention:"待处理", projects:"进行中的项目"
};
const moduleNodes = new Map($$("[data-module]").map(node=>[node.dataset.module,node]));
const standardLayout = Object.keys(moduleLabels);
const oldLayout = ["today","attention","projects","summary","recent","quicknote","journal","weather"];
const previousLayout = ["today","weather","quicknote","recent","journal","attention","projects","summary"];
const phoneLayout = ["today","quicknote","weather","journal","attention","summary","recent","projects"];
const compactLayout = matchMedia("(max-width: 767px)");
const contextNames = {desk:"工作台",calendar:"月历",projects:"项目",journal:"每日记录",notes:"笔记",cloud:"云文件",bookmarks:"网站收藏"};
const workSearch = $("#work-search-dialog");
const workQuery = $("#work-query");
const workResults = $("#work-results");
const workQuick = $("#work-quick-dialog");
const workSettings = $("#work-settings-dialog");
let workEntries = [];
let entriesRequest = 0;
let entriesLoaded = false;
let searchTimer;
let searchRequest = 0;
let searchAbort;
let searchOpener;
let paletteIndex = 0;

function commandPaletteItems() {
  const focusOn = $("#workspace").dataset.focus === "true";
  const sidebarCompact = document.documentElement.dataset.sidebar === "compact";
  const key = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
  return [
    { kind:"command", icon:"plus", title:"新建待办", hint:"快速添加到今天", keywords:"todo task daiban xinjian 待办 任务", shortcut:"", run:()=>editAgenda() },
    { kind:"command", icon:"calendar", title:"新建日程", hint:"添加到月历日程", keywords:"event calendar richeng 日程", shortcut:"", run:()=>editAgenda(null,"event") },
    { kind:"command", icon:"file-text", title:"新建笔记", hint:"打开笔记写作区", keywords:"note biji 笔记 写作", shortcut:"", run:()=>editWorkEntry("note") },
    { kind:"command", icon:"layers", title:"新建项目", hint:"创建新的项目卡片", keywords:"project xiangmu 项目", shortcut:"", run:()=>editWorkEntry("project") },
    { kind:"command", icon:"bookmark", title:"添加网站收藏", hint:"收藏常用网页链接", keywords:"bookmark link shoucang 书签 网址", shortcut:"", run:()=>{ showPage("bookmarks",true,true); $("#add-bookmark")?.click(); } },
    { kind:"command", icon:"folder-plus", title:"新建云文件夹", hint:"在云文件中创建文件夹", keywords:"folder cloud wenjianjia 文件夹", shortcut:"", run:()=>{ showPage("cloud",true,true); $("[data-action='new-folder']")?.click(); } },
    { kind:"command", icon:"grid", title:"前往工作台", hint:"打开工作台总览", keywords:"desk home gongzuotai 工作台", shortcut:key+" ⇧ 1", run:()=>showPage("desk",true,true) },
    { kind:"command", icon:"calendar", title:"前往月历", hint:"查看月历与每日安排", keywords:"calendar yueli 月历 日历", shortcut:key+" ⇧ 2", run:()=>showPage("calendar",true,true) },
    { kind:"command", icon:"layers", title:"前往项目", hint:"管理进行中的项目", keywords:"projects xiangmu 项目", shortcut:key+" ⇧ 3", run:()=>showPage("projects",true,true) },
    { kind:"command", icon:"edit", title:"前往每日记录", hint:"打开今日记录", keywords:"journal riji 每日记录 日记", shortcut:key+" ⇧ 4", run:()=>showPage("journal",true,true) },
    { kind:"command", icon:"file-text", title:"前往笔记", hint:"浏览与编辑笔记库", keywords:"notes biji 笔记", shortcut:key+" ⇧ 5", run:()=>showPage("notes",true,true) },
    { kind:"command", icon:"folder", title:"前往云文件", hint:"浏览与预览私有文件", keywords:"cloud files yunwenjian 云文件 文件", shortcut:key+" ⇧ 6", run:()=>showPage("cloud",true,true) },
    { kind:"command", icon:"bookmark", title:"前往网站收藏", hint:"打开常用网站与书签", keywords:"bookmarks wangzhan 网站收藏 书签", shortcut:key+" ⇧ 7", run:()=>showPage("bookmarks",true,true) },
    { kind:"command", icon:"image", title:"返回风景首页", hint:"查看每日随机风景与时钟", keywords:"portal scenic fengjing 风景 首页 锁屏", shortcut:"", run:()=>{ location.hash="#home"; } },
    { kind:"command", icon:"focus", title:focusOn ? "退出专注模式" : "开启专注模式", hint:"收起干扰，专注当前内容", keywords:"focus zhuanzhu 专注 模式", shortcut:"", run:()=>$("#work-focus").click() },
    { kind:"command", icon:"sun", title:"切换为浅色模式", hint:"立即切换白色明亮主题", keywords:"light white qianse 浅色 白天 白色 明亮 主题", shortcut:"", run:()=>{ setWorkspaceTheme("light"); toast("已切换为浅色模式"); } },
    { kind:"command", icon:"moon", title:"切换为深色模式", hint:"立即切换暗黑护眼主题", keywords:"dark black shense 深色 黑暗 夜间 暗黑 主题", shortcut:"", run:()=>{ setWorkspaceTheme("dark"); toast("已切换为深色模式"); } },
    { kind:"command", icon:"cloud-sun", title:"日出日落自动明暗", hint:"根据当地日出日落时间自动切换", keywords:"auto solar sunrise sunset 自动 日出 日落", shortcut:"", run:()=>{ setWorkspaceTheme("auto"); toast("已开启日出日落自动明暗"); } },
    { kind:"command", icon:"sidebar", title:sidebarCompact ? "展开侧边栏" : "折叠侧边栏", hint:"切换桌面端左侧导航宽度", keywords:"sidebar cebianlan 侧边栏 折叠 展开", shortcut:"", run:()=>$("#sidebar-toggle").click() },
    { kind:"command", icon:"file-text", title:"快捷键与技巧", hint:"查看常用操作", keywords:"? help keys shortcuts 帮助", shortcut:"?", run:showShortcutHelp },
    { kind:"command", icon:"settings", title:"打开设置", hint:"配色、背景风格、工作台布局与备份", keywords:"settings shezhi 设置 外观 备份", shortcut:"", run:()=>$("#work-settings").click() }
  ];
}

function matchCommands(query) {
  const q = query.toLocaleLowerCase("zh-CN");
  if (!q) return commandPaletteItems().slice(0, 8);
  return commandPaletteItems().filter(cmd =>
    (cmd.title + " " + cmd.hint + " " + cmd.keywords).toLocaleLowerCase("zh-CN").includes(q)
  );
}

function setPaletteActive(index) {
  const options = $$("button.work-row", workResults);
  if (!options.length) { paletteIndex = -1; return; }
  paletteIndex = ((index % options.length) + options.length) % options.length;
  options.forEach((btn, i) => btn.classList.toggle("is-active", i === paletteIndex));
  options[paletteIndex]?.scrollIntoView({ block: "nearest" });
}
let projectFilter = "active";
let projectMode = "project";
let layoutEditing = false;
let draggedModule = null;
let recentVisits = workspacePreferences.get("recent", []);
if (!Array.isArray(recentVisits)) recentVisits = [];

function workspaceRow(symbol, title, hint, action) {
  const row = iconButton(symbol, title, action, "work-row");
  const text = el("span","work-row-text");
  text.append(el("strong",null,title));
  if (hint) {
    text.append(el("small",null,hint));
    row.setAttribute("aria-description",hint);
  }
  row.append(text);
  return row;
}

function highlightText(node, query) {
  if (!query || !node?.textContent) return;
  const text = node.textContent;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  const pattern = new RegExp(escaped,"giu");
  const content = document.createDocumentFragment();
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    content.append(text.slice(cursor,match.index),el("mark",null,match[0]));
    cursor = match.index+match[0].length;
  }
  if (cursor) {
    content.append(text.slice(cursor));
    node.replaceChildren(content);
  }
}

function renderDailySummary(completed, pending) {
  const summary = $("#work-summary");
  const details = $("#open-day-summary");
  const badge = $("#today-progress");
  details.hidden = badge.hidden = !completed.length && !pending.length;
  badge.onclick = ()=>details.click();
  const groups = [[completed,"已完成","check"],[pending,"待完成","dot"]];
  details.onclick = ()=>{
    const dialog = $("#day-summary-dialog");
    $("#day-summary-heading").textContent = "今日小结";
    $("#day-summary-detail").replaceChildren(...groups.map(([rows,label,symbol])=>{
      const section = el("section","work-summary-group");
      section.append(el("h3",null,label+" · "+rows.length));
      for (const item of rows) section.append(workspaceRow(symbol,item.title,item.day,()=>{dialog.close();editAgenda(item);}));
      return section;
    }));
    dialog.showModal();
  };
  moduleNodes.get("summary").classList.toggle("module-empty",!completed.length && !pending.length);
  if (!completed.length && !pending.length) {
    summary.replaceChildren(emptyLine("今天还没有待办进展"));
    return;
  }
  const completion = Math.round(100*completed.length/(completed.length+pending.length));
  badge.textContent = completed.length+"/"+(completed.length+pending.length);
  badge.setAttribute("aria-label","今日待办完成 "+completion+"%，查看小结");
  badge.style.setProperty("--progress",completion+"%");
  const progress = el("div","health-progress");
  const ring = el("div","health-ring");
  ring.setAttribute("role","img");
  ring.setAttribute("aria-label","已完成百分之"+completion);
  ring.style.setProperty("--progress",completion+"%");
  ring.append(el("span",null,completion+"%"));
  const totals = el("div");
  for (const [rows,label] of groups) totals.append(el("p","work-summary-label",label+" · "+rows.length));
  progress.append(ring,totals);
  summary.replaceChildren(progress);
}
$("#close-day-summary").addEventListener("click",()=>$("#day-summary-dialog").close());

function rememberWorkVisit(kind,id) {
  recentVisits = [{kind,id}, ...recentVisits.filter(record=>record && (record.kind!==kind || record.id!==id))].slice(0,12);
  workspacePreferences.set("recent", recentVisits);
  renderWorkRecent();
}

function recentWorkTargets() {
  return recentVisits.flatMap(visit=>{
    if (typeof visit?.id!=="string") return [];
    const {kind,id} = visit;
    if (kind==="journal" && journalValidDay(id)) return [{kind,id,title:"每日记录 · "+id,hint:""}];
    if (kind==="file") {
      const file = files.find(item=>item.id===id && !item.trashed);
      return file ? [{kind,id,title:file.name,hint:""}] : [];
    }
    const item = (kind==="note" || kind==="project" ? workEntries : items).find(entry=>entry.id===id);
    return item ? [{kind,id,title:item.title,hint:""}] : [];
  });
}

// Observe the space left by the card header, not the height of its rows.
// Rows can have different heights (dates, descriptions and file metadata).
const deskPreviews = new Map();
const previewObserver = new ResizeObserver(entries=>{
  for (const {target} of entries) fitDeskPreview(target);
});
const previewDialog = $("#day-summary-dialog");
const previewDetail = $("#day-summary-detail");

function fitDeskPreview(box) {
  const state = deskPreviews.get(box);
  if (!state || !box.clientWidth) return;
  const {rows,makeRow,list,more,lane} = state;
  const desktop = deskFitsViewport.matches;
  const bounds = box.getBoundingClientRect();
  // Create only enough candidates to cover this viewport. The full collection
  // stays in memory until the user opens the dialog.
  const today = list.id==="today-tasks";
  const mobileLimit = today ? (todayExpanded ? rows.length : 5) : 4;
  const limit = desktop ? Math.ceil(bounds.height / 24) + 1 : mobileLimit;
  const count = Math.min(rows.length,limit);
  while (list.children.length<count) list.append(makeRow(rows[list.children.length],false));
  const children = [...list.children];
  children.forEach((child,index)=>child.hidden = index>=count);
  if (lane && state.desktop!==desktop) {
    state.desktop = desktop;
    if (desktop) {
      more.textContent = "查看全部";
      more.setAttribute("aria-label","查看全部"+state.title+"，共"+rows.length+"项");
      more.setAttribute("aria-haspopup","dialog");
      more.onclick = ()=>showDeskPreview(state);
    } else {
      more.removeAttribute("aria-label");
      // Retain inline expansion and the calendar shortcut on phones.
      more.removeAttribute("aria-haspopup");
      more.hidden = rows.length<=(today ? 5 : 4);
      more.textContent = "查看全部";
      more.onclick = today ? ()=>{ todayExpanded = !todayExpanded; fitDeskPreview(box); }
                           : ()=>showPage("calendar",true,true,rows[0].day);
    }
  }
  if (!desktop) {
    if (today) more.textContent = todayExpanded ? "收起" : "展开全部（"+rows.length+" 项）";
    else more.hidden = count===rows.length;
    return;
  }
  const bottoms = children.slice(0,count).map(child=>child.getBoundingClientRect().bottom);
  more.hidden = count===rows.length && bottoms.at(-1)<=bounds.bottom;
  if (more.hidden) return;
  const cutoff = bounds.bottom - (lane ? 0 : more.getBoundingClientRect().height);
  bottoms.forEach((bottom,index)=>children[index].hidden = bottom>cutoff);
}

function showDeskPreview(state) {
  const {list,rows,makeRow,title} = state;
  previewDialog.dataset.preview = list.id;
  $("#day-summary-heading").textContent = title+" · "+rows.length;
  previewDetail.replaceChildren(...rows.map(row=>makeRow(row,true)));
  if (!previewDialog.open) {
    previewDialog.showModal();
    previewDetail.scrollTop = 0;
  }
}

function setDeskPreview(id,rows,makeRow,empty) {
  const list = document.getElementById(id);
  const box = list.parentElement;
  const lane = box.classList.contains("overview-lane");
  const more = $(".preview-more,.overview-more",box);
  const title = lane ? $("h3",box).firstChild.textContent : $("h2",box.closest("[data-module]")).textContent;
  const state = {list,more,rows,makeRow,title,lane};
  if (previewDialog.open && previewDialog.dataset.preview===id) {
    if (rows.length) showDeskPreview(state);
    else previewDialog.close();
  }
  list.replaceChildren();
  more.hidden = true;
  if (!rows.length) {
    deskPreviews.delete(box);
    previewObserver.unobserve(box);
    more.onclick = null;
    list.append(emptyLine(empty));
    return;
  }
  if (!lane) {
    more.textContent = "查看全部（"+rows.length+"）";
    more.setAttribute("aria-label","查看全部"+title+"，共"+rows.length+"项");
    more.onclick = ()=>showDeskPreview(state);
  }
  deskPreviews.set(box,state);
  previewObserver.observe(box);
  fitDeskPreview(box);
}

previewDialog.addEventListener("close",()=>{
  delete previewDialog.dataset.preview;
  previewDetail.replaceChildren();
});
function refitDeskPreviews() {
  for (const box of deskPreviews.keys()) fitDeskPreview(box);
}
deskFitsViewport.addEventListener("change",refitDeskPreviews);
document.fonts.addEventListener("loadingdone",refitDeskPreviews);

function renderWorkRecent() {
  const pinned = workEntries.filter(entry=>entry.pinned);
  const recent = recentWorkTargets().filter(entry=>entry.kind!=="file");
  const byId = new Map(pinned.map(entry=>[entry.id,entry]));
  for (const entry of recent) if (!byId.has(entry.id)) byId.set(entry.id,entry);
  const rows = [...byId.values()];
  const active = files.filter(file=>!file.trashed && (file.opened || file.starred));
  const starred = active.filter(file=>file.starred);
  const opened = active.filter(file=>!file.starred).sort((a,b)=>b.opened-a.opened);
  for (const file of [...starred,...opened]) rows.push({file});
  setDeskPreview("recent-work",rows,(entry,expanded)=>{
    if (entry.file) return deskFileRow(entry.file);
    return workspaceRow(entry.pinned ? "star" : workIcons[entry.kind],entry.title,workLabels[entry.kind],()=>{
      if (expanded) previewDialog.close();
      openWorkTarget(entry);
    });
  },"打开或收藏的内容会出现在这里");
}

function renderProjectList() {
  const projects = workEntries.filter(entry=>entry.kind==="project" && entry.status===projectFilter && entry.project_type===projectMode);
  $("#project-list").replaceChildren(...(projects.length ? projects.map(entry=>workEntryRow(entry)) :
    [emptyLine("暂无"+projectStates[projectFilter]+"的项目")]));
}

function renderWorkEntries() {
  renderProjectList();
  renderNotes();
  const projects = workEntries.filter(entry=>entry.kind==="project" && entry.status==="active" && entry.project_type!=="routine");
  moduleNodes.get("projects").classList.toggle("module-empty",!projects.length);
  setDeskPreview("active-projects",projects,workEntryRow,"暂无进行中的项目");
  renderWorkRecent();
}

function workEntryRow(entry) {
  const wrap = el("div","work-entry-row");
  const next = entry.project_type==="routine" ? null : nextProjectTask(entry);
  const deadline = projectDeadline(entry);
  const row = workspaceRow(workIcons.project,entry.title,next?.title || deadline?.title || "",()=>editWorkEntry("project",entry));
  if (deadline) {
    const date = el("time","project-deadline",shortProjectDay(deadline.due_day));
    date.dateTime = deadline.due_day;
    date.title = deadline.title + " · " + deadline.due_day;
    date.classList.toggle("is-late",deadline.due_day<todayKey() && entry.status!=="done");
    wrap.append(row,date);
  } else wrap.append(row);
  const star = iconButton("star",entry.pinned ? "取消收藏" : "收藏",async ()=>{
    star.disabled = true;
    try {
      await api("/workspace/entries/"+entry.id,{method:"PATCH",body:{pinned:!entry.pinned}});
      await reloadWorkEntries();
    } catch(error) { toast(error.message); }
    finally { star.disabled = false; }
  });
  star.setAttribute("aria-pressed",String(Boolean(entry.pinned)));
  wrap.append(star);
  return wrap;
}

async function reloadWorkEntries(quiet=false) {
  const session = csrf;
  if (!session) return;
  const request = ++entriesRequest;
  try {
    const result = await api("/workspace/entries");
    if (request!==entriesRequest || csrf!==session) return;
    const changed = !entriesLoaded || JSON.stringify(workEntries)!==JSON.stringify(result.entries)
      || JSON.stringify(projectRefs)!==JSON.stringify(result.project_links)
      || JSON.stringify(projectStages)!==JSON.stringify(result.project_stages);
    projectRefs = result.project_links || [];
    projectStages = result.project_stages || [];
    updateNoteLibrary(result);
    workEntries = result.entries;
    $$(".project-badges").forEach(updateProjectBadges);
    entriesLoaded = true;
    if (changed) renderWorkEntries();
    else renderNotes();
  } catch(error) {
    if (request!==entriesRequest || csrf!==session) return;
    if (!entriesLoaded) {
      for (const id of ["active-projects","project-list","note-list"]) {
        $("#"+id).replaceChildren(emptyLine("暂时无法读取"),
          iconButton("restore","重新读取",()=>reloadWorkEntries()));
      }
    } else if (!quiet) toast(error.message);
  }
}

function editWorkEntry(kind, entry=null, draft="", editing=false) {
  if (kind==="project" && entry && !editing) return openProjectHub(entry);
  if (kind==="note") return entry ? selectWorkNote(entry,true) : newWorkspaceNote(draft);
  if (entry) rememberWorkVisit(kind,entry.id);
  const type = entry?.project_type || (activePage==="projects" ? projectMode : "project");
  const fields = [
    {name:"title",label:"标题",value:entry?.title,maxLength:160},
    {name:"status",label:"状态",value:entry?.status || projectFilter,
      options:Object.entries(projectStates).map(([value,label])=>({value,label}))},
    ...(type==="project" ? [{name:"due_day",label:"截止日",type:"date",required:false,value:entry?.due_day}] : []),
    ...(!entry && type==="project" ? [{name:"template",label:"模板",options:[
      {value:"",label:"空白项目"},{value:"thesis",label:"毕业论文"},{value:"research",label:"科研实验"},
      {value:"trip",label:"出行旅行"},{value:"learning",label:"技术学习"}]}] : []),
    {name:"content",label:"项目说明",type:"textarea",value:entry?.content,maxLength:20000}
  ];
  openForm((entry ? "编辑" : "新建") + (type==="routine"?"长期计划":"项目"),"",fields,async value=>{
    const result = await api("/workspace/entries"+(entry ? "/"+entry.id : ""),{
      method:entry ? "PATCH" : "POST",body:{kind,project_type:type,...value,...(entry ? {expected:entry.updated} : {})}
    });
    rememberWorkVisit(kind,entry?.id || result.id);
    if (!entry || value.status!==entry.status) setProjectFilter(value.status);
    await reloadWorkEntries();
    toast("已保存");
    if (!entry && activePage==="projects") {
      const created=workEntries.find(item=>item.id===result.id);
      if(created) $("#form-dialog").addEventListener("close",()=>void openProjectHub(created),{once:true});
    }
  },"保存");
  $("#form-dialog").classList.add("project-form");
  if (!entry) return;
  $("#dialog-fields").append(projectBookmarkSummary(entry));
  $("#dialog-fields").append(iconButton("trash","删除"+workLabels[kind],async event=>{
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await api("/workspace/entries/"+entry.id,{method:"DELETE"});
      closeForm();
      await reloadWorkEntries();
      toast("已删除"+workLabels[kind],async()=>{
        await api("/workspace/entries/"+entry.id+"/restore",{method:"POST"});
        await reloadWorkEntries();
      });
    } catch(error) { $("#dialog-error").textContent = error.message; }
    finally { button.disabled = false; }
  },"icon-button destructive"));
}

async function openWorkTarget(result) {
  try {
    const {kind,id} = result;
    if (workSearch.open) {
      searchOpener = null;
      workSearch.close();
    }
    if (kind==="journal") return showPage("journal",true,true,id);
    if (kind==="bookmark") return openBookmarkUrl(result.hint);
    if (kind==="quick-note") {
      revealQuickNote();
      return;
    }
    if (kind==="task" || kind==="event") return editAgenda(await api("/agenda/"+id));
    if (kind==="file") {
      const file = files.find(item=>item.id===id && !item.trashed);
      if (file) return openPreview(file);
    } else {
      await reloadWorkEntries();
      const entry = workEntries.find(item=>item.id===id);
      if (entry && kind==="note") {
        showPage("notes",true,true);
        return selectWorkNote(entry,true);
      }
      if (entry) return editWorkEntry(kind,entry);
    }
    toast("找不到这条内容");
  } catch(error) { toast(error.message); }
}

function renderWorkResults(results, empty, commands = []) {
  const sections = [];
  const query = workQuery.value.trim();
  if (commands.length) {
    const group = el("section","work-search-group");
    group.append(el("h3",null,query ? "匹配命令" : "快捷命令"));
    for (const cmd of commands) {
      const row = workspaceRow(cmd.icon, cmd.title, cmd.hint, () => {
        searchOpener = null;
        workSearch.close();
        cmd.run();
      });
      if (cmd.shortcut) row.append(el("kbd","cmd-shortcut",cmd.shortcut));
      if (query) for (const label of $$("strong,small",row)) highlightText(label,query);
      group.append(row);
    }
    sections.push(group);
  }
  const groups = new Map();
  for (const result of results) {
    if (!groups.has(result.kind)) groups.set(result.kind,[]);
    groups.get(result.kind).push(result);
  }
  for (const [kind,rows] of groups) {
    const group = el("section","work-search-group");
    group.append(el("h3",null,workLabels[kind]));
    for (const result of rows) {
      const file = kind==="file" && files.find(item=>item.id===result.id);
      const row = workspaceRow(workIcons[kind],result.title,file ? folderPath(file.folder) : result.hint,()=>openWorkTarget(result));
      for (const label of $$("strong,small",row)) highlightText(label,query);
      group.append(row);
    }
    sections.push(group);
  }
  workResults.replaceChildren(...(sections.length ? sections : [emptyLine(empty)]));
  const rows = $$("button.work-row", workResults);
  rows.forEach((row, index) => row.addEventListener("pointerenter", () => setPaletteActive(index)));
  setPaletteActive(0);
}

function updateWorkSearch() {
  const query = workQuery.value.trim();
  clearTimeout(searchTimer);
  searchAbort?.abort();
  const request = ++searchRequest;
  const commands = matchCommands(query);
  if (!query) {
    workResults.removeAttribute("aria-busy");
    renderWorkResults(recentWorkTargets(),"输入关键词搜索工作站或执行命令",commands);
    return;
  }
  workResults.setAttribute("aria-busy","true");
  if (commands.length) {
    renderWorkResults([], "", commands);
    const loading = el("div","work-skeleton");
    workResults.append(loading);
  } else {
    workResults.replaceChildren(el("div","work-skeleton"));
  }
  searchTimer = setTimeout(async ()=>{
    const controller = new AbortController();
    searchAbort = controller;
    try {
      const result = await api("/workspace/search?"+new URLSearchParams({q:query}),{signal:controller.signal});
      if (request===searchRequest && workSearch.open) renderWorkResults(result.results,"没有匹配的内容或命令",commands);
    } catch(error) {
      if (request===searchRequest && workSearch.open) renderWorkResults([],error.message,commands);
    } finally {
      if (request===searchRequest) workResults.removeAttribute("aria-busy");
    }
  },160);
}

function openWorkSearch(trigger) {
  if (workSearch.open) { workQuery.select(); return; }
  searchOpener = trigger || (document.activeElement instanceof HTMLElement ? document.activeElement : $("#top-search"));
  workQuery.value = "";
  workSearch.showModal();
  const button = (trigger || $("#top-search")).getBoundingClientRect();
  const dialog = workSearch.getBoundingClientRect();
  const x = Math.max(-46,Math.min(46,(button.x + button.width/2 - dialog.x - dialog.width/2)*.15));
  const y = Math.max(-30,Math.min(18,(button.y + button.height/2 - dialog.y)*.21));
  workSearch.style.setProperty("--search-enter-x",x+"px");
  workSearch.style.setProperty("--search-enter-y",y+"px");
  updateWorkSearch();
  workQuery.focus();
}

$("#top-search").addEventListener("click",event=>openWorkSearch(event.currentTarget));
$("#close-work-search").addEventListener("click",()=>workSearch.close());
workSearch.addEventListener("close",()=>{
  clearTimeout(searchTimer);
  searchAbort?.abort();
  searchRequest++;
  workResults.removeAttribute("aria-busy");
  if (searchOpener?.isConnected && !$("#workspace").hidden && !$("dialog[open]")) {
    searchOpener.focus({preventScroll:true});
  }
  searchOpener = null;
});
workQuery.addEventListener("compositionstart",()=>{
  clearTimeout(searchTimer);
  searchRequest++;
  searchAbort?.abort();
});
workQuery.addEventListener("compositionend",updateWorkSearch);
workQuery.addEventListener("input",event=>{if(!event.isComposing) updateWorkSearch();});
workSearch.addEventListener("keydown",event=>{
  if (event.isComposing || event.keyCode===229) return;
  if (event.key==="Escape") {
    event.preventDefault();
    workSearch.close();
    return;
  }
  const options = $$("button.work-row",workResults);
  if (!options.length) return;
  if (event.key==="Enter" && !event.isComposing) {
    event.preventDefault();
    const target = options[paletteIndex] || options[0];
    target?.click();
    return;
  }
  if (!["ArrowUp","ArrowDown"].includes(event.key)) return;
  event.preventDefault();
  setPaletteActive(paletteIndex + (event.key==="ArrowDown" ? 1 : -1));
});

function revealQuickNote() {
  const layout = getWorkLayout();
  for (const item of layout) if (item.id==="quicknote") item.visible = true;
  setWorkLayout(layout);
  showPage("desk",true,true);
  $("#note-text").focus();
}

function openQuickCreate() {
  if (!workQuick.open) {
    workQuick.showModal();
    $("#work-create-options button")?.focus();
  }
}

function navigateChoices(event, selector) {
  if (!["ArrowUp","ArrowDown","Home","End"].includes(event.key)) return;
  const options = $$(selector,event.currentTarget);
  if (!options.length) return;
  const index = options.indexOf(document.activeElement);
  const next = event.key==="End" ? options.length-1 : event.key==="Home" || index<0 ? 0 :
    (index+(event.key==="ArrowDown" ? 1 : -1)+options.length)%options.length;
  event.preventDefault();
  options[next].focus();
}
const quickOptions = [
  ["task",()=>editAgenda()],["event",()=>editAgenda(null,"event")],
  ["note",()=>editWorkEntry("note")],["project",()=>editWorkEntry("project")],
  ["quick-note",revealQuickNote],["journal",()=>showPage("journal",true,true)]
];
$("#work-create-options").replaceChildren(...quickOptions.map(([key,action])=>
  workspaceRow(workIcons[key],workLabels[key],"",()=>{workQuick.close();action();})));
$("#quick-create").addEventListener("click",openQuickCreate);
$("#hero-add").addEventListener("click",()=>editAgenda());
const quickEvent = $("#hero-add-more");
const createMenu = $("#hero-create-menu");
function showCreateMenu(open,restore=false) {
  createMenu.hidden = !open;
  quickEvent.setAttribute("aria-expanded",String(open));
  if (open) $("#hero-add-event").focus();
  else if (restore) quickEvent.focus();
}
quickEvent.addEventListener("click",()=>showCreateMenu(createMenu.hidden));
$("#hero-add-event").addEventListener("click",()=>{
  showCreateMenu(false,true);
  editAgenda(null,"event");
});
document.addEventListener("pointerdown",event=>{if(!event.target.closest(".agenda-create")) showCreateMenu(false);});
document.addEventListener("keydown",event=>{
  if (event.key==="Escape" && !createMenu.hidden) { event.preventDefault(); showCreateMenu(false,true); }
});
$("#close-work-quick").addEventListener("click",()=>workQuick.close());
workQuick.addEventListener("keydown",event=>navigateChoices(event,"#work-create-options button"));
$("#add-project").addEventListener("click",()=>editWorkEntry("project"));
$("#add-note").addEventListener("click",()=>editWorkEntry("note"));
function setProjectFilter(filter) {
  projectFilter=filter;
  for (const button of $$("[data-project-filter]")) {
    button.setAttribute("aria-pressed",String(button.dataset.projectFilter===filter));
  }
  renderProjectList();
}
$$("[data-project-filter]").forEach(button=>button.onclick=()=>setProjectFilter(button.dataset.projectFilter));
for (const button of $$("[data-project-mode]")) {
  button.onclick=()=>{
    projectMode=button.dataset.projectMode;
    for (const mode of $$("[data-project-mode]")) mode.setAttribute("aria-pressed",String(mode===button));
    const add=$("#add-project");
    add.title=projectMode==="routine"?"新建长期计划":"新建项目";
    add.setAttribute("aria-label",add.title);
    setProjectFilter("active");
  };
}

$("#copy-quick-note").addEventListener("click",()=>{
  const value = $("#note-text").value;
  if (value.trim()) editWorkEntry("note",null,value);
  else $("#note-text").focus();
});

function getWorkLayout() {
  const saved = workspacePreferences.get("layout", []);
  const order = new Map((Array.isArray(saved) ? saved : []).filter(item=>item && Object.hasOwn(moduleLabels,item.id))
    .map(item=>[item.id,{id:item.id,visible:item.visible!==false,size:["wide","compact"].includes(item.size) ? item.size : "auto"}]));
  for (const id of Object.keys(moduleLabels)) if (!order.has(id)) order.set(id,{id,visible:id!=="summary"});
  if (workspacePreferences.get("layoutVersion",0)<4 && [oldLayout.join(),previousLayout.join()].includes([...order.keys()].join())) {
    return standardLayout.map(id=>order.get(id));
  }
  return [...order.values()];
}

// Keep DOM order and balance rows of two or three. Start with pairs so
// the plan and weather have more room in the default arrangement.
function fitDashboardRows(grid, visible) {
  const tracks = [];
  const weights = {today:5,weather:2,quicknote:3,recent:2,journal:1.5,projects:1.5};
  const remaining = [...visible];
  while (remaining.length) {
    const length = Math.floor(remaining.length / Math.ceil(remaining.length/3));
    const group = remaining.splice(0,length);
    // Reserve a usable minimum, then share the rest by preference. Round
    // cumulative boundaries so even fractional shares always total 24.
    const priority = group.map(({id,size})=>size==="wide" ? 8 : size==="compact" ? 0 : weights[id] || 1);
    const total = priority.reduce((a,b)=>a+b,0);
    const minimum = length===3 ? 6 : 8;
    let used = 0, cumulative = 0;
    group.forEach((item,index)=>{
      cumulative += priority[index];
      const end = total ? minimum*(index+1) + Math.round((24-minimum*length)*cumulative/total)
                        : 24*(index+1)/length;
      moduleNodes.get(item.id).style.setProperty("--span",end-used);
      used = end;
    });
    const ids = group.map(item=>item.id);
    const height = ids.includes("today") ? 1.2 : ids.includes("quicknote") || ids.includes("weather") ? 1.05 : 1;
    tracks.push("minmax(0,"+height+"fr)");
  }
  grid.style.setProperty("--desk-rows",tracks.join(" "));
  grid.hidden = !visible.length;
}

function applyWorkLayout(layout) {
  const grid = $(".dash-grid");
  const isDefault = layout.map(item=>item.id).join()===standardLayout.join();
  const arrangement = isDefault && compactLayout.matches ? phoneLayout.map(id=>layout.find(item=>item.id===id)) : layout;
  const focus = $("#workspace").dataset.focus==="true";
  grid.classList.toggle("custom-module-order",!isDefault);
  for (const item of arrangement) {
    const node = moduleNodes.get(item.id);
    node.hidden = !item.visible && !(focus && item.id==="today");
    node.dataset.moduleSize = item.size || "auto";
    grid.append(node);
  }
  const visible = arrangement.filter(item=>focus && !layoutEditing
    ? item.id==="today" : !moduleNodes.get(item.id).hidden);
  fitDashboardRows(grid,visible);
  $("#work-layout-empty").hidden = Boolean(visible.length);
}

function setWorkLayout(layout) {
  workspacePreferences.set("layoutVersion",4);
  workspacePreferences.set("layout",layout);
  applyWorkLayout(layout);
}

function moveEditedModule(id,target) {
  const layout = getWorkLayout();
  const from = layout.findIndex(item=>item.id===id);
  const to = layout.findIndex(item=>item.id===target);
  if (from<0 || to<0 || from===to) return;
  const [item] = layout.splice(from,1);
  layout.splice(to,0,item);
  setWorkLayout(layout);
}

function editDashboardLayout(editing) {
  layoutEditing = editing;
  $(".dash-grid").classList.toggle("layout-editing",editing);
  if ($("#workspace").dataset.focus==="true") applyWorkLayout(getWorkLayout());
  $("#edit-work-layout").setAttribute("aria-pressed",String(editing));
  const edit = $("#edit-work-layout");
  edit.title = editing ? "完成布局" : "编辑布局";
  edit.setAttribute("aria-label",edit.title);
  edit.innerHTML = icon(editing ? "check" : "sliders");
  for (const [id,node] of moduleNodes) {
    $(".module-controls",node)?.remove();
    if (!editing) continue;
    const controls = el("div","module-controls");
    const handle = iconButton("menu","拖动或用方向键移动"+moduleLabels[id],()=>{},"icon-button");
    handle.dataset.layoutHandle = id;
    handle.draggable = true;
    handle.addEventListener("dragstart",event=>{
      draggedModule = id;
      event.dataTransfer.setData("application/x-workstation-module",id);
      event.dataTransfer.effectAllowed = "move";
    });
    handle.addEventListener("dragend",()=>{
      draggedModule = null;
      $$(".layout-drop").forEach(node=>node.classList.remove("layout-drop"));
    });
    handle.addEventListener("keydown",event=>{
      if (!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.key)) return;
      event.preventDefault();
      const visible = $$("[data-module]:not([hidden])",node.parentElement);
      const offset = ["ArrowLeft","ArrowUp"].includes(event.key) ? -1 : 1;
      const nearby = visible[visible.indexOf(node)+offset]?.dataset.module;
      if (nearby) moveEditedModule(id,nearby);
      handle.focus({preventScroll:true});
    });
    const resize = iconButton("grid","切换"+moduleLabels[id]+"的尺寸",()=>{
      const layout = getWorkLayout();
      const item = layout.find(entry=>entry.id===id);
      item.size = item.size==="wide" ? "compact" : item.size==="compact" ? "auto" : "wide";
      setWorkLayout(layout);
      toast({auto:"默认宽度",wide:"宽版",compact:"紧凑版"}[item.size]);
      resize.focus({preventScroll:true});
    });
    const hide = iconButton("x","隐藏"+moduleLabels[id],()=>{
      const layout = getWorkLayout();
      layout.find(item=>item.id===id).visible = false;
      setWorkLayout(layout);
      $("#edit-work-layout").focus({preventScroll:true});
    });
    controls.append(handle,resize,hide);
    node.prepend(controls);
  }
}

$("#edit-work-layout").addEventListener("click",()=>editDashboardLayout(!layoutEditing));
for (const [id,node] of moduleNodes) {
  node.addEventListener("dragover",event=>{
    if (!layoutEditing || !draggedModule || draggedModule===id) return;
    event.preventDefault();
    node.classList.add("layout-drop");
  });
  node.addEventListener("dragleave",event=>{if(!node.contains(event.relatedTarget)) node.classList.remove("layout-drop");});
  node.addEventListener("drop",event=>{
    if (!layoutEditing || !draggedModule) return;
    event.preventDefault();
    const source = draggedModule;
    draggedModule = null;
    node.classList.remove("layout-drop");
    moveEditedModule(source,id);
  });
}

function renderLayoutSettings(layout) {
  $("#work-module-settings").replaceChildren(...layout.map((item,index)=>{
    const row = el("div","work-setting-row");
    const label = el("label","work-switch-label");
    const check = el("input");
    check.type = "checkbox";
    check.checked = item.visible;
    check.addEventListener("change",()=>{item.visible=check.checked;setWorkLayout(layout);});
    label.append(check,el("span",null,moduleLabels[item.id]));
    row.append(label);
    for (const [offset,symbol,name] of [[-1,"left","上移"],[1,"right","下移"]]) {
      const position = index+offset;
      const button = iconButton(symbol,name+moduleLabels[item.id],()=>{
        [layout[position],layout[index]] = [layout[index],layout[position]];
        setWorkLayout(layout);
        renderLayoutSettings(layout);
        const path = "#work-module-settings .work-setting-row:nth-child("+(position+1)+")";
        const same = $(path+' button[aria-label="'+name+moduleLabels[item.id]+'"]');
        (same.disabled ? $(path+" input") : same).focus();
      },"icon-button work-move");
      button.disabled = position<0 || position>=layout.length;
      row.append(button);
    }
    return row;
  }));
}

applyWorkLayout(getWorkLayout());
compactLayout.addEventListener("change",()=>applyWorkLayout(getWorkLayout()));
function updateCloudFolders() { $(".cloud-folders").open = !compactLayout.matches; }
compactLayout.addEventListener("change",updateCloudFolders);
updateCloudFolders();
function renderSolarThemeStatus() {
  const info = getSolarThemeInfo();
  const isDark = info.theme === "dark";
  const topBtn = $("#work-theme");
  if (topBtn) {
    topBtn.innerHTML = icon(isDark ? "sun" : "moon");
    const nextLabel = isDark ? "切换到浅色模式" : "切换到深色模式";
    topBtn.title = nextLabel;
    topBtn.setAttribute("aria-label", nextLabel);
  }
  const badge = $("#solar-theme-icon");
  const title = $("#solar-theme-title");
  const detail = $("#solar-theme-detail");
  if (!badge || !title || !detail) return;
  badge.dataset.phase = info.theme;
  badge.innerHTML = icon(isDark ? "moon" : "sun");
  if (info.mode === "auto") {
    title.textContent = (isDark ? "当前深色模式" : "当前浅色模式") + " · 随日出日落自动切换";
    detail.textContent = info.city + " · 日出 " + info.sunriseText + " · 日落 " + info.sunsetText;
  } else {
    title.textContent = isDark ? "已手动选择深色模式" : "已手动选择浅色模式";
    detail.textContent = info.city + " · 日出 " + info.sunriseText + " · 日落 " + info.sunsetText + "（可随时切回自动）";
  }
}

function syncAppearanceControls() {
  const root = document.documentElement.dataset;
  $$("[data-theme-choice]", workSettings).forEach(btn =>
    btn.setAttribute("aria-pressed", String(btn.dataset.themeChoice === (root.themeMode || "auto"))));
  $$("[data-palette-choice]", workSettings).forEach(btn =>
    btn.setAttribute("aria-pressed", String(btn.dataset.paletteChoice === root.palette)));
  $$("[data-background-choice]", workSettings).forEach(btn =>
    btn.setAttribute("aria-pressed", String(btn.dataset.backgroundChoice === root.background)));
  $$("[data-density-choice]", workSettings).forEach(btn =>
    btn.setAttribute("aria-pressed", String(btn.dataset.densityChoice === root.density)));
  $("#work-opaque").checked = root.opaque === "true";
  renderSolarThemeStatus();
}

$("#work-theme")?.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setWorkspaceTheme(next);
  syncAppearanceControls();
  toast(next === "dark" ? "已切换为深色模式" : "已切换为浅色模式");
});
$$("[data-theme-choice]", workSettings).forEach(btn => btn.addEventListener("click", () => {
  setWorkspaceTheme(btn.dataset.themeChoice);
  syncAppearanceControls();
}));
renderSolarThemeStatus();

$("#work-settings").addEventListener("click",()=>{
  syncAppearanceControls();
  renderLayoutSettings(getWorkLayout());
  if (!workSettings.open) workSettings.showModal();
});
document.addEventListener("workstation:theme", renderSolarThemeStatus);
$("#sidebar-settings").addEventListener("click",()=>$("#work-settings").click());
const collapseSidebar = $("#sidebar-toggle");
function updateSidebarToggle() {
  const collapsed = document.documentElement.dataset.sidebar==="compact";
  const label = collapsed ? "展开侧边栏" : "折叠侧边栏";
  collapseSidebar.title=label;
  collapseSidebar.setAttribute("aria-label",label);
  collapseSidebar.setAttribute("aria-pressed",String(collapsed));
}
collapseSidebar.addEventListener("click",()=>{
  workspacePreferences.set("sidebarCollapsed",document.documentElement.dataset.sidebar!=="compact");
  applyWorkspaceAppearance();
  updateSidebarToggle();
});
updateSidebarToggle();
const inlineDeskSites = matchMedia("(min-width:1180px) and (min-height:520px)");
function positionDeskTools() {
  const quickbar = $("#bookmark-quickbar");
  if (inlineDeskSites.matches) $(".nav-actions").before(quickbar);
  else $("#work-layout-empty").before(quickbar);
  const edit = $("#edit-work-layout");
  const date = $("#desk-date");
  if (compactLayout.matches) {
    $(".agenda-create").prepend(edit);
    $(".desk-heading-meta").append(date);
  } else {
    $("#quick-create").before(edit);
    $(".topbar-inner").prepend(date);
  }
}
compactLayout.addEventListener("change",positionDeskTools);
inlineDeskSites.addEventListener("change",positionDeskTools);
positionDeskTools();
const workFocus = $("#work-focus");
workFocus.addEventListener("click",()=>{
  const host = $("#workspace");
  const enabled = host.dataset.focus!=="true";
  host.dataset.focus = String(enabled);
  workFocus.setAttribute("aria-pressed",String(enabled));
  workFocus.title = enabled ? "退出专注模式" : "专注模式";
  applyWorkLayout(getWorkLayout());
  toast(enabled ? "已进入专注模式" : "已退出专注模式");
});
$$("[data-palette-choice]", workSettings).forEach(btn => btn.addEventListener("click", () => {
  workspacePreferences.set("palette", btn.dataset.paletteChoice);
  applyWorkspaceAppearance();
  syncAppearanceControls();
}));
$$("[data-background-choice]", workSettings).forEach(btn => btn.addEventListener("click", () => {
  workspacePreferences.set("background", btn.dataset.backgroundChoice);
  applyWorkspaceAppearance();
  syncAppearanceControls();
}));
$$("[data-density-choice]", workSettings).forEach(btn => btn.addEventListener("click", () => {
  workspacePreferences.set("density", btn.dataset.densityChoice);
  applyWorkspaceAppearance();
  refitDeskPreviews();
  syncAppearanceControls();
}));
$("#adjust-work-layout").addEventListener("click",()=>$("#work-settings").click());
$$("[data-settings-tab]").forEach(tab=>tab.addEventListener("click",()=>{
  $(".settings-grid",workSettings).dataset.settingsPanel = tab.dataset.settingsTab;
  $$("[data-settings-tab]",workSettings).forEach(item=>item.setAttribute("aria-pressed",String(item===tab)));
}));
$("#work-opaque").addEventListener("change",event=>{
  workspacePreferences.set("opaque",event.target.checked);
  applyWorkspaceAppearance();
});
$("#reset-work-layout").addEventListener("click",()=>{
  workspacePreferences.set("layout",[]);
  const layout = getWorkLayout();
  applyWorkLayout(layout);
  renderLayoutSettings(layout);
});
$("#close-work-settings").addEventListener("click",()=>workSettings.close());
$("#import-work").addEventListener("click",()=>$("#work-import-input").click());
$("#work-import-input").addEventListener("change",event=>{
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  if (file.size>16*1024**2) { toast("导入文件最多 16 MB"); return; }
  openForm("导入工作记录","导入新条目并保留已有条目。",[],async()=>{
    let data;
    try { data = JSON.parse(await file.text()); }
    catch { throw new Error("请选择工作站导出的 JSON 文件"); }
    const result = await api("/workspace/import",{method:"POST",body:data});
    await Promise.all([refreshPlanner(),reloadWorkEntries(),reloadBookmarks()]);
    if (activePage==="journal") openJournal(journalViewDate());
    toast("导入 " + result.added + " 条 · 跳过 " + result.skipped + " 条");
  },"导入");
});

const mobileNav = $("#mobile-nav");
const workMore = $("#work-more-dialog");
mobileNav.addEventListener("click",()=>{
  workMore.showModal();
  mobileNav.setAttribute("aria-expanded","true");
  $(".more-work-nav [aria-current=page]",workMore)?.focus();
});
$("#close-work-more").addEventListener("click",()=>workMore.close());
workMore.addEventListener("keydown",event=>navigateChoices(event,".more-work-nav :is(button,a)"));
workMore.addEventListener("close",()=>mobileNav.setAttribute("aria-expanded","false"));
for (const control of $$(".work-sidebar :is([data-page],.scenic-link)")) {
  const title = control.textContent.trim();
  control.title = title;
  control.setAttribute("aria-label",title);
}
document.addEventListener("workspace:page",event=>{
  if (layoutEditing && event.detail.page!=="desk") editDashboardLayout(false);
  if (workMore.open) workMore.close();
  $("#work-context").textContent = contextNames[event.detail.page];
  if (["projects","notes","cloud","bookmarks"].includes(event.detail.page)) mobileNav.setAttribute("aria-current","page");
  else mobileNav.removeAttribute("aria-current");
});
function updateKeyboardSpace() {
  const active = document.activeElement;
  const editing = active?.isContentEditable || active?.matches("textarea,input:not([type=button],[type=checkbox],[type=file])");
  const covered = window.visualViewport && window.innerHeight-window.visualViewport.height>132;
  const keyboardOpen = Boolean(compactLayout.matches && editing && covered);
  const workspace = $("#workspace");
  workspace.classList.toggle("keyboard-open",keyboardOpen);
  if (keyboardOpen) workspace.style.setProperty("--note-visible-height",Math.round(window.visualViewport.height)+"px");
  else workspace.style.removeProperty("--note-visible-height");
}
window.visualViewport?.addEventListener("resize",updateKeyboardSpace);
document.addEventListener("focusin",updateKeyboardSpace);
document.addEventListener("focusout",()=>requestAnimationFrame(updateKeyboardSpace));
document.addEventListener("workspace:reset",()=>{
  entriesRequest++;
  workEntries = [];
  entriesLoaded = false;
  $("#workspace").dataset.focus = "false";
  workFocus.setAttribute("aria-pressed","false");
  workFocus.title = "专注模式";
  editDashboardLayout(false);
  applyWorkLayout(getWorkLayout());
  for (const id of ["active-projects","project-list","note-list"]) $("#"+id).replaceChildren(el("div","work-skeleton"));
  previewObserver.disconnect();
  deskPreviews.clear();
  for (const more of $$(".preview-more,.overview-more")) {
    more.hidden = true;
    more.onclick = null;
  }
  $("#recent-work").replaceChildren();
});
document.addEventListener("keydown",event=>{
  if ($("#workspace").hidden || event.defaultPrevented || event.isComposing) return;
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.repeat) return;
  if (workSearch.open && event.key.toLowerCase()==="k") {
    event.preventDefault();
    workQuery.select();
    return;
  }
  if ($("dialog[open]")) return;
  if (event.key.toLowerCase()==="k") {
    event.preventDefault();
    openWorkSearch();
  } else if (event.shiftKey && event.code==="KeyN") {
    event.preventDefault();
    openQuickCreate();
  } else if (event.shiftKey && /^Digit[1-7]$/.test(event.code)) {
    event.preventDefault();
    showPage(workPages[Number(event.code.at(-1))-1],true,true);
  }
});
const platformKey = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
$("#top-search").title = "搜索或命令（" + platformKey + " K）";
$("#quick-create").title = "快速新建（"+platformKey+" Shift N）";

const shortcutHelp = $("#shortcut-help");
function showShortcutHelp() {
  if (!shortcutHelp.open) shortcutHelp.showModal();
}
const shiftKeyLabel = platformKey==="⌘" ? "⇧" : "Shift";
for (const [label,keys] of [
  ["快捷键与技巧",["?"]],
  ["搜索或执行命令",[platformKey,"K"]],
  ["快速新建",[platformKey,shiftKeyLabel,"N"]],
  ["按侧栏顺序切换页面",[platformKey,shiftKeyLabel,"1–7"]],
  ["搜索笔记",[platformKey,shiftKeyLabel,"F"]],
  ["保存笔记、每日记录或速记",[platformKey,"S"]],
  ["云文件 · 聚焦文件后快览",["Space"]],
  ["网站收藏 · 粘贴网址后回车收藏",[platformKey,"V"]],
  ["网站搜索 · 选择并打开",["↑","↓","Enter"]],
  ["关闭弹窗",["Esc"]]
]) {
  const row = el("div","shortcut-row");
  row.append(el("span",null,label),...keys.map(key=>el("kbd",null,key)));
  $("#shortcut-rows").append(row);
}
$("#open-shortcuts").onclick = showShortcutHelp;
$("#close-shortcuts").onclick = ()=>shortcutHelp.close();
document.addEventListener("keydown",event=>{
  if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
      !["?","？"].includes(event.key) || $("#workspace").hidden || $("dialog[open]") ||
      event.target.isContentEditable || event.target.closest("input,textarea,select,[role=textbox]")) return;
  event.preventDefault();
  showShortcutHelp();
});
