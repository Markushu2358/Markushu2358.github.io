export const stages = {return:"来球回击", serve:"AI 发球", receive:"接发准备"};
export const labels = {
  goal:["不限","AI 要赢","AI 要输"], score:["不限","AI 领先","比分持平","AI 落后"],
  direction:["不限","争分","让分"], timing:["不限","决定拍前","决定拍起"],
  side:["不限","平分区 · 右侧","占先区 · 左侧"],
  aim:["","指定落点","可接 · 靠近指定点","不可接 · 靠近指定点","最远可接点","最近可接点"],
  spin:["原配置","下旋","平击","上旋"], move:["不移动","移动到蓝点"], recover:["按原规则回位","回到蓝点"],
};
export const markerInfo = {
  player:["玩家位置","#59e493"], bounce:["来球落点","#cafa59"],
  shot:["AI 落点","#42ddff"], move:["准备站位","#568bff"], recovery:["击后回位","#568bff"],
};
export const clamp = (value,low,high) => Math.min(high,Math.max(low,value));
const columns = [-700,-411.5,-411.5/3,411.5/3,411.5,700];
const rows = [0,320,640,914.25,1188.5,1500];
export const cellName = cell => cell ? `${"ABCDE"[(cell-1)%5]}${Math.ceil(cell/5)}` : "不限";
export function cellAt(horizontal, depth) {
  const column = horizontal < columns[1] ? 0 : horizontal < columns[2] ? 1 :
    horizontal <= columns[3] ? 2 : horizontal <= columns[4] ? 3 : 4;
  const row = rows.slice(1).findIndex(bound => depth <= bound);
  return 1 + column + (row < 0 ? 4 : row) * 5;
}
export function center(cell) {
  const column = (cell-1)%5, row = Math.floor((cell-1)/5);
  return [(columns[column] + columns[column+1])/2, (rows[row] + rows[row+1])/2];
}
export function cellsFor(rule,key) {
  const area = rule[key+"Cells"];
  if (area?.length) return [...area].sort((left,right)=>left-right);
  const anchor = rule[key+"Cell"];
  return anchor ? [anchor] : [];
}
export function areaName(rule,key,compact=false) {
  const area = cellsFor(rule,key);
  if (!area.length) return "不限";
  if (compact && area.length>2) return `${cellName(rule[key+"Cell"])} 等 ${area.length} 格`;
  return area.map(cellName).join("、");
}
function adjacent(cell) {
  const neighbors = [];
  if (cell%5!==1) neighbors.push(cell-1);
  if (cell%5!==0) neighbors.push(cell+1);
  if (cell>5) neighbors.push(cell-5);
  if (cell<=20) neighbors.push(cell+5);
  return neighbors;
}
function connected(anchor,area) {
  const reached = new Set([anchor]);
  for (const cell of reached) {
    for (const next of adjacent(cell)) if (area.has(next)) reached.add(next);
  }
  return [...reached].sort((left,right)=>left-right);
}
function setArea(rule,key,anchor,cells) {
  rule[key+"Cell"]=anchor;
  if (cells.length>1) rule[key+"Cells"]=cells;
  else delete rule[key+"Cells"];
}
export function toggleCell(rule,key,cell) {
  if (!["player","bounce"].includes(key) || !available(rule.stage).includes(key)) return;
  const anchor=rule[key+"Cell"];
  if (!anchor || !Number.isInteger(cell) || cell<1 || cell>25 || cell===anchor) return;
  const area=new Set(cellsFor(rule,key));
  if (area.has(cell)) area.delete(cell);
  else if (adjacent(cell).some(next=>area.has(next))) area.add(cell);
  else return;
  setArea(rule,key,anchor,connected(anchor,area));
}
export function moveArea(rule,key,target) {
  const anchor=rule[key+"Cell"];
  const cells=cellsFor(rule,key);
  if (!target || cells.length<2) return setArea(rule,key,target,[]);
  const cols=cells.map(cell=>(cell-1)%5);
  const depths=cells.map(cell=>Math.floor((cell-1)/5));
  const dx=clamp((target-1)%5-(anchor-1)%5,-Math.min(...cols),4-Math.max(...cols));
  const dz=clamp(Math.floor((target-1)/5)-Math.floor((anchor-1)/5),-Math.min(...depths),4-Math.max(...depths));
  const delta=dx+5*dz;
  setArea(rule,key,anchor+delta,cells.map(cell=>cell+delta));
}
export function available(stage) {
  if (stage === "serve") return ["player","move","shot","recovery"];
  if (stage === "receive") return ["player","move"];
  return ["player","bounce","shot","recovery"];
}
export function point(rule, key) {
  if (key === "player" || key === "bounce") return center(rule[key+"Cell"] || (key==="player" ? 17 : 9));
  return [rule[key+"X"],rule[key+"Z"]];
}
export const isActive = (rule,key) => key==="shot" || Boolean(key==="recovery" ? rule.recover : key==="move" ? rule.move : rule[key+"Cell"]);
export const metres = cm => (cm/100).toFixed(2);
export function positionText(rule,key) {
  if (!isActive(rule,key)) return key==="move" ? "不移动" : key==="recovery" ? "自动回位" : "不限";
  if (key==="player" || key==="bounce") return areaName(rule,key);
  const [horizontal,depth] = point(rule,key);
  return `${horizontal===0 ? "中线" : (horizontal<0 ? "左" : "右")+metres(Math.abs(horizontal))} · ${metres(depth)} m`;
}
export function place(rule,key,horizontal,depth) {
  if (!available(rule.stage).includes(key)) return;
  if (key==="player" || key==="bounce") {
    moveArea(rule,key,cellAt(horizontal,depth));
    return;
  }
  let lateral = clamp(Math.round(horizontal),-700,700);
  let distance = clamp(Math.round(depth),50,1500);
  if (key==="move") {
    rule.move = 1;
    if (rule.stage==="serve") {
      lateral = rule.side===1 ? clamp(lateral,50,381) : clamp(lateral,-381,-50);
      distance = 1269;
    } else distance = Math.max(640,distance);
  }
  if (key==="recovery") rule.recover = 1;
  if (key==="shot" && rule.stage==="serve") {
    lateral = rule.side===1 ? clamp(lateral,-411,0) : clamp(lateral,0,411);
    distance = Math.min(640,distance);
  }
  rule[key+"X"] = lateral;
  rule[key+"Z"] = distance;
}
export function newRule(stage,id,name) {
  return {id,name,stage,goal:0,score:0,direction:0,level:0,timing:0,targetDiff:999,
    side:stage==="serve"?1:0,playerCell:stage==="receive"?22:17,bounceCell:stage==="return"?9:0,
    weight:50,aim:1,shotX:stage==="serve"?-300:320,shotZ:stage==="serve"?520:1020,
    move:stage==="return"?0:1,moveX:210,moveZ:stage==="serve"?1269:1020,
    recover:stage==="receive"?0:1,recoveryX:0,recoveryZ:1190,powerPct:100,spin:0};
}
export function examples(config) {
  const first = {...newRule("return","r1","浅球抢攻 · 打右侧深区"),direction:1,timing:2,
    level:config.levels.find(row=>row.id===2)?.id || 0,weight:70,shotX:342,shotZ:1080,spin:3,powerPct:115};
  return [first,{...first,id:"r2",name:"同一来球 · 给近球",aim:5,shotX:-221,shotZ:840,weight:30,powerPct:85,spin:1},
    {...newRule("return","r3","深球调动 · 拉开角度"),bounceCell:18,aim:4,weight:100,direction:1,timing:1},
    {...newRule("serve","s1","平分区 · 外角发球"),playerCell:0,weight:100,spin:2},
    {...newRule("serve","s2","占先区 · 发向中线"),side:2,shotX:44,moveX:-142,playerCell:0,weight:100},
    {...newRule("receive","p1","接发前移 · 靠近发球线"),moveZ:778,weight:65},
    {...newRule("receive","p2","原地等待"),move:0,weight:35}];
}
const filters = ["goal","score","direction","level","timing","targetDiff","side"];
export function matchesBoard(rule,context) {
  return rule.stage===context.stage && filters.every(key=>rule[key]===(key==="targetDiff"?999:0) || rule[key]===context[key]) &&
    ["player","bounce"].every(key=>!rule[key+"Cell"] || (rule[key+"Cells"]?.length ?
      rule[key+"Cells"].includes(context[key+"Cell"]) : rule[key+"Cell"]===context[key+"Cell"]));
}
export function poolFor(rules,context) {
  const pool = rules.filter(rule=>matchesBoard(rule,context));
  const total = pool.reduce((sum,rule)=>sum+rule.weight,0);
  return pool.map(rule=>({rule,probability:rule.weight/total}));
}
export function drawRule(pool,random=Math.random) {
  let roll = random();
  for (const item of pool) {
    roll -= item.probability;
    if (roll < 0) return item.rule;
  }
  return pool.at(-1)?.rule ?? null;
}
export function validateBoard(rules,config) {
  if (!Array.isArray(rules) || rules.length>512) throw Error("每份树最多 512 条规则");
  const ids = new Set();
  const bounds = {goal:[0,2],score:[0,3],direction:[0,2],timing:[0,2],weight:[1,10000],side:[0,2],
    playerCell:[0,25],bounceCell:[0,25],aim:[1,5],move:[0,1],recover:[0,1],powerPct:[50,150],spin:[0,3],
    shotX:[-700,700],shotZ:[50,1500],moveX:[-700,700],moveZ:[50,1500],recoveryX:[-700,700],recoveryZ:[50,1500]};
  for (const rule of rules) {
    if (!rule || typeof rule.id!=="string" || !rule.id.trim() || ids.has(rule.id) ||
      typeof rule.name!=="string" || !rule.name.trim() || rule.name.length>60 || !Object.hasOwn(stages,rule.stage)) {
      throw Error("规则名称为空、阶段错误或编号重复");
    }
    ids.add(rule.id);
    for (const [key,[low,high]] of Object.entries(bounds)) {
      if (!Number.isInteger(rule[key]) || rule[key]<low || rule[key]>high) throw Error(`${rule.name}：${key} 必须是 ${low} 至 ${high} 的整数`);
    }
    for (const key of ["player","bounce"]) {
      const cells=rule[key+"Cells"];
      if (cells===undefined || (Array.isArray(cells) && !cells.length)) continue;
      const anchor=rule[key+"Cell"];
      if (!Array.isArray(cells) || cells.length<2 || cells.length>25 || !cells.includes(anchor) ||
          cells.some(cell=>!Number.isInteger(cell) || cell<1 || cell>25) ||
          connected(anchor,new Set(cells)).length!==cells.length) {
        throw Error(`${rule.name}：${markerInfo[key][0]}范围必须包含主格、不重复且上下左右相连`);
      }
    }
    if (!Number.isInteger(rule.targetDiff) || (rule.targetDiff!==999 && Math.abs(rule.targetDiff)>99) ||
      (rule.level!==0 && !config.levels.some(row=>row.id===rule.level))) throw Error(`${rule.name}：目标分差或档位无效`);
    if ((rule.stage==="return" && (rule.side || rule.move)) || (rule.stage!=="return" && rule.bounceCell) ||
      (rule.stage==="receive" && (rule.recover || rule.moveZ<640)) ||
      (rule.stage==="serve" && (!rule.side || rule.shotZ>640 || Math.abs(rule.shotX)>411 ||
      (rule.side===1 ? rule.shotX>0 || rule.moveX<50 : rule.shotX<0 || rule.moveX>-50) || Math.abs(rule.moveX)>381))) {
      throw Error(`${rule.name}：站位或目标不符合该阶段的场地限制`);
    }
  }
}
export function warnings(rule,config) {
  const notes = [];
  if (rule.stage!=="return" && rule.timing===2 && config.levels.filter(row=>!rule.level || row.id===rule.level).every(row=>row.k_min>1))
    notes.push("当前档位 K 大于 1，发球和接发准备通常无法触发决定拍。");
  if (rule.stage==="receive") return notes;
  const outside = Math.abs(rule.shotX)>411.5 || rule.shotZ>1188.5;
  if (outside) notes.push(rule.aim===1 ? "目标在界外，可能失分。" : "无匹配候选时，备用点在界外。");
  if (rule.timing!==1 && rule.direction!==2) {
    const when = rule.timing===2 && rule.direction===1 ? "争分决定拍" : "若命中争分决定拍";
    if ([2,4,5].includes(rule.aim)) notes.push(`${when}仍会选玩家可接的球。可保留为低权重反应。`);
    if (rule.aim===1 && !outside) {
      const near = cellsFor(rule,"player").some(cell=>{
        const [horizontal,depth]=center(cell);
        return Math.hypot(horizontal-rule.shotX,depth-rule.shotZ)<300;
      });
      notes.push(`${when}：${near ? "目标距选区内的玩家格心不足 3 米，可能接到。" : "定点不保证玩家接不到。"}实战结合球速和站位判定。`);
    }
  }
  const bounce=cellsFor(rule,"bounce");
  const out=bounce.filter(cell=>cell>20 || [0,1].includes(cell%5));
  if (out.length) notes.push(`${out.length===bounce.length?"来球格都":"部分来球格"}在界外，可能先判出界，不进入回击节点。`);
  return notes;
}

const boardX = horizontal => 210+horizontal*0.26;
const boardY = (depth,top) => 360+(top?-1:1)*depth*0.22;
export function fromScreen(key,horizontal,vertical) {
  return [(horizontal-210)/0.26, (vertical-360)/0.22*(key==="player" || key==="shot" ? -1 : 1)];
}
function cellRect(cell,top) {
  const col=(cell-1)%5, row=Math.floor((cell-1)/5);
  return {left:boardX(columns[col]),right:boardX(columns[col+1]),
    upper:boardY(rows[row+(top?1:0)],top),lower:boardY(rows[row+(top?0:1)],top)};
}
function region(rule,key) {
  const cells=new Set(cellsFor(rule,key));
  const top=key==="player";
  const color=markerInfo[key][1];
  let edges="",fills="";
  for (const cell of cells) {
    const {left,right,upper,lower}=cellRect(cell,top);
    fills+=`<rect data-area="${key}-${cell}" x="${left}" y="${upper}" width="${right-left}" height="${lower-upper}"/>`;
    if(cell%5===1 || !cells.has(cell-1)) edges+=`M${left} ${upper}V${lower}`;
    if(cell%5===0 || !cells.has(cell+1)) edges+=`M${right} ${upper}V${lower}`;
    if(!cells.has(cell+(top?5:-5))) edges+=`M${left} ${upper}H${right}`;
    if(!cells.has(cell+(top?-5:5))) edges+=`M${left} ${lower}H${right}`;
  }
  return `<g fill="${color}" fill-opacity=".21">${fills}</g><path d="${edges}" fill="none" stroke="${color}" stroke-width="2"/>`;
}
function rangeHandles(rule,key,obstacles) {
  const anchor=rule[key+"Cell"];
  if (!anchor) return "";
  const top=key==="player", color=markerInfo[key][1];
  const selected=new Set(cellsFor(rule,key));
  const visited=new Set([anchor]), queue=[anchor];
  let handles="";
  for (const parent of queue) {
    for (const cell of adjacent(parent)) {
      if (visited.has(cell)) continue;
      visited.add(cell);
      const remove=selected.has(cell);
      if(remove) queue.push(cell);
      const {left,right,upper,lower}=cellRect(cell,top);
      const midX=(left+right)/2, midY=(upper+lower)/2;
      const horizontal=Math.abs(cell-parent)===1;
      const sideX=cell>parent?left+12:right-12;
      const sideY=(cell>parent)===top?lower-12:upper+12;
      const choices=horizontal?[[sideX,midY],[sideX,upper+14],[sideX,lower-14]]:
        [[midX,sideY],[left+14,sideY],[right-14,sideY]];
      choices.push([left+14,midY],[right-14,midY],[midX,upper+14],[midX,lower-14]);
      const [posX,posY]=choices.find(([horizontal,vertical])=>obstacles.every(rect=>
        Math.abs(rect.x-horizontal)>rect.width+12 || Math.abs(rect.y-vertical)>rect.height+12)) ?? choices[0];
      const reduced={...rule};
      if (remove) toggleCell(reduced,key,cell);
      const kept=new Set(cellsFor(reduced,key));
      const removed=remove?[...selected].filter(value=>!kept.has(value)):[];
      const title=`${markerInfo[key][0]}：${remove?"移除 "+removed.map(cellName).join("、"):"增加 "+cellName(cell)}`;
      handles+=`<g role="button" tabindex="0" class="area-handle ${remove?"minus":"plus"}" data-region="${key}" data-cell="${cell}" data-cut="${removed.join(",")}"
        aria-label="${title}" transform="translate(${posX} ${posY})"><title>${title}</title>
        <circle r="16" fill="transparent"/><circle class="handle-face" r="10.5" fill="${remove?color:"#103543"}" stroke="${color}" stroke-width="1.6"/>
        <path d="M-4.5 0H4.5${remove?"":"M0 -4.5V4.5"}" fill="none" stroke="${remove?"#0a303a":color}" stroke-width="2.3" stroke-linecap="round"/></g>`;
    }
  }
  return handles;
}
export function boardSvg(rule,active) {
  const serve = rule.stage==="serve", receive = rule.stage==="receive";
  const regions=rule.stage==="return"?["player","bounce"]:["player"];
  const obstacles=[];
  const markers = available(rule.stage).sort((left,right)=>Number(left===active)-Number(right===active));
  const nodes = markers.map(key=>{
    const [caption,color] = markerInfo[key];
    const [horizontal,depth] = point(rule,key);
    const top = key==="player" || key==="shot";
    const left = boardX(horizontal), vertical = boardY(depth,top);
    const enabled = isActive(rule,key);
    const tag = !enabled ? (key==="move"?"不移动":key==="recovery"?"自动回位":"不限") :
      key==="shot" && rule.aim!==1 ? "参考点" : caption;
    const {left:cellLeft,right:cellRight,upper:cellUpper,lower:cellLower} = cellRect(cellAt(horizontal,depth),top);
    const tagWidth = Math.min(tag.length*12+12,cellRight-cellLeft-2);
    const tagLeft = clamp(left-tagWidth/2,cellLeft+1,cellRight-1-tagWidth)-left;
    const preferBelow = vertical < 65 || (key==="bounce" && vertical<590);
    const belowY = vertical+15, aboveY = vertical-29;
    const fitsBelow = belowY+14 <= cellLower-1;
    const fitsAbove = aboveY >= cellUpper+1;
    const tagY = (preferBelow ? (fitsBelow ? belowY : aboveY) : (fitsAbove ? aboveY : belowY))-vertical;
    obstacles.push({x:left,y:vertical,width:15,height:15},
      {x:left+tagLeft+tagWidth/2,y:vertical+tagY+7,width:tagWidth/2,height:7});
    const shape = key==="shot" ? `<circle r="12" stroke="${color}" fill="#092e3a" stroke-width="3"/><circle r="5.5" fill="${color}"/>` :
      key==="bounce" ? `<circle r="11" fill="${color}"/><path d="M-8 -7Q2 0 -8 7M8 -7Q-2 0 8 7" fill="none" stroke="#527333" stroke-width="1.8"/>` :
      `<circle r="12" fill="${color}" stroke="#edfffc" stroke-width="1.6"/><circle cy="-3" r="3.4" fill="#102e40"/><path d="M-6 6Q-6 0 0 0T6 6Z" fill="#102e40"/>`;
    return `<g class="pin" data-pin="${key}" transform="translate(${left} ${vertical})" opacity="${enabled?1:.52}">
      <circle r="23" fill="transparent"/>${active===key?`<circle r="19" stroke="${color}" fill="${color}" fill-opacity=".22" stroke-width="1.6"/>`:""}
      ${shape}<g transform="translate(${tagLeft} ${tagY})" pointer-events="none"><rect width="${tagWidth}" height="14" rx="5" fill="#0a202f" opacity=".94"/>
      <text x="${tagWidth/2}" y="11" fill="${key==="move"||key==="recovery"?"#adcaff":color}" font-size="12" font-weight="600" text-anchor="middle">${tag}</text></g></g>`;
  });
  const grid = [true,false].map(top=>Array.from({length:25},(_,index)=>{
    const [horizontal,depth]=center(index+1);
    return `<text x="${boardX(horizontal)}" y="${boardY(depth,top)+4}">${cellName(index+1)}</text>`;
  }).join("")).join("");
  const serviceBox = serve ? `<rect x="${rule.side===1?103:210}" y="219.2" width="107" height="140.8" fill="#3bcfff" opacity=".17"/>` : "";
  const origin = serve ? [rule.move?rule.moveX:(rule.side===1?180:-180),1269] : point(rule,"bounce");
  const start = [boardX(origin[0]),boardY(origin[1],false)];
  const finish = [boardX(rule.shotX),boardY(rule.shotZ,true)];
  return `<svg viewBox="0 0 420 720" xmlns="http://www.w3.org/2000/svg" aria-label="AI 战术画板，拖动控制点，点击加减号调整条件范围">
    <defs><linearGradient id="surface" x2="0" y2="1"><stop stop-color="#22675f"/><stop offset="1" stop-color="#215663"/></linearGradient>
    <pattern id="grain" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".55" fill="#fafcff" opacity=".11"/></pattern></defs>
    <rect x="28" y="30" width="364" height="660" fill="#173f49" stroke="#6d9caa" stroke-opacity=".33" rx="7"/>
    <rect x="103.01" y="98.53" width="213.98" height="522.94" fill="url(#surface)"/>
    <rect x="28" y="30" width="364" height="660" fill="url(#grain)"/>
    ${serviceBox}${regions.map(key=>region(rule,key)).join("")}
    <g fill="none" stroke="#cee8ed" opacity=".38" stroke-dasharray="4 5">
      ${columns.slice(1,-1).map(horizontal=>`<path d="M${boardX(horizontal)} 30V690"/>`).join("")}
      ${rows.slice(1,-1).flatMap(depth=>[true,false].map(top=>`<path d="M28 ${boardY(depth,top)}H392"/>`)).join("")}
    </g>
    <g text-anchor="middle" font-size="11" font-weight="500" fill="#e2fff8" opacity=".43">${grid}</g>
    <path d="M67.39 98.53H352.61V621.47H67.39ZM103.01 98.53V621.47M316.99 98.53V621.47M103 219.2H317M103 500.8H317M210 219.2V500.8M210 98.53v8M210 621.47v-8" fill="none" stroke="#edfffa" stroke-opacity=".88" stroke-width="1.8"/>
    <path d="M54 362H366" stroke="#071e26" stroke-width="6"/><path d="M54 359H366" stroke="#e2f4f3" stroke-width="2.5"/>
    <g fill="#edfffe"><circle cx="54" cy="360" r="4"/><circle cx="366" cy="360" r="4"/></g>
    <g font-size="12.5" font-weight="600" text-anchor="middle" letter-spacing="2"><text x="210" y="20" fill="#9de8b2">玩家半场</text><text x="210" y="710" fill="#8fcbff">AI 半场</text></g>
    ${receive ? "" : `<path d="M${start.join(" ")} Q${(start[0]+finish[0])/2+22} ${(start[1]+finish[1])/2} ${finish.join(" ")}" stroke="#78e6ff" stroke-width="2.3" stroke-dasharray="7 6" fill="none" opacity=".94"/>
      ${rule.recover?`<path d="M${start.join(" ")} L${boardX(rule.recoveryX)} ${boardY(rule.recoveryZ,false)}" stroke="#80a3ff" stroke-width="2.5" stroke-dasharray="3 5"/>`:""}`}
    ${nodes.join("")}${regions.map(key=>rangeHandles(rule,key,obstacles)).join("")}</svg>`;
}
