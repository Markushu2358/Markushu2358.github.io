// Port of the current SharedHost charge/shot/flight geometry, 2026-12-02.
// Defaults: RallyLabTuning/default.json; playerMaxPower is a runtime-only value.
export const DEFAULT_CONFIG = Object.freeze({
  holdFullChargeMs: 500, chargeDeadZoneMs: 50, chargeKneeMs: 325, chargeKneeValue: 0.5,
  playerMaxPower: 1, scoreChargePenaltyMax: 0.45, scoreChargePenaltyZero: 60,
  speedScoreWeight: 60, speedScoreTolerance: 28,
  holdSpeedMax: 1.2, holdSpeedMin: 0.66, spdFlat: 60, spdTopspin: 60, spdSlice: 60,
  sliceMaxSpeedPenalty: 0.7, hMax: 1.6, holdArcMaxMultiplier: 6.25, arcChargePow: 1.177,
  arcSpeedReductionFactor: 0.2, arcSpeedReductionMin: 0.7,
  deviation: 1, holdDevMulShort: 1, holdDevMulLong: 0.15,
  scatterAtZero: 4, scatterAtFifty: 1, scatterAtHundred: 0.2,
  serveBaseSpeed: 60, serveHitHeight: 2.5, serveBaseArcHeight: 1.6,
  minSpinDownDistance: 80, topSpinReturnDistance: 20, maxTZ: 12, serveMaxTZ: 10, swipeRefRatio: 0.4,
  p1hFlat: 0.6, p2hFlat: 0.75, p1hTopspin: 0.9, p2hTopspin: 0.42,
  p1hSlice: 0.6, p2hSlice: 0.6, kArcTopspin: 0.4, kArcSlice: 0.7,
  flightTtlScale: 1, flightTMin: 0.3, flightTMax: 2.6,
});
export const DEFAULT_CONTEXT = Object.freeze({
  mode: 'rally', spin: 'auto', ballScore: 100, rescue: false, spinPotential: 1,
  minSwipePx: 50, virtualWidth: 390, virtualHeight: 844,
  // Ground_Forehand_Optimal_Medium_Normal_Swing: right-hand contact point at frame 7.
  launchHeight: 1.2291, landingDistance: 8, useSwipeDistance: true, launchDistanceToNet: 10,
  shotAngle: 0, launchLateral: 0,
  useIncomingSpeed: false, incomingSpeedLevel: 0.5, receiveAccuracy: 1, otherBallScore: 40,
});
// Web-only linear ruler: 0..1 means 0..60m/s at the receiving contact point.
// This is not a new game balance parameter or an outgoing-speed bonus.
export const INCOMING_SPEED_MAX = 60;
export function incomingConditions(config, context) {
  // Match C# float arithmetic here: rounding around S=60 changes the scatter branch.
  const f = Math.fround;
  const incomingSpeed = f(f(clamp01(context.incomingSpeedLevel ?? 0.5)) * INCOMING_SPEED_MAX);
  const accuracy = f(context.receiveAccuracy ?? 1);
  const denominator = f(f(config.speedScoreTolerance) * accuracy);
  const weight = f(config.speedScoreWeight);
  const speedScore = denominator === 0 ? weight : f(weight * f(1 - f(incomingSpeed / denominator)));
  const calculatedBallScore = f(f(context.otherBallScore ?? 40) + speedScore);
  const enabled = Boolean(context.useIncomingSpeed) && context.mode !== 'serve';
  return { incomingSpeed, speedScore, calculatedBallScore, ballScoreUsed: enabled ? calculatedBallScore : context.ballScore, incomingApplied: enabled };
}
const p = (key, label, min, max, step, unit = '', description = '') => ({ key, label, min, max, step, unit, description });
export const PARAM_GROUPS = [
  { id: 'charge', title: 'ChargeT 曲线', description: '只从有效滑动确认后开始计时。死区 < 拐点 < 满时长。', params: [
    p('holdFullChargeMs', '满时长', 20, 3000, 1, 'ms', '达到 chargeT=1、输入力量=0 的时间'),
    p('chargeDeadZoneMs', '起始死区', 0, 2000, 1, 'ms', '这一段 chargeT=0，保持最大输入力量'),
    p('chargeKneeMs', '拐点时间', 1, 2999, 1, 'ms'),
    p('chargeKneeValue', '拐点 ChargeT', 0, 1, 0.01, '', '0.5 对应原始输入力量 50%'),
  ] },
  { id: 'limit', title: '力量上限与球质', description: '先限力，再施加球质惩罚；游戏力度条不显示球质损失。', params: [
    p('playerMaxPower', '玩家最大力量', 0, 1, 0.01, '', '运行时参数，不随 Tuning 的 shot 配置保存'),
    p('scoreChargePenaltyMax', '球质最大惩罚', 0, 1, 0.01),
    p('scoreChargePenaltyZero', '惩罚归零球分', 0, 200, 1, '', '0 表示关闭惩罚；发球始终不受此惩罚'),
    p('speedScoreWeight', '来球速度分权重', 0, 150, 1, '', '仅启用来球球质计算时生效，来自当前游戏配置'),
    p('speedScoreTolerance', '来球速度容差', 0, 100, 0.1, 'm/s', '与接球准度相乘作为速度分参照；不是借力倍率'),
  ] },
  { id: 'arc', title: '弧高与形状', description: '弧高参数并非真实最高点；侧视图使用正式三阶贝塞尔控制点。', params: [
    p('hMax', '回球基础弧高', 0, 10, 0.01, 'm'),
    p('holdArcMaxMultiplier', '长划弧高倍率', 1, 15, 0.05),
    p('arcChargePow', '弧高映射指数', 0.05, 5, 0.01),
    p('p1hFlat', '平击前段高度系数', 0, 2, 0.01), p('p2hFlat', '平击后段高度系数', 0, 2, 0.01),
    p('p1hTopspin', '上旋前段高度系数', 0, 2, 0.01), p('p2hTopspin', '上旋后段高度系数', 0, 2, 0.01),
    p('p1hSlice', '下旋前段高度系数', 0, 2, 0.01), p('p2hSlice', '下旋后段高度系数', 0, 2, 0.01),
    p('kArcTopspin', '上旋后段修正', 0, 1, 0.01), p('kArcSlice', '下旋后段修正', 0, 2, 0.01),
    p('flightTtlScale', '飞行时长倍率', 0.1, 3, 0.01), p('flightTMin', '最短飞行时长', 0.05, 5, 0.01, 's'),
    p('flightTMax', '最长飞行时长', 0.05, 10, 0.01, 's'),
  ] },
  { id: 'speed', title: '球速参数联动', description: '输出 ShotResult.hitSpeed 参数；当前实际飞行时间由弧线几何决定。', params: [
    p('holdSpeedMax', '短划球速倍率', 0, 3, 0.01), p('holdSpeedMin', '长划球速倍率', 0, 3, 0.01),
    p('spdFlat', '平击基础球速参数', 0, 150, 1), p('spdTopspin', '上旋基础球速参数', 0, 150, 1), p('spdSlice', '下旋基础球速参数', 0, 150, 1),
    p('sliceMaxSpeedPenalty', '下旋满旋速度倍率', 0, 1, 0.01),
    p('arcSpeedReductionFactor', '弧高降速强度', 0, 1, 0.01), p('arcSpeedReductionMin', '弧高降速倍率下限', 0, 1, 0.01),
  ] },
  { id: 'accuracy', title: '偏差与散布', description: '真实散布半径，不是随机落点；救球的时机系数沿用 Late。', params: [
    p('deviation', '基础偏差半径', 0, 10, 0.01, 'm'), p('holdDevMulShort', '短划偏差倍率', 0, 5, 0.01), p('holdDevMulLong', '长划偏差倍率', 0, 5, 0.01),
    p('scatterAtZero', '球质 0 分散布', 0, 15, 0.05, 'm'), p('scatterAtFifty', '球质 50 分散布', 0, 15, 0.05, 'm'), p('scatterAtHundred', '球质 100 分散布', 0, 15, 0.05, 'm'),
  ] },
  { id: 'serve', title: '发球', description: '切换发球情境时生效。', params: [
    p('serveBaseSpeed', '发球基础球速参数', 0, 150, 1), p('serveHitHeight', '发球击球高度', 0.05, 5, 0.01, 'm'), p('serveBaseArcHeight', '发球基础弧高', 0, 10, 0.01, 'm'),
  ] },
  { id: 'input', title: '划动与旋转识别', description: '长度只影响落点距离，时长才决定 ChargeT；采用虚拟手机像素。', params: [
    p('minSpinDownDistance', '下压识别距离', 0, 400, 1, 'px'), p('topSpinReturnDistance', '上旋回拉距离', 0, 200, 1, 'px'),
    p('swipeRefRatio', '落点长度参考比例', 0.01, 1, 0.01), p('maxTZ', '回球落点距离系数', 0.1, 30, 0.1, 'm'), p('serveMaxTZ', '发球落点距离系数', 0.1, 30, 0.1, 'm'),
  ] },
];
export const clamp01 = (x) => Math.max(0, Math.min(1, x));
const lerp = (a, b, t) => a + (b - a) * t;
export function validateConfig(config) {
  const errors = [];
  for (const group of PARAM_GROUPS) for (const field of group.params) {
    const value = config[field.key];
    if (!Number.isFinite(value)) errors.push(`${field.label}必须是有效数字`);
    else if (value < field.min || value > field.max) errors.push(`${field.label}应在 ${field.min}～${field.max} 范围内`);
  }
  if (!(config.chargeDeadZoneMs < config.chargeKneeMs && config.chargeKneeMs < config.holdFullChargeMs)) errors.push('时间顺序须满足：起始死区 < 拐点时间 < 满时长');
  return errors;
}
export function sanitizeConfig(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { config: { ...DEFAULT_CONFIG }, errors: ['参数必须是 JSON 对象'] };
  const source = value.shot && typeof value.shot === 'object' ? value.shot : (value.config ?? value);
  const config = { ...DEFAULT_CONFIG };
  for (const key of Object.keys(config)) if (Object.hasOwn(source, key)) config[key] = source[key];
  if (value.runtime && Object.hasOwn(value.runtime, 'playerMaxPower')) config.playerMaxPower = value.runtime.playerMaxPower;
  return { config, errors: validateConfig(config) };
}
// Only these shot fields are read; the complete source file is never retained or exported.
export const SHOT_FIELDS = Object.keys(DEFAULT_CONFIG).filter(key => key !== 'playerMaxPower');
export function parseDefaultFile(text) {
  let value;
  try { value = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { return { errors: ['JSON 格式错误，请使用完整的 default.json 内容'] }; }
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || !value.shot || typeof value.shot !== 'object' || Array.isArray(value.shot)) {
    return { errors: ['需要完整 default.json，且包含 shot 对象'] };
  }
  const missing = SHOT_FIELDS.filter(key => !Object.hasOwn(value.shot, key));
  if (missing.length) return { errors: [`缺少页面使用的字段：${missing.map(key => `shot.${key}`).join('、')}`] };
  const config = { ...DEFAULT_CONFIG };
  for (const key of SHOT_FIELDS) config[key] = value.shot[key];
  return { config, errors: validateConfig(config) };
}
export const CONTEXT_LABELS = Object.freeze({
  mode: '击球场景', spin: '旋转选择', ballScore: '球质分', rescue: '救球状态', spinPotential: '旋转潜力',
  minSwipePx: '有效滑动距离', virtualWidth: '虚拟屏宽', virtualHeight: '虚拟屏高', launchHeight: '出球高度',
  landingDistance: '对方目标距网', useSwipeDistance: '划动长度控制落点', launchDistanceToNet: '触球点距网',
  shotAngle: '侧向出球角度', launchLateral: '出球横向位置', useIncomingSpeed: '按来球计算球质',
  incomingSpeedLevel: '来球速度档位', receiveAccuracy: '接球准度系数', otherBallScore: '其他球质分合计',
});
export function collectChanges(config, context, referenceConfig = DEFAULT_CONFIG) {
  const rows = [];
  for (const group of PARAM_GROUPS) for (const field of group.params) {
    if (config[field.key] === referenceConfig[field.key]) continue;
    const runtime = field.key === 'playerMaxPower';
    rows.push({ key: runtime ? field.key : `shot.${field.key}`, label: field.label, before: referenceConfig[field.key],
      after: config[field.key], scope: runtime ? '运行时（不在default.json）' : 'default.json', unit: field.unit });
  }
  for (const [key, initial] of Object.entries(DEFAULT_CONTEXT)) {
    if (context[key] === initial) continue;
    rows.push({ key, label: CONTEXT_LABELS[key] ?? key, before: initial, after: context[key], scope: '网页试算情境（不在default.json）', unit: '' });
  }
  return rows;
}
export function chargeCurve(elapsedMs, config = DEFAULT_CONFIG) {
  const t = config.holdFullChargeMs > 0 ? clamp01(elapsedMs / config.holdFullChargeMs) : 0;
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const time = t * config.holdFullChargeMs;
  if (time <= config.chargeDeadZoneMs) return 0;
  if (time < config.chargeKneeMs) {
    const u = (time - config.chargeDeadZoneMs) / (config.chargeKneeMs - config.chargeDeadZoneMs);
    return config.chargeKneeValue * (2 * u * u - u * u * u);
  }
  const u = (time - config.chargeKneeMs) / (config.holdFullChargeMs - config.chargeKneeMs);
  return config.chargeKneeValue + (1 - config.chargeKneeValue) * (u + u * u - u * u * u);
}
export function classifySpin(points, config = DEFAULT_CONFIG) {
  if (!points || points.length < 2) return 'flat';
  const start = points[0].y;
  let lowest = start;
  for (const point of points) lowest = Math.min(lowest, point.y);
  if (start - lowest < config.minSpinDownDistance) return 'flat';
  return points.at(-1).y > start + config.topSpinReturnDistance ? 'topspin' : 'slice';
}
export function calculate(elapsedMs, config = DEFAULT_CONFIG, context = DEFAULT_CONTEXT, points = []) {
  const rawCharge = chargeCurve(elapsedMs, config);
  const limit = Number.isFinite(config.playerMaxPower) ? clamp01(config.playerMaxPower) : 1;
  const chargeT = Math.max(rawCharge, 1 - limit);
  const serve = context.mode === 'serve';
  const incoming = incomingConditions(config, context);
  const ballScore = incoming.ballScoreUsed;
  const penalty = serve || config.scoreChargePenaltyZero === 0 ? 0 : Math.max(0, Math.min(config.scoreChargePenaltyMax,
    config.scoreChargePenaltyMax * (config.scoreChargePenaltyZero - ballScore) / config.scoreChargePenaltyZero));
  const effectiveChargeT = chargeT + (1 - chargeT) * penalty;
  const spin = context.spin === 'auto' ? classifySpin(points, config) : context.spin;
  const spinAmount = spin === 'flat' ? 0 : (1 - clamp01(effectiveChargeT)) * context.spinPotential;
  const timingPower = !serve && context.rescue ? 0.6 : 1;
  const holdSpeed = lerp(config.holdSpeedMax, config.holdSpeedMin, clamp01(effectiveChargeT));
  const baseSpeed = serve ? config.serveBaseSpeed : spin === 'topspin' ? config.spdTopspin : spin === 'slice' ? config.spdSlice : config.spdFlat;
  const spinFactor = serve ? 1 : spin === 'topspin' ? 0.85 : spin === 'slice' ? 0.75 : 1;
  const sliceFactor = spin === 'slice' ? lerp(1, config.sliceMaxSpeedPenalty, clamp01(spinAmount)) : 1;
  const baseArc = serve ? config.serveBaseArcHeight : config.hMax;
  const arcT = Math.pow(clamp01(effectiveChargeT), config.arcChargePow);
  const arcPeak = baseArc * (1 + (config.holdArcMaxMultiplier - 1) * arcT);
  const excess = Math.max(0, arcPeak - baseArc) / Math.max(0.05, baseArc * (config.holdArcMaxMultiplier - 1) * arcT);
  const arcSpeedFactor = Math.max(config.arcSpeedReductionMin, Math.min(1, 1 - config.arcSpeedReductionFactor * excess));
  let deviation = config.deviation * (!serve && context.rescue ? 1 / 0.6 : 1) * lerp(config.holdDevMulShort, config.holdDevMulLong, clamp01(effectiveChargeT));
  if (ballScore < 60 && penalty > 0) {
    const score = ballScore;
    const scatter = score <= 50 ? config.scatterAtZero - (config.scatterAtZero - config.scatterAtFifty) / 50 * score
      : config.scatterAtFifty - (config.scatterAtFifty - config.scatterAtHundred) / 50 * (score - 50);
    deviation = Math.max(deviation, scatter);
  }
  return { rawCharge, chargeT, effectiveChargeT, inputPower: 1 - chargeT, effectivePower: 1 - effectiveChargeT,
    barPower: limit > 0 ? clamp01((1 - chargeT) / limit) : 0, penalty, spin, spinAmount,
    hitSpeed: baseSpeed * timingPower * spinFactor * holdSpeed * sliceFactor * arcSpeedFactor,
    arcPeak, deviation, holdSpeed, arcSpeedFactor, ...incoming };
}
const bezier = (p0, p1, p2, p3, t) => {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
};
export function buildArcPreview(result, config = DEFAULT_CONFIG, context = DEFAULT_CONTEXT, inputPoints = []) {
  const serve = context.mode === 'serve';
  const launchHeight = serve ? config.serveHitHeight : Math.max(0.0325, context.launchHeight ?? 1);
  // Production CalcLanding uses target Z relative to the net, not to the contact point.
  // The side view supplies an explicit court angle instead of inventing a camera projection.
  const angle = (context.shotAngle ?? 0) * Math.PI / 180;
  const launchLateral = context.launchLateral ?? 0;
  const launchDepth = Math.max(0.1, context.launchDistanceToNet ?? 10);
  let aimLength = context.landingDistance ?? 8;
  const fromSwipe = context.useSwipeDistance && inputPoints.length >= 2;
  if (fromSwipe) {
    const a = inputPoints[0], b = inputPoints.at(-1);
    aimLength = Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, (context.virtualHeight ?? 844) * config.swipeRefRatio) * (serve ? config.serveMaxTZ : config.maxTZ);
  }
  const targetDepth = Math.max(0, Math.min(18.285, aimLength * (fromSwipe ? Math.cos(angle) : 1)));
  const targetLateral = Math.max(-12.242, Math.min(12.242, launchLateral + (fromSwipe ? aimLength * Math.sin(angle) : targetDepth * Math.tan(angle))));
  const longitudinalDistance = launchDepth + targetDepth;
  const lateralDistance = targetLateral - launchLateral;
  const distance = Math.hypot(longitudinalDistance, lateralDistance);
  const effectiveArc = Math.max(result.arcPeak, launchHeight);
  const suffix = result.spin === 'topspin' ? 'Topspin' : result.spin === 'slice' ? 'Slice' : 'Flat';
  const p1y = launchHeight + (effectiveArc - launchHeight) * config[`p1h${suffix}`];
  let p2factor = config[`p2h${suffix}`];
  if (result.spin === 'topspin') p2factor *= 1 - result.spinAmount * config.kArcTopspin;
  if (result.spin === 'slice') p2factor *= 1 + result.spinAmount * config.kArcSlice;
  const p2y = launchHeight + (effectiveArc - launchHeight) * p2factor;
  const y = t => bezier(launchHeight, p1y, p2y, 0.0325, t);
  const points = Array.from({ length: 129 }, (_, i) => ({ x: distance * i / 128, y: y(i / 128) }));
  const apex = points.reduce((max, point) => point.y > max.y ? point : max, points[0]);
  const netT = launchDepth / longitudinalDistance;
  const netX = distance * netT;
  const netLateral = lerp(launchLateral, targetLateral, netT);
  const netHeight = 0.914 + 0.004335 * netLateral * netLateral;
  const netClearance = Math.abs(netLateral) <= 5.485 ? y(netT) - 0.0325 - netHeight : null;
  const netStatus = netClearance === null ? 'outside-net' : netClearance > 0.05 ? 'clear' : netClearance < -0.03 ? 'fault' : 'cord';
  const netContact = netStatus === 'fault' || netStatus === 'cord' ? { x: netX, y: y(netT), t: netT } : null;
  const beforeNet = netContact ? [...points.filter(point => point.x < netX), netContact] : points;
  const rawTtl = (Math.sqrt(Math.max(0, apex.y - launchHeight) * 2 / 9.8)
    + Math.sqrt(Math.max(0, apex.y - 0.0325) * 2 / 9.8)) * Math.max(0.1, config.flightTtlScale);
  const flightDuration = Math.max(Math.min(config.flightTMin, config.flightTMax), Math.min(Math.max(config.flightTMin, config.flightTMax), rawTtl));
  return { points, launch: { x: 0, y: launchHeight }, landing: { x: distance, y: 0.0325 }, distance, apex,
    targetDepth, targetLateral, launchDepth, netLateral, fromSwipe, aimLength,
    netX, netHeight, netClearance, netStatus, netContact, beforeNet, flightDuration,
    controls: [{ x: distance / 3, y: p1y }, { x: distance * 2 / 3, y: p2y }] };
}
