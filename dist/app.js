import { analyzeImage } from "./vision.js";
import { reviewRegions, buildConnections } from "./engine.js";

const $ = id => document.getElementById(id);
const state = {image:null,name:"",isSample:true,sample:"workday",objectUrl:null,clues:[],manual:[],covered:new Set(),selected:null,view:"original",drawing:false,drag:null,engines:[],scanning:false,controller:null,scanToken:0,scanNumber:0,scanned:false,lastScanNote:"",manualCounter:0,dragDepth:0,loading:false};
const COLORS = {mask:"#111f2e"};
const CATEGORY_NAMES = {email:"Email",phone:"Phone",address:"Address",location:"Location",face:"Face",qr:"QR code",name:"Name",identity:"Identity",workplace:"Work",organization:"Organization",time:"Time",date:"Date",manual:"Your cover"};
const arr=value=>Array.isArray(value)?value:[];
const text=value=>typeof value==="string"?value:value==null?"":typeof value==="number"?String(value):Array.isArray(value)?value.map(text).filter(Boolean).join("; "):text(value.message||value.text||value.description||"");
const node=(tag,className,content)=>{const element=document.createElement(tag);if(className)element.className=className;if(content!==undefined)element.textContent=text(content);return element;};
const clamp=(value,min=0,max=1)=>Math.min(max,Math.max(min,value));
function normalizeBox(box){if(!box||![box.x,box.y,box.w,box.h].every(value=>typeof value==="number"&&Number.isFinite(value)))return null;const x=clamp(box.x),y=clamp(box.y),w=clamp(box.w,0,1-x),h=clamp(box.h,0,1-y);return w>0&&h>0?{x,y,w,h}:null;}
function expandBox(box,padding=.003){const x=clamp(box.x-padding),y=clamp(box.y-padding);return{x,y,w:Math.min(1,box.x+box.w+padding)-x,h:Math.min(1,box.y+box.h+padding)-y};}
function contains(outer,inner){return outer.x<=inner.x&&outer.y<=inner.y&&outer.x+outer.w>=inner.x+inner.w&&outer.y+outer.h>=inner.y+inner.h;}
function categoryName(clue){return CATEGORY_NAMES[clue.category]||text(clue.category).replace(/_/g," ")||"Detail";}
function notice(message,error=false){$("notice").textContent=message;$("notice").className=`notice${error?" error":""}`;$("notice").hidden=!message;}
function allMasks(){return[...state.clues.filter(clue=>state.covered.has(clue.id)).map(clue=>expandBox(clue.bbox)),...state.manual.map(clue=>clue.bbox)];}
function coveredIds(){const masks=allMasks();return state.clues.filter(clue=>state.covered.has(clue.id)||masks.some(mask=>contains(mask,clue.bbox))).map(clue=>clue.id);}
function hasMasks(){return allMasks().length>0;}
function updateControls(){
  const available=Boolean(state.image)&&!state.loading;
  $("scan-photo").disabled=!available||state.scanning;
  $("scan-button-label").textContent=state.scanning?"Taking a closer look…":state.scanned?"Scan original again":"Reveal the details";
  $("rescan-photo").disabled=!available||state.scanning||!hasMasks();
  $("download-photo").disabled=!available||state.scanning||!hasMasks();
  $("download-summary").disabled=!state.scanned;
  $("draw-mask").disabled=!available||state.scanning;
  $("add-keyboard-cover").disabled=!available||state.scanning;
  $("undo-mask").disabled=!state.manual.length||state.scanning;
  $("reset-photo").disabled=!available||state.scanning||(!state.scanned&&!hasMasks());
  $("cover-all").disabled=!state.clues.length||state.scanning;
  $("view-original").disabled=!available;
  $("view-protected").disabled=!available;
  $("scan-progress").hidden=!state.scanning;
  const covered=coveredIds();
  $("flagged-count").textContent=String(state.clues.length);
  $("covered-count").textContent=String(covered.length);
  $("clue-stats").hidden=!state.scanned;
  $("cover-count-badge").textContent=String(allMasks().length);
  $("cover-count-badge").hidden=!hasMasks();
  $("cover-all").textContent=state.clues.length&&state.covered.size===state.clues.length?"Uncover suggestions":"Cover all suggestions";
  $("preview-caption").textContent=state.drawing?"Draw a solid cover on the photo":state.view==="original"?"Original preview · covers are hidden in this view":hasMasks()?`${allMasks().length} opaque cover${allMasks().length===1?"":"s"} · ${covered.length} of ${state.clues.length} flagged details covered`:"Protected preview · no covers selected";
  $("share-description").textContent=hasMasks()?`${allMasks().length} opaque cover${allMasks().length===1?"":"s"} will be drawn into a new PNG.`:"Cover a suggestion or draw your own cover to enable download.";
  $("sample-label").textContent=state.isSample?"Fictional sample · no real personal details":"Your image · processed in this browser";
  $("view-original").classList.toggle("active",state.view==="original");$("view-protected").classList.toggle("active",state.view==="protected");
  $("view-original").setAttribute("aria-pressed",String(state.view==="original"));$("view-protected").setAttribute("aria-pressed",String(state.view==="protected"));
  $("draw-mask").classList.toggle("active",state.drawing);$("draw-mask").setAttribute("aria-pressed",String(state.drawing));
  $("draw-surface").hidden=!state.drawing;$("drawing-hint").hidden=!state.drawing;
  $("sample-workday").classList.toggle("active",state.isSample&&state.sample==="workday");$("sample-weekend").classList.toggle("active",state.isSample&&state.sample==="weekend");
}
function renderCanvas(canvas=$("photo-canvas"),protectedView=state.view==="protected"){
  if(!state.image)return;
  const width=state.image.naturalWidth,height=state.image.naturalHeight;
  if(canvas.width!==width)canvas.width=width;if(canvas.height!==height)canvas.height=height;
  const context=canvas.getContext("2d");context.clearRect(0,0,width,height);context.drawImage(state.image,0,0);
  if(protectedView){context.fillStyle=COLORS.mask;allMasks().forEach(box=>context.fillRect(Math.floor(box.x*width),Math.floor(box.y*height),Math.ceil(box.w*width)+1,Math.ceil(box.h*height)+1));}
}
function fitPhotoFrame(){
  if(!state.image)return;
  const viewport=$("drop-zone"),style=getComputedStyle(viewport);
  const available=viewport.clientWidth-parseFloat(style.paddingLeft||0)-parseFloat(style.paddingRight||0);
  const ratio=state.image.naturalWidth/state.image.naturalHeight;
  const maxHeight=Math.min(660,Math.max(300,window.innerHeight*.62));
  $("photo-frame").style.width=`${Math.max(1,Math.min(available,state.image.naturalWidth,maxHeight*ratio))}px`;
}
function setView(view){state.view=view;updateControls();renderCanvas();}
function positionElement(element,box){element.style.left=`${box.x*100}%`;element.style.top=`${box.y*100}%`;element.style.width=`${box.w*100}%`;element.style.height=`${box.h*100}%`;}
function selectClue(id,focusBox=false){state.selected=id;renderOverlay();$("clue-list").querySelectorAll(".clue-card").forEach(card=>card.classList.toggle("selected",card.dataset.clueId===id));if(focusBox){const selected=[...$("region-overlay").querySelectorAll("button")].find(button=>button.dataset.clueId===id);selected?.focus({preventScroll:true});if(selected){const rect=selected.getBoundingClientRect();if(rect.top<0||rect.bottom>window.innerHeight)selected.scrollIntoView({block:"center",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});}}}
function renderOverlay(){
  const overlay=$("region-overlay");overlay.replaceChildren();const covered=new Set(coveredIds());
  [...state.clues,...state.manual].forEach(clue=>{
    const manual=clue.id.startsWith("manual-"),button=node("button",`region-box${covered.has(clue.id)?" covered":""}${manual?" manual":""}${state.selected===clue.id?" selected":""}`);button.type="button";button.dataset.clueId=clue.id;positionElement(button,clue.bbox);button.setAttribute("aria-label",`${manual?clue.title:categoryName(clue)}: ${manual?"opaque cover":covered.has(clue.id)?"covered":"not covered"}. Select to inspect.`);button.title=manual?"Use arrow keys to move, Shift to move faster, Delete to remove.":text(clue.title);
    button.append(node("span","region-box-label",manual?clue.title:categoryName(clue)));button.addEventListener("click",()=>selectClue(clue.id));button.addEventListener("focus",()=>{state.selected=clue.id;button.classList.add("selected");$("clue-list").querySelectorAll(".clue-card").forEach(card=>card.classList.toggle("selected",card.dataset.clueId===clue.id));});
    if(manual)button.addEventListener("keydown",event=>moveManualWithKeyboard(event,clue));overlay.append(button);
  });
}
function toggleCover(id){if(state.scanning)return;const clue=state.clues.find(item=>item.id===id);if(!clue)return;if(state.covered.has(id))state.covered.delete(id);else state.covered.add(id);state.selected=id;state.view="protected";renderAll();}
function renderClues(){
  const list=$("clue-list");list.replaceChildren();const covered=new Set(coveredIds());
  if(!state.scanned){const empty=node("div","scan-empty");const mark=node("div","scan-empty-mark");mark.append(node("i",""),node("i",""),node("i",""));empty.append(mark,node("p","","The details appear here after a real AI scan."),node("span","","No prewritten detections."));list.append(empty);return;}
  if(!state.clues.length){const empty=node("div","scan-empty");empty.append(node("p","","No details were flagged by this scan."),node("span","","That does not mean the image is private. Review it yourself and use a manual cover if needed."));list.append(empty);}
  state.clues.forEach(clue=>{
    const isCovered=covered.has(clue.id),card=node("article",`clue-card${isCovered?" covered":""}${state.selected===clue.id?" selected":""}`);card.dataset.clueId=clue.id;
    const top=node("div","clue-card-topline"),icon=node("span","clue-card-icon",clue.category==="face"?"○":clue.category==="email"?"@":clue.category==="qr"?"▦":"•");icon.setAttribute("aria-hidden","true");top.append(icon);
    const title=node("button","clue-title-button");title.type="button";title.append(node("strong","",clue.title||categoryName(clue)),node("span","",clue.basis==="contextual"?"Context clue · review the interpretation":"Visible detail"));title.addEventListener("click",()=>selectClue(clue.id,true));top.append(title);
    const label=node("label","cover-checkbox"),checkbox=node("input","");checkbox.type="checkbox";checkbox.checked=isCovered;checkbox.disabled=state.scanning;checkbox.setAttribute("aria-label",`${isCovered?"Uncover":"Cover"} ${text(clue.title)||categoryName(clue)}`);checkbox.addEventListener("change",()=>{
      if(isCovered&&!state.covered.has(clue.id)){notice("This detail is inside another cover. Uncover the overlapping suggestion, or move/remove its manual cover, to reveal it.");renderAll();return;}toggleCover(clue.id);
    });label.append(checkbox);top.append(label);card.append(top,node("p","clue-detail",clue.detail));
    const status=node("div","clue-state"),statusText=node("span",isCovered?"covered-label":"");statusText.append(node("i","tiny-dot"),document.createTextNode(isCovered?"Covered":"Still visible"));status.append(statusText,node("span","",categoryName(clue)));card.append(status);
    if(clue.evidence){const details=node("details","clue-evidence");details.append(node("summary","","What the scan read"),node("blockquote","",clue.evidence));if(clue.contextEvidence)details.append(node("p","context-label","Nearby context used for this suggestion"),node("blockquote","",clue.contextEvidence));card.append(details);}
    list.append(card);
  });
}
function renderManual(){
  $("manual-section").hidden=!state.manual.length;$("manual-count").textContent=String(state.manual.length);const list=$("manual-list");list.replaceChildren();
  state.manual.forEach(clue=>{const row=node("div","manual-row"),select=node("button","manual-select",clue.title),remove=node("button","remove-manual","×");select.type="button";remove.type="button";select.addEventListener("click",()=>selectClue(clue.id,true));remove.setAttribute("aria-label",`Remove ${clue.title}`);remove.disabled=state.scanning;remove.addEventListener("click",()=>removeManual(clue.id));row.append(select,remove);list.append(row);});
}
function renderConnections(){
  const section=$("connections-section"),list=$("connection-list");section.hidden=!state.scanned;list.replaceChildren();
  let connections=[];try{connections=arr(buildConnections(state.clues,coveredIds()));}catch(error){list.append(node("p","connections-intro","Combined-clue review is unavailable. Individual details still need your review."));return;}
  if(!connections.length){list.append(node("p","connections-intro","No combined disclosure was flagged. Individual details may still reveal something you want to keep private."));return;}
  connections.forEach(connection=>{
    const status=["visible","partially_covered","covered"].includes(connection.status)?connection.status:"visible",card=node("article",`connection-card ${status}`);card.append(node("h4","",connection.title),node("p","",connection.explanation));const sources=node("div","connection-sources"),covered=new Set(coveredIds());
    arr(connection.clueIds).forEach((id,index)=>{const clue=state.clues.find(item=>item.id===id);if(!clue)return;if(index)sources.append(node("i","connection-link"));const button=node("button",`connection-clue${covered.has(id)?" covered":""}`,categoryName(clue));button.type="button";button.addEventListener("click",()=>selectClue(id,true));sources.append(button);});
    card.append(sources,node("span","connection-status",status==="covered"?"These supporting clues are covered.":status==="partially_covered"?"Some supporting clues remain visible.":"Supported by the visible clues above."));list.append(card);
  });
}
function renderAll(){updateControls();renderCanvas();renderOverlay();renderClues();renderManual();renderConnections();}
function setDrawing(enabled){state.drawing=enabled;state.drag=null;$("draw-preview").hidden=true;if(enabled)state.view="protected";updateControls();renderCanvas();}
function removeManual(id){state.manual=state.manual.filter(clue=>clue.id!==id);if(state.selected===id)state.selected=null;renderAll();}
function addManual(box){const id=`manual-${++state.manualCounter}`;state.manual.push({id,category:"manual",title:`Manual cover ${state.manualCounter}`,detail:"Area selected by you.",bbox:box,regionIds:[],evidence:"Manually selected area",priority:"high",basis:"direct"});state.selected=id;state.view="protected";renderAll();}
function moveManualWithKeyboard(event,clue){
  if(state.scanning)return;if(event.key==="Delete"||event.key==="Backspace"){event.preventDefault();removeManual(clue.id);return;}
  const movement={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];if(!movement)return;event.preventDefault();const step=event.shiftKey?.02:.005;clue.bbox.x=clamp(clue.bbox.x+movement[0]*step,0,1-clue.bbox.w);clue.bbox.y=clamp(clue.bbox.y+movement[1]*step,0,1-clue.bbox.h);renderCanvas();positionElement(event.currentTarget,clue.bbox);updateControls();renderClues();renderConnections();
}
function pointerPoint(event){const rect=$("draw-surface").getBoundingClientRect();return{x:clamp((event.clientX-rect.left)/rect.width),y:clamp((event.clientY-rect.top)/rect.height)};}
function dragBox(start,end){return{x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),w:Math.abs(start.x-end.x),h:Math.abs(start.y-end.y)};}
function stopScan(){state.controller?.abort();state.scanToken+=1;state.scanning=false;state.controller=null;updateControls();renderClues();notice("Scan stopped. Your image and covers are unchanged.");}
function cleanForNewPhoto(invalidate=true){state.controller?.abort();if(invalidate)state.scanToken+=1;state.scanning=false;state.clues=[];state.manual=[];state.covered.clear();state.selected=null;state.scanned=false;state.scanNumber=0;state.engines=[];state.lastScanNote="";state.manualCounter=0;state.view="original";state.drawing=false;$("engine-status").hidden=true;}
function loadImage(url){return new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error("This image could not be opened. Choose a JPG, PNG or WEBP."));image.src=url;});}
async function openImage(url,name,isSample,sampleName=""){
  state.controller?.abort();state.scanToken+=1;state.scanning=false;const token=state.scanToken;state.loading=true;notice("");updateControls();renderClues();$("photo-meta").textContent="Opening image…";
  try{const image=await loadImage(url);if(token!==state.scanToken){if(!isSample)URL.revokeObjectURL(url);return;}if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>40000000)throw new Error("This image is too large to edit comfortably. Resize it below 40 megapixels and try again.");cleanForNewPhoto(false);if(state.objectUrl){URL.revokeObjectURL(state.objectUrl);state.objectUrl=null;}state.image=image;state.name=name;state.isSample=isSample;state.sample=sampleName;if(!isSample)state.objectUrl=url;$("photo-heading").textContent=name;$("photo-meta").textContent=`${image.naturalWidth} × ${image.naturalHeight} · ${isSample?"fictional sample":"loaded on your device"}`;$("photo-frame").hidden=false;$("photo-empty").hidden=true;fitPhotoFrame();renderAll();}
  catch(error){if(!isSample)URL.revokeObjectURL(url);if(token===state.scanToken){notice(error.message,true);$("photo-meta").textContent="Choose another image or try a sample.";if(!state.image){$("photo-frame").hidden=true;$("photo-empty").hidden=false;}}}
  finally{if(token===state.scanToken){state.loading=false;updateControls();}}
}
function openFile(file){if(!file)return;if(!["image/jpeg","image/png","image/webp"].includes(file.type)){notice("Choose a JPG, PNG or WEBP image.",true);return;}if(file.size>12*1024*1024){notice("This photo is larger than 12 MB. Resize or compress it, then try again.",true);return;}openImage(URL.createObjectURL(file),file.name,false);}
function intersectionOverUnion(first,second){const left=Math.max(first.x,second.x),top=Math.max(first.y,second.y),right=Math.min(first.x+first.w,second.x+second.w),bottom=Math.min(first.y+first.h,second.y+second.h),intersection=Math.max(0,right-left)*Math.max(0,bottom-top);return intersection/(first.w*first.h+second.w*second.h-intersection||1);}
function mergeClues(fresh,protectedScan){
  if(!state.scanned){state.clues=fresh.map(clue=>({...clue,id:`scan${state.scanNumber}-${clue.id}`}));return;}
  fresh.forEach(clue=>{const existing=state.clues.find(previous=>previous.category===clue.category&&intersectionOverUnion(previous.bbox,clue.bbox)>.35);if(!existing)state.clues.push({...clue,id:`scan${state.scanNumber}-${clue.id}`});});
}
function progressLabel(progress){if(typeof progress==="string")return progress;const status=text(progress?.message||progress?.status||progress?.stage);if(/load|download|initial/i.test(status))return"Getting the on-device AI ready…";if(/face/i.test(status))return"Looking for faces…";if(/recogniz|text|ocr/i.test(status))return"Reading the visible text…";return status||"Taking a closer look…";}
function renderEngineStatus(){
  const container=$("engine-status");container.replaceChildren();container.hidden=false;
  const failed=state.engines.filter(engine=>!["ok","success","complete","completed","ready","fulfilled"].includes(text(engine.status).toLowerCase()));
  container.append(node("p","coverage-note","Checks English text and faces. Visual landmarks, non-English text and QR contents still need your review."));
  if(failed.length){container.append(node("p","partial","This scan is incomplete. Some AI checks did not finish; there is no hidden fallback result."));const list=node("ul","");failed.forEach(engine=>list.append(node("li","",`${text(engine.name)||"AI check"}: ${text(engine.error)||text(engine.status)||"unavailable"}`)));container.append(list);}
  if(state.lastScanNote)container.append(node("p","",state.lastScanNote));
}
async function scan(protectedScan=false){
  if(!state.image||state.scanning||state.loading)return;setDrawing(false);state.scanning=true;state.controller=new AbortController();const token=++state.scanToken;notice("");$("scan-progress-label").textContent="Getting the on-device AI ready…";updateControls();renderClues();
  try{
    let image=state.image;if(protectedScan){const canvas=document.createElement("canvas");renderCanvas(canvas,true);image=await loadImage(canvas.toDataURL("image/png"));}
    if(token!==state.scanToken)return;
    const result=await analyzeImage(image,progress=>{if(token===state.scanToken)$("scan-progress-label").textContent=progressLabel(progress);},{signal:state.controller.signal});
    if(token!==state.scanToken)return;
    if(!result||!Array.isArray(result.regions))throw new Error("The scan did not return usable detections. Your covers are unchanged.");
    const reviewed=reviewRegions(result.regions,{width:result.width||image.naturalWidth,height:result.height||image.naturalHeight});
    const fresh=arr(reviewed.clues).map(clue=>({...clue,bbox:normalizeBox(clue.bbox)})).filter(clue=>clue.bbox&&typeof clue.id==="string");
    state.scanNumber+=1;mergeClues(fresh,protectedScan);if(!protectedScan)state.covered=new Set([...state.covered].filter(id=>state.clues.some(clue=>clue.id===id)));
    const earlierScan=state.scanned;state.scanned=true;state.engines=arr(result.engines);state.lastScanNote=protectedScan?`Re-scan found ${fresh.length} remaining detail${fresh.length===1?"":"s"}. Earlier flagged details are retained for your review.`:`${fresh.length} detail${fresh.length===1?"":"s"} flagged in this scan.${earlierScan?" Earlier flags and covers are retained.":""} Inspect each suggestion and the rest of the image.`;renderEngineStatus();renderAll();
  }catch(error){if(token===state.scanToken){if(error.name==="AbortError")notice("Scan stopped. Your image and covers are unchanged.");else notice(text(error.message)||"The scan could not finish. Your image and covers are unchanged.",true);}}
  finally{if(token===state.scanToken){state.scanning=false;state.controller=null;updateControls();renderClues();}}
}
function download(blob,filename){const url=URL.createObjectURL(blob),link=node("a","");link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);}
function downloadPhoto(){if(!state.image||!hasMasks()||state.scanning)return;const canvas=document.createElement("canvas");renderCanvas(canvas,true);canvas.toBlob(blob=>{if(!blob){notice("The PNG could not be created. Try a smaller image.",true);return;}const base=state.name.replace(/\.[^.]+$/,"").replace(/[^a-zA-Z0-9_-]+/g,"-").slice(0,65)||"photo";download(blob,`${base}-protected.png`);notice("A new PNG was downloaded with your opaque covers. Review it before sharing.");},"image/png");}
function downloadSummary(){
  if(!state.scanned)return;const covered=new Set(coveredIds()),counts=new Map();state.clues.forEach(clue=>{const category=categoryName(clue);const count=counts.get(category)||{flagged:0,covered:0};count.flagged+=1;if(covered.has(clue.id))count.covered+=1;counts.set(category,count);});
  const lines=["BeforeYouPost — local review summary",`Created: ${new Date().toISOString()}`,"","The image was processed in the browser. No source image or OCR snippets are included in this summary.","",`Flagged details: ${state.clues.length}`,`Covered flagged details: ${covered.size}`,`Manual opaque covers: ${state.manual.length}`,"",...Array.from(counts,([name,count])=>`${name}: ${count.flagged} flagged; ${count.covered} covered`),"","AI checks:",...state.engines.map(engine=>`${text(engine.name)}: ${text(engine.status)}`),"",state.lastScanNote,"","AI can miss or misread details. Covered clues do not establish that an image is private. Review the exported photo yourself."];
  download(new Blob([lines.join("\n")+"\n"],{type:"text/plain;charset=utf-8"}),"beforeyoupost-review.txt");
}
function reset(){if(state.scanning)return;cleanForNewPhoto();notice("");renderAll();}
function initialize(){
  window.addEventListener("resize",fitPhotoFrame);
  if(typeof ResizeObserver!=="undefined")new ResizeObserver(fitPhotoFrame).observe($("drop-zone"));
  $("open-photo").addEventListener("click",()=>$("file-input").click());$("file-input").addEventListener("change",event=>{openFile(event.target.files?.[0]);event.target.value="";});
  $("sample-workday").addEventListener("click",()=>openImage("./assets/workday.png","Workday · fictional sample",true,"workday"));$("sample-weekend").addEventListener("click",()=>openImage("./assets/weekend.png","Weekend · fictional sample",true,"weekend"));
  $("scan-photo").addEventListener("click",()=>scan(false));$("rescan-photo").addEventListener("click",()=>scan(true));$("stop-scan").addEventListener("click",stopScan);
  $("view-original").addEventListener("click",()=>setView("original"));$("view-protected").addEventListener("click",()=>setView("protected"));$("draw-mask").addEventListener("click",()=>setDrawing(!state.drawing));$("undo-mask").addEventListener("click",()=>{if(state.manual.length)removeManual(state.manual[state.manual.length-1].id);});$("reset-photo").addEventListener("click",reset);
  $("cover-all").addEventListener("click",()=>{if(state.scanning)return;state.covered=state.covered.size===state.clues.length?new Set():new Set(state.clues.map(clue=>clue.id));state.view="protected";renderAll();});
  $("add-keyboard-cover").addEventListener("click",()=>{setDrawing(false);addManual({x:.35,y:.35,w:.3,h:.18});selectClue(state.selected,true);notice("A cover was added at the center. Use arrow keys to move it; Shift moves faster and Delete removes it.");});
  $("download-photo").addEventListener("click",downloadPhoto);$("download-summary").addEventListener("click",downloadSummary);
  $("privacy-info").addEventListener("click",()=>$("privacy-dialog").showModal());$("close-privacy").addEventListener("click",()=>$("privacy-dialog").close());
  document.addEventListener("keydown",event=>{if(event.key==="Escape"&&state.drawing)setDrawing(false);});
  const zone=$("drop-zone");zone.addEventListener("dragenter",event=>{event.preventDefault();state.dragDepth+=1;$("drop-highlight").hidden=false;});zone.addEventListener("dragover",event=>{event.preventDefault();if(event.dataTransfer)event.dataTransfer.dropEffect="copy";});zone.addEventListener("dragleave",event=>{event.preventDefault();state.dragDepth=Math.max(0,state.dragDepth-1);if(!state.dragDepth)$("drop-highlight").hidden=true;});zone.addEventListener("drop",event=>{event.preventDefault();state.dragDepth=0;$("drop-highlight").hidden=true;openFile(event.dataTransfer?.files?.[0]);});
  const surface=$("draw-surface");surface.addEventListener("pointerdown",event=>{if(!state.drawing||state.scanning||(event.pointerType==="mouse"&&event.button!==0))return;event.preventDefault();state.drag={start:pointerPoint(event),pointerId:event.pointerId};surface.setPointerCapture(event.pointerId);positionElement($("draw-preview"),{...state.drag.start,w:0,h:0});$("draw-preview").hidden=false;});
  surface.addEventListener("pointermove",event=>{if(!state.drag||state.drag.pointerId!==event.pointerId)return;positionElement($("draw-preview"),dragBox(state.drag.start,pointerPoint(event)));});
  surface.addEventListener("pointerup",event=>{if(!state.drag||state.drag.pointerId!==event.pointerId)return;const box=dragBox(state.drag.start,pointerPoint(event)),rect=surface.getBoundingClientRect();state.drag=null;$("draw-preview").hidden=true;if(surface.hasPointerCapture(event.pointerId))surface.releasePointerCapture(event.pointerId);if(box.w*rect.width>=5&&box.h*rect.height>=5)addManual(box);});
  surface.addEventListener("pointercancel",()=>{state.drag=null;$("draw-preview").hidden=true;});
  updateControls();openImage("./assets/workday.png","Workday · fictional sample",true,"workday");
}
initialize();
