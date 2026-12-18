"use strict";

const editorAiDialog = $("#editor-ai-dialog");
const editorAiForm = $("#editor-ai-form");
const editorAiScope = $("#editor-ai-scope");
const editorAiMonth = $("#editor-ai-month");
const editorAiQuestion = $("#editor-ai-question");
const editorAiStatus = $("#editor-ai-status");
const editorAiTaskList = $("#editor-ai-task-list");
const editorAiActions = $$("[data-ai-action]",editorAiDialog);
let editorAiContext = null;
let editorAiRequest = null;
let editorAiResult = null;
let editorAiAction = "ask";
let editorAiTasks = [];
let editorAiAdding = false;

function openNoteAi(pane) {
  if (!pane.editor || notePane!==pane) return toast("笔记正在载入，请稍后再试");
  const record = pane.record;
  openEditorAi({
    kind:"note", key:record.id, month:todayKey().slice(0,7),
    label:()=>record.title || "无标题笔记",
    read:()=>journalBodyText(record.value),
    valid:()=>notePane===pane && activePage==="notes",
    target:pane.editor.assistanceSnapshot()
  });
}

function textareaAiSnapshot(field) {
  const {value,selectionStart,selectionEnd} = field;
  return {
    selection:value.slice(selectionStart,selectionEnd),
    apply(text,replace) {
      if (field.disabled || field.value!==value)
        throw new Error("当前栏已有改动，请重新打开写作助手。");
      const start=replace ? selectionStart : selectionEnd;
      const limit=journalFields.find(item=>item.key===field.name)?.max || 8000;
      if (value.length-(selectionEnd-start)+text.length>limit)
        throw new Error("插入后会超过当前栏的字数上限。");
      field.setRangeText(text,start,selectionEnd,"end");
      field.dispatchEvent(new Event("input",{bubbles:true}));
      field.focus();
    }
  };
}

function openJournalAi() {
  const record = journalEntry();
  if (!record?.loaded || !journalEditor) return toast("记录正在载入，请稍后再试");
  const read = ()=>journalFields.map(field=>{
    const text = field.key==="body" ? journalBodyText(record.values.body) : record.values[field.key];
    return text?.trim() ? field.label+"\n"+text : "";
  }).filter(Boolean).join("\n\n");
  openEditorAi({
    kind:"journal", key:record.day, month:record.day.slice(0,7),
    label:()=>record.day+" · 每日记录",
    read,
    valid:()=>journalEntry()===record && activePage==="journal" && !record.conflict,
    target:journalAiField ? textareaAiSnapshot(journalAiField) : journalEditor.assistanceSnapshot()
  });
}

function openEditorAi(context) {
  if (!editorAiAvailable) return;
  editorAiRequest?.abort();
  editorAiRequest=null;
  editorAiContext=context;
  editorAiResult=null;
  editorAiTasks=[];
  editorAiQuestion.value="";
  editorAiStatus.textContent="";
  $("#editor-ai-answer-panel").hidden=$("#editor-ai-tasks-panel").hidden=true;
  $("#editor-ai-answer").replaceChildren();
  editorAiTaskList.replaceChildren();
  $("#editor-ai-document").textContent=context.label();
  editorAiScope.options[0].disabled=!context.target.selection.trim();
  editorAiScope.value=context.target.selection.trim()?"selection":"document";
  editorAiMonth.value=context.month;
  setEditorAiAction("ask");
  updateEditorAiScope();
  if (!editorAiDialog.open) editorAiDialog.show();
}

function setEditorAiAction(action) {
  editorAiAction=action;
  for (const button of editorAiActions) button.setAttribute("aria-pressed",String(button.dataset.aiAction===action));
  editorAiQuestion.placeholder=action==="ask" ? "例如：把这段内容整理成我明天能执行的步骤" : "补充要求（可选）";
  editorAiQuestion.required=action==="ask";
}

function updateEditorAiScope() {
  const scope=editorAiScope.value;
  editorAiMonth.hidden=scope!=="month";
  editorAiMonth.required=scope==="month";
  $("#editor-ai-scope-info").textContent=scope==="month"
    ? "发送所选月的每日记录、该月更新的笔记和当前草稿。"
    : scope==="selection" ? "仅发送选中的文字。" : "仅发送当前文档，包含未保存的编辑。";
  $("[data-ai-action=polish]").disabled=Boolean(editorAiRequest) || scope==="month";
  if (scope==="month" && editorAiAction==="polish") setEditorAiAction("organize");
  editorAiScope.disabled=editorAiMonth.disabled=Boolean(editorAiRequest);
  $("#editor-ai-send").disabled=Boolean(editorAiRequest) || editorAiAdding;
  for (const button of editorAiActions.filter(button=>button.dataset.aiAction!=="polish")) {
    button.disabled=Boolean(editorAiRequest);
  }
}

function showEditorAiAnswer(result,scope) {
  $("#editor-ai-answer-panel").hidden=!result.answer;
  $("#editor-ai-answer").textContent=result.answer;
  const actions=$("#editor-ai-result-actions");
  actions.replaceChildren();
  if (!result.answer) return;
  const copy=iconButton("copy","复制回复",async()=>{
    try { await navigator.clipboard.writeText(result.answer);toast("已复制回复"); }
    catch { toast("无法复制，请选中回复后手动复制"); }
  });
  actions.append(copy);
  if (scope==="month") return;
  const insertion=el("button","text-button","插入");
  insertion.type="button";
  insertion.onclick=()=>applyEditorAiAnswer(result,false,actions);
  actions.append(insertion);
  if (scope==="selection") {
    const replacement=el("button","text-button","替换选中");
    replacement.type="button";
    replacement.onclick=()=>applyEditorAiAnswer(result,true,actions);
    actions.append(replacement);
  }
}
function applyEditorAiAnswer(result,replace,actions) {
  try {
    const context=editorAiContext;
    if (!context?.valid()) throw new Error("当前文档已切换，请重新打开写作助手。");
    context.target.apply(result.answer,replace);
    $$("button.text-button",actions).forEach(button=>button.disabled=true);
    editorAiStatus.textContent=replace?"已替换选中文字":"已插入正文";
  } catch(error) { editorAiStatus.textContent=error.message; }
}

function renderEditorAiTasks(items) {
  editorAiTasks=items.map(item=>({...item,day:item.day || todayKey(),checked:false}));
  const panel=$("#editor-ai-tasks-panel");
  panel.hidden=!editorAiTasks.length;
  editorAiTaskList.replaceChildren(...editorAiTasks.map(item=>{
    const row=el("div","editor-ai-task");
    const check=el("input");
    check.type="checkbox";
    check.setAttribute("aria-label","选择 "+item.title);
    check.onchange=()=>{item.checked=check.checked;updateEditorAiTaskButton();};
    const title=el("input");
    title.value=item.title;
    title.maxLength=160;
    title.setAttribute("aria-label","待办标题");
    title.oninput=()=>{item.title=title.value;updateEditorAiTaskButton();};
    const plan=el("input");
    plan.type="date";
    plan.value=item.day;
    plan.setAttribute("aria-label","计划日");
    plan.oninput=()=>{item.day=plan.value;};
    row.append(check,title,plan);
    if (item.due_day || item.at_time) row.append(el("small",null,
      [item.due_day && "截止 "+item.due_day,item.at_time].filter(Boolean).join(" · ")));
    return row;
  }));
  updateEditorAiTaskButton();
}
function updateEditorAiTaskButton() {
  const selected=editorAiTasks.filter(item=>item.checked);
  const submit=$("#editor-ai-add-tasks");
  submit.disabled=editorAiAdding || !selected.length || selected.some(item=>!item.title.trim());
  submit.textContent=selected.length ? "确认加入 "+selected.length+" 项待办" : "确认加入待办";
  $("#editor-ai-select-all").textContent=selected.length===editorAiTasks.length?"取消全选":"全选";
}
$("#editor-ai-select-all").onclick=()=>{
  const all=editorAiTasks.some(item=>!item.checked);
  for(const [index,check] of $$("input[type=checkbox]",editorAiTaskList).entries()) {
    editorAiTasks[index].checked=check.checked=all;
  }
  updateEditorAiTaskButton();
};
$("#editor-ai-add-tasks").onclick=async()=>{
  if(editorAiAdding)return;
  const context=editorAiContext;
  const selected=editorAiTasks.filter(item=>item.checked).map(({id,title,day,due_day,at_time})=>({id,title,day,due_day,at_time}));
  editorAiAdding=true;
  updateEditorAiTaskButton();
  updateEditorAiScope();
  try {
    const {created}=await api("/editor-ai/tasks",{method:"POST",body:{tasks:selected}});
    if(context===editorAiContext) {
      renderEditorAiTasks(editorAiTasks.filter(item=>!selected.some(candidate=>item.id===candidate.id)));
      editorAiStatus.textContent=created ? "已加入 "+created+" 项待办" : "所选待办已添加";
    }
    await refreshPlanner(false,{includeJournal:false});
    if(created) toast("已加入 "+created+" 项待办");
  } catch(error) { if(context===editorAiContext)editorAiStatus.textContent=error.message; }
  finally {
    editorAiAdding=false;
    updateEditorAiTaskButton();
    updateEditorAiScope();
  }
};

for (const button of editorAiActions) button.onclick=()=>setEditorAiAction(button.dataset.aiAction);
editorAiScope.onchange=updateEditorAiScope;
editorAiForm.onsubmit=async event=>{
  event.preventDefault();
  const context=editorAiContext;
  if (editorAiRequest || editorAiAdding) return;
  if (!context?.valid()) {
    editorAiStatus.textContent="当前文档已切换或正在处理同步冲突。请重新打开写作助手。";
    return;
  }
  const scope=editorAiScope.value;
  const month=editorAiMonth.value;
  const selected=scope==="selection";
  const question=editorAiQuestion.value.trim();
  const historyKey=scope+"|"+(scope==="month"?month:"");
  const previous=editorAiAction==="ask" && editorAiResult?.key===historyKey
    ? editorAiResult.answer.slice(0,6000) : "";
  const text=selected ? context.target.selection : context.read();
  const controller=new AbortController();
  editorAiRequest=controller;
  updateEditorAiScope();
  editorAiStatus.textContent="DeepSeek 正在阅读…";
  try {
    const result=await api("/editor-ai/consult",{method:"POST",signal:controller.signal,body:{
      action:editorAiAction,scope,kind:context.kind,key:context.key,label:context.label(),text,question,previous,month
    }});
    if (editorAiRequest!==controller) return;
    editorAiResult={key:historyKey,answer:result.answer};
    showEditorAiAnswer(result,scope);
    renderEditorAiTasks(result.tasks);
    const {journals,notes}=result.counts;
    editorAiStatus.textContent=scope==="month" ? "月度资料 · "+journals+" 篇记录 · "+notes+" 篇笔记" : "";
    editorAiQuestion.value="";
  } catch(error) {
    if (editorAiRequest===controller) editorAiStatus.textContent=error instanceof TypeError
      ? "无法连接工作站，请检查网络后重试。" : error.message;
  } finally {
    if (editorAiRequest===controller) {
      editorAiRequest=null;
      updateEditorAiScope();
    }
  }
};
$("#editor-ai-close").onclick=()=>editorAiDialog.close();
editorAiDialog.addEventListener("close",()=>{
  if (editorAiDialog.open) return;
  editorAiRequest?.abort();
  editorAiRequest=null;
  editorAiContext=null;
  editorAiResult=null;
  editorAiTasks=[];
  editorAiQuestion.value="";
  $("#editor-ai-answer").replaceChildren();
  editorAiTaskList.replaceChildren();
});
editorAiDialog.addEventListener("keydown",event=>{
  if(event.key==="Escape") editorAiDialog.close();
});
document.addEventListener("workspace:page",()=>{
  if(editorAiDialog.open && !editorAiContext?.valid()) editorAiDialog.close();
});
