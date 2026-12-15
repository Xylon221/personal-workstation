"use strict";
const projectHub = $("#project-hub");
let projectRefs = [], hubProject = null, hubTasks = [], hubKind = null;
const resourceNames = {task:"待办",note:"笔记",file:"云文件"};

function projectBadges(kind,id) {
  const badge=el("span","project-badges");
  badge.dataset.resource=kind;
  badge.dataset.id=id;
  updateProjectBadges(badge);
  return badge;
}
function updateProjectBadges(badge) {
  const ids=projectRefs.filter(r=>r.kind===badge.dataset.resource && r.target===badge.dataset.id).map(r=>r.project);
  const titles=workEntries.filter(e=>ids.includes(e.id)).map(e=>e.title);
  badge.hidden=!titles.length;
  badge.title=badge.textContent=titles.length?"项目 · "+titles.join("、"):"";
}
function hubCandidates(kind) {
  if (kind==="task")return hubTasks;
  if (kind==="note")return workEntries.filter(e=>e.kind==="note" && !e.removed);
  return files.filter(f=>!f.trashed).map(f=>({...f,title:f.name,updated:f.modified}));
}
function hubLinked(kind) {
  return new Set(projectRefs.filter(r=>r.project===hubProject.id && r.kind===kind).map(r=>r.target));
}
function hubHint(kind,item) {
  if (kind==="task")return (item.completed?"已完成":"待办")+" · "+item.day;
  if (kind==="file")return folderPath(item.folder)+" · "+formatSize(item.size);
  return noteCategories[item.category] || "笔记";
}
async function openProjectHub(entry) {
  rememberWorkVisit("project",entry.id);
  if (previewDialog.open) previewDialog.close();
  hubProject=entry;
  hubKind=null;
  $("#hub-picker").hidden=true;
  $("#hub-resources").hidden=false;
  $("#hub-title").textContent=entry.title;
  $("#hub-resources").replaceChildren(emptyLine("正在读取…"));
  $("#hub-description").textContent=$("#hub-meta").textContent="";
  $(".hub-progress").hidden=true;
  if(!projectHub.open)projectHub.showModal();
  $(".dialog-body",projectHub).scrollTop=0;
  await refreshHub();
}
async function refreshHub(){
  const current=hubProject;
  if(!current || !projectHub.open)return;
  try {
    const [data]=await Promise.all([api("/workspace/project-tasks"),reloadWorkEntries(),reloadBookmarks(true)]);
    if(current!==hubProject || !projectHub.open)return;
    hubTasks=data.tasks;
    hubProject=workEntries.find(e=>e.id===current.id);
    if(!hubProject)return projectHub.close();
    drawHub();
  } catch(error) { $("#hub-resources").replaceChildren(emptyLine(error.message)); }
}
function drawHub() {
  const project=hubProject;
  $("#hub-title").textContent=project.title;
  $("#hub-meta").textContent=projectStates[project.status]+" · 更新于 "+versionDate.format(new Date(project.updated*1000));
  $("#hub-description").textContent=project.content;
  const sections=[], activity=[];
  for (const [kind,label] of Object.entries(resourceNames)) {
    const linked=hubLinked(kind);
    const entries=hubCandidates(kind).filter(e=>linked.has(e.id));
    if(kind==="task"){
      const n=entries.filter(e=>e.completed).length;
      $(".hub-progress").hidden=false;
      $("#hub-percent").textContent=entries.length?"已完成 "+n+" / "+entries.length+" 项 · "+Math.round(100*n/entries.length)+"%":"暂无关联待办";
      $("#hub-meter").value=n/(entries.length||1);
    }
    const group=el("section","hub-group"), head=el("div","dialog-heading");
    const manage=el("button","text-button","管理关联");
    manage.onclick=()=>showHubPicker(kind);
    head.append(el("h3",null,label+" · "+entries.length),manage);
    group.append(head);
    for(const entry of entries){
      activity.push({label,title:entry.title,updated:entry.updated});
      const row=workspaceRow(kind==="task" && entry.completed?"check":workIcons[kind],entry.title,hubHint(kind,entry),()=>{
        if(kind==="note")projectHub.close();
        openWorkTarget({kind,id:entry.id});
      });
      group.append(row);
    }
    sections.push(group);
  }
  sections.push(projectBookmarkSummary(project));
  const recent=el("section","hub-group");
  recent.append(el("h3",null,"最近更新"));
  for(const item of activity.sort((a,b)=>b.updated-a.updated).slice(0,3)){
    recent.append(el("p","empty-line",versionDate.format(new Date(item.updated*1000))+" · "+item.label+" · "+item.title));
  }
  if(activity.length)sections.push(recent);
  $("#hub-resources").replaceChildren(...sections);
  if(hubKind)renderHubOptions();
}
function showHubPicker(kind){
  hubKind=kind;
  $("#hub-resources").hidden=true;
  $("#hub-picker").hidden=false;
  $("#picker-title").textContent="关联"+resourceNames[kind];
  $("#hub-query").value="";
  renderHubOptions();
  $("#hub-query").focus();
}
function renderHubOptions(){
  const kind=hubKind,project=hubProject.id,linked=hubLinked(kind);
  const query=$("#hub-query").value.trim().toLowerCase();
  const rows=hubCandidates(kind).filter(e=>e.title.toLowerCase().includes(query)).map(entry=>{
    const selected=linked.has(entry.id);
    const row=workspaceRow(selected?"check-square":"square",entry.title,hubHint(kind,entry),async()=>{
      row.disabled=true;
      try{
        await api("/workspace/projects/"+project+"/"+kind+"/"+entry.id,{method:selected?"DELETE":"PUT"});
        await reloadWorkEntries();
        if(hubProject?.id===project && projectHub.open)drawHub();
      }catch(error){toast(error.message);}
      finally{row.disabled=false;}
    });
    row.setAttribute("aria-pressed",String(selected));
    return row;
  });
  $("#hub-options").replaceChildren(...(rows.length?rows:[emptyLine("没有匹配的"+resourceNames[kind])]));
}
$("#hub-edit").onclick=()=>editWorkEntry("project",hubProject,"",true);
$("#hub-close").onclick=()=>projectHub.close();
$("#hub-query").oninput=renderHubOptions;
$("#picker-done").onclick=()=>{
  hubKind=null;
  $("#hub-picker").hidden=true;
  $("#hub-resources").hidden=false;
};
$("#form-dialog").addEventListener("close",()=>{if(projectHub.open)void refreshHub()});
projectHub.addEventListener("close",()=>{hubProject=null;hubTasks=[];hubKind=null});
document.addEventListener("workspace:reset",()=>{
  projectRefs=[];hubTasks=[];hubProject=null;
  $("#hub-resources").replaceChildren();
  $("#hub-options").replaceChildren();
});
