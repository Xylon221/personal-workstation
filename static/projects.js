"use strict";
const projectHub = $("#project-hub");
let projectStages = [], projectRefs = [], hubProject = null, hubTasks = [], hubKind = null;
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
  if (kind==="task")return [item.completed?"已完成":"待办",item.day || "未排期"].join(" · ");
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
function shortProjectDay(day) {
  return day.slice(5).replace("-","/");
}
function projectDeadline(project) {
  const dates = projectStages.filter(stage=>stage.project===project.id && !stage.done && stage.due_day);
  if (project.due_day) dates.push({title:"项目截止",due_day:project.due_day});
  return dates.sort((a,b)=>a.due_day.localeCompare(b.due_day))[0];
}
function nextProjectTask(project) {
  if (project.status==="done") return null;
  const pending = projectRefs.filter(ref=>ref.project===project.id && ref.kind==="task" && !ref.completed);
  return pending.find(task=>task.target===project.next_task) || pending.sort((a,b)=>
    (a.day || a.due_day || "9999").localeCompare(b.day || b.due_day || "9999") ||
    Number(b.important)-Number(a.important))[0];
}
function projectPath(project=hubProject) {
  return "/workspace/projects/"+project.id;
}
async function hubAction(button,action,{calendar=false}={}) {
  button.disabled=true;
  try {
    await action();
    if (calendar) await refreshPlanner(false,{includeJournal:false});
    await refreshHub();
  } catch(error) { toast(error.message); }
  finally { button.disabled=false; }
}
function hubTaskActions(task,stages) {
  const project = hubProject;
  openForm("安排待办",task.title,[
    {name:"stage",label:"分组 / 里程碑",value:task.stage,options:[
      {value:"",label:"未分组"},...stages.map(stage=>({value:stage.id,label:stage.title}))]},
    ...(!task.completed ? [{name:"next",label:"下一步",value:project.next_task===task.id?"yes":"no",
      options:[{value:"no",label:"自动选择"},{value:"yes",label:"设为下一步"}]}] : [])
  ],async value=>{
    const changes = {stage:value.stage};
    if (value.next) changes.next = value.next==="yes";
    await api(projectPath(project)+"/tasks/"+task.id,{method:"PATCH",body:changes});
  },"保存");
}
function hubTaskRow(task,stages) {
  const row=el("div","hub-task");
  const check=iconButton("check",task.completed?"重新打开 "+task.title:"完成 "+task.title,()=>{
    void hubAction(check,()=>api("/agenda/"+task.id,{method:"PATCH",body:{completed:!task.completed}}),{calendar:true});
  },"task-check");
  check.setAttribute("aria-pressed",String(Boolean(task.completed)));
  row.classList.toggle("completed",Boolean(task.completed));
  const dates = [task.day && "计划 "+shortProjectDay(task.day),task.due_day && "截止 "+shortProjectDay(task.due_day)].filter(Boolean);
  const label=el("button","agenda-label");
  label.append(el("strong",null,task.title));
  if(dates.length) label.append(el("small",null,dates.join(" · ")));
  label.onclick=()=>openWorkTarget({kind:"task",id:task.id});
  row.append(check,label,iconButton("more","安排 "+task.title,()=>hubTaskActions(task,stages)));
  return row;
}
function createHubTask(stage=null) {
  const project=hubProject;
  openForm("新建待办",stage?.title || "",[
    {name:"title",label:"标题",maxLength:160},
    {name:"day",label:"计划日",type:"date",required:false},
    {name:"due_day",label:"截止日",type:"date",required:false}
  ],async value=>{
    await api(projectPath(project)+"/tasks",{method:"POST",body:{...value,stage:stage?.id}});
    if(value.day) await refreshPlanner(false,{includeJournal:false});
  },"添加");
}
function editProjectStage(stage=null) {
  const project=hubProject;
  const path=projectPath(project)+"/stages"+(stage ? "/"+stage.id : "");
  openForm(stage?"编辑分组":"新建分组或里程碑","",[
    {name:"title",label:"名称",value:stage?.title,maxLength:120},
    {name:"kind",label:"类型",value:stage?.kind,options:[{value:"milestone",label:"里程碑"},{value:"group",label:"清单分组"}]},
    {name:"due_day",label:"目标日期",type:"date",required:false,value:stage?.due_day}
  ],async value=>api(path,{method:stage?"PATCH":"POST",body:value}),"保存");
  const kind=$("#dialog-field-kind"),due=$("#dialog-field-due_day");
  const toggle=()=>{
    due.hidden=$("[for=dialog-field-due_day]").hidden=kind.value==="group";
  };
  kind.addEventListener("change",toggle);
  toggle();
  if(stage) {
    const remove=el("button","text-button destructive","删除分组");
    remove.type="button";
    remove.onclick=()=>{
      openForm("删除分组","该分组下的待办会移到「未分组」。",[],async()=>api(path,{method:"DELETE"}),"删除",true);
    };
    $("#dialog-fields").append(remove);
  }
}
function hubStageRows(stage,tasks,stages) {
  const block=el("section","hub-stage");
  const head=el("div","hub-stage-head");
  if(stage.kind==="milestone") {
    const check=iconButton("flag",stage.done?"重新打开 "+stage.title:"达成 "+stage.title,()=>{
      void hubAction(check,()=>api(projectPath()+"/stages/"+stage.id,{method:"PATCH",body:{done:!stage.done}}));
    });
    check.setAttribute("aria-pressed",String(Boolean(stage.done)));
    head.append(check);
  }
  head.append(el("h4",null,stage.title));
  if(stage.due_day) head.append(el("span","hub-muted",shortProjectDay(stage.due_day)));
  head.append(iconButton("plus","添加待办到 "+stage.title,()=>createHubTask(stage)),
    iconButton("more","编辑分组 "+stage.title,()=>editProjectStage(stage)));
  block.append(head,...tasks.map(task=>hubTaskRow(task,stages)));
  return block;
}
function drawHub() {
  const project=hubProject;
  const stages=projectStages.filter(stage=>stage.project===project.id);
  const taskRefs=new Map(projectRefs.filter(ref=>ref.project===project.id && ref.kind==="task").map(ref=>[ref.target,ref]));
  const tasks=hubTasks.filter(task=>taskRefs.has(task.id)).map(task=>({...task,stage:taskRefs.get(task.id).stage}));
  const next=nextProjectTask(project);
  $("#hub-title").textContent=project.title;
  $("#hub-meta").textContent=[projectStates[project.status],project.due_day && "截止 "+project.due_day].filter(Boolean).join(" · ");
  $("#hub-description").textContent=project.content;
  $("#hub-description").hidden=!project.content;

  const nextSection=el("section","hub-next");
  const controls=el("div","dialog-heading");
  controls.append(el("h3",null,"下一步"),iconButton("plus","新建项目待办",()=>createHubTask()));
  nextSection.append(controls);
  if(next) nextSection.append(hubTaskRow({...next,id:next.target},stages));
  else nextSection.append(el("button","text-button",project.status==="done"?"查看已完成的待办":"添加待办"));
  if(!next) $("button.text-button",nextSection).onclick=project.status==="done"
    ? ()=>{ $("#hub-completed").open=true;$("#hub-completed").scrollIntoView({block:"nearest"}); }
    : ()=>createHubTask();

  const remaining=tasks.filter(task=>!task.completed && task.id!==next?.target);
  const board=el("section","hub-group");
  const head=el("div","dialog-heading");
  const actionGroup=el("div","hub-actions");
  actionGroup.append(iconButton("plus","新建分组或里程碑",()=>editProjectStage()),
    iconButton("link","关联已有待办",()=>showHubPicker("task")));
  head.append(el("h3",null,"待办与里程碑"),actionGroup);
  board.append(head);
  for(const stage of stages) board.append(hubStageRows(stage,remaining.filter(task=>task.stage===stage.id),stages));
  const ungrouped=remaining.filter(task=>!task.stage);
  if(ungrouped.length) {
    if(stages.length) board.append(el("h4",null,"未分组"));
    board.append(...ungrouped.map(task=>hubTaskRow(task,stages)));
  }
  const completed=el("details","hub-completed");
  completed.id="hub-completed";
  completed.open=$("#hub-completed")?.open || false;
  const finished=tasks.filter(task=>task.completed);
  completed.append(el("summary",null,"已完成 "+finished.length+" / "+tasks.length),
    ...finished.map(task=>hubTaskRow(task,stages)));
  board.append(completed);

  const resources=el("details","hub-resources");
  resources.open=$(".hub-resources",projectHub)?.open || false;
  resources.append(el("summary",null,"项目资料"));
  for(const kind of ["note","file"]) {
    const linked=hubLinked(kind);
    const entries=hubCandidates(kind).filter(entry=>linked.has(entry.id));
    const group=el("section","hub-group");
    const head=el("div","dialog-heading");
    head.append(el("h3",null,resourceNames[kind]+" · "+entries.length),
      iconButton("link","管理关联"+resourceNames[kind],()=>showHubPicker(kind)));
    group.append(head);
    const rows=entries.map(entry=>workspaceRow(workIcons[kind],entry.title,hubHint(kind,entry),()=>{
      if(kind==="note") projectHub.close();
      void openWorkTarget({kind,id:entry.id});
    }));
    group.append(...rows.slice(0,3));
    if(rows.length>3) {
      const more=el("details","hub-more");
      more.append(el("summary",null,"查看全部（"+rows.length+"）"),...rows.slice(3));
      group.append(more);
    }
    resources.append(group);
  }
  resources.append(projectBookmarkSummary(project));
  $("#hub-resources").replaceChildren(nextSection,board,resources);
  if(hubKind) renderHubOptions();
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
  projectStages=[];projectRefs=[];hubTasks=[];hubProject=null;
  $("#hub-resources").replaceChildren();
  $("#hub-options").replaceChildren();
});
