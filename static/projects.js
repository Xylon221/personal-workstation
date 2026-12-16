"use strict";
const projectHub = $("#project-hub");
let projectStages = [], projectRefs = [], hubProject = null, hubTasks = [], hubEvents = [], hubKind = null, hubRoutine = null;
const resourceNames = {task:"待办",event:"日程",note:"笔记",file:"云文件"};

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
  if (kind==="event")return hubEvents;
  if (kind==="note")return workEntries.filter(e=>e.kind==="note" && !e.removed);
  return files.filter(f=>!f.trashed).map(f=>({...f,title:f.name,updated:f.modified}));
}
function hubLinked(kind) {
  return new Set(projectRefs.filter(r=>r.project===hubProject.id && r.kind===kind).map(r=>r.target));
}
function hubHint(kind,item) {
  if (kind==="task")return [item.completed?"已完成":"待办",item.day || "未排期"].join(" · ");
  if (kind==="event")return item.day+" · "+(item.at_time || "全天");
  if (kind==="file")return folderPath(item.folder)+" · "+formatSize(item.size);
  return noteCategories[item.category] || "笔记";
}
async function openProjectHub(entry) {
  rememberWorkVisit("project",entry.id);
  if (previewDialog.open) previewDialog.close();
  hubProject=entry;
  hubKind=null;
  hubRoutine=null;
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
    const [data,routine]=await Promise.all([
      api("/workspace/project-tasks"),
      current.project_type==="routine" ? api(projectPath(current)+"/routine") : Promise.resolve(null),
      reloadWorkEntries(),reloadBookmarks(true)
    ]);
    if(current!==hubProject || !projectHub.open)return;
    hubTasks=data.tasks;
    hubEvents=data.events;
    hubRoutine=routine;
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
  dates.push(...projectRefs.filter(task=>task.project===project.id && task.kind==="task" && !task.completed && task.due_day));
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
  const dates = [
    task.highlighted && stages.find(stage=>stage.id===task.stage)?.title,
    task.day && "计划 "+shortProjectDay(task.day),
    task.due_day && "截止 "+shortProjectDay(task.due_day)
  ].filter(Boolean);
  const label=el("button","agenda-label");
  label.append(el("strong",null,task.title));
  if(dates.length) label.append(el("small",null,dates.join(" · ")));
  label.onclick=()=>openWorkTarget({kind:"task",id:task.id});
  row.append(check,label,iconButton("more","安排 "+task.title,()=>hubTaskActions(task,stages)));
  return row;
}
function createHubEvent(){
  const project=hubProject;
  openForm("新建项目日程","",[
    {name:"title",label:"标题",maxLength:160},
    {name:"day",label:"日期",type:"date",value:todayKey()},
    {name:"at_time",label:"时间（选填）",type:"time",required:false}
  ],async value=>{
    await api(projectPath(project)+"/tasks",{method:"POST",body:{...value,kind:"event"}});
    await refreshPlanner(false,{includeJournal:false});
  },"添加");
}
function projectEventsPanel(){
  const section=el("details","hub-resources hub-events");
  const linked=hubLinked("event");
  const events=hubEvents.filter(event=>linked.has(event.id));
  section.open=$(".hub-events",projectHub)?.open || Boolean(events.length);
  section.append(el("summary",null,"项目日程"));
  const actions=el("div","hub-actions");
  actions.append(iconButton("plus","新建项目日程",createHubEvent),
    iconButton("link","关联已有日程",()=>showHubPicker("event")));
  section.append(actions,...events.map(event=>workspaceRow("calendar",event.title,hubHint("event",event),
    ()=>openWorkTarget({kind:"event",id:event.id}))));
  return section;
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
function stageResourceField(key,label,value,items) {
  const options=[{value:"",label:"无"},...items.map(item=>({value:item.id,label:item.title}))];
  if(value && !items.some(item=>item.id===value)) options.push({value,label:"原资料暂不可用"});
  return {name:key,label,value,options};
}
function editProjectStage(stage=null) {
  const project=hubProject;
  const path=projectPath(project)+"/stages"+(stage ? "/"+stage.id : "");
  openForm(stage?"编辑分组":"新建分组或里程碑","",[
    {name:"title",label:"名称",value:stage?.title,maxLength:120},
    {name:"kind",label:"类型",value:stage?.kind || "milestone",options:[{value:"milestone",label:"里程碑"},{value:"group",label:"清单分组"}]},
    {name:"due_day",label:"目标日期",type:"date",required:false,value:stage?.due_day},
    stageResourceField("note_id","相关笔记",stage?.note_id,hubCandidates("note")),
    stageResourceField("file_id","结果文件",stage?.file_id,hubCandidates("file"))
  ],async value=>api(path,{method:stage?"PATCH":"POST",body:value}),"保存");
  const kind=$("#dialog-field-kind");
  const toggle=()=>{
    for(const name of ["due_day","note_id","file_id"]) {
      $("#dialog-field-"+name).hidden=$("[for=dialog-field-"+name+"]").hidden=kind.value==="group";
    }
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
  block.append(head);
  const evidence=el("div","hub-evidence");
  for(const [kind,id] of [["note",stage.note_id],["file",stage.file_id]]) {
    const item=hubCandidates(kind).find(entry=>entry.id===id);
    if(!item) continue;
    const open=iconButton(workIcons[kind],item.title,()=>{
      if(kind==="note") projectHub.close();
      void openWorkTarget({kind,id});
    },"text-button");
    open.append(document.createTextNode(item.title));
    evidence.append(open);
  }
  if(evidence.childElementCount) block.append(evidence);
  block.append(...tasks.map(task=>hubTaskRow(task,stages)));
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
  controls.append(el("h3",null,project.project_type==="routine"?"单次待办":"下一步"),iconButton("plus","新建项目待办",()=>createHubTask()));
  nextSection.append(controls);
  if(next) nextSection.append(hubTaskRow({...next,id:next.target,highlighted:true},stages));
  else nextSection.append(el("button","text-button",project.status==="done"?"查看已完成的待办":"添加待办"));
  if(!next) $("button.text-button",nextSection).onclick=project.status==="done"
    ? ()=>{ $("#hub-completed").open=true;$("#hub-completed").scrollIntoView({block:"nearest"}); }
    : ()=>createHubTask();

  const remaining=tasks.filter(task=>!task.completed && task.id!==next?.target);
  const board=el("section","hub-group");
  board.hidden=Boolean(hubRoutine && !tasks.length && !stages.length);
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
  resources.open=$(".hub-resources:not(.hub-events)",projectHub)?.open || false;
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
  const main=hubRoutine ? routineSection(hubRoutine) : nextSection;
  $("#hub-resources").replaceChildren(main,board,projectEventsPanel(),resources);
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
projectHub.addEventListener("close",()=>{hubProject=null;hubTasks=[];hubEvents=[];hubKind=null});
document.addEventListener("workspace:reset",()=>{
  projectStages=[];projectRefs=[];hubTasks=[];hubEvents=[];hubProject=null;hubRoutine=null;
  $("#hub-resources").replaceChildren();
  $("#hub-options").replaceChildren();
});

function routineSection(routine) {
  const section=el("section","habit-panel");
  const header=el("div","dialog-heading");
  header.append(el("h3",null,"本周"),el("span","hub-muted",
    shortProjectDay(routine.week_start)+" – "+shortProjectDay(routine.week_end)),
    iconButton("plus","新增每周事项",()=>editRoutineRule()));
  section.append(header);
  const progress = el("div","habit-progress");
  progress.append(el("strong",null,routine.week.filter(item=>item.completed).length+" / "+routine.week.length),
    el("span","hub-muted","次已完成"));
  section.append(progress);
  if(routine.next) {
    const next=el("button","habit-next");
    const text=el("span",null,routine.next.title);
    next.append(el("small",null,"下次"),text,el("time",null,shortProjectDay(routine.next.day)));
    next.onclick=()=>openWorkTarget({kind:"task",id:routine.next.id});
    section.append(next);
  }
  const visibleRules=routine.rules.filter(rule=>!rule.archived || routine.week.some(item=>item.routine_id===rule.id));
  for(const rule of visibleRules) section.append(routineRuleRow(rule,routine));
  if(!visibleRules.length) section.append(el("p","empty-line","添加每周事项，选好星期后会出现在月历。"));
  const actions=el("div","habit-footer");
  const journal=iconButton("book","打开今日记录",()=>{
    projectHub.close();
    showPage("journal",true,true,todayKey());
  },"text-button");
  journal.append(document.createTextNode("每日记录"));
  const task=iconButton("plus","添加单次待办",()=>createHubTask(),"text-button");
  task.append(document.createTextNode("单次待办"));
  actions.append(journal,task);
  section.append(actions);
  return section;
}

function routineRuleRow(rule,routine) {
  const row=el("section","habit-rule");
  const byDay=new Map(routine.week.filter(item=>item.routine_id===rule.id).map(item=>[item.routine_day,item]));
  const heading=el("div","habit-rule-head");
  const title=el("h4",null,rule.title);
  heading.append(title);
  if(!rule.active) heading.append(el("small","hub-muted",rule.archived?"已归档":"已暂停"));
  const change=iconButton("more","编辑重复事项 "+rule.title,()=>editRoutineRule(rule));
  if(!rule.archived) heading.append(change);
  const week=el("div","habit-week");
  for(let i=0;i<7;i++){
    const day=nextDay(routine.week_start,i);
    const occurrence=byDay.get(day);
    const label="一二三四五六日"[i];
    const cell=el("div","habit-day");
    cell.append(el("small",null,label));
    if(occurrence) {
      const check=iconButton("check",(occurrence.completed?"取消完成 ":"完成 ")+rule.title+" "+day,()=>{
        void hubAction(check,()=>api("/agenda/"+occurrence.id,{method:"PATCH",
          body:{completed:!occurrence.completed}}),{calendar:true});
      },"task-check");
      check.setAttribute("aria-pressed",String(Boolean(occurrence.completed)));
      check.disabled=Boolean(rule.archived) || (occurrence.day || day)>todayKey() && !occurrence.completed;
      cell.append(check);
    } else {
      cell.append(el("span","habit-off"));
    }
    week.append(cell);
  }
  row.append(heading,week);
  return row;
}

function editRoutineRule(rule=null) {
  const project=hubProject;
  const path=projectPath(project)+"/routine"+(rule?"/"+rule.id:"");
  openForm(rule?"编辑每周事项":"新增每周事项","",[
    {name:"title",label:"名称",value:rule?.title,maxLength:160},
    {name:"at_time",label:"时间（选填）",type:"time",required:false,value:rule?.at_time},
    {name:"active",label:"状态",value:rule && !rule.active?"paused":"active",
      options:[{value:"active",label:"启用"},{value:"paused",label:"暂停"}]}
  ],async value=>{
    const weekdays=$$("input:checked",$("#repeat-days")).reduce((mask,input)=>mask | Number(input.value),0);
    await api(path,{method:rule?"PATCH":"POST",body:{...value,weekdays,active:value.active==="active"}});
    await refreshPlanner(false,{includeJournal:false});
  },"保存");
  const days=el("fieldset","repeat-days");
  days.id="repeat-days";
  days.append(el("legend",null,"每周重复"));
  for(let i=0;i<7;i++){
    const label=el("label");
    const input=el("input");
    input.type="checkbox";
    input.value=String(1<<i);
    input.checked=Boolean((rule?.weekdays || 0) & (1<<i));
    label.append(input,el("span",null,"一二三四五六日"[i]));
    days.append(label);
  }
  $("#dialog-fields").append(days);
  if(rule) {
    const remove=el("button","text-button destructive","归档重复事项");
    remove.type="button";
    remove.onclick=()=>{
      openForm("归档重复事项","已完成的记录会保留，接下来的待办将取消。",[],async()=>{
        await api(path,{method:"DELETE"});
        await refreshPlanner(false,{includeJournal:false});
      },"归档",true);
    };
    $("#dialog-fields").append(remove);
  }
}
