const find = id => document.getElementById(id);
const court = find("court");
const play = find("play");
const seek = find("seek");
const library = find("patterns");
const filters = find("groups");
const search = find("search");
const steps = find("steps");
const ns = "http://www.w3.org/2000/svg";
const shots = {
  快: {duration:1.15, height:10, label:"快球"},
  平: {duration:1.45, height:16, label:"平击"},
  高: {duration:1.9, height:36, label:"高弹／高深球"},
  切: {duration:1.55, height:13, label:"低切／短球"},
  缓: {duration:2.05, height:22, label:"减速球"},
  吊: {duration:2.15, height:60, label:"过顶挑高"}
};
const comparisons = [[15,16,20,24], [1,2,3], [8,9,10], [22,24,31], [24,25,27], [28,41,44], [34,35,36], [48,49,50]];
const point = value => value.split(",").map(Number);
const tactics = tacticsGroups.flatMap(([group, branches]) => branches.flatMap(([branch, entries]) => entries.map(
  ([title, idea, cost, ...sequence]) => ({group, branch, title, idea, cost, sequence})
))).map((entry, index) => ({
  ...entry,
  id:index + 1,
  sequence:entry.sequence.map(value => {
    const [geometry, action] = value.split("|");
    const [start, target, type] = geometry.split(" ");
    const [actionLabel, opponent] = action.split("/");
    return {start:point(start), target:point(target), actionLabel, opponent:opponent ? point(opponent) : null, ...shots[type]};
  })
}));
const colors = ["#d8ec91", "#ffa890"];
const abbreviate = id => String(id).padStart(2,"0");
const playerAt = coordinate => Number(coordinate[1] < 0);
const svg = (tag, attrs, parent) => {
  const node = document.createElementNS(ns, tag);
  for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
  parent?.append(node);
  return node;
};
const project = ([cross,depth]) => [165 + cross * 18, 246 + depth * 16];
const pathBetween = (pointA, pointB) => {
  const [fromX,fromY] = project(pointA);
  const [toX,toY] = project(pointB);
  return `M ${fromX} ${fromY} L ${toX} ${toY}`;
};
const rect = (left, top, right, bottom, attrs) => {
  const [x,y] = project([left,top]);
  const [x2,y2] = project([right,bottom]);
  return svg("rect",{x,y,width:x2-x,height:y2-y,...attrs},court);
};
const rule = (from,to,attrs) => svg("path",{d:pathBetween(from,to),...attrs},court);
const coords = (node, location) => {
  const [cx,cy] = project(location);
  node.setAttribute("cx",cx);
  node.setAttribute("cy",cy);
};
const interpolate = (from,to,fraction) => from.map((value,index) => value+(to[index]-value)*fraction);
const clamp = value => Math.max(0,Math.min(1,value));
const ease = value => value * value * (3 - 2 * value);
const distance = (left,right) => Math.hypot(left[0]-right[0],left[1]-right[1]);
const standBeyond = (target,amount) => [target[0],Math.sign(target[1]) * Math.min(13.6,Math.abs(target[1])+amount)];
const buildFrames = sequence => {
  let positions = [[0,10],[0,-10]];
  let startsAt = 0;
  return sequence.map((shot,index) => {
    const hitter = playerAt(shot.start);
    const receiver = 1-hitter;
    const next = sequence[index+1];
    const receiverContact = next?.start;
    const volley = receiverContact && Math.abs(receiverContact[1]) < Math.abs(shot.target[1]) - .15;
    const startPositions = [...positions];
    startPositions[hitter] = shot.start;
    if (shot.opponent && index === 0) startPositions[receiver] = shot.opponent;
    const endPositions = [...startPositions];
    endPositions[hitter] = next?.opponent || sequence[index+2]?.start || [shot.start[0]*.42,shot.start[1]];
    endPositions[receiver] = receiverContact || interpolate(startPositions[receiver],standBeyond(shot.target,1.3),.55);
    positions = endPositions;
    const frame = {...shot,hitter,receiver,startPositions,endPositions,startsAt,volley,receiverContact};
    startsAt += shot.duration;
    return frame;
  });
};

rect(-6.65,-13.75,6.65,13.75,{fill:"#23483e",rx:6});
rect(-5.485,-11.885,5.485,11.885,{fill:"#356454",stroke:"#f2f7e3","stroke-width":1.35});
rect(-4.115,-11.885,4.115,11.885,{fill:"#417564",stroke:"#f2f7e3","stroke-width":1.35});
[-6.4,6.4].forEach(depth => rule([-4.115,depth],[4.115,depth],{stroke:"#f2f7e3","stroke-width":1.35}));
rule([0,-6.4],[0,6.4],{stroke:"#f2f7e3","stroke-width":1.35});
rule([-5.7,0],[5.7,0],{stroke:"#122e26","stroke-width":5});
rule([-5.7,0],[5.7,0],{stroke:"#eff6e6","stroke-width":1.6,"stroke-dasharray":"3 2"});
const defs = svg("defs",{},court);
colors.forEach((color,index) => {
  const marker = svg("marker",{id:`move-${index}`,orient:"auto",viewBox:"0 0 10 10",refX:9,refY:5,markerWidth:5,markerHeight:5},defs);
  svg("path",{d:"M 1 1 L 9 5 L 1 9",stroke:color,fill:"none","stroke-width":1.9},marker);
});
const flyingPath = svg("path",{fill:"none",stroke:"#fff","stroke-width":2.1,"stroke-linecap":"round"},court);
const bounce = svg("circle",{r:5,stroke:"#fff","stroke-width":1.5},court);
const motionPaths = colors.map((color,index) => svg("path",{fill:"none",stroke:color,"stroke-width":1.55,"stroke-dasharray":"4 4","marker-end":`url(#move-${index})`},court));
const players = colors.map(color => svg("circle",{r:8,fill:color,stroke:"#19392d","stroke-width":2},court));
const shadow = svg("circle",{r:3,fill:"#10291f",opacity:.75},court);
const ball = svg("circle",{r:4.4,fill:"#fdffdf",stroke:"#23483e","stroke-width":1.2},court);
const hit = svg("circle",{r:12,fill:"none","stroke-width":1.3},court);

let active = tactics.find(entry => entry.id === Number(location.hash.slice(1))) || tactics[14];
let activeGroup = active.group;
let frames, duration;
let time = 0;
let playing = false;
let lastTick = null;
let animationId = null;
let replayTimer = null;
let shownIndex = -1;

function button(label, handler, parent, className) {
  const node = document.createElement("button");
  node.type = "button";
  node.textContent = label;
  if (className) node.className = className;
  node.addEventListener("click",handler);
  parent.append(node);
  return node;
}

function renderLibrary() {
  const query = search.value.trim().toLowerCase();
  for (const node of filters.children) node.setAttribute("aria-pressed",String(node.dataset.group===activeGroup && !query));
  library.replaceChildren();
  let branchKey = "";
  for (const entry of tactics) {
    if (query ? !`${abbreviate(entry.id)} ${entry.title} ${entry.group} ${entry.branch} ${entry.idea}`.toLowerCase().includes(query) : entry.group !== activeGroup) continue;
    if (`${entry.group}/${entry.branch}` !== branchKey) {
      branchKey = `${entry.group}/${entry.branch}`;
      const heading = document.createElement("h3");
      heading.textContent = query ? `${entry.group} / ${entry.branch}` : entry.branch;
      library.append(heading);
    }
    const choice = button("",() => select(entry,{autoplay:true}),library,"pattern");
    const number = document.createElement("span");
    number.textContent = abbreviate(entry.id);
    choice.append(number,entry.title);
    choice.dataset.id = entry.id;
    if (entry === active) choice.setAttribute("aria-current","true");
  }
  if (!library.children.length) library.textContent = "没有匹配打法，试试「发球」或「上网」。";
}

function select(entry, {updateAddress = true, autoplay = false} = {}) {
  active = entry;
  activeGroup = entry.group;
  stop();
  frames = buildFrames(entry.sequence);
  duration = frames.reduce((sum,frame) => sum+frame.duration,0);
  time = 0;
  shownIndex = -1;
  find("crumb").textContent = `${entry.group} / ${entry.branch} · ${abbreviate(entry.id)}`;
  find("pattern-title").textContent = entry.title;
  find("idea").textContent = entry.idea;
  find("cost").textContent = entry.cost;
  steps.replaceChildren();
  frames.forEach((frame,index) => {
    const element = document.createElement("li");
    steps.append(element);
    const node = button("",() => goTo(index),element,"step");
    const label = document.createElement("small");
    label.textContent = `第 ${index+1} 拍 · ${frame.hitter ? "对手" : "我方"} · ${frame.label}`;
    node.append(label,frame.actionLabel);
  });
  const related = find("related");
  related.replaceChildren();
  const ids = [...new Set(comparisons.filter(row => row.includes(entry.id)).flat())].filter(id => id !== entry.id);
  for (const id of ids) {
    const relatedEntry = tactics[id-1];
    button(`对照：${relatedEntry.title}`,() => {
      search.value = "";
      select(relatedEntry,{autoplay:true});
    },related);
  }
  if (updateAddress) history.replaceState(null,"",`#${abbreviate(entry.id)}`);
  renderLibrary();
  render();
  if (autoplay) start();
}

function frameIndex() {
  return frames.findLastIndex(frame => time >= frame.startsAt);
}

function render() {
  const index = frameIndex();
  const frame = frames[index];
  const fraction = clamp((time-frame.startsAt)/frame.duration);
  const destination = frame.volley ? frame.receiverContact : frame.target;
  const bounceTime = frame.receiverContact && !frame.volley ? .72 : 1;
  const approach = fraction <= bounceTime;
  const airFraction = approach ? fraction/bounceTime : (fraction-bounceTime)/(1-bounceTime);
  const ground = approach ? interpolate(frame.start,destination,airFraction) :
    interpolate(destination,frame.receiverContact,airFraction);
  const lift = Math.sin(Math.PI*airFraction) * frame.height * (approach ? 1 : .35);
  const [ballX,ballY] = project(ground);
  ball.setAttribute("cx",ballX);
  ball.setAttribute("cy",ballY-lift);
  coords(shadow,ground);
  coords(bounce,frame.target);
  bounce.setAttribute("fill",frame.volley ? "none" : "#ebf5e4");
  bounce.setAttribute("opacity",fraction >= bounceTime ? "1" : ".64");
  coords(hit,frame.start);
  hit.setAttribute("stroke",colors[frame.hitter]);
  hit.setAttribute("opacity",String(1-fraction*.7));
  flyingPath.setAttribute("d", pathBetween(frame.start,destination)
    + (frame.receiverContact && !frame.volley ? pathBetween(destination,frame.receiverContact) : ""));
  flyingPath.setAttribute("opacity", ".66");
  players.forEach((node,player) => {
    const from = frame.startPositions[player];
    const to = frame.endPositions[player];
    const late = frame.actionLabel.includes("才前插") && player === frame.receiver ? .53 : 0;
    coords(node,interpolate(from,to,ease(clamp((fraction-late)/(1-late)))));
    motionPaths[player].setAttribute("d",pathBetween(from,to));
    motionPaths[player].setAttribute("opacity",distance(from,to) > .45 ? ".65" : "0");
  });
  seek.value = Math.round(time/duration*1000);
  seek.setAttribute("aria-valuetext",`第 ${index+1} 拍，${Math.round(time/duration*100)}%`);
  if (shownIndex !== index) {
    for (const [step,element] of [...steps.children].entries()) {
      if (step===index) element.firstChild.setAttribute("aria-current","step");
      else element.firstChild.removeAttribute("aria-current");
    }
    find("prev").disabled = index === 0;
    find("next").disabled = index === frames.length-1;
    shownIndex = index;
  }
}

function goTo(index) {
  stop();
  time = frames[Math.max(0,Math.min(frames.length-1,index))].startsAt;
  render();
}

function stop() {
  if (animationId !== null) cancelAnimationFrame(animationId);
  if (replayTimer !== null) clearTimeout(replayTimer);
  animationId = null;
  replayTimer = null;
  playing = false;
  lastTick = null;
  play.textContent = "播放";
}

function tick(now) {
  if (!playing) return;
  if (lastTick !== null) time = Math.min(duration,time+Math.min(64,now-lastTick)/1000*Number(find("speed").value));
  lastTick = now;
  render();
  if (time < duration) animationId = requestAnimationFrame(tick);
  else {
    animationId = null;
    replayTimer = setTimeout(() => {
      replayTimer = null;
      time = 0;
      lastTick = null;
      render();
      animationId = requestAnimationFrame(tick);
    },1000);
  }
}

function start() {
  if (time >= duration) time = 0;
  playing = true;
  play.textContent = "暂停";
  animationId = requestAnimationFrame(tick);
}

play.addEventListener("click",() => playing ? stop() : start());
find("restart").addEventListener("click",() => goTo(0));
find("prev").addEventListener("click",() => goTo(frameIndex()-1));
find("next").addEventListener("click",() => goTo(frameIndex()+1));
seek.addEventListener("input",() => {
  stop();
  time = Number(seek.value)/1000*duration;
  render();
});
search.addEventListener("input",renderLibrary);
for (const [group] of tacticsGroups) {
  const control = button(group,() => {
    search.value = "";
    activeGroup = group;
    library.scrollTop = 0;
    renderLibrary();
  },filters);
  control.dataset.group = group;
}
window.addEventListener("hashchange",() => {
  const entry = tactics.find(item => item.id === Number(location.hash.slice(1)));
  if (entry) {
    search.value = "";
    select(entry,{updateAddress:false});
  }
});
find("total").textContent = `${tacticsGroups.length} 类 / ${tactics.length} 套示意`;
select(active,{updateAddress:false});
