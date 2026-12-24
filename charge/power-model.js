import { chargeCurve } from './model.js';

export const POWER_DEFAULTS = Object.freeze({
  holdFullChargeMs: 500,
  chargeDeadZoneMs: 50,
  chargeKneeMs: 325,
  chargeKneeValue: 0.5,
});

export const POWER_FIELDS = Object.freeze([
  'holdFullChargeMs',
  'chargeDeadZoneMs',
  'chargeKneeMs',
  'chargeKneeValue',
]);

export function validatePowerConfig(config) {
  const errors = [];
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return ['参数必须是对象'];
  }

  for (const field of POWER_FIELDS) {
    if (!Number.isFinite(config[field])) errors.push(`${field}必须是有限数`);
  }

  const { holdFullChargeMs, chargeDeadZoneMs, chargeKneeMs, chargeKneeValue } = config;
  if ([holdFullChargeMs, chargeDeadZoneMs, chargeKneeMs].every(Number.isFinite)
    && !(0 <= chargeDeadZoneMs && chargeDeadZoneMs < chargeKneeMs && chargeKneeMs < holdFullChargeMs)) {
    errors.push('时间须满足：0 ≤ 起始死区 < 拐点时间 < 满时长');
  }
  if (Number.isFinite(chargeKneeValue) && (chargeKneeValue < 0 || chargeKneeValue > 1)) {
    errors.push('拐点 ChargeT 须在 0～1 范围内');
  }
  return errors;
}

function assertValidConfig(config) {
  const errors = validatePowerConfig(config);
  if (errors.length) throw new RangeError(errors.join('；'));
}

export function powerAt(elapsedMs, config = POWER_DEFAULTS) {
  assertValidConfig(config);
  if (!Number.isFinite(elapsedMs)) throw new TypeError('elapsedMs 必须是有限数');
  return 1 - chargeCurve(elapsedMs, config);
}

export function timeAtPower(power, config = POWER_DEFAULTS) {
  assertValidConfig(config);
  if (!Number.isFinite(power) || power < 0 || power > 1) {
    throw new RangeError('power 须在 0～1 范围内');
  }
  if (power === 1) return 0;
  if (power === 0 && config.chargeKneeValue < 1) return config.holdFullChargeMs;

  let low = 0;
  let high = config.holdFullChargeMs;
  for (let iteration = 0; iteration < 80; iteration += 1) {
    const middle = (low + high) / 2;
    if (powerAt(middle, config) <= power) high = middle;
    else low = middle;
  }
  return high;
}

export function parsePowerPreset(text) {
  let value;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return { errors: ['JSON 格式错误，请使用完整工程内容'] };
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || !value.shot || typeof value.shot !== 'object' || Array.isArray(value.shot)) {
    return { errors: ['需要包含 shot 对象的完整工程内容'] };
  }

  const missing = POWER_FIELDS.filter(field => !Object.hasOwn(value.shot, field));
  if (missing.length) {
    return { errors: [`shot 缺少字段：${missing.join('、')}`] };
  }

  const config = Object.fromEntries(POWER_FIELDS.map(field => [field, value.shot[field]]));
  const errors = validatePowerConfig(config);
  return errors.length ? { config, errors } : { config, errors: [] };
}
