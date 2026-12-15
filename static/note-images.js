"use strict";

const noteImageWidths = [25,50,75,100];
const noteImageSource = /^\/api\/files\/[a-f0-9]{32}\/view$/;
const noteImageTypes = {"image/png":"png","image/jpeg":"jpg","image/webp":"webp","image/gif":"gif"};

function registerNoteImageFormat(Quill) {
  const BlockEmbed = Quill.import("blots/block/embed");
  class WorkspaceNoteImage extends BlockEmbed {
    static create(value) {
      const figure = super.create();
      figure.contentEditable = "false";
      figure.dataset.align = ["left","center","right"].includes(value?.align) ? value.align : "center";
      figure.dataset.width = noteImageWidths.includes(value?.width) ? value.width : 100;
      const image = el("img");
      image.alt = "笔记图片";
      image.decoding = "async";
      image.loading = "lazy";
      image.draggable = false;
      if (typeof value?.src==="string" && noteImageSource.test(value.src)) image.src = value.src;
      figure.append(image);
      return figure;
    }
    static value(figure) {
      return {
        src:$("img",figure).getAttribute("src"),
        align:figure.dataset.align,
        width:Number(figure.dataset.width)
      };
    }
  }
  WorkspaceNoteImage.blotName = "noteImage";
  WorkspaceNoteImage.tagName = "FIGURE";
  WorkspaceNoteImage.className = "workspace-note-image";
  Quill.register(WorkspaceNoteImage,true);
}

function installNoteImages(editor,toolbar,getRange,onChange=()=>{}) {
  const Delta = Quill.import("delta");
  const format = Quill.import("formats/noteImage");
  const queue = new Set();
  let selected = null;
  let pickingAt = 0;
  let running = false;
  let disposed = false;
  const fileInput = el("input");
  fileInput.type = "file";
  fileInput.multiple = true;
  fileInput.accept = Object.keys(noteImageTypes).join(",");
  fileInput.hidden = true;
  const picker = iconButton("image","插入本地图片",()=>{
    pickingAt = getRange().index;
    fileInput.click();
  },"note-tool");
  const primary = $(".note-toolbar-primary",toolbar);
  primary.insertBefore(picker,$("button[aria-expanded]",primary));
  primary.append(fileInput);

  const tools = el("div","note-image-tools");
  tools.setAttribute("role","group");
  tools.setAttribute("aria-label","图片排版");
  tools.hidden = true;
  const label = el("span","note-image-tools-label","图片");
  const buttons = [
    ["left","靠左","align-left"],["center","居中","align-center"],["right","靠右","align-right"]
  ].map(([alignment,title,symbol])=>{
    const button = iconButton(symbol,title,()=>formatSelected({align:alignment}));
    button.dataset.imageAlign = alignment;
    return button;
  });
  const width = el("select");
  width.setAttribute("aria-label","图片宽度");
  for (const percentage of noteImageWidths) {
    const choice = el("option",null,percentage+"%");
    choice.value = String(percentage);
    width.append(choice);
  }
  width.addEventListener("change",()=>formatSelected({width:Number(width.value)}));
  const removeImage = iconButton("trash","移除图片",()=>{
    if (selected) removeSelected(selected);
  });
  tools.append(label,...buttons,width,removeImage);
  const uploads = el("div","note-image-uploads");
  uploads.setAttribute("aria-live","polite");
  uploads.hidden = true;
  toolbar.append(uploads);
  const host = toolbar.parentElement;
  host.append(tools);
  const listeners = new AbortController();

  function positionTools() {
    if (!selected) return;
    const image = $("img",selected).getBoundingClientRect();
    const frame = host.getBoundingClientRect();
    const panel = host.closest(".note-reading")?.getBoundingClientRect();
    const surfaceTop = Math.max(panel?.top || 0,toolbar.getBoundingClientRect().bottom);
    const edge = Math.min(panel?.bottom || innerHeight,innerHeight);
    tools.style.visibility = image.bottom>surfaceTop && image.top<edge ? "visible" : "hidden";
    tools.style.left = Math.max(6,Math.min(image.left-frame.left+6,frame.width-tools.offsetWidth-6))+"px";
    tools.style.top = Math.max(surfaceTop-frame.top+4,image.top-frame.top+6)+"px";
  }
  host.closest(".note-reading")?.addEventListener("scroll",positionTools,{passive:true,signal:listeners.signal});
  window.addEventListener("resize",positionTools,{passive:true,signal:listeners.signal});

  function showSelection(figure) {
    selected?.classList.remove("image-selected");
    selected = figure;
    tools.hidden = !figure;
    if (!figure) return;
    figure.classList.add("image-selected");
    const value = format.value(figure);
    for (const button of buttons) button.setAttribute("aria-pressed",String(button.dataset.imageAlign===value.align));
    width.value = String(value.width);
    positionTools();
  }

  function refreshImages() {
    for (const figure of $$(".workspace-note-image",editor.root)) figure.tabIndex = 0;
    if (selected && !editor.root.contains(selected)) showSelection(null);
  }

  function formatSelected(changes) {
    if (!selected || !editor.root.contains(selected)) return;
    const index = editor.getIndex(Quill.find(selected));
    const value = {...format.value(selected),...changes};
    const update = new Delta().retain(index).delete(1).insert({noteImage:value});
    editor.updateContents(update,Quill.sources.USER);
    const figure = $$(".workspace-note-image",editor.root).find(node=>editor.getIndex(Quill.find(node))===index);
    showSelection(figure || null);
  }

  function removeSelected(figure) {
    const index = editor.getIndex(Quill.find(figure));
    editor.deleteText(index,1,Quill.sources.USER);
    editor.setSelection(Math.min(index,editor.getLength()-1),0,Quill.sources.SILENT);
  }

  function insertAt(index,fileId) {
    const position = Math.max(0,Math.min(index,editor.getLength()-1));
    const noteImage = {src:"/api/files/"+fileId+"/view",align:"center",width:100};
    editor.updateContents(new Delta().retain(position).insert({noteImage}),Quill.sources.USER);
  }

  function fileExtension(file) {
    if (noteImageTypes[file.type]) return noteImageTypes[file.type];
    if (file.type && file.type!=="application/octet-stream") return "";
    return /\.(png|jpe?g|webp|gif)$/i.exec(file.name)?.[1].toLowerCase() || "";
  }

  function renderUploads() {
    uploads.hidden = queue.size===0;
    const rows = [];
    const pending = [...queue].filter(item=>!item.error).length;
    if (pending) {
      const status = queue.values().next().value.error ? "等待上传" : "正在上传";
      rows.push(el("p",null,status+" "+pending+" 张图片…"));
    }
    for (const task of queue) {
      if (!task.error) continue;
      const row = el("div","note-upload-error");
      const description = el("span",null,task.file.name+" · "+task.error);
      const retry = el("button","text-button","重试");
      retry.type = "button";
      retry.addEventListener("click",()=>{
        task.error = "";
        renderUploads();
        void runQueue();
      });
      const remove = iconButton("x","移除失败的图片 "+task.file.name,()=>{
        queue.delete(task);
        renderUploads();
        void runQueue();
      });
      row.append(description,retry,remove);
      rows.push(row);
    }
    uploads.replaceChildren(...rows);
    onChange();
  }

  async function runQueue() {
    if (disposed || running) return;
    running = true;
    let uploaded = false;
    try {
      while (queue.size && !disposed) {
        const task = queue.values().next().value;
        if (task.error) break;
        const body = new FormData();
        const extension = fileExtension(task.file);
        const name = /\.(png|jpe?g|webp|gif)$/i.test(task.file.name) ?
          task.file.name : "笔记图片-"+Date.now()+"."+extension;
        body.append("file",task.file,name);
        body.append("folder","root");
        task.request = new AbortController();
        try {
          const result = await api("/upload",{method:"POST",body,signal:task.request.signal});
          if (disposed) break;
          queue.delete(task);
          uploaded = true;
          files = [result.file,...files.filter(file=>file.id!==result.file.id)];
          insertAt(task.index,result.file.id);
        } catch(error) {
          if (disposed) break;
          task.error = error.message || "上传失败";
        }
        renderUploads();
      }
    } finally {
      running = false;
      if (uploaded && !disposed) void refresh();
    }
  }

  function enqueue(imageFiles,index) {
    for (const file of imageFiles) {
      if (fileExtension(file)) queue.add({file,index,error:""});
      else toast("图片支持 PNG、JPEG、WebP 和 GIF");
    }
    renderUploads();
    void runQueue();
  }

  fileInput.addEventListener("change",()=>{
    enqueue([...fileInput.files],pickingAt);
    fileInput.value = "";
  });
  editor.on("text-change",change=>{
    pickingAt = change.transformPosition(pickingAt);
    for (const task of queue) task.index = change.transformPosition(task.index);
    refreshImages();
  });
  editor.root.addEventListener("click",event=>{
    showSelection(event.target.closest(".workspace-note-image"));
  });
  editor.root.addEventListener("focusin",event=>{
    if (event.target.matches(".workspace-note-image")) showSelection(event.target);
  });
  editor.root.addEventListener("keydown",event=>{
    if (!event.target.matches(".workspace-note-image") || !["Backspace","Delete"].includes(event.key)) return;
    event.preventDefault();
    removeSelected(event.target);
  });
  editor.root.addEventListener("dragover",event=>{
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    editor.root.classList.add("note-drop-target");
  });
  editor.root.addEventListener("dragleave",event=>{
    if (!editor.root.contains(event.relatedTarget)) editor.root.classList.remove("note-drop-target");
  });
  editor.root.addEventListener("drop",event=>{
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    event.stopPropagation();
    editor.root.classList.remove("note-drop-target");
    const point = document.caretPositionFromPoint?.(event.clientX,event.clientY);
    const fallback = !point && document.caretRangeFromPoint?.(event.clientX,event.clientY);
    const node = point?.offsetNode || fallback?.startContainer;
    const offset = point?.offset ?? fallback?.startOffset ?? 0;
    const blot = node && editor.root.contains(node) ? Quill.find(node,true) : null;
    const index = blot && blot!==editor.scroll ?
      editor.getIndex(blot) + (node.nodeType===Node.TEXT_NODE ? offset : 0) : getRange().index;
    enqueue([...event.dataTransfer.files],index);
  });
  return {
    get pending() { return queue.size>0; },
    paste(data) {
      const images = [...(data.items || [])].filter(item=>item.kind==="file" && item.type.startsWith("image/"))
        .map(item=>item.getAsFile()).filter(Boolean);
      const imageFiles = images.length ? images : [...data.files].filter(file=>file.type.startsWith("image/"));
      if (!imageFiles.length) return false;
      enqueue(imageFiles,getRange().index);
      return true;
    },
    insertCloud(target,id) { insertAt(target.index,id); },
    refresh:refreshImages,
    dispose() {
      disposed = true;
      listeners.abort();
      for (const task of queue) task.request?.abort();
      queue.clear();
    }
  };
}
