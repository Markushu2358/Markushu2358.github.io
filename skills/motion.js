export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
export const smooth = t => { const u = clamp(t); return u * u * (3 - 2 * u); };
export const add = (a, b) => a.map((v, i) => v + b[i]);
export const sub = (a, b) => a.map((v, i) => v - b[i]);
export const mul = (a, k) => a.map(v => v * k);
export const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = v => mul(v, 1 / Math.max(Math.hypot(...v), 1e-8));
const rotate = (p, a) => [p[0] * Math.cos(a) + p[2] * Math.sin(a), p[1], -p[0] * Math.sin(a) + p[2] * Math.cos(a)];

const REST = {
  root: [0, 0, -11.8], hip: .88, lean: [0, 0], yaw: 0, twist: 0,
  right: [.48, 1.03, .3], left: [-.32, 1.04, .25],
  rf: [.27, .07, -.08], lf: [-.28, .07, .12],
  racket: [.18, .66, .22],
};
const pose = (time, values = {}) => ({ time, ...REST, ...values });

export const CLIPS = {
  baseline: { hit: 1.4, land: 2.35, duration: 3.2 },
  counter: { hit: 2.18, bounce: 1.63, land: 3.3, duration: 3.5 },
  serve: { hit: 2.72, toss: 1.15, land: 3.42, duration: 4.15 },
  volley: { hit: 1.65, land: 2.4, duration: 3.2 },
};

const baseline = [
  pose(0, { root: [-.8, 0, -10.8], hip: .85, lean: [0, .1], right: [.42, 1.16, .3] }),
  pose(.4, { root: [-.65, 0, -9.6], hip: .83, lean: [0, .11], yaw: -.15, twist: -.18, right: [.46, 1.34, .05], left: [-.12, 1.36, .36], racket: [.17, .6, -.16] }),
  pose(.75, { root: [-.5, 0, -8.65], hip: .82, yaw: -.38, twist: -.35, right: [.48, 1.5, -.26], left: [-.12, 1.43, .43], racket: [.15, .55, -.3], rf: [.34, .07, -.17], lf: [-.28, .09, .28] }),
  pose(1.02, { root: [-.4, 0, -8.1], hip: .8, lean: [0, -.1], yaw: -.32, twist: -.32, right: [.55, 1.28, -.22], left: [-.25, 1.42, .5], racket: [.35, .1, -.43], rf: [.36, .07, -.24], lf: [-.28, .07, .3] }),
  pose(1.2, { root: [-.32, 0, -7.85], hip: .84, lean: [0, .02], yaw: -.13, twist: -.15, right: [.64, 1.39, .15], left: [-.35, 1.3, .34], racket: [.4, -.04, -.36], rf: [.33, .07, -.25], lf: [-.28, .07, .34] }),
  pose(1.4, { root: [-.25, 0, -7.65], hip: .91, lean: [0, .12], yaw: .06, twist: .17, right: [.6, 1.5, .34], left: [-.38, 1.25, .1], racket: [.58, .18, .31], rf: [.3, .09, -.28], lf: [-.27, .07, .35] }),
  pose(1.65, { root: [-.2, 0, -7.5], hip: .91, lean: [0, .13], yaw: .28, twist: .37, right: [.15, 1.67, .61], left: [-.4, 1.14, -.04], racket: [-.36, .25, .5], rf: [.29, .1, -.23], lf: [-.27, .07, .32] }),
  pose(2.2, { root: [-.18, 0, -7.4], hip: .88, lean: [0, .08], yaw: .43, twist: .35, right: [-.3, 1.62, .29], left: [-.37, 1.06, -.07], racket: [-.45, .25, -.2], rf: [.28, .07, -.16], lf: [-.27, .07, .29] }),
  pose(3.2, { root: [-.18, 0, -7.4], hip: .86, lean: [0, .05], yaw: .35, twist: .23, right: [-.29, 1.46, .22], left: [-.34, 1.04, -.02], racket: [-.35, .3, -.25], rf: [.28, .07, -.16], lf: [-.27, .07, .29] }),
];
const counter = [
  pose(0, { root: [-1.5, 0, -12] }),
  pose(.4, { root: [-.9, 0, -12], hip: .78, lean: [.18, 0], right: [.49, 1.08, -.02], left: [-.34, 1.15, -.1] }),
  pose(.95, { root: [.6, 0, -12], hip: .8, lean: [.21, 0], right: [.55, 1.03, -.09], left: [-.37, 1.08, -.14] }),
  pose(1.3, { root: [1.8, 0, -11.95], hip: .77, lean: [.24, 0], right: [.61, 1.02, -.13], left: [-.34, 1.13, -.16] }),
  pose(1.75, { root: [3.7, 0, -11.85], hip: .66, lean: [.28, .04], yaw: -.08, twist: -.22, right: [.76, .99, -.04], left: [-.25, 1.1, -.22], rf: [.61, .07, .13], lf: [-.44, .1, -.17], racket: [.5, .17, -.38] }),
  pose(2.18, { root: [4.1, 0, -11.8], hip: .69, lean: [.28, .1], yaw: .02, twist: .08, right: [.8, 1.05, .31], left: [-.25, 1.1, -.18], rf: [.58, .07, .18], lf: [-.43, .1, -.16], racket: [.61, .19, .29] }),
  pose(2.4, { root: [4.25, 0, -11.78], hip: .67, lean: [.22, .11], yaw: .13, twist: .22, right: [.53, 1.27, .53], left: [-.29, 1.08, -.2], rf: [.55, .07, .18], lf: [-.4, .08, -.17], racket: [.28, .42, .46] }),
  pose(2.95, { root: [4.38, 0, -11.75], hip: .65, lean: [.12, .08], yaw: .18, twist: .22, right: [.12, 1.42, .46], left: [-.3, 1.04, -.14], rf: [.5, .07, .18], lf: [-.36, .07, -.16], racket: [-.28, .48, .33] }),
  pose(3.5, { root: [4.38, 0, -11.75], hip: .72, lean: [.06, .04], yaw: .16, twist: .14, right: [.02, 1.34, .4], left: [-.3, 1.02, -.1], rf: [.44, .07, .17], lf: [-.34, .07, -.15], racket: [-.26, .49, .26] }),
];
const serve = [
  pose(0, { root: [-1.4, 0, -12.2], yaw: -.45, twist: -.12, right: [.16, .92, .3], left: [-.06, .95, .34], rf: [.22, .07, -.26], lf: [-.22, .07, .25], racket: [-.13, .46, .48] }),
  pose(.75, { root: [-1.4, 0, -12.2], yaw: -.4, right: [.32, 1.06, -.1], left: [-.24, 1.24, .25], rf: [.22, .07, -.26], lf: [-.22, .07, .25], racket: [.2, .43, -.48] }),
  pose(1.15, { root: [-1.4, 0, -12.2], hip: .8, yaw: -.35, lean: [0, -.04], right: [.34, 1.29, -.24], left: [-.18, 1.8, .22], rf: [.22, .07, -.24], lf: [-.22, .07, .22], racket: [.16, -.53, -.4] }),
  pose(1.75, { root: [-1.4, 0, -12.18], hip: .72, lean: [0, -.08], yaw: -.3, twist: -.22, right: [.26, 1.32, -.28], left: [-.17, 1.82, .2], rf: [.2, .07, -.15], lf: [-.2, .07, .18], racket: [.08, -.67, -.16] }),
  pose(2.05, { root: [-1.38, .01, -12.12], hip: .77, lean: [0, -.06], yaw: -.2, right: [.22, 1.48, -.2], left: [-.27, 1.39, .19], racket: [.1, -.6, -.3], rf: [.18, .07, -.14], lf: [-.18, .07, .16] }),
  pose(2.35, { root: [-1.3, .18, -12.02], hip: .91, lean: [0, -.02], yaw: -.08, right: [.22, 1.8, -.1], left: [-.29, 1.15, .17], racket: [.15, .45, -.45], rf: [.18, .09, -.17], lf: [-.2, .07, .19] }),
  pose(2.5, { root: [-1.27, .29, -11.95], hip: .94, lean: [0, .03], yaw: 0, right: [.17, 1.95, .04], left: [-.3, 1.05, .14], racket: [.1, .64, .08], rf: [.2, .12, -.2], lf: [-.2, .08, .18] }),
  pose(2.72, { root: [-1.25, .36, -11.82], hip: .96, lean: [0, .08], yaw: .05, twist: .12, right: [.15, 2.02, .13], left: [-.31, 1.02, .13], racket: [.08, .65, .27], rf: [.2, .13, -.2], lf: [-.2, .08, .18] }),
  pose(2.86, { root: [-1.23, .32, -11.7], hip: .94, lean: [0, .14], yaw: .13, twist: .2, right: [.12, 2.04, .28], left: [-.31, 1, .12], racket: [.03, .6, .37], rf: [.22, .16, -.26], lf: [-.2, .08, .2] }),
  pose(3.1, { root: [-1.2, .16, -11.5], hip: .86, lean: [0, .19], yaw: .2, twist: .2, right: [.13, 1.36, .63], left: [-.31, .96, .1], racket: [-.2, -.44, .5], rf: [.22, .25, -.4], lf: [-.2, .07, .23] }),
  pose(3.55, { root: [-1.15, 0, -11.25], hip: .72, lean: [0, .2], yaw: .14, right: [-.16, .83, .43], left: [-.37, 1.01, .2], rf: [.21, .37, -.6], lf: [-.2, .07, .25], racket: [-.3, -.5, .36] }),
  pose(4.15, { root: [-1.15, 0, -11.25], hip: .78, lean: [0, .1], yaw: .14, right: [-.18, .89, .38], left: [-.35, 1, .16], rf: [.23, .18, -.4], lf: [-.22, .07, .23], racket: [-.3, -.45, .38] }),
];
const volley = [
  pose(0, { root: [-.65, 0, -6.8], hip: .82, lean: [0, .12], right: [.29, 1.18, .36], left: [-.2, 1.13, .37], racket: [.12, .67, .12] }),
  pose(.4, { root: [-.5, 0, -5.6], hip: .81, lean: [0, .12], right: [.3, 1.19, .37], left: [-.2, 1.13, .38], racket: [.12, .67, .12] }),
  pose(.65, { root: [-.38, 0, -4.8], hip: .79, lean: [0, .08], right: [.37, 1.23, .29], left: [-.24, 1.12, .32], racket: [.13, .65, .15] }),
  pose(1.02, { root: [-.15, 0, -4.1], hip: .75, yaw: -.07, right: [.5, 1.25, .27], left: [-.29, 1.12, .16], racket: [.14, .64, .17], rf: [.3, .07, -.2], lf: [-.28, .09, .25] }),
  pose(1.25, { root: [.02, 0, -3.7], hip: .76, lean: [.06, .08], yaw: -.05, right: [.53, 1.27, .32], left: [-.3, 1.12, .1], racket: [.15, .64, .2], rf: [.3, .07, -.25], lf: [-.24, .1, .38] }),
  pose(1.65, { root: [.3, 0, -3.1], hip: .8, lean: [.08, .12], yaw: .06, right: [.57, 1.28, .5], left: [-.33, 1.12, .04], racket: [.16, .62, .25], rf: [.31, .12, -.3], lf: [-.2, .07, .45] }),
  pose(1.95, { root: [.43, 0, -2.8], hip: .79, lean: [.06, .12], yaw: .1, right: [.59, 1.3, .6], left: [-.32, 1.1, .04], racket: [.15, .61, .25], rf: [.28, .19, -.05], lf: [-.22, .07, .35] }),
  pose(2.65, { root: [.48, 0, -2.05], hip: .8, lean: [0, .1], right: [.49, 1.27, .52], left: [-.27, 1.1, .18], racket: [.13, .64, .18], rf: [.27, .07, .38], lf: [-.25, .17, -.18] }),
  pose(3.2, { root: [.48, 0, -1.65], hip: .82, lean: [0, .07], right: [.38, 1.24, .43], left: [-.24, 1.12, .28], racket: [.13, .65, .15], rf: [.26, .1, -.1], lf: [-.26, .07, .23] }),
];
export const MOTIONS = { baseline, counter, serve, volley };

const CONTACT_TIMES = Object.fromEntries(Object.entries(CLIPS).map(([id, clip]) => [id, [clip.hit]]));

export function samplePose(id, time) {
  const keys = MOTIONS[id];
  const next = keys.findIndex(p => p.time > time);
  if (next < 0) return { ...keys.at(-1) };
  if (next === 0) return { ...keys[0] };
  const a = keys[next - 1], b = keys[next], span = b.time - a.time;
  const u = clamp((time - a.time) / span);
  const contacts = CONTACT_TIMES[id];
  const tangent = (index, key, component) => {
    if (!contacts.includes(keys[index].time) || !keys[index - 1] || !keys[index + 1]) return 0;
    const before = keys[index - 1], after = keys[index + 1];
    const get = p => component === undefined ? p[key] : p[key][component];
    return (get(after) - get(before)) / (after.time - before.time);
  };
  const interpolate = (key, component) => {
    const start = component === undefined ? a[key] : a[key][component];
    const end = component === undefined ? b[key] : b[key][component];
    return (2 * u ** 3 - 3 * u ** 2 + 1) * start
      + (u ** 3 - 2 * u ** 2 + u) * span * tangent(next - 1, key, component)
      + (-2 * u ** 3 + 3 * u ** 2) * end
      + (u ** 3 - u ** 2) * span * tangent(next, key, component);
  };
  const result = {};
  for (const key of Object.keys(REST)) result[key] = Array.isArray(a[key]) ? a[key].map((_, i) => interpolate(key, i)) : interpolate(key);
  return result;
}

function jointBetween(a, b, lengthA, lengthB, bend) {
  const axis = unit(sub(b, a));
  const d = Math.max(.001, Math.hypot(...sub(b, a)));
  const along = clamp((lengthA * lengthA - lengthB * lengthB + d * d) / (2 * d), .01, lengthA);
  let normal = sub(bend, mul(axis, dot(bend, axis)));
  if (Math.hypot(...normal) < .001) normal = cross(axis, [0, 0, 1]);
  return add(add(a, mul(axis, along)), mul(unit(normal), Math.sqrt(Math.max(0, lengthA * lengthA - along * along))));
}

export function rigAt(id, time, options = {}) {
  const p = options.pose || samplePose(id, time);
  const toWorld = local => add(p.root, rotate(local, p.yaw));
  const chestLocal = [p.lean[0], p.hip + .48, p.lean[1]];
  const hip = toWorld([0, p.hip, 0]);
  const chest = toWorld(chestLocal);
  const shoulder = sign => toWorld(add(chestLocal, rotate([sign * .22, 0, 0], p.twist)));
  const rs = shoulder(1), ls = shoulder(-1);
  const rh = toWorld(p.right), lh = toWorld(p.left);
  let rf = toWorld(p.rf), lf = toWorld(p.lf);
  const run = id === 'counter' && time > .1 && time < 1.45 ? { start: .1, end: 1.45, axis: [1, 0, 0] }
    : id === 'baseline' && time > 0 && time < .8 ? { start: 0, end: .8, axis: [0, 0, 1] }
      : id === 'volley' && time > 0 && time < .8 ? { start: 0, end: .8, axis: [0, 0, 1] } : null;
  if (run && !options.pose) {
    const startRoot = samplePose(id, run.start).root;
    const travelled = dot(sub(p.root, startRoot), run.axis);
    const weight = Math.min(smooth((time - run.start) / .15), smooth((run.end - time) / .15));
    const foot = (side, original) => {
      const phase = travelled / 1.45 + (side > 0 ? .5 : 0);
      const cycle = phase - Math.floor(phase);
      const distance = cycle < .58 ? .42 - cycle / .58 * .84 : -.42 + smooth((cycle - .58) / .42) * .84;
      const height = cycle < .58 ? .07 : .07 + Math.sin((cycle - .58) / .42 * Math.PI) * .26;
      const local = run.axis[2] ? [side * .22, height, distance] : [run.axis[0] * distance, height, side * .18];
      return mix3(original, add(p.root, local), weight);
    };
    rf = foot(1, rf);
    lf = foot(-1, lf);
  }
  const rhip = toWorld([.13, p.hip, 0]), lhip = toWorld([-.13, p.hip, 0]);
  const racketAxis = unit(rotate(p.racket, p.yaw));
  const racket = add(rh, mul(racketAxis, .49));
  const rig = {
    root: p.root, hip, chest, rs, ls, rh, lh, rf, lf, rhip, lhip,
    re: jointBetween(rs, rh, .33, .33, rotate(id === 'baseline' ? [.7, -.25, -.6] : [.7, -.4, -.4], p.yaw)),
    le: jointBetween(ls, lh, .33, .33, rotate([-.7, -.4, -.25], p.yaw)),
    rk: jointBetween(rhip, rf, .46, .47, rotate([.05, 0, 1], p.yaw)),
    lk: jointBetween(lhip, lf, .46, .47, rotate([-.05, 0, 1], p.yaw)),
    neck: toWorld(add(chestLocal, [0, .13, 0])),
    head: toWorld(add(chestLocal, [0, .32, .015])),
    racket, racketAxis, racketNormal: unit(rotate([0, .05, 1], p.yaw)),
    facing: rotate([0, 0, 1], p.yaw),
  };
  return rig;
}

export function opponentAt(id, time) {
  let root = [0, 0, 11.8];
  const hit = CLIPS[id].hit;
  if (id === 'volley') root = [lerp(1.5, -2.4, smooth((time - hit) / 1.3)), 0, 9];
  if (id === 'baseline') root = [lerp(-2, 2, smooth((time - hit) / 1.5)), 0, 11.8];
  if (id === 'counter') root = [lerp(2, -2.8, smooth((time - hit) / 1.7)), 0, 10.8];
  return rigAt(id, time, { pose: { ...REST, root, yaw: Math.PI } });
}

const fly = (a, b, u, height = 0) => {
  const p = mix3(a, b, clamp(u));
  p[1] += Math.sin(clamp(u) * Math.PI) * height;
  return p;
};
export function ballAt(id, t) {
  const clip = CLIPS[id];
  const hit = rigAt(id, clip.hit).racket;
  if (id === 'baseline') {
    if (t < clip.hit) return fly([-1.8, 1.7, 8.8], hit, t / clip.hit, 2.3);
    const land = [.85, .065, 9.7];
    if (t < clip.land) return fly(hit, land, (t - clip.hit) / (clip.land - clip.hit), .65);
    return fly(land, [1.1, 1.15, 13.6], (t - clip.land) / .8, .5);
  }
  if (id === 'counter') {
    const start = [1.2, 1.2, 10], bounce = [3.8, .065, -8.9];
    if (t < clip.bounce) return fly(start, bounce, t / clip.bounce, 1.65);
    if (t < clip.hit) return fly(bounce, hit, (t - clip.bounce) / (clip.hit - clip.bounce), .24);
    const land = [-3.8, .065, 9.6];
    if (t < clip.land) return fly(hit, land, (t - clip.hit) / (clip.land - clip.hit), 1.25);
    return fly(land, [land[0], 1.1, 14.2], (t - clip.land) / .8, .5);
  }
  if (id === 'volley') {
    if (t < clip.hit) return fly([1.4, 1.4, 5.4], hit, t / clip.hit, .35);
    const land = [-3.5, .065, 4.2];
    if (t < clip.land) return fly(hit, land, (t - clip.hit) / (clip.land - clip.hit), .35);
    return fly(land, [-4.4, .7, 7.4], (t - clip.land) / 1.1, .6);
  }
  if (t < clip.toss) return rigAt(id, t).lh;
  if (t < clip.hit) return fly(rigAt(id, clip.toss).lh, hit, (t - clip.toss) / (clip.hit - clip.toss), 1.25);
  const land = [2.45, .065, 4.9];
  if (t < clip.land) return fly(hit, land, (t - clip.hit) / (clip.land - clip.hit), .5);
  return fly(land, [3.5, 1.3, 12.8], (t - clip.land) / .7, .75);
}

export function advance(state, delta, skill) {
  if (!state.playing) return state;
  const time = state.time + delta * state.speed;
  if (time >= skill.duration) return { ...state, time: state.loop ? time % skill.duration : skill.duration, playing: state.loop };
  return { ...state, time };
}
