import {
  DEFAULT_CONFIG, DEFAULT_CONTEXT, PARAM_GROUPS,
  validateConfig, sanitizeConfig, calculate, buildArcPreview, incomingConditions, collectChanges, parseDefaultFile, SHOT_FIELDS, CONTEXT_LABELS,
} from './model.js';

const STORAGE_KEY = 'projectt.charge-tuner.v2';
const PREVIOUS_STORAGE_KEY = 'projectt.charge-tuner.v1';
const SVG_NS = 'http://www.w3.org/2000/svg';
const SPIN_NAMES = { flat: '平击', topspin: '上旋', slice: '下旋' };

// Pure helpers remain importable in Node without a document or browser globals.
export function pointInVirtualScreen(event, rect, context) {
  return {
    x: (event.clientX - rect.left) / rect.width * context.virtualWidth,
    // Match Unity screen coordinates: bottom = 0, positive Y points upward.
    y: context.virtualHeight / 2 - (event.clientY - rect.top) / rect.height * context.virtualHeight / 2,
  };
}
export function distanceBetween(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }
export function curveTimeLimit(config) {
  return Number.isFinite(config.holdFullChargeMs) && config.holdFullChargeMs > 0 ? config.holdFullChargeMs : DEFAULT_CONFIG.holdFullChargeMs;
}
export function curveProgress(elapsedMs, config) {
  return Math.max(0, Math.min(1, elapsedMs / curveTimeLimit(config)));
}
export function gamePowerColor(power) {
  const colors = [[.2, .95, .4], [1, .85, .12], [1, .45, .08], [1, .2, .13]];
  const v = Math.max(0, Math.min(1, power));
  const segment = v <= .65 ? 0 : v <= .85 ? 1 : 2;
  const t = segment === 0 ? v / .65 : segment === 1 ? (v - .65) / .2 : (v - .85) / .15;
  return `rgb(${colors[segment].map((channel, i) => Math.round((channel + (colors[segment + 1][i] - channel) * t) * 255)).join(', ')})`;
}
export function arcProjection(width, height, distance, maxHeight) {
  const left = 48, right = width - 22, top = 26, floor = height - 48;
  const scale = Math.max(0, Math.min((right - left) / Math.max(1, distance), (floor - top) / maxHeight));
  return { left, right, top, floor, scale, offsetX: left + ((right - left) - Math.max(1, distance) * scale) / 2 };
}
export const COURT_VIEW = Object.freeze({ halfRange: 11.885 + 4, serviceDepth: 6.4, baseline: 11.885, height: 10 });
export function courtProjection(width, height) {
  const left = 48, right = width - 48, top = 28, floor = height - 67;
  const scale = Math.max(0.01, (right - left) / (2 * COURT_VIEW.halfRange));
  return { left, right, top, floor, scale, center: width / 2, visibleHeight: Math.max(0, (floor - top) / scale) };
}
export function sideCourtDepth(sampleDistance, preview) {
  return -preview.launchDepth + sampleDistance / preview.distance * (preview.launchDepth + preview.targetDepth);
}
export function formatValue(value, digits = 2) {
  return Number.isFinite(value) ? value.toFixed(digits) : '—';
}
export function validateContext(context) {
  const errors = [];
  const limits = {
    ballScore: [0, 100, '球质分'], spinPotential: [0, 3, '旋转潜力'],
    launchHeight: [0.1, 5, '出球高度'], landingDistance: [0.1, 20.4, '对方落点距网'],
    launchDistanceToNet: [0.1, 20, '触球点距网'],
    shotAngle: [-75, 75, '侧向出球角度'], launchLateral: [-8, 8, '出球横向位置'],
    incomingSpeedLevel: [0, 1, '来球速度档位'], receiveAccuracy: [0, 8, '接球准度系数'], otherBallScore: [-200, 100, '其他球质分合计'],
  };
  for (const [key, [min, max, label]] of Object.entries(limits)) {
    if (!Number.isFinite(context[key]) || context[key] < min || context[key] > max) errors.push(`${label}应在 ${min}～${max} 范围内`);
  }
  if (!['rally', 'serve'].includes(context.mode)) errors.push('击球场景无效');
  if (!['auto', 'flat', 'topspin', 'slice'].includes(context.spin)) errors.push('旋转选择无效');
  return errors;
}

function boot() {
  const $ = (id) => document.getElementById(id);
  const fields = PARAM_GROUPS.flatMap((group) => group.params);
  const state = {
    config: { ...DEFAULT_CONFIG }, context: { ...DEFAULT_CONTEXT },
    referenceConfig: { ...DEFAULT_CONFIG }, referenceName: '工具内置默认',
    baseline: { ...DEFAULT_CONFIG }, baselineName: '初始基线',
    elapsedMs: 0, hasSample: false, source: 'idle', points: [], result: null,
    gesture: null, raf: 0, demo: null, errors: [], storageWarning: '',
    chartMax: 1000, chartMode: 'power', chartSignature: '', lastStatus: '',
  };
  let parameterControls = new Map();
  const contextSliders = new Map();
  function addContextSliders() {
    for (const number of document.querySelectorAll('.context-grid input[type="number"]')) {
      const range = document.createElement('input');
      range.type = 'range';
      range.min = number.min;
      range.max = number.max;
      range.step = number.step;
      range.value = number.value;
      range.id = `${number.id}-range`;
      range.setAttribute('aria-label', number.getAttribute('aria-label').replace(/数值$/, '滑杆'));
      number.closest('label').append(range);
      contextSliders.set(number.id, range);
      range.addEventListener('input', () => {
        number.value = range.value;
        number.dispatchEvent(new Event('input', { bubbles: true }));
      });
      number.addEventListener('input', () => { if (number.value !== '') range.value = number.value; });
    }
  }
  function updateIncomingControls() {
    const applied = state.context.useIncomingSpeed && state.context.mode !== 'serve';
    $('context-ballScore').disabled = applied;
    $('context-useIncomingSpeed').disabled = state.context.mode === 'serve';
    for (const key of ['incomingSpeedLevel', 'receiveAccuracy', 'otherBallScore']) $(`context-${key}`).disabled = !applied;
    const incoming = incomingConditions(state.config, state.context);
    text('incoming-speed-readout', `${formatValue(incoming.incomingSpeed, 1)} m/s · ${formatValue(incoming.incomingSpeed * 3.6, 0)} km/h`);
    text('incoming-score-readout', applied ? `速度分 ${formatValue(incoming.speedScore, 2)} ＋ 其他分 ${formatValue(state.context.otherBallScore, 2)} ＝ 球质 ${formatValue(incoming.calculatedBallScore, 2)}` : state.context.mode === 'serve' ? '发球没有对方来球，此项不参与计算。' : '启用后，以来球速度分＋其他分代替手动球质分。');
  }
  function syncContextSliders() {
    for (const [id, range] of contextSliders) {
      const number = $(id);
      range.value = number.value;
      range.disabled = number.disabled;
      range.setAttribute('aria-invalid', number.getAttribute('aria-invalid') ?? 'false');
    }
  }

  function svg(tag, attrs = {}, text) {
    const element = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value));
    if (text !== undefined) element.textContent = text;
    return element;
  }
  function text(id, content) { $(id).textContent = content; }
  function hide(id, value) { $(id).toggleAttribute('hidden', Boolean(value)); }
  function setStorageStatus(message) {
    text('storage-status', `${message} · 仅存浏览器，不回写工程`);
  }
  function loadSavedState() {
    try {
      const currentSaved = localStorage.getItem(STORAGE_KEY);
      const saved = currentSaved ?? localStorage.getItem(PREVIOUS_STORAGE_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved);
      if (!parsed || typeof parsed !== 'object') throw new Error('保存内容不是对象');
      const migrateLaunchHeight = parsed.defaultLaunchHeight !== DEFAULT_CONTEXT.launchHeight;
      const clean = sanitizeConfig(parsed.config);
      state.config = clean.config;
      if (parsed.context && typeof parsed.context === 'object') {
        for (const key of ['mode', 'spin', 'ballScore', 'rescue', 'spinPotential', 'launchHeight', 'landingDistance', 'useSwipeDistance', 'launchDistanceToNet', 'shotAngle', 'launchLateral', 'useIncomingSpeed', 'incomingSpeedLevel', 'receiveAccuracy', 'otherBallScore']) {
          // V1 stored landingDistance as total flight length and disabled real swipe distance.
          if (!currentSaved && ['landingDistance', 'useSwipeDistance'].includes(key)) continue;
          // Replace the old untouched 1m placeholder, but retain other user-entered heights.
          if (key === 'launchHeight' && migrateLaunchHeight && parsed.context[key] === 1) continue;
          if (Object.hasOwn(parsed.context, key)) state.context[key] = parsed.context[key];
        }
      }
      if (parsed.referenceConfig) {
        const reference = sanitizeConfig(parsed.referenceConfig);
        if (reference.errors.length) throw new Error('调参起点已损坏');
        state.referenceConfig = { ...reference.config, playerMaxPower: DEFAULT_CONFIG.playerMaxPower };
        state.referenceName = typeof parsed.referenceName === 'string' ? parsed.referenceName : '已导入 default.json';
      }
      if (parsed.baseline) {
        const baseline = sanitizeConfig(parsed.baseline);
        if (!baseline.errors.length) {
          state.baseline = baseline.config;
          state.baselineName = '已保存基线';
          $('line-baseline').checked = true;
        }
      }
      state.storageWarning = clean.errors.length ? '本地参数不合法，请修正或恢复默认' : '已恢复本地参数';
    } catch {
      state.config = { ...DEFAULT_CONFIG }; state.context = { ...DEFAULT_CONTEXT };
      state.referenceConfig = { ...DEFAULT_CONFIG }; state.referenceName = '工具内置默认';
      state.baseline = { ...DEFAULT_CONFIG }; state.baselineName = '初始基线';
      $('line-baseline').checked = false;
      state.storageWarning = '本地存储不可读或内容损坏，已使用工程默认';
    }
    setStorageStatus(state.storageWarning);
  }
  function saveState(message = '参数已自动保存') {
    if (state.errors.length) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ config: state.config, context: state.context, referenceConfig: state.referenceConfig, referenceName: state.referenceName, defaultLaunchHeight: DEFAULT_CONTEXT.launchHeight, baseline: state.baselineName === '初始基线' ? null : state.baseline }));
      setStorageStatus(message);
    } catch {
      setStorageStatus('浏览器存储不可用，请按修改清单手动记录');
    }
  }

  function makeResetButton(label, restore) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'field-reset';
    button.title = `恢复${label}`;
    button.setAttribute('aria-label', `恢复${label}`);
    const icon = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
    icon.append(svg('path', { d: 'M4 10a8 8 0 1 1 1.8 7M4 4v6h6' }));
    button.append(icon);
    button.addEventListener('click', event => {
      event.preventDefault(); event.stopPropagation();
      restore();
    });
    return button;
  }
  function resetParameter(key) {
    state.config[key] = key === 'playerMaxPower' ? DEFAULT_CONFIG[key] : state.referenceConfig[key];
    syncParameterControls();
    changed(); syncTimeInputs();
  }
  function resetContext(key) {
    state.context[key] = DEFAULT_CONTEXT[key];
    syncContextControls();
    changed();
  }
  function bindContextResets() {
    for (const key of Object.keys(DEFAULT_CONTEXT)) {
      const input = $(`context-${key}`);
      if (!input) continue;
      const label = input.closest('label');
      const wrapper = document.createElement('div');
      wrapper.className = `context-reset-wrap${input.type === 'checkbox' ? ' context-reset-toggle' : ''}`;
      label.before(wrapper);
      wrapper.append(label, makeResetButton(CONTEXT_LABELS[key] ?? key, () => resetContext(key)));
    }
  }

  function makeParameter(field) {
    const row = document.createElement('div');
    row.className = 'param-row';
    const heading = document.createElement('div');
    heading.className = 'param-label';
    const label = document.createElement('label');
    label.htmlFor = `param-${field.key}-number`;
    label.textContent = field.label;
    label.title = `${field.key}${field.description ? `：${field.description}` : ''}`;
    const display = document.createElement('output');
    display.className = 'param-value';
    display.id = `param-${field.key}-display`;
    display.setAttribute('for', `param-${field.key}-range param-${field.key}-number`);
    heading.append(label, display, makeResetButton(field.label, () => resetParameter(field.key)));
    const controls = document.createElement('div');
    controls.className = 'param-control';
    const range = document.createElement('input');
    const number = document.createElement('input');
    range.type = 'range';
    number.type = 'number';
    range.id = `param-${field.key}-range`;
    number.id = `param-${field.key}-number`;
    for (const control of [range, number]) {
      control.min = String(field.min);
      control.max = String(field.max);
      control.step = String(field.step);
      control.dataset.param = field.key;
      control.setAttribute('aria-label', `${field.label} ${control === range ? '滑杆' : '数值'}`);
      control.setAttribute('aria-describedby', `param-${field.key}-description`);
      control.addEventListener('input', () => {
        const value = control.value === '' ? NaN : Number(control.value);
        state.config[field.key] = value;
        if (control === range) number.value = String(value);
        else if (Number.isFinite(value)) range.value = String(value);
        updateParameterDisplay(field);
        changed();
      });
    }
    controls.append(range, number);
    const description = document.createElement('p');
    description.className = 'param-description';
    description.id = `param-${field.key}-description`;
    description.textContent = field.description || field.key;
    row.append(heading, controls, description);
    parameterControls.set(field.key, { range, number, display, field });
    return row;
  }
  function renderParameters() {
    const container = $('parameter-groups');
    parameterControls = new Map();
    const stack = document.createElement('div');
    stack.className = 'parameter-stack';
    const columnGroups = [['limit', 'accuracy', 'serve'], ['arc'], ['speed', 'input']];
    const columns = columnGroups.map(() => {
      const column = document.createElement('div');
      column.className = 'parameter-column';
      stack.append(column);
      return column;
    });
    for (const group of PARAM_GROUPS) {
      const core = group.id === 'charge';
      const section = document.createElement('section');
      section.className = `param-group${core ? ' core-group' : ''}`;
      section.dataset.group = group.id;
      const heading = document.createElement('h3');
      heading.className = 'param-group-heading';
      heading.textContent = group.title;
      if (core) {
        heading.className = 'core-heading';
        const badge = document.createElement('span');
        badge.className = 'core-badge';
        badge.textContent = '核心 4 参数';
        heading.append(badge);
      }
      const intro = document.createElement('p');
      intro.className = 'param-group-intro';
      intro.textContent = group.description;
      section.append(heading, intro);
      for (const field of group.params) section.append(makeParameter(field));
      if (core) container.append(section);
      else {
        const index = columnGroups.findIndex(ids => ids.includes(group.id));
        columns[index < 0 ? 0 : index].append(section);
      }
    }
    container.append(stack);
    text('parameter-count', `${fields.length} 项参数`);
    syncParameterControls();
  }
  function updateParameterDisplay(field) {
    const controls = parameterControls.get(field.key);
    const value = state.config[field.key];
    const precision = String(field.step).split('.')[1]?.length || 0;
    controls.display.textContent = Number.isFinite(value) ? `${value.toFixed(precision)}${field.unit ? ` ${field.unit}` : ''}` : '待填写';
    const invalid = !Number.isFinite(value) || value < field.min || value > field.max;
    controls.number.setAttribute('aria-invalid', String(invalid));
    controls.range.setAttribute('aria-invalid', String(invalid));
  }
  function syncParameterControls() {
    for (const field of fields) {
      const controls = parameterControls.get(field.key);
      const value = state.config[field.key];
      controls.number.value = Number.isFinite(value) ? String(value) : '';
      controls.range.value = Number.isFinite(value) ? String(value) : String(field.min);
      updateParameterDisplay(field);
    }
  }
  function syncContextControls() {
    for (const key of ['mode', 'spin', 'ballScore', 'rescue', 'spinPotential', 'launchHeight', 'landingDistance', 'useSwipeDistance', 'launchDistanceToNet', 'shotAngle', 'launchLateral', 'useIncomingSpeed', 'incomingSpeedLevel', 'receiveAccuracy', 'otherBallScore']) {
      const input = $(`context-${key}`);
      if (input.type === 'checkbox') input.checked = Boolean(state.context[key]);
      else input.value = String(state.context[key]);
    }
    $('context-launchHeight').disabled = state.context.mode === 'serve';
    $('context-launchHeight').title = state.context.mode === 'serve' ? '发球高度取“发球”参数组中的发球击球高度' : '回球时的模拟出球高度';
    $('context-landingDistance').disabled = Boolean(state.context.useSwipeDistance);
    text('threshold-note', `有效距离 ${state.context.minSwipePx} px`);
    text('virtual-size', `${state.context.virtualWidth} × ${state.context.virtualHeight} · 模拟`);
    updateIncomingControls();
    syncContextSliders();
  }
  function bindContext() {
    for (const key of ['mode', 'spin', 'ballScore', 'rescue', 'spinPotential', 'launchHeight', 'landingDistance', 'useSwipeDistance', 'launchDistanceToNet', 'shotAngle', 'launchLateral', 'useIncomingSpeed', 'incomingSpeedLevel', 'receiveAccuracy', 'otherBallScore']) {
      const input = $(`context-${key}`);
      input.addEventListener(input.type === 'checkbox' || input.tagName === 'SELECT' ? 'change' : 'input', () => {
        const oldMode = state.context.mode;
        state.context[key] = input.type === 'checkbox' ? input.checked : input.type === 'number' ? (input.value === '' ? NaN : Number(input.value)) : input.value;
        if (key === 'mode' && oldMode !== state.context.mode) {
          state.context.launchDistanceToNet = state.context.mode === 'serve' ? 12 : 10;
          $('context-launchDistanceToNet').value = String(state.context.launchDistanceToNet);
        }
        $('context-launchHeight').disabled = state.context.mode === 'serve';
        $('context-launchHeight').title = state.context.mode === 'serve' ? '发球高度使用发球参数组中的击球高度' : '回球模拟出球高度';
        $('context-landingDistance').disabled = state.context.useSwipeDistance;
        changed();
      });
    }
  }

  function showErrors() {
    state.errors = [...validateConfig(state.config), ...validateContext(state.context)];
    $('error-panel').hidden = !state.errors.length;
    $('error-list').replaceChildren(...state.errors.map((message) => {
      const item = document.createElement('li'); item.textContent = message; return item;
    }));
    for (const field of fields) updateParameterDisplay(field);
    const invalidOrder = !(state.config.chargeDeadZoneMs < state.config.chargeKneeMs && state.config.chargeKneeMs < state.config.holdFullChargeMs);
    if (invalidOrder) for (const key of ['chargeDeadZoneMs', 'chargeKneeMs', 'holdFullChargeMs']) {
      parameterControls.get(key).number.setAttribute('aria-invalid', 'true');
      parameterControls.get(key).range.setAttribute('aria-invalid', 'true');
    }
    for (const key of ['ballScore', 'spinPotential', 'launchHeight', 'landingDistance', 'launchDistanceToNet', 'shotAngle', 'launchLateral', 'incomingSpeedLevel', 'receiveAccuracy', 'otherBallScore']) {
      const control = $(`context-${key}`);
      const value = state.context[key];
      control.setAttribute('aria-invalid', String(!Number.isFinite(value) || value < Number(control.min) || value > Number(control.max)));
    }
    $('save-comparison').disabled = Boolean(state.errors.length);
    $('save-current').disabled = Boolean(state.errors.length);
    updateIncomingControls();
    syncContextSliders();
    return state.errors.length === 0;
  }
  function renderChanges() {
    const rows = collectChanges(state.config, state.context, state.referenceConfig);
    text('reference-status', `当前调参起点：${state.referenceName}`);
    const format = value => typeof value === 'boolean' ? (value ? '开启' : '关闭') : Number.isNaN(value) ? '待填写' : String(value);
    $('change-rows').replaceChildren(...rows.map(row => {
      const tr = document.createElement('tr');
      for (const value of [row.label, row.key, `${format(row.before)}${row.unit ? ` ${row.unit}` : ''}`, `${format(row.after)}${row.unit ? ` ${row.unit}` : ''}`, row.scope]) {
        const td = document.createElement('td');
        td.textContent = value;
        tr.append(td);
      }
      return tr;
    }));
    text('change-count', `${rows.length} 项修改`);
    $('changes-empty').hidden = rows.length !== 0;
    $('changes-table').hidden = rows.length === 0;
  }
  function changed() {
    const valid = showErrors();
    state.chartSignature = '';
    updateTimeBounds();
    renderChart();
    renderResult();
    renderChanges();
    if (valid) saveState();
    else setStorageStatus('参数不合法，计算与自动保存已暂停');
  }
  function updateTimeBounds() {
    state.chartMax = curveTimeLimit(state.config);
    $('time-range').max = String(state.chartMax);
    $('time-number').max = String(state.chartMax);
    text('knee-demo-label', `${Number.isFinite(state.config.chargeKneeMs) ? state.config.chargeKneeMs : '—'} ms`);
  }
  function syncTimeInputs() {
    const value = Math.max(0, Math.round(state.elapsedMs));
    const plotted = Math.min(value, state.chartMax);
    $('time-range').value = String(plotted);
    if (document.activeElement !== $('time-number')) $('time-number').value = String(plotted);
  }

  function fitSvg(id, fallbackWidth, fallbackHeight) {
    const element = $(id);
    const bounds = element.getBoundingClientRect();
    const width = Math.max(1, bounds.width || fallbackWidth);
    const height = Math.max(1, bounds.height || fallbackHeight);
    element.setAttribute('viewBox', `0 0 ${width} ${height}`);
    return { width, height };
  }
  const graph = { left: 52, right: 732, top: 30, bottom: 248, width: 760, height: 300 };
  function chartX(ms) { return graph.left + curveProgress(ms, state.config) * (graph.right - graph.left); }
  function chartY(fraction) { return graph.bottom - Math.max(0, Math.min(1, fraction)) * (graph.bottom - graph.top); }
  function plotFraction(result, type) {
    if (state.chartMode === 'charge') return type === 'input' ? result.rawCharge : type === 'limited' ? result.chargeT : result.effectiveChargeT;
    return type === 'input' ? 1 - result.rawCharge : type === 'limited' ? result.inputPower : result.effectivePower;
  }
  function renderChart() {
    const size = fitSvg('curve-chart', 760, 300);
    Object.assign(graph, size, { left: 52, right: size.width - 24, top: 32, bottom: size.height - 48 });
    $('cursor-line').setAttribute('y1', String(graph.top));
    $('cursor-line').setAttribute('y2', String(graph.bottom));
    $('cursor-text').setAttribute('y', '16');
    const grid = $('chart-grid');
    const landmarks = $('chart-landmarks');
    const paths = $('chart-paths');
    grid.replaceChildren(); landmarks.replaceChildren(); paths.replaceChildren();
    if (state.errors.length) {
      grid.append(svg('text', { x: graph.width / 2, y: graph.height / 2, 'text-anchor': 'middle', class: 'chart-label' }, '参数不合法，曲线计算已暂停。请先修正。'));
      hide('curve-cursor', true);
      return;
    }
    for (let i = 0; i <= 4; i++) {
      const value = i / 4;
      const y = chartY(value);
      grid.append(svg('line', { x1: graph.left, x2: graph.right, y1: y, y2: y, class: 'chart-grid-line' }));
      grid.append(svg('text', { x: graph.left - 11, y: y + 3, 'text-anchor': 'end', class: 'chart-label' }, state.chartMode === 'charge' ? value.toFixed(2) : String(value * 100)));
    }
    for (let i = 0; i <= 5; i++) {
      const ms = state.chartMax * i / 5;
      grid.append(svg('text', { x: chartX(ms), y: graph.bottom + 23, 'text-anchor': 'middle', class: 'chart-label' }, String(Math.round(ms))));
    }
    grid.append(svg('text', { x: graph.left, y: 18, class: 'chart-axis-label' }, state.chartMode === 'charge' ? 'ChargeT' : '力量 %'));
    grid.append(svg('text', { x: graph.right, y: graph.height - 5, 'text-anchor': 'end', class: 'chart-axis-label' }, '有效划动时长 / ms'));
    const deadX = chartX(state.config.chargeDeadZoneMs);
    landmarks.append(svg('rect', { x: graph.left, y: graph.top, width: deadX - graph.left, height: graph.bottom - graph.top, fill: '#eaf0dc', opacity: '.6' }));
    const marks = [[state.config.chargeDeadZoneMs, '死区 D', graph.top + 23], [state.config.chargeKneeMs, '拐点 K', graph.top + 44], [state.config.holdFullChargeMs, '满时 F', graph.top + 23]];
    for (const [ms, title, labelY] of marks) {
      const x = chartX(ms);
      landmarks.append(svg('line', { x1: x, x2: x, y1: graph.top, y2: graph.bottom, class: 'landmark-line' }));
      const isLeftEdge = x < graph.left + 35;
      landmarks.append(svg('text', { x: isLeftEdge ? x + 5 : x - 5, y: labelY, 'text-anchor': isLeftEdge ? 'start' : 'end', class: 'landmark-label' }, `${title} ${ms}`));
    }
    const series = [['input', 'line-input', 'input-curve'], ['limited', 'line-limited', 'limited-curve'], ['effective', 'line-effective', 'effective-curve']];
    const samples = Array.from({ length: 201 }, (_, index) => {
      const ms = index / 200 * state.chartMax;
      return { ms, result: calculate(ms, state.config, state.context, state.points) };
    });
    for (const [type, checkbox, className] of series) {
      if (!$(checkbox).checked) continue;
      const d = samples.map(({ ms, result }, i) => `${i ? 'L' : 'M'}${chartX(ms).toFixed(2)},${chartY(plotFraction(result, type)).toFixed(2)}`).join(' ');
      paths.append(svg('path', { d, class: `chart-path ${className}` }));
    }
    if ($('line-baseline').checked) {
      const d = samples.map(({ ms }, i) => {
        const result = calculate(ms, state.baseline, state.context, state.points);
        return `${i ? 'L' : 'M'}${chartX(ms).toFixed(2)},${chartY(plotFraction(result, 'input')).toFixed(2)}`;
      }).join(' ');
      paths.prepend(svg('path', { d, class: 'chart-path baseline-curve' }));
    }
    text('legend-input', state.chartMode === 'charge' ? '原始 ChargeT' : '原输入力量');
    text('legend-limited', state.chartMode === 'charge' ? '受限 ChargeT' : '受限输入力量');
    text('legend-effective', state.chartMode === 'charge' ? '球质有效 ChargeT' : '球质有效力量');
    text('baseline-label', state.baselineName);
    $('curve-title').textContent = state.chartMode === 'charge' ? '有效划动时长与 ChargeT 曲线' : '有效划动时长与力量曲线';
    text('curve-description', state.chartMode === 'charge' ? '纵轴 ChargeT 从 0 到 1；深绿线为原始值，浅绿虚线为力量上限限制后的值，黄色线为球质影响后的值。竖线标记死区、拐点、满时长。' : '纵轴力量从 0 到 100%；深绿线为原输入力量，浅绿虚线为受限输入力量，黄色线为球质有效力量。竖线标记死区、拐点、满时长。');
    state.chartSignature = `${state.chartMax}|${samples[0].result.spin}`;
    updateCursor();
  }
  function updateCursor() {
    const show = state.hasSample && !state.errors.length && state.result;
    hide('curve-cursor', !show);
    if (!show) return;
    const x = chartX(state.elapsedMs);
    const y = chartY(plotFraction(state.result, 'limited'));
    $('cursor-line').setAttribute('x1', String(x));
    $('cursor-line').setAttribute('x2', String(x));
    $('cursor-point').setAttribute('cx', String(x));
    $('cursor-point').setAttribute('cy', String(y));
    $('cursor-text').setAttribute('x', String(Math.min(graph.right - 55, Math.max(graph.left + 140, x))));
    text('cursor-text', `${Math.round(Math.min(state.elapsedMs, state.chartMax))} ms${state.elapsedMs >= state.chartMax ? ' · 上限' : ''}`);
  }

  function metricPercent(id, value) { text(id, `${formatValue(value * 100, 1)}%`); }
  function renderResult() {
    if (!state.hasSample || state.errors.length) {
      state.result = null;
      for (const id of ['metric-raw', 'metric-charge', 'metric-input', 'metric-effective']) text(id, '—');
      $('power-value').innerHTML = '—<small>%</small>';
      $('power-fill').style.height = '0%';
      $('power-bar').setAttribute('aria-valuenow', '0');
      $('power-bar').setAttribute('aria-valuetext', state.errors.length ? '参数不合法，计算暂停' : '尚无有效输入');
      $('elapsed-value').innerHTML = '—<small> ms</small>';
      text('source-note', state.errors.length ? '请修正参数；无效配置不会产生结果。' : state.source === 'cancelled' ? '本次手势已取消，不保留出球结果。' : state.source === 'short' ? '未达到有效距离，不产生出球结果。' : state.gesture ? '尚未达到有效距离，计时未开始。' : '尚无有效手势，等待划动。');
      $('extra-results').replaceChildren();
      clearArc();
      updateCursor();
      return;
    }
    const result = calculate(state.elapsedMs, state.config, state.context, state.points);
    if (Object.values(result).some((value) => typeof value === 'number' && !Number.isFinite(value))) {
      state.result = null;
      text('source-note', '模型未返回有效数字，计算结果已隐藏。');
      clearArc();
      updateCursor();
      return;
    }
    state.result = result;
    text('metric-raw', formatValue(result.rawCharge, 3));
    text('metric-charge', formatValue(result.chargeT, 3));
    metricPercent('metric-input', result.inputPower);
    metricPercent('metric-effective', result.effectivePower);
    $('power-value').innerHTML = `${formatValue(result.barPower * 100, 1)}<small>%</small>`;
    $('power-fill').style.height = `${Math.max(0, Math.min(100, result.barPower * 100))}%`;
    $('power-fill').style.background = gamePowerColor(result.barPower);
    $('power-bar').setAttribute('aria-valuenow', formatValue(result.barPower * 100, 1));
    $('power-bar').setAttribute('aria-valuetext', `${formatValue(result.barPower * 100, 1)}%，游戏力度条，不是有效球速`);
    $('elapsed-value').innerHTML = `${Math.round(state.elapsedMs)}<small> ms</small>`;
    const source = state.source === 'manual' ? '手动时间测试' : state.source === 'demo' ? '时间播放示例（非真实手势）' : state.gesture ? '真实手势 · 计时中' : '真实手势 · 松手定格';
    text('source-note', `${source} / ${SPIN_NAMES[result.spin] || result.spin}`);
    updateTimeBounds();
    const signature = `${state.chartMax}|${result.spin}`;
    if (state.chartSignature !== signature) renderChart();
    syncTimeInputs();
    updateCursor();
    renderArc(result);
  }

  function drawCourtFrame(root, size, netHeight = 0.914) {
    const { left, right, floor, scale, center, visibleHeight } = courtProjection(size.width, size.height);
    const x = depth => center + depth * scale;
    const y = height => floor - height * scale;
    root.append(svg('rect', { x: x(-COURT_VIEW.baseline), y: floor, width: 2 * COURT_VIEW.baseline * scale, height: 14, class: 'arc-court-fill' }));
    const heightStep = visibleHeight > 5 ? 2 : 1;
    for (let height = heightStep; height <= visibleHeight; height += heightStep) {
      root.append(svg('line', { x1: x(-COURT_VIEW.halfRange), x2: x(COURT_VIEW.halfRange), y1: y(height), y2: y(height), class: 'chart-grid-line' }));
      root.append(svg('text', { x: x(-COURT_VIEW.halfRange) - 9, y: y(height) + 4, 'text-anchor': 'end', class: 'arc-label' }, String(height)));
    }
    root.append(svg('line', { x1: x(-COURT_VIEW.halfRange), x2: x(COURT_VIEW.halfRange), y1: floor, y2: floor, class: 'arc-ground' }));
    const marks = [[-COURT_VIEW.baseline, '本方底线'], [-COURT_VIEW.serviceDepth, '发球线'], [0, '球网'], [COURT_VIEW.serviceDepth, '发球线'], [COURT_VIEW.baseline, '对方底线']];
    for (const [depth, title] of marks) {
      root.append(svg('line', { x1: x(depth), x2: x(depth), y1: floor - (depth === 0 ? 0 : 11), y2: floor + 6, class: 'arc-court-mark', 'data-court-depth': depth }));
      root.append(svg('text', { x: x(depth), y: floor + 25, 'text-anchor': 'middle', class: 'arc-label' }, title));
      root.append(svg('text', { x: x(depth), y: floor + 42, 'text-anchor': 'middle', class: 'arc-label arc-court-distance' }, `${depth > 0 ? '+' : ''}${depth} m`));
    }
    root.append(svg('rect', { x: center - 3, y: y(netHeight), width: 6, height: netHeight * scale, class: 'arc-net-mesh', 'data-court-net': 'true' }));
    root.append(svg('line', { x1: center - 6, x2: center + 6, y1: y(netHeight), y2: y(netHeight), class: 'arc-net' }));
    root.append(svg('text', { x: left, y: 17, class: 'arc-label' }, '离地高度 / m'));
    root.append(svg('text', { x: right, y: size.height - 4, 'text-anchor': 'end', class: 'arc-label' }, '球场纵深 / m · 球网为 0 · 固定比例'));
  }
  function clearArc() {
    const size = fitSvg('arc-chart', 760, 245);
    $('arc-empty').setAttribute('x', String(size.width / 2));
    $('arc-empty').setAttribute('y', String(size.height / 2));
    $('arc-content').replaceChildren();
    drawCourtFrame($('arc-content'), size);
    hide('arc-empty', false);
    text('arc-empty', state.errors.length ? '参数无效，出球预测暂停' : '划动或手动测试后，显示当前出球弧线');
    for (const id of ['arc-constraint', 'arc-apex', 'arc-clearance', 'arc-net-status']) text(id, '—');
    $('arc-net-status').dataset.status = 'idle';
  }
  function renderArc(result) {
    const preview = buildArcPreview(result, state.config, state.context, state.points);
    if (!preview.points?.length || !Number.isFinite(preview.apex?.y) || preview.points.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) {
      clearArc();
      text('arc-empty', '轨迹暂不可用');
      return;
    }
    hide('arc-empty', true);
    const root = $('arc-content');
    root.replaceChildren();
    const size = fitSvg('arc-chart', 760, 245);
    const { left, right, top, floor, scale: pixelsPerMeter, center, visibleHeight } = courtProjection(size.width, size.height);
    const worldX = depth => center + depth * pixelsPerMeter;
    const x = sampleDistance => worldX(sideCourtDepth(sampleDistance, preview));
    const y = height => floor - height * pixelsPerMeter;
    drawCourtFrame(root, size, preview.netHeight);
    {
      const netX = center, netY = y(preview.netHeight);
      const defs = svg('defs');
      const pattern = svg('pattern', { id: 'net-mesh', width: 4, height: 4, patternUnits: 'userSpaceOnUse' });
      pattern.append(svg('path', { d: 'M0 0 H4 V4', fill: 'none', stroke: '#a9b59b', 'stroke-width': '.5' }));
      defs.append(pattern); root.append(defs);
      if (preview.netContact) root.append(svg('text', { x: Math.min(right - 60, netX + 12), y: netY - 12, class: 'arc-label arc-danger' }, preview.netStatus === 'fault' ? '挂网' : '擦网'));
    }
    const arcPath = points => points.map((p, i) => `${i ? 'L' : 'M'}${x(p.x).toFixed(2)},${y(p.y).toFixed(2)}`).join(' ');
    if (preview.netContact) {
      const afterNet = [preview.netContact, ...preview.points.filter(p => p.x > preview.netX)];
      root.append(svg('path', { d: arcPath(afterNet), class: 'arc-trajectory-ghost' }));
    }
    root.append(svg('path', { d: arcPath(preview.beforeNet), class: 'arc-trajectory' }));
    if (preview.netContact) root.append(svg('circle', { cx: x(preview.netContact.x), cy: y(preview.netContact.y), r: 6, class: 'arc-net-contact' }));
    root.append(svg('line', { x1: x(preview.apex.x), x2: x(preview.apex.x), y1: y(preview.apex.y), y2: floor, class: 'arc-guide' }));
    for (const p of [preview.launch, preview.landing, preview.apex]) root.append(svg('circle', { cx: x(p.x), cy: y(p.y), r: 4, class: 'arc-point' }));
    const apexX = x(preview.apex.x);
    root.append(svg('text', { x: Math.max(left + 55, Math.min(right - 75, apexX)), y: Math.max(18, y(preview.apex.y) - 12), 'text-anchor': 'middle', class: 'arc-label' }, `实际最高 ${formatValue(preview.apex.y, 2)} m`));
    root.append(svg('text', { x: x(0) - 8, y: y(preview.launch.y) - 12, 'text-anchor': 'end', class: 'arc-label' }, `出球点 −${formatValue(preview.launchDepth, 2)} m`));
    root.append(svg('text', { x: x(preview.distance) + 8, y: floor - 14, 'text-anchor': 'start', class: 'arc-label' }, `目标 +${formatValue(preview.targetDepth, 2)} m`));
    if (preview.apex.y > visibleHeight) root.append(svg('text', { x: center, y: top - 10, 'text-anchor': 'middle', class: 'arc-label arc-danger' }, `弧顶 ${formatValue(preview.apex.y, 1)} m 超出固定高度范围`));
    text('arc-constraint', `${formatValue(result.arcPeak, 2)} m`);
    text('arc-apex', `${formatValue(preview.apex.y, 2)} m`);
    text('arc-clearance', preview.netClearance === null ? '绕网外侧' : `${preview.netClearance >= 0 ? '+' : ''}${formatValue(preview.netClearance, 3)} m`);
    $('arc-clearance').classList.toggle('arc-danger', Boolean(preview.netContact));
    const statuses = { clear: '正常过网', fault: '挂网', cord: '擦网', 'outside-net': '绕网外侧' };
    text('arc-net-status', statuses[preview.netStatus]);
    $('arc-net-status').dataset.status = preview.netStatus;
    const notes = ['固定整场纵深坐标，球网居中；底线外保留缓冲区。首飞行几何预览，无随机偏移，碰网后不续算。'];
    if (state.context.useSwipeDistance && state.points.length < 2) notes.push('未输入手势时用手动目标深度。');
    if (preview.netContact) notes.push('灰虚线仅表示未碰网的原轨迹。');
    if (state.context.mode === 'serve') notes.push('发球高度取发球参数。');
    text('arc-note', notes.join(''));
    const values = [
      ['球速参数 hitSpeed', formatValue(result.hitSpeed, 2)],
      ['未碰网标称飞行时长', `${formatValue(preview.flightDuration, 3)} s`],
      ['目标距网深度', `${formatValue(preview.targetDepth, 2)} m`],
      ['完整水平飞行距离', `${formatValue(preview.distance, 2)} m`],
      ['穿网横向位置', `${formatValue(preview.netLateral, 2)} m`],
      ['旋转类型', SPIN_NAMES[result.spin] || result.spin],
      ['旋转量 spinAmount', formatValue(result.spinAmount, 3)],
      ['采用球质分', formatValue(result.ballScoreUsed, 2)],
      ['接球点来速', result.incomingApplied ? `${formatValue(result.incomingSpeed, 1)} m/s` : '未接入'],
      ['来球速度分', result.incomingApplied ? formatValue(result.speedScore, 2) : '未接入'],
      ['球质惩罚', `${formatValue(result.penalty * 100, 1)}%`],
      ['有效 ChargeT', formatValue(result.effectiveChargeT, 3)],
      ['偏差半径', `${formatValue(result.deviation, 2)} m`],
      ['时长球速倍率', `${formatValue(result.holdSpeed, 3)}×`],
      ['弧高降速倍率', `${formatValue(result.arcSpeedFactor, 3)}×`],
    ];
    $('extra-results').replaceChildren(...values.map(([label, value]) => {
      const item = document.createElement('div');
      const dt = document.createElement('dt'); dt.textContent = label;
      const dd = document.createElement('dd'); dd.textContent = value;
      item.append(dt, dd); return item;
    }));
  }

  function setGestureStatus(message, status = '') {
    if (state.lastStatus === message) return;
    state.lastStatus = message;
    text('gesture-status', message);
    $('gesture-status').dataset.state = status;
  }
  function cancelAnimation() {
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
    state.demo = null;
    $('stop-demo').disabled = true;
  }
  function releasePointer() {
    const gesture = state.gesture;
    state.gesture = null;
    if (gesture) {
      try { if ($('swipe-area').hasPointerCapture(gesture.pointerId)) $('swipe-area').releasePointerCapture(gesture.pointerId); } catch { /* Capture may already be released by the browser. */ }
    }
  }
  function cancelGesture() {
    if (!state.gesture) return;
    cancelAnimation();
    releasePointer();
    state.hasSample = false;
    state.source = 'cancelled';
    state.elapsedMs = 0;
    state.result = null;
    setGestureStatus('取消', 'cancelled');
    renderResult();
    syncTimeInputs();
  }
  function clearGestureDrawing() {
    $('gesture-path').setAttribute('d', '');
    hide('gesture-start', true);
    hide('gesture-end', true);
    $('swipe-hint').hidden = false;
    text('gesture-distance', '0 px');
  }
  function drawGesture() {
    if (!state.points.length) { clearGestureDrawing(); return; }
    const size = fitSvg('swipe-svg', 390, 340);
    const project = (point) => ({ x: point.x / state.context.virtualWidth * size.width, y: (0.5 - point.y / state.context.virtualHeight) * 2 * size.height });
    const points = state.points.map(project);
    $('gesture-path').setAttribute('d', points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
    for (const [id, point] of [['gesture-start', points[0]], ['gesture-end', points.at(-1)]]) {
      $(id).setAttribute('cx', String(point.x));
      $(id).setAttribute('cy', String(point.y));
      hide(id, false);
    }
    $('swipe-hint').hidden = true;
    text('gesture-distance', `${Math.round(distanceBetween(state.points[0], state.points.at(-1)))} px`);
  }
  function gestureTick(now) {
    state.raf = 0;
    if (!state.gesture || state.gesture.startedAt === null) return;
    state.elapsedMs = Math.max(0, now - state.gesture.startedAt);
    renderResult();
    if (state.elapsedMs < state.config.holdFullChargeMs) state.raf = requestAnimationFrame(gestureTick);
  }
  function updatePointer(event) {
    const gesture = state.gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const rect = $('swipe-area').getBoundingClientRect();
    const point = pointInVirtualScreen(event, rect, state.context);
    const previous = state.points.at(-1);
    if (!previous || distanceBetween(previous, point) >= 0.25) state.points.push(point);
    drawGesture();
    if (gesture.startedAt === null && distanceBetween(state.points[0], point) >= state.context.minSwipePx) {
      gesture.startedAt = performance.now();
      state.elapsedMs = 0;
      state.hasSample = true;
      setGestureStatus('划动中', 'active');
      renderResult();
      state.raf = requestAnimationFrame(gestureTick);
    } else if (state.hasSample) renderResult();
  }
  function bindGestures() {
    const area = $('swipe-area');
    area.addEventListener('pointerdown', (event) => {
      if (event.target.closest('button')) return;
      if (state.gesture || (event.pointerType === 'mouse' && event.button !== 0)) return;
      event.preventDefault();
      cancelAnimation();
      state.points = [pointInVirtualScreen(event, area.getBoundingClientRect(), state.context)];
      state.hasSample = false;
      state.elapsedMs = 0;
      state.source = 'gesture';
      hide('time-validation', true);
      $('time-number').setAttribute('aria-invalid', 'false');
      state.gesture = { pointerId: event.pointerId, startedAt: null };
      try { area.setPointerCapture(event.pointerId); } catch { /* Window handlers provide a release fallback. */ }
      setGestureStatus('尚未达到有效距离');
      drawGesture();
      updateTimeBounds(); renderChart(); renderResult(); syncTimeInputs();
    });
    area.addEventListener('pointermove', (event) => {
      if (!state.gesture || state.gesture.pointerId !== event.pointerId) return;
      event.preventDefault();
      updatePointer(event);
    });
    window.addEventListener('pointerup', (event) => {
      if (!state.gesture || event.pointerId !== state.gesture.pointerId) return;
      updatePointer(event);
      const startedAt = state.gesture.startedAt;
      if (startedAt !== null) state.elapsedMs = Math.max(0, performance.now() - startedAt);
      else { state.hasSample = false; state.source = 'short'; }
      cancelAnimation();
      releasePointer();
      setGestureStatus('已松手');
      renderResult();
    });
    window.addEventListener('pointercancel', (event) => {
      if (state.gesture?.pointerId === event.pointerId) cancelGesture();
    });
    area.addEventListener('lostpointercapture', (event) => {
      if (state.gesture?.pointerId === event.pointerId) cancelGesture();
    });
    window.addEventListener('blur', () => {
      if (state.gesture) cancelGesture();
      if (state.demo) { cancelAnimation(); text('source-note', '时间播放已暂停（窗口失去焦点）。'); }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (state.gesture) cancelGesture();
        if (state.demo) cancelAnimation();
      }
    });
    area.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && state.gesture) cancelGesture();
    });
  }

  function prepareTimeSample(source) {
    cancelAnimation();
    releasePointer();
    state.source = source;
    state.points = [];
    state.hasSample = true;
    clearGestureDrawing();
    setGestureStatus('待划动');
    state.chartSignature = '';
  }
  function setManualTime(input) {
    if (state.gesture) return;
    const value = input.value === '' ? NaN : Number(input.value);
    if (!Number.isFinite(value) || value < 0 || value > 60000) {
      input.setAttribute('aria-invalid', 'true');
      hide('time-validation', false);
      text('time-validation', '测试时长须为 0～60000 ms。当前结果未改变。');
      return;
    }
    hide('time-validation', true);
    input.setAttribute('aria-invalid', 'false');
    prepareTimeSample('manual');
    state.elapsedMs = Math.min(value, state.chartMax);
    input.value = String(Math.round(state.elapsedMs));
    updateTimeBounds(); renderChart(); renderResult(); syncTimeInputs();
  }
  function playDemo(target) {
    if (state.errors.length || !Number.isFinite(target)) return;
    prepareTimeSample('demo');
    state.elapsedMs = 0;
    const demo = { start: performance.now(), target: Math.min(target, state.config.holdFullChargeMs) };
    state.demo = demo;
    $('stop-demo').disabled = false;
    renderResult();
    function step(now) {
      state.raf = 0;
      if (state.demo !== demo) return;
      state.elapsedMs = Math.min(demo.target, Math.max(0, now - demo.start));
      renderResult();
      if (state.elapsedMs < demo.target) state.raf = requestAnimationFrame(step);
      else {
        state.demo = null;
        $('stop-demo').disabled = true;
        text('source-note', `时间播放已结束 / ${demo.target} ms / 非真实手势`);
      }
    }
    state.raf = requestAnimationFrame(step);
  }
  function bindTimeAndChart() {
    $('time-range').addEventListener('input', () => setManualTime($('time-range')));
    $('time-number').addEventListener('input', () => setManualTime($('time-number')));
    $('time-number').addEventListener('blur', () => { if (!$('time-number').hasAttribute('aria-invalid') || $('time-number').getAttribute('aria-invalid') === 'false') syncTimeInputs(); });
    for (const button of document.querySelectorAll('[data-demo]')) button.addEventListener('click', () => playDemo(button.dataset.demo === 'knee' ? state.config.chargeKneeMs : Number(button.dataset.demo)));
    $('stop-demo').addEventListener('click', () => { cancelAnimation(); text('source-note', '时间播放已停止，保留当前测试结果。'); });
    $('chart-mode').addEventListener('change', () => {
      state.chartMode = $('chart-mode').value;
      renderChart();
    });
    for (const id of ['line-input', 'line-limited', 'line-effective', 'line-baseline']) $(id).addEventListener('change', renderChart);
  }

  function applyDefaultImport(content, name) {
    const imported = parseDefaultFile(content);
    if (imported.errors.length) {
      text('default-import-status', `未导入：${imported.errors.join('；')}`);
      return false;
    }
    cancelAnimation(); releasePointer();
    state.referenceConfig = { ...imported.config };
    state.referenceName = name;
    state.config = { ...imported.config, playerMaxPower: state.config.playerMaxPower };
    syncParameterControls();
    $('reset-confirm').hidden = true;
    changed(); syncTimeInputs();
    saveState('已保存导入的调参起点与当前参数');
    text('default-import-status', `已读取 ${SHOT_FIELDS.length} 项 shot 参数；修改清单与恢复默认以此为准，曲线对比基线未改变`);
    return true;
  }
  function bindDefaultImport() {
    const fileInput = $('default-file');
    const content = $('default-content');
    let selectedName = '粘贴的 default.json';
    let readVersion = 0;
    let readingFile = false;
    content.addEventListener('input', () => {
      readVersion++;
      readingFile = false;
      selectedName = '粘贴的 default.json';
      text('default-import-status', '内容待应用，当前参数尚未改变');
    });
    fileInput.addEventListener('change', async () => {
      const version = ++readVersion;
      readingFile = false;
      const file = fileInput.files?.[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) {
        text('default-import-status', '文件超过 5 MB，未读取；当前参数未改变');
        fileInput.value = '';
        return;
      }
      readingFile = true;
      text('default-import-status', `正在读取 ${file.name}，请稍后再应用`);
      try {
        const textContent = await file.text();
        if (version !== readVersion) return;
        content.value = textContent;
        selectedName = file.name;
        text('default-import-status', `已读取 ${file.name}，点击应用后更新调参起点`);
      } catch {
        if (version === readVersion) text('default-import-status', '文件读取失败，当前参数未改变');
      } finally {
        if (version === readVersion) {
          readingFile = false;
          fileInput.value = '';
        }
      }
    });
    $('apply-default').addEventListener('click', () => {
      if (readingFile) {
        text('default-import-status', '文件正在读取，请稍后再应用；当前参数未改变');
        return;
      }
      readVersion++;
      if (applyDefaultImport(content.value, selectedName)) content.value = '';
    });
  }

  function bindPresets() {
    $('save-comparison').addEventListener('click', () => {
      if (state.errors.length) return;
      state.baseline = { ...state.config };
      state.baselineName = '已保存基线';
      $('line-baseline').checked = true;
      renderChart();
      saveState('已保存对比基线（仅比较原输入曲线）');
    });
    $('save-current').addEventListener('click', () => {
      if (!showErrors()) return;
      saveState('当前参数与球路情境已保存');
      renderChanges();
    });
    $('reset-defaults').addEventListener('click', () => { $('reset-confirm').hidden = false; $('confirm-reset').focus(); });
    $('cancel-reset').addEventListener('click', () => { $('reset-confirm').hidden = true; $('reset-defaults').focus(); });
    $('confirm-reset').addEventListener('click', () => {
      cancelAnimation(); releasePointer();
      state.config = { ...state.referenceConfig };
      state.context = { ...DEFAULT_CONTEXT };
      state.points = []; state.hasSample = false; state.elapsedMs = 0; state.source = 'idle';
      clearGestureDrawing(); setGestureStatus('待划动');
      syncParameterControls(); syncContextControls();
      $('reset-confirm').hidden = true;
      changed(); syncTimeInputs();
      saveState(`已恢复调参起点：${state.referenceName}`);
    });
  }

  function bindSwipePin() {
    const area = $('swipe-area');
    const button = $('pin-swipe');
    let placeholder = null;
    button.addEventListener('click', () => {
      if (placeholder) {
        placeholder.replaceWith(area);
        placeholder = null;
        area.classList.remove('is-swipe-pinned');
      } else {
        placeholder = document.createElement('div');
        placeholder.className = 'swipe-pin-placeholder';
        placeholder.style.height = `${area.getBoundingClientRect().height}px`;
        placeholder.textContent = '滑动区域已固定在左下角';
        area.before(placeholder);
        area.classList.add('is-swipe-pinned');
        // Escape the original card overflow; move only the actual input area.
        document.body.append(area);
      }
      const active = placeholder !== null;
      button.setAttribute('aria-pressed', String(active));
      button.setAttribute('aria-label', active ? '取消固定滑动区域' : '固定滑动区域');
      button.title = active ? '取消固定，放回原位置' : '仅将滑动区域固定到左下角';
      fitSvg('swipe-svg', 390, 340);
      if (state.points.length) drawGesture();
    });
  }

  function bindChartPins() {
    const dock = $('pinned-charts');
    const pinned = new Map();
    const slots = [
      { key: 'curve', selector: '.curve-card', button: $('pin-curve'), name: '时长与力量' },
      { key: 'arc', selector: '.arc-card', button: $('pin-arc'), name: '侧面球路' },
    ];
    function updateDock() {
      dock.hidden = pinned.size === 0;
      dock.dataset.count = String(pinned.size);
      // Stable order when both are fixed, independent of which pin was pressed first.
      for (const slot of slots) if (pinned.has(slot.key)) dock.append(pinned.get(slot.key).card);
      const inset = pinned.size ? dock.getBoundingClientRect().height + 28 : 0;
      document.documentElement.style.setProperty('--pinned-chart-inset', `${inset}px`);
      renderChart();
      if (state.result && !state.errors.length) renderArc(state.result);
      else clearArc();
    }
    for (const slot of slots) {
      const card = document.querySelector(slot.selector);
      slot.button.addEventListener('click', () => {
        const entry = pinned.get(slot.key);
        if (entry) {
          entry.placeholder.replaceWith(card);
          card.classList.remove('is-pinned');
          pinned.delete(slot.key);
        } else {
          const placeholder = document.createElement('div');
          placeholder.className = 'chart-pin-placeholder';
          placeholder.dataset.chart = slot.key;
          placeholder.style.height = `${card.getBoundingClientRect().height}px`;
          placeholder.textContent = `${slot.name}已固定在窗口上方`;
          card.before(placeholder);
          card.classList.add('is-pinned');
          pinned.set(slot.key, { card, placeholder });
          dock.append(card);
        }
        const active = pinned.has(slot.key);
        slot.button.setAttribute('aria-pressed', String(active));
        slot.button.setAttribute('aria-label', `${active ? '取消固定' : '固定'}${slot.name}`);
        slot.button.title = active ? '取消固定，放回原位置' : '固定图表，滚动时持续显示';
        updateDock();
      });
    }
    window.addEventListener('resize', updateDock);
  }

  loadSavedState();
  renderParameters(); addContextSliders(); syncContextControls(); bindContext(); bindGestures(); bindTimeAndChart(); bindPresets(); bindDefaultImport(); bindContextResets();
  showErrors(); updateTimeBounds(); renderChart(); renderResult(); renderChanges(); bindChartPins(); bindSwipePin();
  if (typeof ResizeObserver !== 'undefined') {
    const resize = new ResizeObserver(() => {
      renderChart();
      if (state.result && !state.errors.length) renderArc(state.result);
      else clearArc();
      if (state.points.length) drawGesture();
    });
    for (const id of ['curve-chart', 'arc-chart', 'swipe-svg']) resize.observe($(id));
  }
  if (!state.storageWarning) setStorageStatus('参数随调整自动保存');
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
}
