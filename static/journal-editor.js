"use strict";

const journalFontSizes = [12, 14, 16, 18, 20, 22, 24, 28, 32];
const editorInline = ["bold","italic","underline","strike","font","size","color","background"];
const editorLines = ["align","indent","lineheight"];

function makeJournalEditorToolbar(labelledBy,noteImages) {
  const toolbar = el("div","note-toolbar");
  toolbar.setAttribute("role","group");
  toolbar.setAttribute("aria-label","正文排版");
  const fields = new Map();
  const switches = new Map();
  const row = (parent=toolbar) => {
    const node = el("div","note-toolbar-row");
    parent.append(node);
    return node;
  };
  function group(parent) {
    const node = el("div","note-toolbar-group");
    parent.append(node);
    return node;
  }
  function button(parent, key, label, glyph, {style="", symbol=""} = {}) {
    const node = el("button",style ? "note-tool " + style : "note-tool",glyph);
    if (symbol) node.innerHTML = icon(symbol);
    node.type = "button";
    node.dataset.action = key;
    node.setAttribute("aria-label",label);
    node.title=label;
    parent.append(node);
    switches.set(key,node);
    return node;
  }
  function select(parent, key, label, choices) {
    const node = el("select","note-menu note-menu-" + key);
    node.dataset.format = key;
    node.setAttribute("aria-label",label);
    node.title=label;
    for (const [value,caption] of choices) {
      const option = el("option",null,caption);
      option.value = value;
      node.append(option);
    }
    parent.append(node);
    fields.set(key,node);
    return node;
  }
  const top = row();
  top.classList.add("note-toolbar-primary");
  select(top,"header","段落样式",[["","正文"],["1","一级标题"],["2","二级标题"],["3","三级标题"]]);
  button(top,"bold","加粗","B",{style:"note-bold"});
  button(top,"task","待办清单（Ctrl 或 ⌘ + Enter 勾选）",null,{symbol:"check-square"});
  select(top,"insert","插入内容",[
    ["","＋ 插入"],["link","链接"],["cloud","云文件或图片"],["table","表格"],["quote","引用"],
    ["code","代码块"],["divider","分隔线"]
  ]);
  const extra = el("div","note-toolbar-extra");
  extra.hidden = true;
  extra.id = labelledBy + "-tools";
  const more = iconButton("more","更多排版工具",()=>toggleExtra(extra.hidden),"note-tool");
  more.setAttribute("aria-controls",extra.id);
  more.setAttribute("aria-expanded","false");
  top.append(more);
  toolbar.append(extra);
  function toggleExtra(open) {
    extra.hidden = !open;
    more.setAttribute("aria-expanded",String(open));
  }
  toolbar.addEventListener("keydown",event=>{
    if (event.key==="Escape" && !extra.hidden) {
      event.stopPropagation();
      toggleExtra(false);
      more.focus();
    }
  });
  const firstExtra = row(extra);
  const history = group(firstExtra);
  button(history,"undo","撤销（Ctrl 或 ⌘ + Z）","↶");
  button(history,"redo","重做（Ctrl 或 ⌘ + Shift + Z）","↷");
  button(history,"paint","格式刷",null,{symbol:"brush"});
  button(history,"clear","清除格式",null,{symbol:"eraser"});

  const typography = group(firstExtra);
  select(typography,"font","字体",[["","字体"],["serif","衬线"],["monospace","等宽"]]);
  select(typography,"size","字号",[["","字号"],...journalFontSizes.map(size=>[size+"px",String(size)])]);

  const emphasis = group(firstExtra);
  button(emphasis,"italic","斜体","I",{style:"note-italic"});
  button(emphasis,"underline","下划线","U",{style:"note-underline"});
  button(emphasis,"strike","删除线","S",{style:"note-strike"});

  const bottom = row(extra);
  const colors = group(bottom);
  const ink = [["","字色"],["#1d3550","深蓝"],["#44566a","灰蓝"],["#175898","海蓝"],
    ["#356456","深青"],["#6e4892","紫色"],["#a02d44","红色"],["#835717","棕色"]];
  const backgrounds = [["","高亮"],["#e2edf9","雾蓝"],["#e4f1ed","淡青"],["#f6eccd","淡黄"],
    ["#f6e3e9","淡红"],["#ede6f8","淡紫"],["#e9edf1","浅灰"]];
  select(colors,"color","字色",ink);
  select(colors,"background","高亮颜色",backgrounds);

  const lists = group(bottom);
  const listParent = noteImages ? top : lists;
  button(listParent,"bullet","项目符号列表",null,{symbol:"list"});
  button(listParent,"ordered","编号列表",null,{symbol:"ordered-list"});
  if (noteImages) {
    top.append(more);
    lists.remove();
  }
  const alignment = group(bottom);
  select(alignment,"align","对齐方式",[["","左对齐"],["center","居中"],["right","右对齐"],["justify","两端对齐"]]);
  button(alignment,"outdent","减少缩进","⇤");
  button(alignment,"indent","增加缩进","⇥");
  select(alignment,"lineheight","行距",[["","行距"],["1-4","1.4 倍"],["1-7","1.7 倍"],["2","2 倍"],["2-4","2.4 倍"]]);
  return {toolbar,fields,switches,toggleExtra};
}

let journalFormatsRegistered = false;
function registerJournalFormats() {
  if (journalFormatsRegistered) return;
  const Quill = window.Quill;
  const {ClassAttributor, Scope} = Quill.import("parchment");
  const size = Quill.import("attributors/style/size");
  size.whitelist = journalFontSizes.map(value=>value+"px");
  Quill.register(size,true);
  Quill.register(new ClassAttributor("lineheight","ql-lineheight",{scope:Scope.BLOCK,whitelist:["1-4","1-7","2","2-4"]}),true);
  const BlockEmbed = Quill.import("blots/block/embed");
  class NoteDivider extends BlockEmbed {}
  NoteDivider.blotName = "divider";
  NoteDivider.tagName = "HR";
  Quill.register(NoteDivider,true);
  registerNoteImageFormat(Quill);
  journalFormatsRegistered = true;
}

function renderWorkspaceNote(host,value) {
  registerJournalFormats();
  const Quill = window.Quill;
  const editor = new Quill(host,{readOnly:true});
  const operations = journalBodyOperations(value);
  if (operations) editor.setContents(new (Quill.import("delta"))(operations),Quill.sources.SILENT);
  else editor.setText(value,Quill.sources.SILENT);
}

function createJournalEditor(host,onChange,{labelledBy="journal-body-title",noteImages=false,onImagesChange}={}) {
  const {toolbar,fields,switches,toggleExtra} = makeJournalEditorToolbar(labelledBy,noteImages);
  const surface = el("div","note-editor-surface");
  const status = el("span","note-editor-status");
  status.setAttribute("role","status");
  const count = el("span","note-editor-count");
  const foot = el("div","note-editor-foot");
  foot.append(status,count);

  const tableBar = el("div","note-table-bar");
  tableBar.hidden = true;
  tableBar.setAttribute("role","group");
  tableBar.setAttribute("aria-label","表格操作");
  tableBar.append(el("span",null,"表格"));
  const tableCommands = [
    ["+上方行", ()=>table.insertRowAbove()],
    ["+下方行", ()=>table.insertRowBelow()],
    ["+左侧列", ()=>table.insertColumnLeft()],
    ["+右侧列", ()=>table.insertColumnRight()],
    ["删行", ()=>table.deleteRow(), true],
    ["删列", ()=>table.deleteColumn(), true],
    ["删表", ()=>table.deleteTable(), true]
  ];
  for (const [caption, handler, danger] of tableCommands) {
    const btn = el("button", danger ? "destructive" : "", caption);
    btn.type = "button";
    btn.addEventListener("pointerdown", e => { if (e.pointerType === "mouse") e.preventDefault(); });
    btn.addEventListener("click", () => { if (!enabled) return; selectRange(); handler(); updateToolbar(); });
    tableBar.append(btn);
  }
  toolbar.append(tableBar);

  const bubbleBar = el("div","note-bubble-bar");
  bubbleBar.hidden = true;
  bubbleBar.setAttribute("role","toolbar");
  bubbleBar.setAttribute("aria-label","选中文字快捷排版");
  const bubbleButtons = new Map();
  function addBubble(key, label, glyph, {cls="", symbol="", action} = {}) {
    const btn = el("button", cls, symbol ? undefined : glyph);
    if (symbol) btn.innerHTML = icon(symbol);
    btn.type = "button";
    btn.title = label;
    btn.setAttribute("aria-label", label);
    btn.addEventListener("pointerdown", e => e.preventDefault());
    btn.addEventListener("click", () => {
      if (!enabled) return;
      if (action) action();
      else runCommand(key);
      requestAnimationFrame(updateBubble);
    });
    bubbleBar.append(btn);
    bubbleButtons.set(key, btn);
  }
  addBubble("bold", "加粗", "B", {cls:"note-bold"});
  addBubble("italic", "斜体", "I", {cls:"note-italic"});
  addBubble("underline", "下划线", "U", {cls:"note-underline"});
  addBubble("strike", "删除线", "S", {cls:"note-strike"});
  bubbleBar.append(el("span","note-bubble-sep"));
  addBubble("highlight", "荧光高亮", "H", {
    action: () => {
      const active = Boolean(currentFormats().background);
      changeFormat("background", active ? false : "#f6eccd");
      updateToolbar();
    }
  });
  addBubble("link", "添加链接", null, { symbol:"link", action: () => insertContent("link") });
  addBubble("clear", "清除格式", null, { symbol:"eraser" });

  host.replaceChildren(toolbar,surface,foot,bubbleBar);

  registerJournalFormats();
  const Quill = window.Quill;
  const Delta = Quill.import("delta");
  const editor = new Quill(surface,{
    modules:{history:{delay:750,maxStack:120,userOnly:true},table:true,uploader:{handler(){}}}
  });
  const history = editor.getModule("history");
  const table = editor.getModule("table");
  editor.root.setAttribute("role","textbox");
  editor.root.setAttribute("aria-labelledby",labelledBy);
  editor.root.setAttribute("aria-multiline","true");
  editor.root.setAttribute("spellcheck","true");
  let value = null;
  let savedRange = {index:0,length:0};
  let paint = null;
  let enabled = true;
  let validLength = true;
  let changing = false;
  const imageTools = noteImages ? installNoteImages(editor,toolbar,range,onImagesChange) : null;

  function range() {
    const selection = editor.getSelection() || savedRange;
    const index = Math.max(0,Math.min(selection.index,editor.getLength()-1));
    return {index,length:Math.min(selection.length,editor.getLength()-index)};
  }
  function currentFormats(target=range()) { return editor.getFormat(target.index,target.length); }
  function selectRange(target=range()) { editor.setSelection(target.index,target.length,Quill.sources.SILENT); }
  function isTask(format) {return format === "unchecked" || format === "checked";}
  function message(text) { status.textContent=text; }
  function setPaint(next) {
    paint=next;
    switches.get("paint").setAttribute("aria-pressed",String(Boolean(next)));
    surface.classList.toggle("note-painting",Boolean(next));
    message(next ? "格式已复制。选择目标文字，或点击目标段落；Esc 取消。" : "");
  }
  function hideBubble() { bubbleBar.hidden = true; }
  function updateBubble() {
    if (!enabled || paint) { hideBubble(); return; }
    const sel = editor.getSelection();
    if (!sel || sel.length === 0) { hideBubble(); return; }
    const formats = editor.getFormat(sel.index, sel.length);
    for (const key of ["bold","italic","underline","strike"]) {
      bubbleButtons.get(key)?.setAttribute("aria-pressed", String(formats[key] === true));
    }
    bubbleButtons.get("highlight")?.setAttribute("aria-pressed", String(Boolean(formats.background)));
    bubbleButtons.get("link")?.setAttribute("aria-pressed", String(Boolean(formats.link)));
    bubbleBar.hidden = false;
    const bounds = editor.getBounds(sel.index, sel.length);
    const editorRect = editor.root.getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();
    const rawLeft = (editorRect.left - hostRect.left) + bounds.left + bounds.width / 2 - bubbleBar.offsetWidth / 2;
    const rawTop = (editorRect.top - hostRect.top) + bounds.top - bubbleBar.offsetHeight - 8;
    const left = Math.max(8, Math.min(rawLeft, host.clientWidth - bubbleBar.offsetWidth - 8));
    const top = rawTop < 44 ? (editorRect.top - hostRect.top) + bounds.bottom + 8 : rawTop;
    bubbleBar.style.left = Math.round(left) + "px";
    bubbleBar.style.top = Math.round(top) + "px";
  }

  function updateToolbar() {
    const formats=currentFormats();
    for (const key of ["bold","italic","underline","strike","bullet","ordered","task"]) {
      let active = formats[key] === true;
      if (key === "bullet" || key === "ordered") active = formats.list === key;
      if (key === "task") active = isTask(formats.list);
      switches.get(key).setAttribute("aria-pressed",String(active));
    }
    for (const [key,field] of fields) {
      if (key !== "insert") field.value=typeof formats[key] === "string" || typeof formats[key] === "number" ? String(formats[key]) : "";
    }
    switches.get("undo").disabled=!enabled || !history.stack.undo.length;
    switches.get("redo").disabled=!enabled || !history.stack.redo.length;
    tableBar.hidden = !enabled || !formats.table;
  }
  function changeFormat(key,value) {
    selectRange();
    editor.format(key,value,Quill.sources.USER);
  }
  function changeList(kind) {
    const active=currentFormats().list;
    changeFormat("list", kind==="unchecked" ? (isTask(active)?false:kind) : active===kind?false:kind);
  }
  function runCommand(key) {
    if (!enabled) return;
    if (["bold","italic","underline","strike"].includes(key)) changeFormat(key,currentFormats()[key]!==true);
    else if (key === "bullet" || key === "ordered" || key === "task") changeList(key==="task"?"unchecked":key);
    else if (key === "indent" || key === "outdent") changeFormat("indent",key==="indent"?"+1":"-1");
    else if (key === "clear") {
      const target=range();
      selectRange(target);
      const inline=Object.fromEntries([...editorInline,"link"].map(name=>[name,false]));
      const line=Object.fromEntries([...editorLines,"header","blockquote","list","code-block"].map(name=>[name,false]));
      editor.formatLine(target.index,target.length,line,Quill.sources.USER);
      if (target.length) editor.formatText(target.index,target.length,inline,Quill.sources.USER);
      else for(const name of Object.keys(inline)) editor.format(name,false,Quill.sources.USER);
    } else if (key === "paint") {
      const formats=currentFormats();
      const keys=[...editorInline,...editorLines];
      setPaint(paint?null:Object.fromEntries(keys.map(name=>[name,Array.isArray(formats[name])?false:formats[name]||false])));
    } else if (key === "undo" || key === "redo") {
      selectRange();
      history[key]();
    }
    updateToolbar();
  }

  function applyPaint() {
    if(!enabled || !paint) return;
    const target=editor.getSelection();
    if(!target)return;
    const applying=paint;
    setPaint(null);
    history.cutoff();
    const inline=Object.fromEntries(editorInline.map(key=>[key,applying[key]]));
    const line=Object.fromEntries(editorLines.map(key=>[key,applying[key]]));
    editor.formatLine(target.index,target.length,line,Quill.sources.USER);
    if (target.length) editor.formatText(target.index,target.length,inline,Quill.sources.USER);
    else for(const [key,value] of Object.entries(inline)) editor.format(key,value,Quill.sources.USER);
    history.cutoff();
    message("已应用格式。");
    updateToolbar();
  }

  function insertEmbed(target,key,input) {
    const update=new Delta().retain(target.index).delete(target.length).insert({[key]:input});
    if(key==="divider") update.insert("\n");
    editor.updateContents(update,Quill.sources.USER);
    finishInsert(target.index+(key==="divider"?2:1));
  }

  function finishInsert(index) {
    const day=journalViewDate();
    requestAnimationFrame(()=>{
      if (enabled && host.isConnected && (noteImages ? !$("#notes-view").hidden : day===journalViewDate() && !$("#journal-view").hidden)) {
        editor.setSelection(Math.min(index,editor.getLength()-1),0,Quill.sources.SILENT);
      }
    });
  }

  function insertLink(target, url, caption, replace = false) {
    if(target.length && !replace) {
      editor.formatText(target.index,target.length,"link",url,Quill.sources.USER);
      finishInsert(target.index+target.length);
      return;
    }
    editor.updateContents(new Delta().retain(target.index).delete(target.length).insert(caption,{link:url}),Quill.sources.USER);
    finishInsert(target.index+caption.length);
  }

  function urlValue(value) {
    const text=value.trim();
    if(!text || text.length>2048 || /[\x00-\x20\x7f\\]/.test(text)) throw new Error("请输入完整的 HTTPS、HTTP 或邮箱链接。");
    let url;
    try { url = new URL(text); }
    catch { throw new Error("请输入完整的 HTTPS、HTTP 或邮箱链接。"); }
    if ((["http:","https:"].includes(url.protocol) && url.hostname && !url.username && !url.password)
      || (url.protocol==="mailto:" && !!url.pathname)) return url.href;
    throw new Error("请输入完整的 HTTPS、HTTP 或邮箱链接。");
  }

  function insertContent(kind) {
    if (kind === "link") {
      const target=range();
      const fields=[{name:"url",label:"网址（HTTPS、HTTP 或 mailto）",maxLength:2048}];
      if(!target.length)fields.push({name:"label",label:"显示文字",required:false});
      openForm("插入链接","",fields,async data=>{
        const url=urlValue(data.url);
        insertLink(target,url,data.label?.trim()||url);
      },"插入链接");
    } else if (kind === "cloud") {
      const target=range();
      const choices=files.filter(file=>!file.trashed);
      if (!choices.length) {toast("先在云文件里上传文件，再插入正文。");return;}
      openForm("插入云文件","图片可直接显示，其他文件插入为下载链接。",[
        {name:"file",label:"从云文件选择",options:choices.map(file=>({value:file.id,label:file.name})),value:choices[0].id},
        {name:"mode",label:"插入方式",options:[{value:"link",label:"文件链接"},{value:"image",label:"显示图片"}],value:"link"}
      ],async data=>{
        const file=choices.find(entry=>entry.id===data.file);
        if (!file) throw new Error("请选择云文件。");
        if(data.mode==="image") {
          if(file.kind!=="images")throw new Error("请选一张图片，或使用文件链接。");
          if (noteImages) imageTools.insertCloud(target,file.id);
          else insertEmbed(target,"image","/api/files/"+file.id+"/view");
        } else insertLink(target,"/api/files/"+file.id+"/download",file.name,true);
      },"插入");
    } else if (kind === "table") {
      const target=range();
      selectRange(target);
      if(currentFormats()["code-block"]) {toast("请先退出代码块，再插入表格。");return;}
      table.insertTable(3,3);
    } else if (kind === "divider") {
      insertEmbed(range(),"divider",true);
    } else if (kind === "quote") {
      changeFormat("blockquote",!currentFormats().blockquote);
    } else if (kind === "code") {
      changeFormat("code-block",currentFormats()["code-block"]?false:"plain");
    }
  }

  toolbar.addEventListener("pointerdown",event=>{
    if(event.pointerType==="mouse" && event.target.closest("button[data-action]"))event.preventDefault();
  });
  toolbar.addEventListener("click",event=>{
    const button=event.target.closest("button[data-action]");
    if(button)runCommand(button.dataset.action);
  });
  toolbar.addEventListener("change",event=>{
    const {format:key}=event.target.dataset;
    if(!key || !enabled)return;
    const selected=event.target.value;
    if(key==="insert"){event.target.value="";if(selected)insertContent(selected);}
    else changeFormat(key,selected?(key==="header"?Number(selected):selected):false);
    updateToolbar();
  });

  editor.on("selection-change",selection=>{
    if(selection){savedRange=selection;updateToolbar();updateBubble();}
    else hideBubble();
  });
  editor.on("text-change",()=>{
    if(changing)return;
    const operations=editor.getContents().ops;
    value=operations.length===1 && operations[0].insert==="\n" && !operations[0].attributes
      ? "" : journalDeltaPrefix+JSON.stringify(operations);
    updateLength();
    onChange(value);
    updateToolbar();
    hideBubble();
  });

  function updateLength() {
    const characters=Array.from(journalBodyText(value || "")).length;
    const operations=journalBodyOperations(value||"");
    validLength=characters<=20000 && (!operations || (operations.length<=6000 && value.length-journalDeltaPrefix.length<=240000));
    if (characters >= 18000) {
      count.textContent = characters.toLocaleString("zh-CN")+" / 20,000 字";
    } else if (characters > 0) {
      const minutes = Math.max(1, Math.ceil(characters / 400));
      count.textContent = characters.toLocaleString("zh-CN")+" 字 · 约 "+minutes+" 分钟阅读";
    } else {
      count.textContent = "";
    }
    count.classList.toggle("note-limit",!validLength);
  }

  function formatTimestamp() {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
      timeZone: plannerTimeZone, year:"numeric", month:"2-digit", day:"2-digit",
      hour:"2-digit", minute:"2-digit", hourCycle:"h23"
    }).formatToParts(new Date()).map(p => [p.type, p.value]));
    return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
  }

  editor.root.addEventListener("pointerup",()=>{if(paint)requestAnimationFrame(applyPaint);else requestAnimationFrame(updateBubble);});
  editor.root.addEventListener("keyup",event=>{if (paint && (event.key==="Shift" || event.key==="Enter"))applyPaint();});
  editor.root.addEventListener("keydown",event=>{
    if (!enabled || event.isComposing || event.keyCode === 229) return;
    const mod = event.ctrlKey || event.metaKey;

    // Task toggle: Ctrl/Cmd + Enter
    if (mod && event.key==="Enter") {
      const kind=currentFormats().list;
      if(!isTask(kind))return;
      event.preventDefault();
      changeFormat("list",kind==="checked"?"unchecked":"checked");
      return;
    }

    // Tab / Shift+Tab inside lists for indent/outdent
    if (event.key==="Tab" && !mod && !event.altKey) {
      const fmt = currentFormats();
      if (fmt.list) {
        event.preventDefault();
        changeFormat("indent", event.shiftKey ? "-1" : "+1");
        updateToolbar();
        return;
      }
    }

    // Quick heading & list & link & timestamp shortcuts
    if (mod && !event.altKey) {
      if (!event.shiftKey && /^[0-3]$/.test(event.key)) {
        event.preventDefault();
        const level = Number(event.key);
        changeFormat("header", level === 0 ? false : (currentFormats().header === level ? false : level));
        updateToolbar();
        return;
      }
      if (event.shiftKey && event.code==="Digit7") { event.preventDefault(); runCommand("ordered"); return; }
      if (event.shiftKey && event.code==="Digit8") { event.preventDefault(); runCommand("bullet"); return; }
      if (event.shiftKey && event.code==="Digit9") { event.preventDefault(); runCommand("task"); return; }
      if (event.shiftKey && event.code==="KeyK") { event.preventDefault(); insertContent("link"); return; }
      if (event.shiftKey && event.code==="KeyD") {
        event.preventDefault();
        const target = range();
        const stamp = formatTimestamp();
        editor.updateContents(new Delta().retain(target.index).delete(target.length).insert(stamp), Quill.sources.USER);
        editor.setSelection(target.index + stamp.length, 0, Quill.sources.SILENT);
        return;
      }
    }

    // Markdown real-time shortcuts on Space or Enter at start of line
    if (!mod && !event.altKey && (event.key===" " || event.key==="Enter")) {
      const sel = editor.getSelection();
      if (!sel || sel.length > 0) return;
      const fmt = editor.getFormat(sel.index, 0);
      if (fmt["code-block"]) return;
      const [line, offset] = editor.getLine(sel.index);
      if (!line || offset <= 0 || offset > 6) return;
      const lineStart = sel.index - offset;
      const before = editor.getText(lineStart, offset);
      if (event.key===" ") {
        let applied = false;
        if (/^#{1,3}$/.test(before)) {
          editor.deleteText(lineStart, offset, Quill.sources.USER);
          editor.formatLine(lineStart, 1, "header", before.length, Quill.sources.USER);
          applied = true;
        } else if (before === "-" || before === "*") {
          editor.deleteText(lineStart, offset, Quill.sources.USER);
          editor.formatLine(lineStart, 1, "list", "bullet", Quill.sources.USER);
          applied = true;
        } else if (before === "1.") {
          editor.deleteText(lineStart, offset, Quill.sources.USER);
          editor.formatLine(lineStart, 1, "list", "ordered", Quill.sources.USER);
          applied = true;
        } else if (before === "[]" || before === "[ ]") {
          editor.deleteText(lineStart, offset, Quill.sources.USER);
          editor.formatLine(lineStart, 1, "list", "unchecked", Quill.sources.USER);
          applied = true;
        } else if (before === "[x]" || before === "[X]") {
          editor.deleteText(lineStart, offset, Quill.sources.USER);
          editor.formatLine(lineStart, 1, "list", "checked", Quill.sources.USER);
          applied = true;
        } else if (before === ">") {
          editor.deleteText(lineStart, offset, Quill.sources.USER);
          editor.formatLine(lineStart, 1, "blockquote", true, Quill.sources.USER);
          applied = true;
        }
        if (applied) {
          event.preventDefault();
          editor.setSelection(lineStart, 0, Quill.sources.SILENT);
          updateToolbar();
        }
      } else if (event.key==="Enter") {
        if (before === "---" || before === "***") {
          event.preventDefault();
          editor.deleteText(lineStart, offset, Quill.sources.USER);
          insertEmbed({index: lineStart, length: 0}, "divider", true);
        } else if (before === "```") {
          event.preventDefault();
          editor.deleteText(lineStart, offset, Quill.sources.USER);
          editor.formatLine(lineStart, 1, "code-block", "plain", Quill.sources.USER);
          editor.setSelection(lineStart, 0, Quill.sources.SILENT);
          updateToolbar();
        }
      }
    }
  }, true);
  host.addEventListener("keydown",event=>{if (paint && event.key==="Escape"){event.preventDefault();setPaint(null);}});
  editor.root.addEventListener("paste",event=>{
    if(!event.clipboardData || !enabled)return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (imageTools && imageTools.paste(event.clipboardData)) return;
    const content=event.clipboardData.getData("text/plain").replace(/\r\n?/g,"\n").replace(/\u0000/g,"");
    if(!content)return;
    const target=range();
    // Pasting a URL over selected text turns selection into a hyperlink
    if (target.length > 0 && !content.includes("\n")) {
      try {
        const href = urlValue(content);
        insertLink(target, href, "", false);
        message("已为选中文字添加链接");
        return;
      } catch {}
    }
    const allowed=Math.max(0,20000-editor.getLength()+target.length+1);
    if(!allowed){message("正文已达到 20,000 字上限。");return;}
    const clipped=Array.from(content).slice(0,allowed).join("");
    editor.updateContents(new Delta().retain(target.index).delete(target.length).insert(clipped),Quill.sources.USER);
    editor.setSelection(target.index+clipped.length,0,Quill.sources.SILENT);
  }, true);

  updateToolbar();
  return {
    assistanceSnapshot() {
      const target = range();
      const maxIndex = editor.getLength() - 1;
      target.length = Math.min(target.length,maxIndex-target.index);
      const selection = editor.getText(target.index,target.length);
      const original = JSON.stringify(editor.getContents().ops);
      const embedded = editor.getContents(target.index,target.length).ops.some(op=>typeof op.insert!=="string");
      return {
        selection,
        apply(text,replace) {
          if (!enabled || original!==JSON.stringify(editor.getContents().ops))
            throw new Error("正文已有改动。请重新打开写作助手，或复制回复后手动粘贴。");
          if (replace && embedded) throw new Error("选区含图片或分隔线，请缩小选区再替换。");
          const length = replace ? target.length : 0;
          const index = replace ? target.index : target.index + target.length;
          if (editor.getLength()-1-length+text.length>20000) throw new Error("插入后正文会超过 20,000 字。");
          if (text.includes("\n") && editor.getFormat(index,Math.max(1,length)).table)
            throw new Error("表格中的多行内容请复制后手动粘贴。");
          history.cutoff();
          editor.updateContents(new Delta().retain(index).delete(length).insert(text),Quill.sources.USER);
          history.cutoff();
          editor.setSelection(index+text.length,0,Quill.sources.SILENT);
        }
      };
    },
    get validLength() {return validLength;},
    get pendingImages() {return imageTools?.pending || false;},
    focus() { editor.focus(); },
    dispose() { imageTools?.dispose(); },
    setEnabled(available) {
      if (enabled===available)return;
      enabled=available;
      editor.enable(available);
      toolbar.querySelectorAll("button, select").forEach(control=>{control.disabled=!available;});
      if(!available){setPaint(null);hideBubble();}
      updateToolbar();
    },
    setValue(next) {
      if(next===value)return;
      changing=true;
      value=next;
      savedRange={index:0,length:0};
      hideBubble();
      toggleExtra(false);
      const operations=journalBodyOperations(next);
      if(operations) editor.setContents(new Delta(operations),Quill.sources.SILENT);
      else editor.setText(next,Quill.sources.SILENT);
      imageTools?.refresh();
      changing=false;
      setPaint(null);
      history.clear();
      updateLength();
      updateToolbar();
    }
  };
}
