export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const lerp = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
export const smooth = t => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };

function shot(time, actor, from, bounce, bounceTime, to, endTime, options = {}) {
  return { time, actor, from, bounce, bounceTime, to, endTime, peak: 1.4, ...options };
}

const previews = [
  { start: .34, end: .71, target: [-5.2, .03, 9], name: '第1次：界外', safe: false, hand: [[.48, .91], [.4, .77], [.3, .68]] },
  { start: .83, end: 1.13, target: [5.3, .03, 8.2], name: '第2次：界外', safe: false, hand: [[.48, .91], [.61, .77], [.71, .66]] },
  { start: 1.24, end: 1.58, target: [-3.5, .03, 8.2], name: '第3次：界内', safe: true, hand: [[.48, .91], [.43, .78], [.37, .69]] },
];

export const SCENARIOS = [
  {
    id: 'adjust', name: '操作 · 快速调整', template: '划动快慢快 → 松手后0.2秒转场 → 主角身后击球 → 离拍再切跟球', duration: 4.55,
    description: '三次独立滑动：界外 → 界外 → 界内。最后一次所选区间慢放，其余原速；最后松手后暂停重演0.2秒，转到主角身后再继续到击球。操作与触球的原比赛时刻保持。',
    mainActor: 'home', keyContacts: [1.8], keyBounces: [2.9], defaults: { cameraCutAfter: .19 }, operation: { start: .22, end: 1.8, gestures: previews },
    shots: [
      shot(.1, 'away', [-2, 1.05, 9], [2.4, .04, -6.3], 1.05, [2.9, 1.05, -8.8], 1.8),
      shot(1.8, 'home', [2.9, 1.05, -8.8], [-3.5, .04, 8.2], 2.9, [-4.5, .12, 13], 4.3, { speed: 156 }),
    ],
    result: { time: 4.3, label: '这一拍得分', winner: 'home' },
  },
  {
    id: 'react', name: '操作 · 快速反应', template: '游戏视角看来球与划动 → 松手后0.2秒转场 → 主角身后击球 → 离拍再切跟球', duration: 4.46,
    description: '保留划动前1秒铺垫和划动快—慢—快节奏。松手后暂停重演0.2秒，转到主角身后再继续；原比赛划动0.31秒、松手至触球0.09秒不变，触球后慢放。',
    mainActor: 'home', keyContacts: [1.4], keyBounces: [2.44], defaults: { cameraCutAfter: .19 },
    initialPositions: { home: [-2.11, 0, -3.72], away: [-1.56, 0, 3.12] },
    operation: { start: .92, end: 1.4, gestures: [
      { start: 1, end: 1.31, target: [-3.3, .03, 6.8], name: '一次有效滑动', safe: true, hand: [[.47, .9], [.42, .76], [.34, .67]] },
    ] },
    shots: [
      shot(.02, 'home', [-1.65, 1.05, -3.4], [-1.4, .04, 1.8], .46, [-1.1, .95, 2.8], .9, { peak: 1.1 }),
      shot(.9, 'away', [-1.1, .95, 2.8], null, null, [1.15, .85, -2.5], 1.4, { peak: .16 }),
      shot(1.4, 'home', [1.15, .85, -2.5], [-3.3, .04, 6.8], 2.44, [-4, .12, 13], 4.26, { peak: .65, speed: 142, volley: true }),
    ],
    result: { time: 4.26, label: '截击得分', winner: 'home' },
  },
  {
    id: 'winner', name: '单拍 · 高速压线', template: '背后看碰拍慢动作 → 离拍几米后切球与界线特写', duration: 4.7,
    description: '击球者背后看来球、走位、碰拍和刚离拍；球飞出一小段再切球近景，连续跟到界线附近触地、弹起。默认离拍0.18秒后切镜，可调切换点。',
    mainActor: 'home', keyContacts: [1.6], keyBounces: [2.58],
    shots: [
      shot(.1, 'away', [-2.8, 1.1, 9.2], [2.05, .04, -6.3], .9, [2.65, 1.08, -8.4], 1.6),
      shot(1.6, 'home', [2.65, 1.08, -8.4], [4.08, .04, 10.55], 2.58, [4.5, .08, 13.7], 4.45, { peak: .85, speed: 185, line: true }),
    ],
    result: { time: 4.45, label: '高速压线 · 得分', winner: 'home' },
  },
  {
    id: 'serve', name: '单拍 · 发球得分', template: '背后看抛球 → 对面近看发球 → 跟球至得分', duration: 4.45,
    description: '只看本次发球：抛球、挥拍、碰拍、落地弹起和得分。前后没有上一分；不是整段慢放，重点只有接触前后。',
    mainActor: 'home', keyContacts: [1.28], keyBounces: [2.18], serve: { start: .06, contact: 1.28 },
    shots: [
      shot(1.28, 'home', [-1.7, 2.7, -11.15], [1.7, .04, 4.7], 2.18, [2.55, .12, 13.3], 4.2, { peak: .18, speed: 180, serve: true }),
    ],
    result: { time: 4.2, label: '本次发球直接得分', winner: 'home' },
  },
  {
    id: 'rescue', name: '单拍 · 极限救球', template: '背后看追球 → 对面看救球动作并连续跟球', duration: 4.5,
    description: '先从主角背后看跑向边线外，再在救球时切到对手身后近看伸拍动作。球打出后同机位连续跟随，保留落点与接球方参照。',
    mainActor: 'home', keyContacts: [1.8], keyBounces: [3], rescue: true,
    shots: [
      shot(.1, 'away', [2.8, 2.2, 5.5], [3.6, .04, -7], .95, [4.6, .48, -9.2], 1.8, { peak: .5 }),
      shot(1.8, 'home', [4.6, .48, -9.2], [-3.1, .04, 8.8], 3, [-3.4, 1.1, 10.1], 3.9, { peak: 2, speed: 126, rescue: true }),
      shot(3.9, 'away', [-3.4, 1.1, 10.1], [0, .04, -6], 5.1, [.2, 1, -8], 5.8),
    ],
    result: { time: 3.9, label: '救球接回 · 相持继续', winner: null },
  },
  {
    id: 'combo', name: '多拍 · 短球调动', template: '击球跟球 → 顶视连续看短球落点与对手回球 → 主角下一次触球再切镜', duration: 7.85,
    description: '主角先放短，对手上网接回，再挑高。短球接近首次落地时进入固定顶视，连续交代落点、对手上网接球及球飞回主角；直到主角下一次实际触球才切跟球镜头。顶视持续不代表全程慢放。',
    mainActor: 'home', keyContacts: [5], keyBounces: [2.55, 6.72], combo: true,
    shots: [
      shot(.12, 'away', [-2, 1.1, 9], [1, .04, -6.2], .92, [1.2, 1, -8.2], 1.55),
      shot(1.55, 'home', [1.2, 1, -8.2], [.35, .04, 1.1], 2.55, [.55, .8, 1.8], 3.5, { peak: .75, drop: true }),
      shot(3.5, 'away', [.55, .8, 1.8], [.5, .04, -4.8], 4.25, [.8, 1.05, -5.8], 5, { peak: 1 }),
      shot(5, 'home', [.8, 1.05, -5.8], [.9, .04, 10.1], 6.72, [1.15, .1, 13.5], 7.6, { peak: 3.8, lob: true, speed: 108 }),
    ],
    result: { time: 7.6, label: '短球调动 → 挑高得分', winner: 'home' },
  },
  {
    id: 'rally', name: '多拍 · 连续节选', template: '背后看连续过程 → 最后一拍切对面并跟球', duration: 10.5,
    description: '只展示主角连续过程中的第13、14、15次回球，中间对手回球一起保留。实际原过程约10秒，慢放后是否超过12秒会实时计算。',
    mainActor: 'home', keyContacts: [8.35], keyBounces: [9.28], continuous: true,
    shots: [
      shot(.1, 'away', [-2.8, 1.1, 9], [2.5, .04, -6.9], .95, [2.9, 1.1, -9.1], 1.65),
      shot(1.65, 'home', [2.9, 1.1, -9.1], [-2.8, .04, 6.9], 2.6, [-3.2, 1.05, 9], 3.3, { count: 13, speed: 152 }),
      shot(3.3, 'away', [-3.2, 1.05, 9], [-2.8, .04, -7], 4.25, [-3.2, 1.05, -9.1], 4.95),
      shot(4.95, 'home', [-3.2, 1.05, -9.1], [2.8, .04, 6.9], 5.95, [3.2, 1.05, 9], 6.65, { count: 14, speed: 160 }),
      shot(6.65, 'away', [3.2, 1.05, 9], [1.8, .04, -6.9], 7.6, [2.3, 1.1, -8.7], 8.35),
      shot(8.35, 'home', [2.3, 1.1, -8.7], [-3.98, .04, 10.3], 9.28, [-4.5, .08, 13.5], 10.3, { count: 15, speed: 182, line: true }),
    ],
    result: { time: 10.3, label: '第15次回球 · 高速球得分', winner: 'home' },
  },
];

export const DEFAULT_SETTINGS = {
  hitEnabled: true, hitSpeed: .1, hitBefore: .05, hitAfter: .15,
  bounceEnabled: true, bounceSpeed: .3, bounceBefore: .1, bounceAfter: .1,
  landingPitch: 10, landingPadding: 1.1, cameraCutBefore: 0, cameraCutAfter: .18,
  baseSpeed: 1, operationSlowEnabled: true, operationSpeed: .1, operationSlowStart: 20, operationSlowEnd: 60, normalSpeed: false,
  clipStart: 0, clipEnd: 4.7, cameraMode: 'auto', actorView: 'home',
};

export const OPERATION_TRANSITION_SECONDS = .2;

export function operationTransition(scene, settings) {
  const time = scene.operation?.gestures.at(-1)?.end;
  if (settings.cameraMode !== 'auto' || time === undefined || time < settings.clipStart || time >= settings.clipEnd) return null;
  return { time, duration: OPERATION_TRANSITION_SECONDS };
}

export function shotPoint(shot, time) {
  if (!shot.bounce) {
    const u = clamp((time - shot.time) / (shot.endTime - shot.time), 0, 1);
    const p = mix3(shot.from, shot.to, u);
    p[1] += shot.peak * Math.sin(Math.PI * u);
    return p;
  }
  const first = time <= shot.bounceTime;
  const a = first ? shot.from : shot.bounce;
  const b = first ? shot.bounce : shot.to;
  const start = first ? shot.time : shot.bounceTime;
  const end = first ? shot.bounceTime : shot.endTime;
  const u = clamp((time - start) / (end - start), 0, 1);
  const p = mix3(a, b, u);
  p[1] += (first ? shot.peak : .6) * Math.sin(Math.PI * u);
  return p;
}

export function activeShot(scene, time) {
  let active = null;
  for (const s of scene.shots) {
    if (s.time <= time) active = s;
    else break;
  }
  return active;
}

export function ballAt(scene, time) {
  const s = activeShot(scene, time);
  if (s) return shotPoint(s, time);
  if (scene.serve) {
    const end = scene.shots[0].from;
    const u = clamp((time - scene.serve.start) / (scene.serve.contact - scene.serve.start), 0, 1);
    return [end[0], 1.2 + 1.5 * u + 1.15 * Math.sin(Math.PI * u), end[2]];
  }
  return scene.shots[0].from;
}

export function playerAt(scene, actor, time) {
  const own = scene.shots.filter(s => s.actor === actor);
  const defaultPoint = scene.initialPositions?.[actor] || (actor === 'home' ? [0, 0, -8.8] : [0, 0, 8.8]);
  const nodes = [{ time: 0, point: defaultPoint }];
  for (const s of own) {
    const base = [s.from[0] - .46, 0, s.from[2] + (actor === 'home' ? -.32 : .32)];
    const earlier = s.serve ? 0 : Math.max(0, s.time - (scene.rescue ? 1.45 : 1.25));
    if (s.serve) nodes[0].point = base;
    nodes.push({ time: earlier, point: nodes.at(-1).point }, { time: s.time, point: base });
    nodes.push({ time: s.time + .28, point: base });
  }
  nodes.sort((a, b) => a.time - b.time);
  let previous = nodes[0];
  for (const next of nodes.slice(1)) {
    if (time < next.time) {
      const u = (time - previous.time) / Math.max(.001, next.time - previous.time);
      return mix3(previous.point, next.point, smooth(u));
    }
    previous = next;
  }
  return previous.point;
}

export function racketAt(scene, actor, time) {
  const own = scene.shots.filter(s => s.actor === actor);
  const next = own.reduce((closest, s) => !closest || Math.abs(s.time - time) < Math.abs(closest.time - time) ? s : closest, null);
  const base = playerAt(scene, actor, time);
  if (next && Math.abs(time - next.time) < .52) {
    const delta = time - next.time;
    const p = [...next.from];
    p[0] += Math.sin(delta * 5) * .9;
    p[2] += delta * (actor === 'home' ? 2.5 : -2.5);
    p[1] += Math.abs(delta) * .1;
    return { point: p, swing: delta / .52, shot: next };
  }
  return { point: [base[0] + .6, .96, base[2] + (actor === 'home' ? .25 : -.25)], swing: -.7, shot: next };
}

function operationSlowWindow(scene, settings) {
  const gesture = scene.operation?.gestures.at(-1);
  if (!gesture) return null;
  const start = clamp(settings.operationSlowStart, 0, 99), end = clamp(settings.operationSlowEnd, start + 1, 100);
  return {
    type: 'operation', time: gesture.start, start: lerp(gesture.start, gesture.end, start / 100), end: lerp(gesture.start, gesture.end, end / 100), rate: clamp(settings.operationSpeed, .05, 1),
  };
}

function firstBounceTimes(scene) {
  return [...new Set(scene.shots.filter(shot => shot.bounceTime != null && scene.keyBounces.includes(shot.bounceTime)).map(shot => shot.bounceTime))];
}

export function slowWindows(scene, settings) {
  const windows = [];
  const operation = operationSlowWindow(scene, settings);
  if (operation && settings.operationSlowEnabled) windows.push(operation);
  if (settings.hitEnabled) scene.keyContacts.forEach(time => windows.push({
    type: 'hit', time, start: Math.max(0, time - (scene.operation ? 0 : settings.hitBefore)), end: Math.min(scene.duration, time + settings.hitAfter), rate: clamp(settings.hitSpeed, .05, 1),
  }));
  if (settings.bounceEnabled) firstBounceTimes(scene).forEach(time => windows.push({
    type: 'bounce', time, start: Math.max(0, time - settings.bounceBefore), end: Math.min(scene.duration, time + settings.bounceAfter), rate: clamp(settings.bounceSpeed, .05, 1),
  }));
  return windows.filter(w => w.end > w.start);
}

export function inOperation(scene, time) {
  return Boolean(scene.operation && time >= scene.operation.start && time < scene.operation.end);
}

export function playbackRate(scene, time, settings) {
  if (settings.normalSpeed) return 1;
  if (scene.operation && time >= scene.operation.start && time < scene.keyContacts.at(-1)) {
    const window = operationSlowWindow(scene, settings);
    return settings.operationSlowEnabled && time >= window.start && time < window.end ? window.rate : 1;
  }
  let rate = clamp(settings.baseSpeed, .05, 3);
  for (const w of slowWindows(scene, settings)) {
    if (time >= w.start && time < w.end) rate = Math.min(rate, w.rate);
  }
  return rate;
}

export function timeSlices(scene, settings) {
  const start = clamp(settings.clipStart, 0, scene.duration);
  const end = clamp(settings.clipEnd, start, scene.duration);
  const breaks = [start, end];
  for (const w of slowWindows(scene, settings)) breaks.push(clamp(w.start, start, end), clamp(w.end, start, end));
  if (scene.operation) breaks.push(clamp(scene.operation.start, start, end), clamp(scene.operation.gestures.at(-1).end, start, end), clamp(scene.operation.end, start, end), clamp(scene.keyContacts.at(-1), start, end));
  const points = [...new Set(breaks)].sort((a, b) => a - b);
  return points.slice(0, -1).map((a, i) => ({ start: a, end: points[i + 1], rate: playbackRate(scene, (a + points[i + 1]) / 2, settings) })).filter(s => s.end > s.start);
}

export function displayDuration(scene, settings, endTime = settings.clipEnd) {
  return timeSlices(scene, { ...settings, clipEnd: Math.min(endTime, settings.clipEnd) }).reduce((sum, s) => sum + (s.end - s.start) / s.rate, 0);
}

export function advance(scene, time, realDelta, settings) {
  let t = time;
  let remaining = Math.max(0, realDelta);
  for (const slice of timeSlices(scene, settings)) {
    if (slice.end <= t + 1e-9) continue;
    t = Math.max(t, slice.start);
    const cost = (slice.end - t) / slice.rate;
    if (remaining < cost) return Math.min(settings.clipEnd, t + remaining * slice.rate);
    remaining -= cost;
    t = slice.end;
  }
  return Math.min(t, settings.clipEnd);
}

export function playbackDuration(scene, settings) {
  return displayDuration(scene, settings) + (operationTransition(scene, settings)?.duration || 0);
}

export function advanceReplay(scene, state, realDelta, settings) {
  const transition = operationTransition(scene, settings);
  let { time, transitionTime = 0, transitionDone = false } = state;
  let remaining = Math.max(0, realDelta);
  if (!transition) return { time: advance(scene, time, remaining, settings), transitionTime: 0, transitionDone: true };
  if (time > transition.time + 1e-9) transitionDone = true;
  if (!transitionDone && time < transition.time) {
    const cost = displayDuration(scene, { ...settings, clipStart: time, clipEnd: transition.time });
    if (remaining < cost) return { time: advance(scene, time, remaining, settings), transitionTime: 0, transitionDone: false };
    time = transition.time;
    remaining -= cost;
  }
  if (!transitionDone) {
    const consumed = Math.min(remaining, transition.duration - transitionTime);
    transitionTime += consumed;
    remaining -= consumed;
    if (transitionTime < transition.duration - 1e-9) return { time, transitionTime, transitionDone: false };
    transitionTime = transition.duration;
    transitionDone = true;
  }
  return { time: advance(scene, time, remaining, settings), transitionTime, transitionDone };
}

export function events(scene) {
  const result = [];
  if (scene.operation) {
    result.push({ time: scene.operation.start, type: 'operation', label: '输入窗口开放' });
    result.push({ time: scene.operation.gestures.at(-1).end, type: 'transition', label: '最后松手 · 0.2秒转场' });
  }
  for (const s of scene.shots) {
    if (s.time > scene.duration) continue;
    result.push({ time: s.time, type: 'hit', actor: s.actor, key: scene.keyContacts.includes(s.time), label: `${s.actor === scene.mainActor ? '主角' : '对手'}${s.count ? ' 第' + s.count + '次' : ''}${s.serve ? '发球碰拍' : '碰拍'}` });
    if (s.bounceTime !== null && s.bounceTime <= scene.duration) result.push({ time: s.bounceTime, type: 'bounce', key: scene.keyBounces.includes(s.bounceTime), label: '球触地' });
  }
  result.push({ time: scene.result.time, type: 'result', label: scene.result.label });
  return result.sort((a, b) => a.time - b.time);
}

const subtract3 = (a, b) => a.map((v, i) => v - b[i]);
const dot3 = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const unit3 = vector => { const length = Math.hypot(...vector); return vector.map(v => v / Math.max(length, 1e-8)); };
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function fitLens(eye, target, points, aspect, baseFov, padding = 1.1) {
  const forward = unit3(subtract3(target, eye));
  const right = unit3(cross3(forward, [0, 1, 0]));
  const up = unit3(cross3(right, forward));
  let tangent = Math.tan(baseFov * Math.PI / 360);
  for (const point of points) {
    const relative = subtract3(point, eye);
    const depth = Math.max(.1, dot3(relative, forward));
    const x = dot3(relative, right), y = dot3(relative, up);
    tangent = Math.max(tangent, .46 * Math.abs(x) / (.35 * aspect * depth), .46 * Math.abs(y) / ((y > 0 ? .33 : .36) * depth));
  }
  return 2 * Math.atan(tangent * padding) * 180 / Math.PI;
}

function playerBounds(point) {
  return [
    [point[0] - .55, 0, point[2] - .45], [point[0] + .55, 0, point[2] + .45],
    [point[0] - .55, 2, point[2] - .45], [point[0] + .55, 2, point[2] + .45],
  ];
}

function backEye(actor, settings, flip) {
  const side = actor === 'home' ? -1 : 1;
  const height = 1.15 + Math.tan(clamp(settings.landingPitch ?? 10, 4, 28) * Math.PI / 180) * 14;
  return [4.8 * flip, height, side * 21.7 * flip];
}

function rearCamera(scene, shot, time, settings, aspect, flip) {
  const mirror = point => [point[0] * flip, point[1], point[2] * flip];
  const player = playerAt(scene, shot.actor, Math.min(time, shot.time));
  const direction = shot.actor === 'home' ? 1 : -1;
  const distance = aspect < 1 ? 6 : 8;
  const height = 1.3 + Math.tan(clamp(settings.landingPitch ?? 10, 4, 28) * Math.PI / 180) * distance;
  const eye = mirror([player[0] + 1.5, height, player[2] - direction * distance]);
  const target = mirror([player[0], 1, player[2] + direction * 3.2]);
  const points = [...playerBounds(player), ballAt(scene, time), racketAt(scene, shot.actor, time).point];
  for (const x of [-1.2, 1.2]) points.push([player[0] + x, 0, player[2] + direction * 4]);
  const framingPoints = points.map(mirror);
  return {
    type: 'behind', station: 'hitter-back', eye, target, fov: fitLens(eye, target, framingPoints, aspect, 43, 1.04),
    label: '机位A · 收近看球员、来球和走位', focus: mirror(shot.from), framingPoints,
  };
}

function operationCamera(scene, time, flip) {
  return {
    type: 'gameplay', station: 'operation-gameplay', eye: [0, 11.5, -22 * flip], target: [0, .5, 0], fov: 51,
    label: '操作视角 · 划动指示与落点预览',
    focus: [ballAt(scene, time)[0] * flip, ballAt(scene, time)[1], ballAt(scene, time)[2] * flip],
    framingPoints: [],
  };
}

function followCamera(scene, shot, time, settings, aspect, flip) {
  const mirror = point => [point[0] * flip, point[1], point[2] * flip];
  const receiverActor = shot.actor === 'home' ? 'away' : 'home';
  const viewTime = Math.min(time, shot.endTime, scene.result.time);
  const ball = time < shot.time ? ballAt(scene, time) : shotPoint(shot, viewTime);
  const receiver = playerAt(scene, receiverActor, viewTime);
  const hitter = playerAt(scene, shot.actor, Math.min(time, shot.time));
  const flightEnd = shot.bounceTime ?? shot.endTime;
  const flightProgress = clamp((time - shot.time) / Math.max(.1, flightEnd - shot.time), 0, 1);
  const referenceBlend = smooth((flightProgress - .35) / .65);
  const hitterBlend = 1 - smooth(Math.max(0, time - shot.time) / .55);
  const contactCenter = [shot.from[0] - .22, Math.max(.9, shot.from[1]), shot.from[2]];
  const targetBeforeReference = mix3(ball, contactCenter, .25 * hitterBlend);
  const receiverCenter = [receiver[0], .9, receiver[2]];
  const target = mirror(mix3(targetBeforeReference, receiverCenter, .35 * referenceBlend));
  const points = [ball];
  for (const point of playerBounds(hitter)) points.push(mix3(ball, point, hitterBlend));
  for (const point of playerBounds(receiver)) points.push(mix3(ball, point, referenceBlend));
  const landing = shot.bounce;
  if (landing) {
    const side = landing[2] >= 0 ? 1 : -1;
    const lineZ = [0, side * 6.4, side * 11.885].reduce((nearest, z) => Math.abs(z - landing[2]) < Math.abs(nearest - landing[2]) ? z : nearest);
    const lineX = landing[0] < 0 ? -4.115 : 4.115;
    for (const point of [landing, [landing[0] - .7, 0, lineZ], [landing[0] + .7, 0, lineZ], [lineX, 0, landing[2] - .7], [lineX, 0, landing[2] + .7]]) points.push(mix3(ball, point, referenceBlend));
  }
  const eye = backEye(receiverActor, settings, flip);
  const framingPoints = points.map(mirror);
  const startDepth = Math.hypot(...subtract3(mirror(shot.from), eye));
  const currentDepth = Math.hypot(...subtract3(target, eye));
  const baseFov = 2 * Math.atan(Math.tan(12 * Math.PI / 360) * startDepth / Math.max(3, currentDepth)) * 180 / Math.PI;
  return {
    type: 'follow', station: 'receiver-back', eye, target,
    fov: fitLens(eye, target, framingPoints, aspect, baseFov, settings.landingPadding ?? 1.1),
    label: '机位B · 对手身后近看动作，连续跟球拉远', focus: mirror(shot.from),
    referenceActor: receiverActor, referenceLanding: landing, referenceReceiver: receiver,
    framingPoints, landingPitch: settings.landingPitch ?? 10, referenceBlend,
  };
}

function lineBallCamera(scene, shot, time, settings, aspect, flip) {
  const mirror = point => [point[0] * flip, point[1], point[2] * flip];
  const viewTime = Math.min(time, shot.endTime, scene.result.time);
  const ball = shotPoint(shot, viewTime);
  const landing = shot.bounce;
  const sideX = landing[0] < 0 ? -4.115 : 4.115;
  const baselineZ = landing[2] < 0 ? -11.885 : 11.885;
  const useSideLine = Math.abs(landing[0] - sideX) <= Math.abs(landing[2] - baselineZ);
  const linePoint = useSideLine ? [sideX, 0, ball[2]] : [ball[0], 0, baselineZ];
  const progress = clamp((viewTime - shot.time) / (shot.bounceTime - shot.time), 0, 1);
  const lineBlend = smooth((progress - .58) / .42);
  const target = mix3(ball, linePoint, .3 * lineBlend);
  const direction = shot.actor === 'home' ? 1 : -1;
  const eye = [ball[0] + (landing[0] < 0 ? -2.6 : 2.6), ball[1] + 1.15, ball[2] - direction * 3.3];
  const points = [ball];
  for (const x of [-.12, .12]) for (const y of [-.08, .08]) points.push([ball[0] + x, ball[1] + y, ball[2]]);
  const nearbyLine = useSideLine
    ? [[sideX, 0, ball[2] - 1.2], [sideX, 0, ball[2] + 1.2]]
    : [[ball[0] - 1.2, 0, baselineZ], [ball[0] + 1.2, 0, baselineZ]];
  for (const point of [landing, linePoint, ...nearbyLine]) points.push(mix3(ball, point, lineBlend));
  const framingPoints = points.map(mirror);
  const mirroredEye = mirror(eye), mirroredTarget = mirror(target);
  return {
    type: 'line', station: 'ball-line', eye: mirroredEye, target: mirroredTarget,
    fov: fitLens(mirroredEye, mirroredTarget, framingPoints, aspect, 36, settings.landingPadding ?? 1.1),
    label: '压线球近景 · 连续跟球，看界线、触地和弹起', focus: mirror(landing), framingPoints,
    referenceLanding: landing, referenceLine: useSideLine ? 'sideline' : 'baseline',
  };
}

function fixedTopCamera(scene, shot, settings, aspect, flip) {
  const eye = [0, 31, -.01 * flip], target = [0, 0, 0];
  const points = [];
  for (const x of [-5.5, 5.5]) for (const z of [-14, 14]) points.push([x, 0, z], [x, 4.8, z]);
  return {
    type: 'top', station: 'fixed-top', eye, target, fov: fitLens(eye, target, points, aspect, 49, 1.04),
    label: '短球顶视 · 连续看落点、对手回球与来球', focus: [shot.from[0] * flip, shot.from[1], shot.from[2] * flip], framingPoints: points,
  };
}

export function cameraAt(scene, time, settings, aspect = 1.6) {
  const flip = settings.actorView === 'away' ? -1 : 1;
  const primaryShot = scene.shots.find(s => s.time === scene.keyContacts.at(-1)) || scene.shots[0];
  const mode = settings.cameraMode;
  if (mode === 'auto' && scene.operation) {
    const cut = Math.max(primaryShot.time + clamp(settings.cameraCutAfter ?? .19, .03, .6), scene.operation.gestures.at(-1).end);
    if (time < scene.operation.gestures.at(-1).end) return operationCamera(scene, time, flip);
    if (time < cut) return rearCamera(scene, primaryShot, time, settings, aspect, flip);
    return followCamera(scene, primaryShot, time, settings, aspect, flip);
  }
  if (scene.operation && time >= scene.operation.start && time < scene.operation.end) return operationCamera(scene, time, flip);
  if (mode === 'top') return fixedTopCamera(scene, primaryShot, settings, aspect, flip);
  if (mode === 'auto' && scene.id === 'winner' && primaryShot.line) {
    const cut = primaryShot.time + clamp(settings.cameraCutAfter ?? .18, .03, .6);
    if (time < cut) return rearCamera(scene, primaryShot, time, settings, aspect, flip);
    return lineBallCamera(scene, primaryShot, time, settings, aspect, flip);
  }
  const shortLanding = mode === 'auto' && scene.shots.find(s => {
    if (!s.drop || time < s.bounceTime - settings.bounceBefore) return false;
    const nextContact = scene.shots.find(next => next.actor === scene.mainActor && next.time > s.time);
    const end = scene.combo ? nextContact?.time ?? scene.duration : s.bounceTime + settings.bounceAfter;
    return time < end;
  });
  if (shortLanding) return fixedTopCamera(scene, shortLanding, settings, aspect, flip);
  if (mode === 'broadcast') return rearCamera(scene, primaryShot, time, settings, aspect, flip);
  if (mode === 'follow') return followCamera(scene, primaryShot, Math.max(primaryShot.time, time), settings, aspect, flip);
  const relevantShots = scene.combo ? scene.shots.filter(s => s.actor === scene.mainActor) : [primaryShot];
  const cutTime = shot => {
    const requested = shot.time - clamp(settings.cameraCutBefore ?? 0, 0, .4);
    return scene.operation ? Math.max(requested, scene.operation.end) : requested;
  };
  const next = relevantShots.find(s => time < cutTime(s));
  const previous = relevantShots.filter(s => time >= cutTime(s)).at(-1);
  if (previous && time <= previous.endTime) return followCamera(scene, previous, time, settings, aspect, flip);
  if (next) return rearCamera(scene, next, time, settings, aspect, flip);
  return followCamera(scene, previous || primaryShot, time, settings, aspect, flip);
}
