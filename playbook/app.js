import {parseBoard, buildStyleBoard, validateStyles, buildAsset} from "./asset.js";
import {reviewStylesMarkdown, baseRules} from "./rules.js";
import {simulate} from "./director.js";
import {stages, labels, markerInfo, available, cellName, cellsFor, areaName, moveArea, toggleCell, positionText, point, isActive, place,
  newRule, examples, poolFor, drawRule, validateBoard, warnings, boardSvg, fromScreen, metres} from "./court.js";

const el = id => document.getElementById(id);
const safe = value => String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const icons = {
  open:"M3 18V5h7l3 3h8v3M3 19l3-8h16l-3 8Z",text:"M5 3h10l4 4v14H5zM9 10h6M9 14h6M9 18h4",
  export:"M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",plus:"M12 4v16M4 12h16",
  tree:"M9 3h6v5H9zM3 16h6v5H3zm12 0h6v5h-6zM12 8v4M6 16v-4h12v4",
  help:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3v.1",
  undo:"M9 5 4 10l5 5M4 10h10a6 6 0 0 1 6 6v3",copy:"M9 9h11v12H9zM5 15H3V3h11v2",
  delete:"M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7",play:"M6 4 19 12 6 20Z",
  score:"M3 5h18v14H3zM12 5v14M7 10h1v4M16 10h1v4",save:"M4 3h13l4 4v14H4zM8 3v6h8V3M8 21v-7h9v7",close:"M6 6l12 12M6 18 18 6",
};
for (const node of document.querySelectorAll("[data-icon]")) {
  node.insertAdjacentHTML("afterbegin",`<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[node.dataset.icon]}"/></svg>`);
}

const hosted = document.body.hasAttribute("data-toolbox");
const store = hosted ? "projectt.toolbox.playbook.v1" : "projectt.playbook.board.v4";
const uid = () => crypto.randomUUID();
let source, config, tree, filename, origin, styles, style, fixedStyleId="", draft, baseline, active, drag, timer, trial;
const defaultStyles = rules => [{id:"default",name:"默认球风",rules}];
const stageRules = () => style.rules.filter(item=>item.stage===draft.stage);
const saved = () => style.rules.find(item=>item.id===draft.id);
const dirty = () => JSON.stringify(draft)!==JSON.stringify(baseline);
const withDraft = () => saved() ? style.rules.map(item=>item.id===draft.id?draft:item) : [...style.rules,draft];
function validateLibrary(groups,fixed) {
  validateStyles(groups,fixed);
  validateBoard(groups.flatMap(group=>group.rules),config);
}
const percent = value => `${Number((value*100).toFixed(2))}%`;
const levelName = value => config.levels.find(row=>row.id===value)?.name ?? "不限";
const diffText = value => value===999?"不限":`${value>0?"+":""}${value}`;
const describeCell = (rule,name) => areaName(rule,name,true);
function textRule(rule) {
  const conditions = ["goal","score","direction","timing"].filter(key=>rule[key]).map(key=>labels[key][rule[key]]);
  if (rule.level) conditions.push(levelName(rule.level));
  if (rule.targetDiff!==999) conditions.push(`目标分差 ${diffText(rule.targetDiff)}`);
  if (rule.side) conditions.push(labels.side[rule.side].split(" · ")[0]);
  for(const key of ["player","bounce"]) {
    const cells=cellsFor(rule,key);
    if(cells.length) conditions.push(`${key==="player"?"玩家在":"来球落在"} ${areaName(rule,key)}${cells.length>1?" 中任一格":""}`);
  }
  const then = [];
  if (rule.stage!=="return") then.push(rule.move?`移至${positionText(rule,"move")}`:"原地等待");
  if (rule.stage!=="receive") {
    then.push(`${labels.aim[rule.aim]}（${rule.aim===1?"":"参考 "}X ${metres(rule.shotX)}，Z ${metres(rule.shotZ)} m）`);
    then.push(`力量 ${rule.powerPct}%，${labels.spin[rule.spin]}`);
    then.push(rule.recover?`击后回到${positionText(rule,"recovery")}`:"击后按原规则回位");
  }
  return `${conditions.length?conditions.join("，")+" 时":"该阶段任意情况"}，${then.join("；")}。权重 ${rule.weight}。`;
}
function notice(text) {
  clearTimeout(timer);
  el("toast").textContent=text;
  el("toast").hidden=false;
  timer=setTimeout(()=>{el("toast").hidden=true;},3500);
}
function modal(title,body) {
  el("dialogTitle").textContent=title;
  el("dialogBody").innerHTML=body;
  if(!el("dialog").open) el("dialog").showModal();
}
const close = () => el("dialog").close();
el("close").onclick=close;
function persist() {
  try {
    localStorage.setItem(store, JSON.stringify({text:tree.originalText,filename,origin,styles,styleId:style.id,fixedStyleId,draft,baseline,active,
      ...(hosted ? {config, sample:el("export").disabled} : {})}));
    el("sync").textContent="本机草稿已缓存 · 工程原件未改动";
  } catch { el("sync").textContent="缓存不可用，请导出备份"; }
}
function load(text,name,from,list,sample=false) {
  const next=parseBoard(text);
  if (next.legacyRules.length) throw Error("这是旧版顺序规则树，请先转换为画板副本。");
  const groups=list ? defaultStyles(list) : next.styles??defaultStyles(next.rules);
  const fixed=list ? "" : next.fixedStyleId??"";
  validateLibrary(groups,fixed);
  tree=next; filename=name; origin=from; styles=structuredClone(groups); fixedStyleId=fixed;
  style=styles.find(group=>group.id===fixedStyleId)??styles[0];
  selectRule(style.rules.find(item=>item.stage==="return")??style.rules[0]??blank("return"));
  showSourceMode(sample);
  el("review").disabled=false;
  el("loading").hidden=true;
  el("workspace").hidden=false;
}
function showSourceMode(sample) {
  el("export").disabled=sample;
  if (hosted) el("toolbox-playbook-note").hidden=!sample;
}
function blank(stage) {
  return newRule(stage,uid(),`${stages[stage]} ${style.rules.filter(item=>item.stage===stage).length+1}`);
}
function selectRule(item,focus=false) {
  draft=structuredClone(item); baseline=structuredClone(item);
  active=draft.stage==="receive"?"move":"shot";
  trial=null;
  render();
  if (focus) {
    el("list").querySelector(".selected")?.scrollIntoView({block:"nearest"});
    if (innerWidth<=680) document.querySelector(".canvas").scrollIntoView({block:"start"});
  }
}
function saveCurrent() {
  try {
    const next=withDraft().map(item=>({...item,name:item.name.trim()}));
    validateLibrary(styles.map(group=>group===style?{...group,rules:next}:group),fixedStyleId);
    style.rules=next; draft=structuredClone(saved()); baseline=structuredClone(draft); origin="本机规则";
    render();
    el("list").querySelector(".selected")?.scrollIntoView({block:"nearest"});
    notice(`已保存到「${style.name}」`);
    return true;
  } catch(error) { notice(error.message); return false; }
}
function guard(proceed) {
  if (!draft || !dirty()) return proceed();
  modal("当前摆放还没有保存",`<p>保存会更新当前规则，放弃只撤销这次摆放。</p>
    <div class="bar-actions"><button id="discard">放弃修改</button><button class="primary" id="keep">保存并继续</button></div>`);
  el("discard").onclick=()=>{close();draft={...baseline};render();proceed();};
  el("keep").onclick=()=>{close();if(saveCurrent()) proceed();};
}
function styleView() {
  el("styleCount").textContent=styles.length;
  el("styleSelect").replaceChildren(...styles.map(group=>new Option(`${group.name} · ${group.rules.length} 条`,group.id)));
  el("styleSelect").value=style.id;
  el("styleSelect").title=`正在编辑「${style.name}」 · 三个阶段共 ${style.rules.length} 条`;
  el("matchStyle").replaceChildren(new Option("每场随机一次",""),...styles.map(group=>new Option(`固定：${group.name}`,group.id)));
  el("matchStyle").value=fixedStyleId;
  const fixed=styles.find(group=>group.id===fixedStyleId);
  el("styleHint").textContent=fixed
    ? (fixed.rules.length?"整场使用同一球风，便于复测。":"指定球风暂无规则，整场使用基础规则。")
    : styles.some(group=>group.rules.length)
      ? "从有规则的球风中等概率抽一个，整场不换。"
      : "暂无有规则的球风，整场使用基础规则。";
  el("deleteStyle").disabled=styles.length===1;
  el("deleteStyle").title=styles.length===1?"至少保留一个球风":"删除当前球风及其全部规则";
}
function switchStyle(group,ruleIndex=0) {
  style=group;
  const list=stageRules();
  selectRule(list[ruleIndex]??list[0]??blank(draft.stage));
  el("list").scrollTop=0;
}
function editStyle(mode) {
  const rename=mode==="rename", copy=mode==="copy";
  const title=rename?"重命名球风":copy?"复制球风":"新建球风";
  const hint=rename?"只改名称，规则和开局设置不变。":copy
    ? `复制「${safe(style.name)}」三个阶段的 ${style.rules.length} 条已保存规则。副本可以独立修改。`
    : "从空白规则列表开始。保存第一条规则后，这个球风就能参与开局随机。";
  modal(title,`<form id="styleForm"><p>${hint}</p>
    <label>球风名称<input id="styleName" maxlength="30" required autocomplete="off" placeholder="例如：底线强攻"></label>
    <p id="styleError" role="alert"></p><div class="bar-actions"><button type="button" id="cancelStyle">取消</button>
    <button type="submit" class="primary">${rename?"保存名称":copy?"创建副本":"创建球风"}</button></div></form>`);
  const input=el("styleName");
  if(rename) input.value=style.name;
  if(copy) {
    let number=1;
    do {
      const suffix=` · 副本${number===1?"":number}`;
      input.value=style.name.slice(0,30-suffix.length)+suffix;
      number++;
    } while(styles.some(group=>group.name===input.value));
  }
  input.focus();input.select();
  el("cancelStyle").onclick=close;
  el("styleForm").onsubmit=event=>{
    event.preventDefault();
    const name=input.value.trim();
    const group=rename?{...style,name}:{id:uid(),name,rules:copy?structuredClone(style.rules):[]};
    if(copy) for(const rule of group.rules) rule.id=uid();
    const next=rename?styles.map(item=>item===style?group:item):[...styles,group];
    try {validateLibrary(next,fixedStyleId);}
    catch(error) {el("styleError").textContent=error.message;input.focus();return;}
    const index=copy?stageRules().findIndex(item=>item.id===draft.id):0;
    close(); styles=next; origin="本机规则";
    if(rename) {style=group;render();}
    else switchStyle(group,index);
    notice(`${rename?"已重命名为":"正在编辑"}「${name}」`);
  };
}
el("styleSelect").onchange=event=>{
  const group=styles.find(item=>item.id===event.target.value);
  event.target.value=style.id;
  if(group && group!==style) guard(()=>switchStyle(group));
};
el("matchStyle").onchange=event=>{
  fixedStyleId=event.target.value;
  styleView();persist();
};
el("newStyle").onclick=()=>guard(()=>editStyle("new"));
el("copyStyle").onclick=()=>guard(()=>editStyle("copy"));
el("renameStyle").onclick=()=>editStyle("rename");
el("deleteStyle").onclick=()=>guard(()=>{
  if(styles.length<2) return;
  const fixed=fixedStyleId===style.id;
  modal("删除球风？",`<p>将删除「${safe(style.name)}」及其三个阶段共 ${style.rules.length} 条规则。其他球风不受影响。</p>
    ${fixed?"<p class='warning'>这是当前指定的开局球风，删除后将改为每场随机一次。</p>":""}
    <div class="bar-actions"><button id="cancelStyle">取消</button><button id="confirmStyleDelete" class="danger">确认删除球风</button></div>`);
  el("cancelStyle").onclick=close;
  el("confirmStyleDelete").onclick=()=>{
    close();
    const index=styles.indexOf(style);
    styles.splice(index,1);
    if(fixed) fixedStyleId="";
    origin="本机规则";
    switchStyle(styles[index]??styles.at(-1));
  };
});
function selectField(key,title,items,value,wide=false) {
  const choices=Object.entries(items).map(([code,text])=>`<option value="${code}" ${Number(code)===value?"selected":""}>${safe(text)}</option>`).join("");
  return `<label class="${wide?"wide":""}">${title}<select data-key="${key}">${choices}</select></label>`;
}
function integer(key,title,value,min,max) {
  return `<label>${title}<input type="number" data-key="${key}" required min="${min}" max="${max}" step="1" value="${value}"></label>`;
}
function settings() {
  const stage=draft.stage;
  const field=(key,title,wide=false)=>selectField(key,title,labels[key],draft[key],wide);
  const levels={0:"不限",...Object.fromEntries(config.levels.map(row=>[row.id,row.name]))};
  const diffs=[...new Set([...config.flows.map(row=>row.target_diff),draft.targetDiff])].filter(value=>value!==999).sort((left,right)=>left-right);
  const diff=`<label>目标分差 · 玩家−AI<select data-key="targetDiff">${[999,...diffs].map(value=>`<option value="${value}" ${value===draft.targetDiff?"selected":""}>${diffText(value)}</option>`).join("")}</select></label>`;
  const side=stage==="serve"?selectField("side","发球侧",{1:"平分区 · 右侧",2:"占先区 · 左侧"},draft.side):
    stage==="receive"?field("side","接发侧"):"";
  const actions=stage==="receive"?field("move","每次判断后",true):
    `${field("aim","落点选择",true)}${integer("powerPct","力量（%）",draft.powerPct,50,150)}${field("spin","旋转")}
    ${stage==="serve"?field("move","发球前移动"):""}${field("recover","击球后移动",stage==="return")}`;
  el("settings").innerHTML=`<section class="group"><h3>比赛条件</h3><div class="fields">
    ${field("goal","整场目标")}${field("score","当前比分")}${diff}${field("direction","本分方向")}
    ${selectField("level","紧迫度",levels,draft.level)}${field("timing","出手时机")}${side}
    ${integer("weight","行为权重",draft.weight,1,10000)}</div></section>
    <section class="group"><h3>${stage==="receive"?"接发站位":"AI 反应"}</h3><div class="fields">${actions}</div>
    <p class="group-note">${stage==="receive"?"进入接发准备立即判断，随后每 2 秒重看玩家位置。来球时停止，接球移动由比赛自动处理。":
    (stage==="serve"?"发球前仅横移，目标限对角发球区。":"")+
    (draft.aim===1?"按画板坐标出球，决定拍也不强改落点。":"动态选点由实战计算；若无符合条件的点，使用图中参考点。")}</p></section>`;
}
function listView() {
  const list=stageRules();
  el("count").textContent=list.length;
  el("filename").textContent=filename;
  el("origin").textContent=origin;
  el("list").innerHTML=list.map((rule,index)=>`<button class="item ${rule.id===draft.id?"selected":""}" data-index="${index}">
    <span class="rule-top"><span class="index">${String(index+1).padStart(2,"0")}</span><span class="title">${safe(rule.name)}</span></span>
    <span class="sub">玩家 ${describeCell(rule,"player")} ${rule.stage==="return"?" · 来球 "+describeCell(rule,"bounce"):""} → ${rule.stage==="receive"?labels.move[rule.move]:labels.aim[rule.aim]}</span>
    <span class="chips"><span>${rule.direction?labels.direction[rule.direction]:"方向不限"}</span>
    ${rule.level?`<span>${safe(levelName(rule.level))}</span>`:""}<span class="weight">权重 ${rule.weight}</span></span></button>`).join("")||
    '<p>当前阶段还没有规则。摆好控制点，点击「保存规则」加入列表。</p>';
}
function selectPins() {
  el("pins").innerHTML=available(draft.stage).map(key=>{
    const count=["player","bounce"].includes(key)?cellsFor(draft,key).length:0;
    return `<button data-marker="${key}" class="pin-button ${active===key?"on":""} ${isActive(draft,key)?"":"off"}" style="--pin:${markerInfo[key][1]}"><span class="dot"></span>${key==="move" && draft.stage==="serve"?"发球前移动":markerInfo[key][0]}${count>1?`<span class="cell-count">${count}</span>`:""}</button>`;
  }).join("");
  const isCell=active==="player" || active==="bounce";
  if (isCell) {
    const options=Object.fromEntries(Array.from({length:26},(_,cell)=>[cell,cellName(cell)]));
    const count=cellsFor(draft,active).length;
    el("pointEditor").innerHTML=selectField(active+"Cell","主格",options,draft[active+"Cell"])+
      (count>1?`<span>${count} 格 · 拖动整片</span><button id="single">只留主格</button>`:
        `<span>${count?"点 ＋ 扩展到相邻格":"拖动条件点开始选区"}</span>`);
    return;
  }
  const [horizontal,depth]=point(draft,active);
  const metric=(axis,title,value)=>`<label>${title}<input type="number" step="0.01" required data-axis="${axis}" value="${metres(value)}"></label>`;
  el("pointEditor").innerHTML=`<span class="position">${active==="shot" && draft.aim!==1?"参考点":markerInfo[active][0]}</span>
    ${metric("X","X",horizontal)}${active==="move" && draft.stage==="serve"?"":metric("Z","Z",depth)}<span>米</span>
    ${active==="shot"?"":`<button id="togglePin">${!isActive(draft,active)?"启用":active==="move"?"不移动":"自动回位"}</button>`}`;
}
function contextFor(item) {
  const fallback={goal:1,score:3,direction:1,level:config.levels[0].id,timing:1,side:1,playerCell:17,bounceCell:9};
  const context={stage:item.stage,targetDiff:item.targetDiff===999?0:item.targetDiff};
  for (const [key,value] of Object.entries(fallback)) context[key]=item[key]||value;
  return context;
}
function probability() {
  const context=trial??contextFor(draft);
  const pool=poolFor(withDraft(),context);
  const hint=`${trial?.k?"比分试算":"画板试算 · 不限项取例值"}：${labels.goal[context.goal]}，${labels.score[context.score]}，目标差 ${diffText(context.targetDiff)}，${labels.direction[context.direction]}，${levelName(context.level)}，${labels.timing[context.timing]}，玩家 ${cellName(context.playerCell)}${draft.stage==="return"?"，来球 "+cellName(context.bounceCell):"，"+labels.side[context.side]}。`;
  const probes=["player","bounce"].map(key=>{
    const cells=cellsFor(draft,key);
    if(cells.length<2) return "";
    return selectField(key+"Cell",key==="player"?"试算玩家格":"试算来球格",Object.fromEntries(cells.map(cell=>[cell,cellName(cell)])),context[key+"Cell"]);
  }).join("");
  el("probability").innerHTML=`<p>只试算「${safe(style.name)}」 · ${safe(hint)}</p>${probes?`<div class="fields probes">${probes}</div>`:""}`+pool.map(({rule,probability:ratio})=>
    `<div class="pool-row"><span>${safe(rule.name||"未命名")}${rule.id===draft.id && (dirty()||!saved())?"（草稿）":""}</span><b>${percent(ratio)}</b></div><div class="track"><i style="width:${ratio*100}%"></i></div>`).join("")+
    (pool.length?"":"<p>未命中，执行本阶段基础规则。</p>");
  el("roll").disabled=!pool.length;
  el("picked").textContent="";
}
function update() {
  el("board").innerHTML=boardSvg(draft,active);
  el("activeName").textContent=`${style.name} / ${draft.name||"未命名规则"}`;
  el("sentence").textContent=textRule(draft);
  el("risks").innerHTML=warnings(draft,config).map(text=>`<p class="warning">${safe(text)}</p>`).join("");
  el("dirty").textContent=!saved()?"新规则 · 待保存":dirty()?"有未保存的修改":"已保存";
  el("dirty").className=dirty()||!saved()?"unsaved":"";
  el("reset").disabled=!dirty();
  probability();
}
function render() {
  el("stages").innerHTML=["serve","receive","return"].map(stage=>`<button class="${stage===draft.stage?"active":""}" data-stage="${stage}">${stages[stage]}</button>`).join("");
  el("name").value=draft.name;
  el("formTitle").textContent=saved()?"规则设置":"新建规则";
  el("remove").disabled=!saved();
  el("save").lastChild.textContent=saved()?"保存修改":"保存规则";
  styleView(); listView(); settings(); selectPins(); update(); persist();
}
function edit(key,value) {
  if (key==="playerCell" || key==="bounceCell") moveArea(draft,key.slice(0,-4),value);
  else draft[key]=value;
  trial=null;
  if(key==="side" && draft.stage==="serve") {
    const move=draft.move;
    place(draft,"shot",-draft.shotX,draft.shotZ);
    place(draft,"move",-draft.moveX,draft.moveZ);
    draft.move=move;
  }
  if(key==="move" || key==="recover" || key==="aim") active=key==="recover"?"recovery":key==="aim"?"shot":"move";
  settings(); selectPins(); update(); persist();
}
el("name").oninput=event=>{draft.name=event.target.value;update();persist();};
function fieldChanged(event) {
  const input=event.target;
  if(!input.validity.valid || !input.value) {
    notice("请输入允许范围内的数值"); settings();selectPins();return;
  }
  if (input.dataset.axis) {
    const [horizontal,depth]=point(draft,active);
    const value=Number(input.value)*100;
    place(draft,active,input.dataset.axis==="X"?value:horizontal,input.dataset.axis==="Z"?value:depth);
    trial=null; settings();selectPins();update();persist();
  } else if(input.dataset.key) edit(input.dataset.key,Number(input.value));
}
el("settings").onchange=fieldChanged;
el("pointEditor").onchange=fieldChanged;
el("pointEditor").onclick=event=>{
  if(event.target.id==="togglePin") edit(active==="move"?"move":"recover",isActive(draft,active)?0:1);
  if(event.target.id==="single") {
    delete draft[active+"Cells"];
    trial=null;selectPins();update();persist();
  }
};
el("probability").onchange=event=>{
  const {key}=event.target.dataset;
  if(key!=="playerCell" && key!=="bounceCell") return;
  trial={...(trial??contextFor(draft)),[key]:Number(event.target.value)};
  probability();
};
el("pins").onclick=event=>{
  const key=event.target.closest("[data-marker]")?.dataset.marker;
  if(key) { active=key;selectPins();update(); }
};
function screenPoint(event,matrix) {
  const local=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix);
  return [local.x,local.y];
}
function dragTo(event) {
  const [horizontal,vertical]=screenPoint(event,drag.matrix);
  const [lateral,depth]=fromScreen(active,horizontal-drag.offsetX,vertical-drag.offsetY);
  place(draft,active,lateral,Math.max(0,depth));
  trial=null;
  selectPins();update();
}
el("board").onpointerdown=event=>{
  if(event.button!==0 || drag || event.target.closest("[data-region]")) return;
  const matrix=el("board").querySelector("svg").getScreenCTM().inverse();
  const [horizontal,vertical]=screenPoint(event,matrix);
  const pin=event.target.closest("[data-pin]")?.dataset.pin;
  if(pin) active=pin;
  else if(horizontal<28 || horizontal>392 || vertical<30 || vertical>690) return;
  else if((vertical<360)!==["player","shot"].includes(active)) {
    notice("请先选中要移动的点，再点击它所在的半场。");return;
  }
  const [lateral,depth]=point(draft,active);
  drag={id:event.pointerId,matrix,offsetX:pin?horizontal-(210+lateral*.26):0,
    offsetY:pin?vertical-(360+depth*.22*(["player","shot"].includes(active)?-1:1)):0};
  el("board").setPointerCapture(event.pointerId);
  el("board").classList.add("dragging");
  if(!pin) dragTo(event); else {selectPins();update();}
};
function resizeArea(handle) {
  active=handle.dataset.region;
  const cell=Number(handle.dataset.cell);
  const removed=handle.dataset.cut;
  toggleCell(draft,active,cell);
  trial=null;
  selectPins();update();persist();
  if(removed.includes(",")) notice(`已移除 ${removed.split(",").map(Number).map(cellName).join("、")}，其余仍与主格相连`);
}
el("board").onclick=event=>{
  const handle=event.target.closest("[data-region]");
  if(handle) resizeArea(handle);
};
el("board").onkeydown=event=>{
  const handle=event.target.closest("[data-region]");
  if(!handle || !["Enter"," "].includes(event.key)) return;
  event.preventDefault();
  if(event.repeat) return;
  resizeArea(handle);
  el("board").querySelector(`[data-region="${active}"][data-cell="${handle.dataset.cell}"]`)?.focus();
};
function highlightCut(event) {
  el("board").querySelectorAll(".will-remove").forEach(node=>node.classList.remove("will-remove"));
  const handle=event.target.closest(".minus");
  if(!handle || drag) return;
  for(const cell of handle.dataset.cut.split(",")) {
    el("board").querySelector(`[data-area="${handle.dataset.region}-${cell}"]`)?.classList.add("will-remove");
  }
}
el("board").addEventListener("pointermove",event=>{if(!drag) highlightCut(event);});
el("board").onfocusin=highlightCut;
el("board").onpointerleave=el("board").onfocusout=()=>{
  el("board").querySelectorAll(".will-remove").forEach(node=>node.classList.remove("will-remove"));
};
el("board").onpointermove=event=>{if(drag?.id===event.pointerId) dragTo(event);};
el("board").onlostpointercapture=()=>{drag=null;el("board").classList.remove("dragging");settings();persist();};
el("stages").onclick=event=>{
  const stage=event.target.closest("[data-stage]")?.dataset.stage;
  if(stage && stage!==draft.stage) guard(()=>selectRule(style.rules.find(item=>item.stage===stage)??blank(stage),true));
};
el("list").onclick=event=>{
  const button=event.target.closest("[data-index]");
  if(!button) return;
  const item=stageRules()[Number(button.dataset.index)];
  if(item.id!==draft.id) guard(()=>selectRule(item,true));
};
el("save").onclick=saveCurrent;
el("new").onclick=()=>guard(()=>selectRule(blank(draft.stage),true));
el("reset").onclick=()=>selectRule(baseline);
el("copy").onclick=()=>{
  const copy={...draft,id:uid(),name:draft.name.slice(0,55)+" · 副本"};
  guard(()=>selectRule(copy,true));
};
el("remove").onclick=()=>{
  modal("删除这条规则？",`<p>${safe(draft.name)} 将从本机列表移除。工程原件不受影响。</p><div class="bar-actions"><button id="confirmDelete" class="danger">确认删除</button></div>`);
  el("confirmDelete").onclick=()=>{
    close();style.rules=style.rules.filter(item=>item.id!==draft.id);origin="本机规则";
    selectRule(stageRules()[0]??blank(draft.stage));
  };
};
el("roll").onclick=()=>{
  const result=drawRule(poolFor(withDraft(),trial??contextFor(draft)));
  if(result) el("picked").textContent=`抽中「${result.name}」：${textRule(result)}`;
};
el("simulate").onclick=()=>{
  const options=Object.fromEntries(config.options.map(row=>[row.id,`${row.id} · ${row.flow_key}`]));
  modal("用剧本与比分试算",`<p>沿用画板上的站位和落点，只试算当前局面，不改规则。决定拍 K 不填时取当前档下限。</p>
    <div class="fields">${selectField("option","剧本",options,config.options.find(row=>row.id===5)?.id??config.options[0].id,true)}
    ${integer("player","玩家得分",5,0,999)}${integer("bot","AI 得分",3,0,999)}
    ${integer("opportunity","AI 出手序号",draft.stage==="return"?4:1,1,999)}${integer("extended","延长计分次数",0,0,999)}
    <label>决定拍 K<input type="number" data-key="k" min="1" max="999"></label>${selectField("matchPoint","赛点",["否","是"],0)}</div>
    <p id="simulationResult"></p><div class="bar-actions"><button id="defaultTrial">恢复画板试算</button><button class="primary" id="calc">查看结果</button></div>`);
  const opportunity=el("dialogBody").querySelector('[data-key="opportunity"]');
  opportunity.disabled=draft.stage!=="return";
  el("defaultTrial").onclick=()=>{trial=null;probability();close();};
  el("calc").onclick=()=>{
    try{
      const input={};
      for(const field of el("dialogBody").querySelectorAll("[data-key]")) {
        if(!field.reportValidity()) return;
        input[field.dataset.key]=field.value===""?null:Number(field.value);
      }
      input.matchPoint=Boolean(input.matchPoint);
      const state=simulate(config,input);
      trial={...(trial??contextFor(draft)),...state};
      probability();
      const items=poolFor(withDraft(),trial);
      el("simulationResult").textContent=`${state.reason}。${levelName(state.level)}，K=${state.k}。`+
        (items.length?items.map(item=>`${item.rule.name} ${percent(item.probability)}`).join("；"):"无匹配，执行基础规则。");
    }catch(error){el("simulationResult").textContent=error.message;}
  };
};

el("help").onclick=()=>modal("怎样用画板设计一拍",`
  <h3>先选对手球风</h3><p>在规则列表上方选择要编辑的球风。新球风从空白开始，复制则带上三个阶段的规则。编辑和试算只看当前球风，导出包含全部球风。</p>
  <p>匹配端可以指定球风；没有指定时按「开局球风」设置，固定使用一套或从非空球风中等概率抽一次。整场不换，未命中只走基础规则，不借用其他球风。</p>
  <h3>1 · 摆情形</h3><p>AI 在下方。拖动绿色玩家和黄绿色来球，点 ＋ 扩展一格。点 − 会连带去掉不再与主格相连的格子，悬停可预览。只认上下左右，不算斜角。拖主格能平移整个范围。</p>
  <p>同一区域命中任一格就算满足；玩家和来球要同时满足，规则权重只算一次。A、E 列和第 5 行一直延伸到实际场景边界，画板外框只用于示意。</p>
  <h3>2 · 摆反应</h3><p>拖动青蓝色落点和蓝色站位，也可在下方输入米数。X 右正左负，Z 为距网距离。两个点重合时先选下方点名，再点空白处。接球跑位由比赛自动处理。</p>
  <h3>3 · 保存与复用</h3><p>保存规则后，选中它可还原摆放。用复制按钮为同一场景增加另一种反应。所有命中项共同按权重抽取，不按先后顺序。试算包含未保存草稿，导出前需要先保存。</p>
  <h3>4 · 判断可接性</h3><p>画板只做提示，不会用几何距离代替真实球路。最远、最近指距玩家当前位置的距离。动态落点在实战候选中选取，图上青蓝点作为参考和无解时的备用点。</p>`);
el("base").onclick=()=>{
  const receiver=draft.stage==="receive";
  const body=receiver ? "<p>若没有匹配的准备规则，按原节点选择接发准备位置：争分优先对角站位，让分在合法侧横移。有画板规则时，每 2 秒再看一次玩家位置。</p>" :
    baseRules(draft.stage).map(({title,detail,rule})=>`<h3>${labels.direction[rule.direction]} · ${labels.timing[rule.timing]} ｜ ${title}</h3><p>${detail}</p>`).join("");
  modal("没有命中时怎么打",`<p>这些是比赛原有计算逻辑，不参加画板抽取。只要画板有命中，就由抽到的规则决定，包括决定拍。</p>${body}
    <p>无剧本时，使用原难度与比赛流程，不执行画板抽取。</p>`);
};
function download(text,filename,type) {
  const url=URL.createObjectURL(new Blob([text],{type}));
  const link=document.createElement("a");
  link.href=url;link.download=filename;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function verifiedOutput() {
  validateLibrary(styles,fixedStyleId);
  const output=buildStyleBoard(tree,styles,fixedStyleId);
  const check=parseBoard(output);
  const grouped=groups=>groups.map(({id,name,rules})=>({id,name,
    rules:Object.keys(stages).flatMap(stage=>rules.filter(rule=>rule.stage===stage))}));
  if((check.fixedStyleId??"")!==fixedStyleId ||
    JSON.stringify(grouped(check.styles??defaultStyles(check.rules)))!==JSON.stringify(grouped(styles))) {
    throw Error("球风或规则回读不一致，已停止导出。");
  }
  return {text:output,version4:Boolean(check.styles)};
}
function ready(action) {
  if(dirty() || !saved()) {
    modal("先保存当前摆放",`<p>导出包含全部球风的已保存规则。「${safe(style.name)}」当前摆放尚未保存。</p><div class="bar-actions"><button id="onlySaved">仅导出已保存</button><button id="saveExport" class="primary">保存并导出</button></div>`);
    el("onlySaved").onclick=()=>{close();action();};
    el("saveExport").onclick=()=>{close();if(saveCurrent()) action();};
  } else action();
}
el("review").onclick=()=>ready(()=>{
  try {
    const report=reviewStylesMarkdown(styles,config,fixedStyleId);
    download(report,"AI_Rally_审查.md","text/markdown;charset=utf-8");
    notice(`已生成 ${styles.length} 个球风的 AI 审查材料`);
  } catch(error) {notice(error.message);}
});
el("export").onclick=()=>ready(()=>{
  try {
    const {text,version4}=verifiedOutput();
    const fixed=styles.find(group=>group.id===fixedStyleId);
    const policy=fixed?`固定「${safe(fixed.name)}」${fixed.rules.length?"":"（暂无规则，仅走基础规则）"}`:"从非空球风中等概率抽一次";
    const counts=styles.map(group=>`<p><b>${safe(group.name)}</b> · ${Object.keys(stages).map(stage=>`${stages[stage]} ${group.rules.filter(item=>item.stage===stage).length}`).join(" · ")}</p>`).join("");
    const flagged=styles.flatMap(group=>group.rules.filter(item=>warnings(item,config).length).map(item=>
      `<p><b>${safe(group.name)} / ${safe(item.name)}</b>：${safe(warnings(item,config).join(" "))}</p>`));
    modal("导出 Unity 行为树",`<p>共 ${styles.length} 个球风，已逐条回读。匹配未指定时，开局${policy}，整场不变。</p>${counts}
      ${flagged.length?`<details><summary>${flagged.length} 条规则有提示，仍可导出</summary>${flagged.join("")}</details>`:""}
      <p class="warning">${version4?"球风树需要支持 v4 的接入补丁。":"需要支持 v2 / v3 的画板接入补丁。"}网页不会直接写入工程。请下载后覆盖正式目标 .asset，并保留原 .meta 文件。</p>
      <p>工程内目标：<code>Assets/AssetRaw/Configs/BehaviorTrees/AI_Rally.asset</code></p>
      <div class="bar-actions"><button class="primary" id="download">下载 AI_Rally.asset</button></div>`);
    el("download").onclick=()=>{download(text,"AI_Rally.asset","application/octet-stream");close();};
  } catch(error) {notice(error.message);}
});

function importLegacy(text,name,oldRules) {
  const parsed=parseBoard(text);
  const base=buildAsset(parsed.legacyParsed,[]);
  const migrated=[];
  function cells(lane,depth) {
    if(!lane&&!depth) return [0];
    const tiles=[];
    for(let cell=1;cell<=25;cell++) {
      const column=(cell-1)%5;
      const category=column<2?1:column===2?2:3;
      if ((!lane || lane===category) && (!depth || depth===(cell<=10?1:2))) tiles.push(cell);
    }
    return tiles;
  }
  for(const [index,old] of oldRules.entries()) {
    for(const playerCell of cells(old.playerLane,old.playerDepth))
    for(const bounceCell of cells(old.bounceLane,old.bounceDepth))
    for(const side of old.stage==="serve"?[1,2]:[0]) {
      const rule={...newRule(old.stage,uid(),`旧规则 ${index+1} · ${cellName(playerCell)} / ${cellName(bounceCell)}`),
        goal:old.goal,score:old.score||0,direction:old.direction,timing:old.timing,level:old.level,
        side,playerCell,bounceCell,spin:old.spin,powerPct:old.powerPct||100,recover:old.recovery?1:0,move:0};
      if(side) {
        rule.moveX=side===1?200:-200;
        rule.shotX=(side===1?-1:1)*(old.placement===2?205:325);
        rule.shotZ=old.placement===2?320:520;
      } else {
        rule.aim=old.placement===1?4:old.placement===2?5:2;
        if(old.placement>=3 && old.placement<=8) {
          rule.shotX=[-274,0,274][(old.placement-3)%3];rule.shotZ=old.placement>=6?914:320;
        } else if(old.placement===9) rule.shotX=playerCell && (playerCell-1)%5>=3?-274:274;
      }
      if(old.recovery) {
        rule.recoveryX=old.recovery===2?-274:old.recovery===3?274:0;
        rule.recoveryZ=old.recovery===4?640:1189;
      }
      migrated.push(rule);
      if(migrated.length>512) throw Error("旧版条件拆分后超过 512 条，请分批转换。");
    }
  }
  validateBoard(migrated,config);
  modal("转换旧规则副本",`<p>${oldRules.length} 条旧规则将按条件格拆为 ${migrated.length} 条。原文件和旧缓存保留。</p>
    <p class="warning">转换不是等价替换。顺序优先改为同权重随机，发球分左右两侧，原自动选点和回位用近似参考点表示。决定拍不再强制改球，使用前请逐条复核。</p>
    <div class="bar-actions"><button id="upgrade" class="primary">转换为待复核副本</button></div>`);
  el("upgrade").onclick=()=>{close();load(base,name,"旧版转换",migrated);};
}
function chooseSource(text,name,label) {
  const parsed=parseBoard(text);
  if(parsed.legacyRules.length) return importLegacy(text,name,parsed.legacyRules);
  load(text,name,label);
}
el("open").onclick=()=>guard(()=>{
  let legacy;
  try{ legacy=JSON.parse(localStorage.getItem("projectt.playbook.v1")); }catch{}
  modal("打开规则",`<p>打开会替换本机的全部球风和规则。需要保留的版本，请先导出行为树。</p>
    ${hosted ? '<button class="option" id="directory">选择工程目录<small>选择 ProjectT 或 Client，自动定位行为树和配表</small></button><button class="option" id="bundle">导入工程 JSON<small>不支持选目录时，用本机画板保存的 JSON</small></button>'
      : '<button class="option" id="import">导入 .asset<small>读取本机的 Behavior Designer 行为树</small></button><button class="option" id="original">读取工程最新树<small>从工程重新读取，不添加示例，保留原节点</small></button>'}
    <button class="option" id="sample">载入画板示例<small>含同条件 70 : 30 的两种回击和接发移动示例</small></button>
    ${!hosted && legacy?.rules?.length?'<button class="option" id="legacy">转换上一版草稿<small>旧版优先级规则需要重新确认权重和落点</small></button>':""}`);
  if(el("import")) el("import").onclick=()=>{close();el("file").click();};
  if(el("bundle")) el("bundle").onclick=()=>{close();el("toolbox-source").click();};
  if(el("directory")) el("directory").onclick=async()=>{
    close();
    try {
      if (!window.showDirectoryPicker) throw Error("当前浏览器不支持选目录，请用 Chrome、Edge 或导入 JSON。");
      const directory=await window.showDirectoryPicker({id:"projectt-playbook"});
      loadHostedSource(await readProject(directory),false);
      persist();
    } catch(error) {
      if (error.name!=="AbortError") notice(`读取失败：${error.message}`);
    }
  };
  if(el("legacy")) el("legacy").onclick=()=>{close();try{importLegacy(legacy.text,legacy.filename,legacy.rules);}catch(error){notice(error.message);}};
  for(const action of hosted ? ["sample"] : ["sample","original"]) el(action).onclick=async()=>{
    close();
    try{
      const fresh=await fetchSource();
      const original=parseBoard(fresh.asset);
      if (action==="sample" && hosted) {
        loadHostedSource(fresh,true);
        persist();
      }
      else if (action==="sample") load(buildAsset(original.legacyParsed,[]),"AI_Rally.asset","示例方案",examples(config));
      else chooseSource(fresh.asset,"AI_Rally.asset","工程原树");
    } catch(error){notice(error.message);}
  };
});
el("file").onchange=async event=>{
  const file=event.target.files[0];
  if (!file) return;
  try {
    if(file.size>2*1024*1024) throw Error("文件超过 2 MB，不能作为本工具的行为树导入。");
    chooseSource(await file.text(),file.name,"导入副本");
  } catch(error) {notice(`导入失败：${error.message}`);}
  event.target.value="";
};
window.addEventListener("keydown",event=>{
  if((event.ctrlKey||event.metaKey) && event.key.toLowerCase()==="s" && !el("dialog").open) {
    event.preventDefault();if(draft) saveCurrent();
  }
});
async function fetchSource() {
  const response=await fetch(hosted ? "./sample.json" : "/api/source");
  if(!response.ok) throw Error("无法读取 AI_Rally.asset 或剧本配置，请检查工程路径。");
  return response.json();
}
async function readProject(directory) {
  let client=directory;
  try { client=await directory.getDirectoryHandle("Client"); }
  catch(error) { if(error.name!=="NotFoundError") throw error; }
  async function read(path) {
    let folder=client;
    const parts=path.split("/");
    const filename=parts.pop();
    try {
      for (const part of parts) folder=await folder.getDirectoryHandle(part);
      return await (await (await folder.getFileHandle(filename)).getFile()).text();
    } catch(error) {
      if(error.name==="NotFoundError") throw Error(`找不到 ${path}，请选择完整的 ProjectT 或 Client 工程。`);
      throw error;
    }
  }
  const configFiles={
    options:"cn_director_match_option_tbldirector_match_option.json",
    flows:"cn_director_match_flow_tbldirector_match_flow.json",
    levels:"cn_director_point_level_tbldirector_point_level.json",
    constants:"cn_director_point_const_tbldirector_point_const.json",
  };
  const [asset,entries]=await Promise.all([
    read("Assets/AssetRaw/Configs/BehaviorTrees/AI_Rally.asset"),
    Promise.all(Object.entries(configFiles).map(async ([key,file])=>[
      key, JSON.parse(await read(`Assets/AssetSeason/Configs/zh-CN/${file}`)),
    ])),
  ]);
  return {asset,config:Object.fromEntries(entries)};
}
function loadHostedSource(bundle,sample) {
  const previous=config;
  try {
    if (typeof bundle?.asset!=="string" || !["options","flows","levels","constants"].every(key=>Array.isArray(bundle.config?.[key]) && bundle.config[key].length)) {
      throw Error("需要同时包含行为树和四张剧本配置表。");
    }
    config=bundle.config;
    load(bundle.asset,sample?"示例.asset":"AI_Rally.asset",sample?"公开示例":"本机导入",sample?examples(config):undefined,sample);
  } catch(error) {config=previous;throw error;}
}
if (hosted) el("toolbox-source").onchange=async event=>{
  const [file]=event.target.files;
  if (!file) return;
  try {
    if(file.size>4*1024*1024) throw Error("文件超过 4 MB。");
    loadHostedSource(JSON.parse(await file.text()),false);
    persist();
  } catch(error) {notice(`导入失败：${error.message}`);}
  finally {event.target.value="";}
};
async function start() {
  el("export").disabled=el("review").disabled=true;
  source=await fetchSource();
  config=source.config;
  let stored;
  try { stored=JSON.parse(localStorage.getItem(store)??(hosted?null:localStorage.getItem("projectt.playbook.board.v2"))); } catch { notice("无法读取缓存，请导出备份。"); }
  if(stored) {
    if(hosted && stored.config) config=stored.config;
    tree=parseBoard(stored.text);
    styles=stored.styles??defaultStyles(stored.rules);
    fixedStyleId=stored.fixedStyleId??"";
    validateLibrary(styles,fixedStyleId);
    style=styles.find(group=>group.id===(stored.styleId??"default"));
    if(!style) throw Error("草稿对应的球风不存在，已停止恢复。");
    filename=stored.filename;origin=stored.origin;
    draft=stored.draft;baseline=stored.baseline;active=stored.active;
    if(!available(draft.stage).includes(active)) active="player";
    render();
  } else if(hosted) {
    loadHostedSource(source,true);
  } else {
    const original=parseBoard(source.asset);
    if (original.legacyRules.length) throw Error("工程树含旧规则，请通过「打开树」确认转换。");
    load(source.asset,"AI_Rally.asset","工程原树");
  }
  el("loading").hidden=true;
  el("workspace").hidden=false;
  showSourceMode(hosted && stored?.sample!==false);
  el("review").disabled=false;
}
start().catch(error=>{el("loading").textContent=`启动失败：${error.message} 可用「打开树」选择副本。`;});
