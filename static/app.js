"use strict";
const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const icons = {
  spark:'<path d="M10 4q.6 8 8 9-7.4.8-8 9-.8-8.2-8-9 7.2-1 8-9Zm8-2v6m-3-3h6"/>',
plus:'<path d="M12 5v14M5 12h14"/>',upload:'<path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/>',download:'<path d="M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4"/>',
grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',star:'<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/>',
trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
folder:'<path d="M3 7V5a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/>',
"folder-plus":'<path d="M3 7V5h6l2 3h10v12H3ZM12 11v6m-3-3h6"/>',
"hard-drive":'<path d="m5 4-3 12v4h20v-4L19 4ZM2 16h20M6 19h.01M10 19h.01"/>',
settings:'<path d="m9 3-.7 2.3-2 .9L4 5.7 2 9l1.8 1.7v2.6L2 15l2 3.3 2.3-.5 2 .9L9 21h4l.7-2.3 2-.9 2.3.5 2-3.3-1.8-1.7v-2.6L20 9l-2-3.3-2.3.5-2-.9L13 3Z"/><circle cx="11" cy="12" r="3"/>',
search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
presentation:'<rect x="3" y="3" width="18" height="13" rx="1"/><path d="M12 16v5m-5 0 5-5 5 5M7 11V8m5 3V6m5 5V9"/>',
"file-text":'<path d="M14 2H5v20h14V7Zm0 0v5h5M8 11h8m-8 4h8m-8 4h5"/>',
file:'<path d="M14 2H5v20h14V7Zm0 0v5h5"/>',layers:'<path d="m12 3 10 5-10 5L2 8Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
shield:'<path d="m12 2 8 3v6c0 5-8 11-8 11S4 16 4 11V5Zm-4 9 3 3 5-6"/>',
x:'<path d="m6 6 12 12M6 18 18 6"/>',menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
edit:'<path d="m15 4 5 5M4 16 16 4a2 2 0 0 1 4 4L8 20l-5 1Z"/>',
restore:'<path d="M3 10a9 9 0 1 1 1 8M3 3v7h7M12 7v5l3 2"/>',
image:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 4 4 3-6 6 9"/>',
code:'<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18"/>',
bookmark:'<path d="M6 3h12v18l-6-4-6 4Z"/>',
mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
pin:'<path d="m16 3 5 5-3 1-3 3v4l-1 1-7-7 1-1h4l3-3 1-3ZM10 14l-6 6"/>',
"align-left":'<path d="M4 5h16M4 10h10M4 15h16M4 20h10"/>',
"align-center":'<path d="M4 5h16M7 10h10M4 15h16M7 20h10"/>',
"align-right":'<path d="M4 5h16M10 10h10M4 15h16M10 20h10"/>',
table:'<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
columns:'<rect x="3" y="4" width="5" height="16" rx="1.4"/><rect x="10" y="4" width="5" height="11" rx="1.4"/><rect x="17" y="4" width="4" height="14" rx="1.4"/>',
play:'<circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4Z"/>',logout:'<path d="M9 3H3v18h6m-1-9h13m-4-4 4 4-4 4"/>',
calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h1m6 0h1"/>',
checklist:'<path d="m3 6 2 2 3-4m3 2h10M3 13l2 2 3-4m3 2h10M3 20l2 2 3-4m3 2h10"/>',
'cloud-sun':'<path d="M6 16a5 5 0 0 1 8-4 4 4 0 1 1 3 7H6a2 2 0 0 1 0-4M12 2v2M4 5l2 2m14-2-2 2M12 6a4 4 0 0 1 4 4"/>',
sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
moon:'<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
cloud:'<path d="M6 18a4 4 0 1 1 1-7.9 5.5 5.5 0 0 1 10.6 1.2A3.4 3.4 0 1 1 18 18H6Z"/>',
rain:'<path d="M6 14a4 4 0 1 1 1-7.9 5.5 5.5 0 0 1 10.6 1.2A3.4 3.4 0 1 1 18 14H6Zm2 3-1 3m6-3-1 3m6-3-1 3"/>',
snow:'<path d="M6 13a4 4 0 1 1 1-7.9 5.5 5.5 0 0 1 10.6 1.2A3.4 3.4 0 1 1 18 13H6Zm6 3v6m-3-3h6m-5-2 4 4m0-4-4 4"/>',
fog:'<path d="M6 12a4 4 0 1 1 1-7.9 5.5 5.5 0 0 1 10.6 1.2A3.4 3.4 0 1 1 18 12H6Zm-2 4h16M7 20h10"/>',
storm:'<path d="M6 13a4 4 0 1 1 1-7.9 5.5 5.5 0 0 1 10.6 1.2A3.4 3.4 0 1 1 18 13h-2m-4 0-2 5h4l-2 4"/>',
locate:'<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
exercise:'<path d="M3 9v6m3-8v10m0-5h12m0-5v10m3-8v6"/>',
save:'<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12l4 4v12a2 2 0 0 1-2 2ZM7 3v6h10V3M7 21v-8h10v8"/>',
mountain:'<path d="m2 19 6-9 4 5 4-8 6 12H2Zm12-8 2 1 2-1"/><circle cx="7" cy="5" r="1.4"/>',
sidebar:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16M6 8h.01M6 12h.01"/>',
focus:'<path d="M9 3H6a3 3 0 0 0-3 3v3m12-6h3a3 3 0 0 1 3 3v3M3 15v3a3 3 0 0 0 3 3h3m12-6v3a3 3 0 0 1-3 3h-3"/><circle cx="12" cy="12" r="3"/>',
sliders:'<path d="M3 6h7m4 0h7M3 12h13m4 0h1M3 18h3m4 0h11"/><circle cx="12" cy="6" r="2"/><circle cx="18" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
flag:'<path d="M5 21V4m0 1c4-4 8 4 14 0v11c-6 4-10-4-14 0"/>',
pulse:'<path d="M2 12h5l3-6 4 12 3-6h5"/>',
return:'<path d="M20 5v7a3 3 0 0 1-3 3H5m5-5-5 5 5 5"/>',
down:'<path d="m6 9 6 6 6-6"/>',
book:'<path d="M12 20c-2-2-5-3-9-3V5c4 0 7 1 9 3 2-2 5-3 9-3v12c-4 0-7 1-9 3Zm0-12v12"/>',
square:'<rect x="3" y="3" width="18" height="18" rx="3"/>',
brush:'<path d="M3 4h15v6H3zM18 7h3v6h-10v3m-2 0h4v5H9z"/>',
eraser:'<path d="m4 14 9-10a2 2 0 0 1 3 0l4 4a2 2 0 0 1 0 3l-8 9H9l-5-5a1 1 0 0 1 0-1Zm4-4 8 8m-4 2h9"/>',
'ordered-list':'<path d="M10 6h11m-11 6h11m-11 6h11M4 3h1v5M3 8h4m-4 4a2 2 0 0 1 4 0c0 2-4 2-4 5h4"/>',
'check-square':'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m7.5 12 3 3 6-6"/>',
dot:'<circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/>',
left:'<path d="m15 5-7 7 7 7"/>',right:'<path d="m9 5 7 7-7 7"/>',check:'<path d="m4 12 5 5L20 6"/>',link:'<path d="M10 13a4 4 0 0 0 6 0l4-4a4 4 0 1 0-6-6l-2 2m2 6a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2"/>',
copy:'<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
maximize:'<path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>'
};
function icon(name){return '<svg viewBox="0 0 24 24" aria-hidden="true">'+(icons[name]||icons.file)+'</svg>';}
function hydrate(root=document){$$("[data-icon]",root).forEach(el=>{el.innerHTML=icon(el.dataset.icon);});}
function el(tag, cls, text){const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;}
function iconButton(name,label,handler,cls="icon-button"){const b=el("button",cls);b.type="button";b.innerHTML=icon(name);b.setAttribute("aria-label",label);b.title=label;b.addEventListener("click",handler);return b;}
const workspaceMotion = matchMedia("(prefers-reduced-motion: reduce)");
function revealWorkspaceContent(element,direction=0) {
  if (!element.getClientRects().length || !element.animate) return;
  const reduce = workspaceMotion.matches;
  const start = {opacity:reduce ? .9 : .57};
  if (!reduce && direction) start.transform = "translateX(" + 12*direction + "px)";
  for (const animation of element.getAnimations()) if (animation.id==="workspace-change") animation.cancel();
  const end = {opacity:1,...(start.transform ? {transform:"none"} : {})};
  const timing = getComputedStyle(element).getPropertyValue("--timing").trim() || "ease-out";
  element.animate([start,end],{duration:reduce ? 105 : 210,easing:reduce ? "ease-out" : timing}).id = "workspace-change";
}
let editorAiAvailable = false;
let csrf="", username="admin", files=[], folders=[], storage={}, scope="all", folderId="root", filter="all", viewMode="grid", busyUpload=false;
let toastTimer, previewTimer, refreshTimer, modalAction, mandatoryPassword=false, activePreview=null, stateRequest=null;
let lastStateSignature="", lastPulse=null, lastPulseDay="", lastPulseAt=0, pulseInFlight=null;
const labels={all:"全部文件",recent:"最近打开",starred:"星标文件",trash:"回收站",folder:"文件夹"};
const kindIcons={slides:"presentation",docs:"file-text",sheets:"table",pdf:"file",images:"image",text:"file-text",media:"play",other:"layers"};
try{viewMode=localStorage.getItem("workspace-view")==="list"?"list":"grid";}catch{}
hydrate();$(".lock-icon").innerHTML=icon("lock");$("#show-password").innerHTML=icon("eye");
function toast(text, undo) {
  clearTimeout(toastTimer);
  const notice = $("#toast");
  notice.replaceChildren(document.createTextNode(text));
  if (undo) {
    const button = el("button", "toast-undo", "撤销");
    button.type = "button";
    button.addEventListener("click", async () => {
      clearTimeout(toastTimer);
      button.disabled = true;
      try { await undo(); toast("已撤销"); }
      catch (error) { toast(error.message); }
    });
    notice.append(button);
  }
  notice.hidden = false;
  toastTimer = setTimeout(() => notice.hidden = true, undo ? 10000 : 3500);
}
async function api(path,options={}){
  const headers={"X-CSRF-Token":csrf,...options.headers};
  if(options.body && typeof options.body!=="string" && !(options.body instanceof FormData)){headers["Content-Type"]="application/json";options.body=JSON.stringify(options.body);}
  const response=await fetch("/api"+path,{...options,headers,credentials:"same-origin"});
  let data;try{data=await response.json();}catch{throw new Error("服务器响应异常，请稍后重试");}
  if(!response.ok){
    if(response.status===401&&path!=="/login"&&path!=="/session")showLogin();
    const failure=new Error(data.error||"操作未完成");
    failure.data=data;
    failure.status=response.status;
    throw failure;
  }
  return data;
}
function formatSize(size){if(size<1024)return size+" B";if(size<1024**2)return(size/1024).toFixed(1)+" KB";if(size<1024**3)return(size/1024**2).toFixed(1)+" MB";return(size/1024**3).toFixed(1)+" GB";}
function formatDate(value){const date=new Date(value*1000);return date.toLocaleDateString("zh-CN",{month:"2-digit",day:"2-digit"});}
function showLogin(){
  leaveFileSelection();
  clearInterval(refreshTimer);clearTimeout(previewTimer);csrf="";files=[];folders=[];editorAiAvailable=false;
  lastStateSignature="";lastPulse=null;lastPulseDay="";lastPulseAt=0;pulseInFlight=null;
  $("#password").value="";$("#file-list").replaceChildren();$("#folder-nav").replaceChildren();
  $$("dialog[open]").forEach(d=>d.close());$("#upload-tray").hidden=true;$("#login-error").textContent="";
  resetDesk();
  resetEntrySession();
}
async function enter(data){
  const account = data.username || username;
  if (workspacePreferences.switchAccount(account)) {
    location.reload();
    return;
  }
  csrf=data.csrf;username=account;editorAiAvailable=Boolean(data.editor_ai);
  $("#journal-ai").hidden=!editorAiAvailable;
  await acceptEntrySession(Boolean(data.must_change));
}
window.addEventListener("storage",event=>{
  if (event.key===lastWorkspaceAccount && csrf && workspacePreferences.get("username",username)!==username) showLogin();
});
async function checkPulse(force=false){
  const session=csrf;
  if(!session || pulseInFlight)return;
  if(!force && (document.hidden || $("#workspace").hidden || $("dialog[open]")))return;
  if(!force && Date.now()-lastPulseAt<5000)return;
  pulseInFlight=(async()=>{
    try{
      const next=await api("/pulse");
      if(csrf!==session)return;
      lastPulseAt=Date.now();
      const today=todayKey();
      if(!lastPulse){
        lastPulse={...next};lastPulseDay=today;return;
      }
      const prev=lastPulse;
      const dayChanged=lastPulseDay!==today;
      const tasks=[];
      const filesChanged=next.files!==prev.files;
      const entriesChanged=next.entries!==prev.entries;
      const bookmarksChanged=next.bookmarks!==prev.bookmarks;
      const plannerChanged=next.planner!==prev.planner || dayChanged;
      const journalChanged=next.journal!==prev.journal || dayChanged;
      if(filesChanged && !busyUpload && !$(".file-menu")){
        tasks.push(refresh(true).then(()=>{if(lastPulse)lastPulse.files=next.files;}));
      }
      if(entriesChanged && !document.activeElement?.closest(".work-library, #active-projects")){
        tasks.push(reloadWorkEntries(true).then(()=>{if(lastPulse)lastPulse.entries=next.entries;}));
      }
      if(bookmarksChanged && !document.activeElement?.closest("#bookmarks-view, #bookmark-quickbar")){
        tasks.push(reloadBookmarks(true).then(()=>{if(lastPulse)lastPulse.bookmarks=next.bookmarks;}));
      }
      if(plannerChanged && !draggedItem && !document.activeElement?.closest("#month-grid,#day-items,#today-tasks,#upcoming-items")){
        tasks.push(refreshPlanner(true,{includeJournal:journalChanged}).then(()=>{
          if(lastPulse){lastPulse.planner=next.planner;if(journalChanged)lastPulse.journal=next.journal;lastPulseDay=today;}
        }));
      }else if(!plannerChanged && journalChanged){
        tasks.push(refreshJournalDates(monthDays(monthStart)).then(()=>{
          if(lastPulse){lastPulse.journal=next.journal;lastPulseDay=today;}
        }));
      }else if(!plannerChanged && !journalChanged && dayChanged){
        lastPulseDay=today;
      }
      if(tasks.length)await Promise.all(tasks);
    }catch{
      // Quiet background pulse retries on the next interval.
    }finally{
      pulseInFlight=null;
    }
  })();
  return pulseInFlight;
}
document.addEventListener("visibilitychange",()=>{
  if(!document.hidden && csrf && !$("#workspace").hidden && Date.now()-lastPulseAt>20000){
    void checkPulse();
  }
});
async function startWorkspace(){
  restoreCloudView();
  if (!files.length) $("#file-list").replaceChildren(el("div","work-skeleton"));
  await Promise.all([refresh(), refreshPlanner(), reloadWorkEntries(), reloadBookmarks(true), checkPulse(true)]);
  restorePageScroll(activePage);
  clearInterval(refreshTimer);
  if(!csrf)return;
  refreshTimer=setInterval(()=>{
    if(document.hidden || $("#workspace").hidden || $("dialog[open]"))return;
    void checkPulse();
  },30000);
}
const rememberedOwner = workspacePreferences.get("username","admin");
$("#username").value = typeof rememberedOwner==="string" ? rememberedOwner.slice(0,64) : "admin";
$("#login-form").addEventListener("submit",async event=>{
  event.preventDefault();$("#login-submit").disabled=true;$("#login-error").textContent="";
  try{const data=await api("/login",{method:"POST",body:{username:$("#username").value.trim(),password:$("#password").value}});$("#password").value="";await enter(data);}
  catch(e){
    $("#login-error").textContent=e instanceof TypeError ? "无法连接登录服务，请检查网络后重试。" : e.message;
  }finally{$("#login-submit").disabled=false;}
});
$("#show-password").addEventListener("click",()=>{const input=$("#password");input.type=input.type==="password"?"text":"password";$("#show-password").setAttribute("aria-label",input.type==="password"?"显示密码":"隐藏密码");});
async function refresh(quiet=false){
  const session=csrf;
  if (!session) return;
  if (stateRequest) {
    if (quiet) return stateRequest;
    await stateRequest;
    if (csrf===session) return refresh();
    return;
  }
  stateRequest=(async()=>{
    try {
      const data=await api("/state");
      if (csrf!==session) return;
      const sig=JSON.stringify([data.files,data.folders,data.storage]);
      const changed=sig!==lastStateSignature;
      files=data.files;folders=data.folders;storage=data.storage;
      if(scope==="folder"&&!folders.some(folder=>folder.id===folderId)){scope="all";folderId="root";}
      $("#load-error").hidden=true;
      if(changed || !quiet){
        lastStateSignature=sig;
        render();renderWorkRecent();
        if (items.length) renderAgenda();
      }
    } catch(error) {
      if (quiet || csrf!==session) return;
      $("#load-error").hidden=false;$("#empty-state").hidden=true;$("#file-list .work-skeleton")?.remove();
      toast(error.message);
    }
  })().finally(()=>{stateRequest=null;});
  return stateRequest;
}
function currentFolder(){return scope==="folder"?folderId:"root";}
function navigate(next,id="root"){
  const changed = next!==scope || id!==folderId;
  if (changed) leaveFileSelection();
  scope=next;folderId=id;filter="all";$("#search").value="";rememberCloudView();render();
  if (changed) revealWorkspaceContent($(".files-body"));
}
function rememberCloudView() {
  workspacePreferences.set("cloud", {scope,folderId,filter,sort:$("#sort").value,query:$("#search").value});
}
function restoreCloudView() {
  const saved = workspacePreferences.get("cloud", {});
  if (["all","recent","starred","trash","folder"].includes(saved.scope)) scope=saved.scope;
  if (typeof saved.folderId==="string") folderId=saved.folderId;
  if ($$("[data-filter]").some(button=>button.dataset.filter===saved.filter)) filter=saved.filter;
  if (["modified","name","size"].includes(saved.sort)) $("#sort").value=saved.sort;
  if (typeof saved.query==="string") $("#search").value=saved.query.slice(0,200);
}
$$("[data-scope]").forEach(button=>button.addEventListener("click",()=>navigate(button.dataset.scope)));
$("#cloud-category").addEventListener("change",event=>navigate(event.target.value));
$$("[data-filter]").forEach(button=>button.addEventListener("click",()=>{filter=button.dataset.filter;rememberCloudView();render();}));
$("#search").addEventListener("input",()=>{rememberCloudView();render();});
$("#sort").addEventListener("change",()=>{rememberCloudView();render();});
$("#reload").addEventListener("click",()=>refresh());
function setView(next){
  if (next===viewMode) return;
  viewMode=next;
  try{localStorage.setItem("workspace-view",next);}catch{}
  renderFiles();
  revealWorkspaceContent($("#file-list"));
}
$("#grid-view").addEventListener("click",()=>setView("grid"));$("#list-view").addEventListener("click",()=>setView("list"));
document.addEventListener("click",event=>{
  if(!event.target.closest(".file-menu")&&!event.target.closest(".file-menu-button"))$$(".file-menu").forEach(m=>m.remove());
});
document.addEventListener("keydown",event=>{
  if(event.defaultPrevented || event.key!=="/" || event.ctrlKey || event.metaKey || event.altKey)return;
  const target=event.target;
  if(target.isContentEditable || target.closest("input, textarea, select") || $("dialog[open]") || $("#workspace").hidden)return;
  event.preventDefault();
  openWorkSearch();
});
function render(){
  $("#total-count").textContent=files.filter(f=>!f.trashed).length;
  $("#trash-count").textContent=files.filter(f=>f.trashed).length||"";
  const percent=Math.round((storage.used||0)/(storage.quota||1)*100);$("#storage-percent").textContent=percent+"%";$("#storage-meter").value=percent;$("#storage-label").textContent=formatSize(storage.used||0)+" / "+formatSize(storage.quota||0)+" · 含版本、回收站";
  $$("[data-scope]").forEach(b=>{b.classList.toggle("active",b.dataset.scope===scope);b.setAttribute('aria-pressed',String(b.dataset.scope===scope));});
  $("#cloud-category").value=scope;
  const nav=$("#folder-nav");nav.replaceChildren();
  const rootFolders=folders.filter(f=>f.id!=="root");
  if(!rootFolders.length)nav.append(el("p","folder-placeholder","还没有文件夹，点 + 新建"));
  rootFolders.forEach(folder=>{
    const b=el("button","nav-item"+(scope==="folder"&&folderId===folder.id?" active":""));
    b.innerHTML=icon("folder");b.append(el("span","folder-name",folder.name));b.title=folderPath(folder.id);b.addEventListener("click",()=>navigate("folder",folder.id));nav.append(b);
  });
  const folder=folders.find(f=>f.id===folderId);
  const title=scope==="folder"?(folder?.name||"文件夹"):labels[scope];
  $("#section-title").textContent=title;
  $$("[data-filter]").forEach(b=>{b.classList.toggle("selected",filter===b.dataset.filter);b.setAttribute('aria-pressed',String(filter===b.dataset.filter));});
  const crumbs=$("#breadcrumbs");crumbs.replaceChildren();crumbs.hidden=scope!=="folder";
  if(scope==="folder"){
    const chain=[];let node=folder;let depth=0;
    while(node&&depth++<100){chain.unshift(node);node=folders.find(f=>f.id===node.parent);}
    chain.forEach((f,i)=>{if(i)crumbs.append(el("span",null,"/"));const b=el("button",null,f.name);b.addEventListener("click",()=>navigate(f.id==="root"?"all":"folder",f.id));crumbs.append(b);});
  }
  if (scope==="folder" && folder && folder.id!=="root") {
    crumbs.append(iconButton("edit","重命名文件夹",()=>manageCloudFolder(folder,false)),
      iconButton("trash","删除文件夹",()=>manageCloudFolder(folder,true)));
  }
  const sub=$("#subfolders");sub.replaceChildren();
  if((scope==="all"||scope==="folder")&&filter==="all"&&!$("#search").value){
    folders.filter(f=>f.parent===currentFolder()).forEach(folder=>{
      const b=el("button","subfolder");b.innerHTML=icon("folder");b.append(el("span",null,folder.name));b.addEventListener("click",()=>navigate("folder",folder.id));sub.append(b);
    });
  }
  $$("[data-action='upload']").forEach(b=>b.hidden=scope==="trash");
  renderFiles();
}
function folderPath(id){
  const chain=[];let f=folders.find(x=>x.id===id),depth=0;
  while(f&&depth++<100){chain.unshift(f.name);f=folders.find(x=>x.id===f.parent);}
  return chain.join(" / ");
}
function filteredFiles(){
  const q=$("#search").value.trim().toLocaleLowerCase();
  let result=files.filter(f=>{
    if(scope==="trash"?!f.trashed:!!f.trashed)return false;
    if(scope==="starred"&&!f.starred)return false;
    if(scope==="recent"&&!f.opened)return false;
    if(scope==="folder"&&f.folder!==folderId)return false;
    if(q&&!f.name.toLocaleLowerCase().includes(q))return false;
    if(filter==="docs"&&!["docs","text"].includes(f.kind))return false;
    if(filter==="other"&&["slides","docs","text","pdf"].includes(f.kind))return false;
    if(!["all","docs","other"].includes(filter)&&f.kind!==filter)return false;
    return true;
  });
  const sort=$("#sort").value;
  result.sort((a,b)=>sort==="name"?a.name.localeCompare(b.name,"zh-CN",{numeric:true}):sort==="size"?b.size-a.size:scope==="recent"?(b.opened||0)-(a.opened||0):b.modified-a.modified);
  return result;
}
function renderFiles(){
  const list=$("#file-list"),items=filteredFiles();list.replaceChildren();list.className="file-grid"+(viewMode==="list"?" list-mode":"");
  $("#grid-view").classList.toggle("selected",viewMode==="grid");$("#list-view").classList.toggle("selected",viewMode==="list");
  syncFileSelection(items);
  $("#result-count").textContent=items.length+" 个文件";
  items.forEach(file=>{
    const card=el("article","file-card"),cover=el("button","file-cover "+file.kind);cover.type="button";cover.setAttribute("aria-label","预览 "+file.name);
    cover.setAttribute("aria-keyshortcuts","Space");
    card.dataset.file=file.id;
    if (choosingFiles) installFileSelector(card,file);
    if(file.thumbnail&&!file.trashed){const img=el("img");img.src=file.thumbnail;img.alt="";img.loading="lazy";img.decoding="async";cover.append(img);}
    else{const symbol=el("div","file-symbol");symbol.innerHTML=icon(kindIcons[file.kind]);symbol.append(el("span",null,file.ext.slice(1).toUpperCase()||"FILE"));cover.append(symbol);}
    cover.addEventListener("click",()=>file.trashed?toast("请先恢复文件，再打开预览"):openPreview(file));
    if(["pending","processing"].includes(file.preview)&&!file.trashed)cover.append(el("span","preview-tag","预览生成中"));
    card.append(cover);
    if(!file.trashed)card.append(iconButton("star",file.starred?"取消星标":"添加星标",()=>update(file.id,{starred:!file.starred}),"star-button"+(file.starred?" is-starred":"")));
    const info=el("div","file-info"),name=el("button","file-name",file.name);name.title=file.name;name.addEventListener("click",()=>file.trashed?toast("请先恢复文件"):openPreview(file));info.append(name);
    const meta=el("div","file-meta");meta.append(el("span",null,formatSize(file.size)),el("span",null,"·"),el("span",null,formatDate(file.trashed||file.modified)));
    info.append(meta,iconButton("more","文件操作",event=>{event.stopPropagation();openMenu(card,file);},"icon-button file-menu-button"));
    card.addEventListener("contextmenu",event=>{event.preventDefault();event.stopPropagation();openMenu(card,file,event);});
    card.append(info);list.append(card);
  });
  const empty=$("#empty-state");empty.hidden=items.length>0||!$("#load-error").hidden;
  if(!items.length){
    const searching=!!$("#search").value||filter!=="all";
    $("#empty-title").textContent=searching?"这里没有匹配的文件":scope==="trash"?"回收站是空的":scope==="starred"?"把常用文件，留在手边":scope==="recent"?"从一份文件开始":"给重要文件，一个固定的位置";
    $("#empty-description").textContent=searching?"试试其他关键词，或切换文件类型。":scope==="trash"?"移入回收站的文件会出现在这里，可随时恢复。":scope==="starred"?"点击文件右上角的星标，就能在这里快速找到。":scope==="recent"?"打开或下载文件后，会在这里留下记录。":"上传 PPT、Word 或 PDF。下次登录，文件依然在这里等你。";
    $("#empty-upload").hidden=searching||!["all","folder"].includes(scope);
  }
}
async function update(id,data){try{await api("/files/"+id,{method:"PATCH",body:data});await refresh();}catch(e){toast(e.message);}}
function openMenu(card,file,contextEvent=null){
  const existing=$(".file-menu",card);$$(".file-menu").forEach(m=>m.remove());if(existing&&!contextEvent)return;
  const menu=el("div","file-menu"+(contextEvent?" context-menu":""));
  const trigger = $(".file-menu-button",card);
  function action(text,name,fn,red=false){const b=el("button",red?"red":"");b.innerHTML=icon(name);b.append(document.createTextNode(text));b.addEventListener("click",()=>{menu.remove();trigger.focus({preventScroll:true});fn();});menu.append(b);}
  if(file.trashed){
    action("恢复文件","restore",async()=>{await update(file.id,{trashed:false});toast("文件已恢复");});
    action("彻底删除","trash",()=>openForm("彻底删除文件","“"+file.name+"”将永久删除，无法恢复。",[],async()=>{await api("/files/"+file.id,{method:"DELETE"});await refresh();toast("文件已彻底删除");},"确认删除",true),true);
  }else{
    action("打开预览","eye",()=>openPreview(file));
    action("版本历史","clock",()=>openVersions(file));
    const link=el("a");link.href="/api/files/"+file.id+"/download";link.innerHTML=icon("download");link.append(document.createTextNode("下载原文件"));link.addEventListener("click",()=>menu.remove());menu.append(link);
    action("重命名","edit",()=>openForm("重命名文件","保留扩展名，确保文件能正常打开。",[{name:"name",label:"文件名称",value:file.name}],async value=>{await api("/files/"+file.id,{method:"PATCH",body:{name:value.name}});await refresh();toast("文件已重命名");}));
    action("移动到文件夹","folder",()=>openForm("移动文件","选择这个文件的新位置。",[{name:"folder",label:"目标文件夹",options:folders.map(f=>({value:f.id,label:folderPath(f.id)})),value:file.folder}],async value=>{await api("/files/"+file.id,{method:"PATCH",body:{folder:value.folder}});await refresh();toast("文件已移动");}));
    action("移入回收站","trash",async()=>{
      try {
        await api("/files/"+file.id,{method:"PATCH",body:{trashed:true}});
        await refresh();void refreshPlanner(true);
        toast("已移入回收站",async()=>{await api("/files/"+file.id,{method:"PATCH",body:{trashed:false}});await refresh();void refreshPlanner(true);});
      } catch(error) { toast(error.message); }
    },true);
  }
  if (contextEvent) {
    document.body.append(menu);
    const rect = menu.getBoundingClientRect();
    const x = Math.max(8, Math.min(contextEvent.clientX, window.innerWidth - rect.width - 10));
    const y = Math.max(8, Math.min(contextEvent.clientY, window.innerHeight - rect.height - 10));
    menu.style.left = x + "px";
    menu.style.top = y + "px";
  } else {
    card.append(menu);
    if (menu.getBoundingClientRect().bottom>window.innerHeight-10 && card.getBoundingClientRect().top>menu.offsetHeight+10) {
      menu.dataset.side="above";
    }
  }
  menu.addEventListener("keydown",event=>{
    if (event.key==="Escape") { event.preventDefault(); menu.remove(); trigger.focus(); }
    const options=$$("button",menu);
    if (options.length && ["ArrowDown","ArrowUp"].includes(event.key)) {
      event.preventDefault();const index=options.indexOf(document.activeElement);
      options[(index+(event.key==="ArrowDown" ? 1 : -1)+options.length)%options.length].focus();
    }
  });
  $("button",menu)?.focus();
}
function openForm(title,description,fields,action,submit="确定",danger=false){
  mandatoryPassword=false;modalAction=action;$("#dialog-title").textContent=title;$("#dialog-description").textContent=description;$("#dialog-error").textContent="";$("#dialog-submit").textContent=submit;$("#dialog-submit").classList.toggle("danger",danger);$("#dialog-submit").disabled=false;
  $("#cancel-form").hidden=false;$("#close-form").hidden=false;const container=$("#dialog-fields");container.replaceChildren();
  $("#dialog-tools").replaceChildren();
  $("#form-dialog").classList.remove("agenda-form","project-form");
  $(".dialog-body",$("#form-dialog")).scrollTop=0;
  fields.forEach(field=>{
    const id="dialog-field-"+field.name,label=el("label",null,field.label);label.htmlFor=id;let input;
    if(field.options){input=el("select");field.options.forEach(option=>{const o=el("option",null,option.label);o.value=option.value;input.append(o);});}
    else if(field.type==="textarea"){input=el("textarea");input.rows=3;input.maxLength=field.maxLength||2000;}
    else{input=el("input");input.type=field.type||"text";input.required=field.required!==false;input.maxLength=field.maxLength||(field.type==="password"?128:200);if(field.type==="password")input.autocomplete=field.name==="current"?"current-password":"new-password";}
    input.id=id;input.name=field.name;input.value=field.value||"";container.append(label,input);
    if (input.type==="text" && input.required) {
      input.addEventListener("input",()=>input.setCustomValidity(input.value && !input.value.trim() ? "请输入有效的"+field.label : ""));
    }
  });
  if(!$("#form-dialog").open)$("#form-dialog").showModal();
  $("input:not([type=hidden]),textarea,select",container)?.focus({preventScroll:true});
}
function closeForm(){if(!mandatoryPassword)$("#form-dialog").close();}
$("#cancel-form").addEventListener("click",closeForm);$("#close-form").addEventListener("click",closeForm);
$("#form-dialog").addEventListener("cancel",event=>{if(mandatoryPassword)event.preventDefault();});
$("#dialog-form").addEventListener("submit",async event=>{
  event.preventDefault();$("#dialog-submit").disabled=true;$("#dialog-error").textContent="";
  try{const data=Object.fromEntries(new FormData(event.target));await modalAction(data);$("#form-dialog").close();mandatoryPassword=false;}
  catch(e){$("#dialog-error").textContent=e.message;}finally{$("#dialog-submit").disabled=false;}
});
function changePassword(required=false){
  openForm(required?"先设置你的私人密码":"更改密码",required?"首次登录，请把临时密码换成自己的密码。设置后，才能访问文件。":"修改后，其他电脑上的登录会退出。新密码至少 12 个字符。",
    [{name:"current",label:required?"临时密码":"当前密码",type:"password"},{name:"password",label:"新密码（至少 12 个字符）",type:"password"},{name:"confirm",label:"再次输入新密码",type:"password"}],async data=>{
      if(data.password!==data.confirm)throw new Error("两次输入的新密码不一致");
      if(data.password.length<12)throw new Error("新密码至少需要 12 个字符");
      const result=await api("/password",{method:"POST",body:{current:data.current,password:data.password}});csrf=result.csrf;mandatoryPassword=false;
      $("#dialog-fields").replaceChildren();await acceptEntrySession(false);toast("密码已更新");
    },"设置密码");
  mandatoryPassword=required;$("#cancel-form").hidden=required;$("#close-form").hidden=required;
}
$$("[data-action='new-folder']").forEach(b=>b.addEventListener("click",()=>{
  openForm("新建文件夹","用文件夹整理你的项目、讲稿和资料。",[{name:"name",label:"文件夹名称"}],async data=>{
    await api("/folders",{method:"POST",body:{name:data.name,parent:currentFolder()}});await refresh();toast("文件夹已创建");
  },"创建文件夹");
}));
$$("[data-action='account']").forEach(b=>b.addEventListener("click",()=>{
  const draftWarning=journalHasDraft()?"\n还有未保存的每日记录，退出后草稿会丢失。":"";
  openForm("账号与安全","当前账号："+username+"\n登录有效期为 7 天。公共电脑使用后，请退出登录。"+draftWarning,[],async()=>{await api("/logout",{method:"POST"});showLogin();toast("已退出登录");},"退出登录");
  const change=el("button","button secondary full","更改登录密码");change.type="button";change.addEventListener("click",()=>changePassword(false));$("#dialog-fields").append(change);
  const backup=el("a","button secondary full","下载工作站备份");backup.href="/api/backup";backup.download="";
  const backupNote=el("p","backup-note","包含原文件、历史版本、待办、日程、每日记录和速记。请保存到这台服务器以外的位置。");
  $("#dialog-fields").append(backup,backupNote);
}));
function previewMessage(title,message,retry){
  const wrap=el("div","preview-message");wrap.innerHTML=icon("file");wrap.append(el("h3",null,title),el("p",null,message));
  if(retry){const b=el("button","button secondary","重新生成预览");b.addEventListener("click",retry);wrap.append(b);}
  const link=el("a","button primary","下载原文件");link.href=$("#preview-download").href;wrap.append(link);$("#preview-content").replaceChildren(wrap);
}
async function openPreview(file){
  if (file.id!==activePreview || !$("#preview-dialog").open) rememberWorkVisit("file", file.id);
  clearTimeout(previewTimer);activePreview=file.id;$("#preview-name").textContent=file.name;$("#preview-meta").textContent=formatSize(file.size)+" · "+folderPath(file.folder);
  $("#preview-meta").append(projectBadges("file",file.id));
  $("#edit-txt")?.remove();
  $("#preview-icon").innerHTML=icon(kindIcons[file.kind]);$("#preview-download").href="/api/files/"+file.id+"/download";$("#preview-content").replaceChildren();
  $("#preview-versions").onclick=()=>openVersions(file,true);
  if(!$("#preview-dialog").open)$("#preview-dialog").showModal();
  const url="/api/files/"+file.id+"/view";
  if(file.kind==="pdf"||(["slides","docs","sheets"].includes(file.kind)&&file.preview==="ready")){
    const frame=el("iframe");frame.title=file.name+"预览";
    const pending=el("p","preview-loading","正在加载预览…");
    frame.addEventListener("load",()=>pending.remove(),{once:true});
    frame.src=url+"#view=FitH";$("#preview-content").append(frame,pending);
  }else if(["pending","processing"].includes(file.preview)){
    previewMessage("正在准备文档预览","首次打开需要一点时间，完成后会自动显示。你也可以先下载原文件。");
    previewTimer=setTimeout(async()=>{await refresh(true);const current=files.find(f=>f.id===file.id);if(current&&activePreview===file.id&&$("#preview-dialog").open)openPreview(current);},2500);
  }else if(file.kind==="images"){
    const image=el("img");image.src=url;image.alt=file.name;$("#preview-content").append(image);
  }else if(file.kind==="text"){
    if(file.size>2*1024**2){previewMessage("文本文件较大","超过 2 MB 的文本请下载后查看。");return;}
    const pre=el("pre",null,"正在读取…");$("#preview-content").append(pre);
    try{const response=await fetch(url,{headers:{"X-CSRF-Token":csrf}});if(!response.ok)throw new Error();const text=await response.text();if(activePreview===file.id){
      pre.textContent=text;
      if(file.ext===".txt" && !text.includes("\uFFFD"))enableTextEdit(file,text);
    }}
    catch{if(activePreview===file.id)previewMessage("暂时无法预览","请下载原文件查看。");}
  }else if(file.kind==="media"){
    const media=el([".mp4",".webm"].includes(file.ext)?"video":"audio");media.src=url;media.controls=true;media.preload="metadata";$("#preview-content").append(media);
  }else if(file.preview==="failed"){
    previewMessage("这份文件暂时无法预览",file.error||"文件可能已加密或格式不兼容，仍可下载原文件。",async()=>{
      try{await api("/files/"+file.id+"/retry",{method:"POST"});await refresh();const current=files.find(f=>f.id===file.id);if(current)openPreview(current);}catch(e){toast(e.message);}
    });
  }else previewMessage(file.preview==="too_large"?"文件较大，请下载打开":"下载后继续工作",file.preview==="too_large"?"超过 100 MB 的 Office 文档请下载后用本机 Office 打开。":"这个格式暂不支持网页预览，原文件可以正常下载。");
}
$("#close-preview").addEventListener("click",()=>$("#preview-dialog").close());
$("#file-list").addEventListener("keydown",event=>{
  if (choosingFiles || event.code!=="Space" || event.repeat || !event.target.matches(".file-cover,.file-name")) return;
  const file = files.find(item=>item.id===event.target.closest("[data-file]")?.dataset.file && !item.trashed);
  if (file) {
    event.preventDefault();
    openPreview(file);
    $("#preview-dialog").focus();
  }
});
$("#preview-dialog").addEventListener("keydown",event=>{
  if (event.code==="Space" && event.target===event.currentTarget && !event.repeat) {
    event.preventDefault();
    event.currentTarget.close();
  }
});
$("#preview-dialog").addEventListener("close",async()=>{
  const id=activePreview;
  const focus = document.activeElement;
  clearTimeout(previewTimer);activePreview=null;$("#preview-content").replaceChildren();
  await refresh(true);
  if (id && activePage==="cloud" && !$("#preview-dialog").open &&
      (document.activeElement===focus || document.activeElement===document.body)) {
    const card = $('[data-file="'+CSS.escape(id)+'"]');
    const element = card && $(".file-name",card);
    element?.focus({preventScroll:true});
  }
});
$$("[data-action='upload']").forEach(b=>b.addEventListener("click",()=>$("#file-input").click()));
$("#file-input").addEventListener("change",event=>{uploadFiles([...event.target.files]);event.target.value="";});
let dragDepth=0;
function resetFileDrop() {
  dragDepth = 0;
  $("#drop-overlay").hidden = true;
}
document.addEventListener("dragenter",event=>{
  if(!event.dataTransfer?.types.includes("Files")||$("#workspace").hidden||$("dialog[open]"))return;
  event.preventDefault();
  if(event.target.closest?.(".note-library-editor .ql-editor")) { resetFileDrop(); return; }
  dragDepth++;
  $("#drop-overlay").hidden=false;
});
document.addEventListener("dragover",event=>{if(event.dataTransfer?.types.includes("Files")&&!$("#workspace").hidden){event.preventDefault();event.dataTransfer.dropEffect="copy";}});
document.addEventListener("dragleave",event=>{event.preventDefault();dragDepth=Math.max(0,dragDepth-1);if(!dragDepth)$("#drop-overlay").hidden=true;});
document.addEventListener("drop",event=>{resetFileDrop();if($("#workspace").hidden||!event.dataTransfer?.files.length)return;event.preventDefault();if(!$("dialog[open]")){if(pageFromHash()!=="cloud"){showPage("cloud");navigate("all");}uploadFiles([...event.dataTransfer.files]);}});
$("#close-upload").addEventListener("click",()=>{$("#upload-tray").hidden=true;});
async function uploadFiles(selected, versionOf=null){
  if(!selected.length)return;
  if(busyUpload){toast("已有文件正在上传，请稍候再添加");return;}
  if(!versionOf&&scope==="trash"){toast("请先切换到文件夹，再上传文件");return;}
  busyUpload=true;const target=currentFolder();$("#upload-items").replaceChildren();$("#upload-tray").hidden=false;
  let success=0;
  for(let i=0;i<selected.length;i++){
    const file=selected[i],row=el("div","upload-item"),top=el("div"),name=el("strong",null,file.name),status=el("small",null,"等待上传"),progress=el("progress");progress.max=100;progress.value=0;top.append(name,status);row.append(top,progress);$("#upload-items").append(row);
    $("#upload-title").textContent="正在上传 "+(i+1)+" / "+selected.length;
    try{
      if(file.size>500*1024**2)throw new Error("单个文件不能超过 500 MB");
      const body=new FormData();body.append("file",file);body.append("folder",target);
      if(versionOf)body.append("version_of",versionOf.id);
      await new Promise((resolve,reject)=>{
        const xhr=new XMLHttpRequest();xhr.open("POST","/api/upload");xhr.setRequestHeader("X-CSRF-Token",csrf);xhr.timeout=30*60*1000;
        xhr.upload.onprogress=event=>{if(event.lengthComputable){progress.value=Math.round(event.loaded/event.total*100);status.textContent=progress.value===100?"正在保存…":progress.value+"%";}};
        xhr.onload=()=>{let result={};try{result=JSON.parse(xhr.responseText);}catch{}if(xhr.status>=200&&xhr.status<300)resolve(result);else{if(xhr.status===401)showLogin();reject(new Error(result.error||"上传失败，请重试"));}};
        xhr.onerror=()=>reject(new Error("网络连接中断，请重新上传"));xhr.ontimeout=()=>reject(new Error("上传超时，请检查网络后重试"));xhr.send(body);
      });
      success++;progress.value=100;status.textContent="已上传";
    }catch(e){status.textContent="未上传";row.append(el("p",null,e.message));}
  }
  busyUpload=false;$("#upload-title").textContent="上传完成 · "+success+" / "+selected.length+" 个成功";await refresh();
  if(versionOf&&success)openVersions(versionOf);
}
window.addEventListener("beforeunload",event=>{if(busyUpload){event.preventDefault();event.returnValue="";}});

function manageCloudFolder(folder,remove) {
  const url="/folders/"+folder.id;
  if (remove) {
    openForm("删除文件夹","“"+folder.name+"”内的文件和子文件夹将移到上一级，文件内容会保留。",[],async()=>{
      const {parent}=await api(url,{method:"DELETE"});
      await refresh();
      navigate(parent==="root"?"all":"folder",parent);
    },"删除文件夹",true);
  } else openForm("重命名文件夹","",[{name:"name",label:"名称",value:folder.name}],async body=>{
    await api(url,{method:"PATCH",body}); await refresh();
  });
}

const chosenFiles=new Set();
let choosingFiles=false;
function leaveFileSelection() {
  choosingFiles=false;
  chosenFiles.clear();
}
function syncFileSelection(visible=filteredFiles()) {
  const ids=new Set(visible.map(file=>file.id));
  for (const id of chosenFiles) if (!ids.has(id)) chosenFiles.delete(id);
  $("#cloud-choose").hidden=scope==="trash";
  $("#cloud-choose").textContent=choosingFiles?"完成选择":"多选";
  $("#cloud-choose").setAttribute("aria-pressed",String(choosingFiles));
  $("#cloud-batch").hidden=!choosingFiles;
  $("#cloud-picked").textContent="已选 "+chosenFiles.size+" 项";
  $("#cloud-select-all").textContent=chosenFiles.size && chosenFiles.size===visible.length?"取消全选":"全选当前";
  $("#cloud-move").disabled=$("#cloud-trash").disabled=!chosenFiles.size;
}
function installFileSelector(card,file) {
  const check=el("input","file-choice");
  check.type="checkbox"; check.checked=chosenFiles.has(file.id);
  check.setAttribute("aria-label","选择 "+file.name);
  card.append(check);
  card.addEventListener("click",event=>{
    if(event.target===check)return;
    event.stopPropagation();
    check.click();
  },true);
  check.onchange=()=>{
    if(check.checked) chosenFiles.add(file.id); else chosenFiles.delete(file.id);
    syncFileSelection();
  };
}
$("#cloud-choose").onclick=()=>{
  if(choosingFiles)leaveFileSelection();else choosingFiles=true;
  renderFiles();
};
$("#cloud-select-all").onclick=()=>{
  const visible=filteredFiles();
  if(chosenFiles.size===visible.length)chosenFiles.clear();
  else visible.forEach(file=>chosenFiles.add(file.id));
  renderFiles();
};
function batchCloud(action) {
  const ids=[...chosenFiles], move=action==="move";
  const fields=move?[{name:"folder",label:"目标文件夹",options:folders.map(f=>({value:f.id,label:folderPath(f.id)}))}]:[];
  openForm(move?"批量移动":"移入回收站","已选 "+ids.length+" 个文件"+(move?"":"，可以从回收站恢复。"),fields,async value=>{
    await api("/files/batch",{method:"POST",body:{action,ids,...value}});
    leaveFileSelection();await refresh();toast("已处理 "+ids.length+" 个文件");
  },move?"移动":"移入回收站",!move);
}
$("#cloud-move").onclick=()=>batchCloud("move");
$("#cloud-trash").onclick=()=>batchCloud("trash");

function enableTextEdit(file,text) {
  const button=el("button","button secondary","编辑");
  button.id="edit-txt";
  $("#preview-versions").before(button);
  button.onclick=()=>openForm("编辑文本","保存为新版本，可在版本历史中恢复。",
    [{name:"text",type:"textarea",label:file.name,value:text,maxLength:2097152}],async({text:value})=>{
      if(value===text.replace(/\r\n?/g,"\n"))return;
      const body=new FormData();
      body.append("file",new File([text.includes("\r\n")?value.replace(/\n/g,"\r\n"):value],file.name));
      body.append("version_of",file.id);
      body.append("expected",file.modified);
      const result=await api("/upload",{method:"POST",body});
      await refresh();await openPreview(result.file);
    },"保存新版本");
}
