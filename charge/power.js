import { POWER_DEFAULTS, POWER_FIELDS, validatePowerConfig, powerAt, timeAtPower, parsePowerPreset } from './power-model.js';

const $ = (selector) => document.querySelector(selector);
const area = $('#swipe-area');
const chart = { left: 54, right: 742, top: 20, bottom: 292, maxTime: 500 };
let config = { ...POWER_DEFAULTS };
let baseline = { ...POWER_DEFAULTS };
let elapsed = 0;
let pointer = null;
let timerStart = 0;
let active = false;
let animationFrame = 0;
let validConfig = true;

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
function chartX(time) {
  return chart.left + time / chart.maxTime * (chart.right - chart.left);
}
function localPoint(clientX, clientY) {
  const bounds = area.getBoundingClientRect();
  return {
    x: (clientX - bounds.left) / bounds.width * 600,
    y: (clientY - bounds.top) / bounds.height * 300,
  };
}
function curvePath(values) {
  const points = [];
  const samples = 140;
  for (let index = 0; index <= samples; index += 1) {
    const time = index / samples * chart.maxTime;
    const x = chartX(time);
    const y = chart.bottom - powerAt(time, values) * (chart.bottom - chart.top);
    points.push(`${points.length ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return points.join(' ');
}
function renderChart() {
  const grid = $('#chart-grid');
  grid.replaceChildren();
  for (const fraction of [0, .25, .5, .75, 1]) {
    const y = chart.bottom - fraction * (chart.bottom - chart.top);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', chart.left); line.setAttribute('x2', chart.right);
    line.setAttribute('y1', y); line.setAttribute('y2', y); grid.append(line);
    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    label.setAttribute('x', 8); label.setAttribute('y', y + 4); label.textContent = `${fraction * 100}%`; grid.append(label);
  }
  const tickCount = 5;
  for (let index = 0; index <= tickCount; index += 1) {
    const time = chart.maxTime * index / tickCount;
    const x = chartX(time);
    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    label.setAttribute('x', x); label.setAttribute('y', 323); label.setAttribute('text-anchor', 'middle'); label.textContent = `${Math.round(time)}`;
    grid.append(label);
  }
  $('#baseline-path').setAttribute('d', curvePath(baseline));
  $('#current-path').setAttribute('d', curvePath(config));
}
function renderLandmarks() {
  const target = $('#landmarks');
  target.replaceChildren();
  for (const [power, label] of [[.75, '75% 力度'], [.5, '50% 力度'], [.25, '25% 力度']]) {
    const current = timeAtPower(power, config).toFixed(1);
    const reference = timeAtPower(power, baseline).toFixed(1);
    const node = document.createElement('div');
    node.className = 'landmark';
    node.innerHTML = `<span>${label}</span><strong>${current} ms <small>· 对照 ${reference} ms</small></strong>`;
    target.append(node);
  }
  const currentWidth = (timeAtPower(.25, config) - timeAtPower(.75, config)).toFixed(1);
  const baseWidth = (timeAtPower(.25, baseline) - timeAtPower(.75, baseline)).toFixed(1);
  const node = document.createElement('div');
  node.className = 'landmark';
  node.innerHTML = `<span>75% → 25% 可控窗口</span><strong>${currentWidth} ms <small>· 对照 ${baseWidth} ms</small></strong>`;
  target.append(node);
}
function render() {
  for (const field of POWER_FIELDS) {
    const input = document.querySelector(`[data-field="${field}"]`);
    if (document.activeElement !== input) input.value = Number.isFinite(config[field]) ? config[field] : '';
  }
  const errors = validatePowerConfig(config);
  validConfig = errors.length === 0;
  const validation = $('#validation');
  validation.hidden = !errors.length;
  validation.textContent = errors.join('；');
  for (const id of ['baseline-button', 'copy-button', 'download-button']) $(`#${id}`).disabled = !validConfig;
  if (errors.length) return;
  chart.maxTime = Math.max(Number(config.holdFullChargeMs), Number(baseline.holdFullChargeMs));
  elapsed = clamp(elapsed, 0, chart.maxTime);
  $('#time-range').max = chart.maxTime;
  renderChart();
  renderLandmarks();
  renderPosition();
}
function renderPosition() {
  if (!validConfig) return;
  const power = powerAt(elapsed, config);
  $('#power-value').textContent = `${(power * 100).toFixed(1)}%`;
  $('#power-fill').style.width = `${power * 100}%`;
  $('.meter').setAttribute('aria-valuenow', `${Math.round(power * 100)}`);
  $('#time-range').value = elapsed;
  $('#time-output').textContent = `${Math.round(elapsed)} ms`;
  const x = chartX(elapsed);
  const y = chart.bottom - power * (chart.bottom - chart.top);
  $('#chart-cursor').innerHTML = `<line x1="${x}" x2="${x}" y1="${chart.top}" y2="${chart.bottom}" stroke="#9cae7c" stroke-dasharray="3 4"/><circle cx="${x}" cy="${y}" r="5" fill="#dce977" stroke="#315c44" stroke-width="2"/>`;
}
function updateTime(value) {
  elapsed = clamp(Number(value) || 0, 0, chart.maxTime);
  renderPosition();
}
function updateGesture(event) {
  if (pointer?.id !== event.pointerId) return;
  const distance = Math.hypot(event.clientX - pointer.clientX, event.clientY - pointer.clientY);
  const point = localPoint(event.clientX, event.clientY);
  $('#distance-readout').textContent = `${Math.round(distance)} px`;
  $('#gesture-path').setAttribute('d', `M${pointer.point.x},${pointer.point.y} L${point.x},${point.y}`);
  if (!active && distance >= 50) {
    active = true;
    timerStart = performance.now();
    $('#gesture-status').textContent = '计时中';
    animationFrame = requestAnimationFrame(tick);
  }
  if (active) updateTime(performance.now() - timerStart);
}
function tick(now) {
  if (!active) return;
  updateTime(now - timerStart);
  animationFrame = requestAnimationFrame(tick);
}
area.addEventListener('pointerdown', (event) => {
  if (pointer) return;
  area.setPointerCapture(event.pointerId);
  pointer = { id: event.pointerId, clientX: event.clientX, clientY: event.clientY, point: localPoint(event.clientX, event.clientY) };
  active = false;
  elapsed = 0;
  $('#gesture-status').textContent = '划动中';
  $('#gesture-path').setAttribute('d', `M${pointer.point.x},${pointer.point.y}`);
  $('#distance-readout').textContent = '0 px';
  render();
});
area.addEventListener('pointermove', updateGesture);
function finishGesture(event) {
  if (pointer?.id !== event.pointerId) return;
  if (active) updateGesture(event);
  cancelAnimationFrame(animationFrame);
  animationFrame = 0;
  pointer = null;
  active = false;
  $('#gesture-status').textContent = elapsed > 0 ? '已定格' : '未越过有效距离';
}
area.addEventListener('pointerup', finishGesture);
area.addEventListener('pointercancel', finishGesture);
$('#time-range').addEventListener('input', (event) => {
  cancelAnimationFrame(animationFrame);
  pointer = null; active = false;
  $('#gesture-status').textContent = '时间滑杆';
  updateTime(event.target.value);
});
document.querySelectorAll('[data-field]').forEach((input) => input.addEventListener('input', () => {
  const next = { ...config, [input.dataset.field]: input.value === '' ? NaN : Number(input.value) };
  config = next;
  render();
}));
$('#reset-button').addEventListener('click', () => { config = { ...POWER_DEFAULTS }; render(); });
$('#preset-file').addEventListener('change', async (event) => {
  const input = event.currentTarget;
  const file = input.files[0];
  if (!file) return;
  const status = $('#export-status');
  try {
    const { config: imported, errors } = parsePowerPreset(await file.text());
    if (input.files[0] !== file) return;
    if (errors.length) status.textContent = errors.join('；');
    else {
      config = imported;
      baseline = { ...imported };
      render();
      status.textContent = '已用工程的四项参数更新当前值与对照。';
    }
  } catch {
    if (input.files[0] === file) status.textContent = '读取文件失败。';
  } finally {
    if (input.files[0] === file) input.value = '';
  }
});
$('#baseline-button').addEventListener('click', () => {
  if (!validConfig) return;
  baseline = { ...config };
  render();
  $('#export-status').textContent = '当前参数已设为对照。';
});
function snippet() {
  return JSON.stringify(Object.fromEntries(POWER_FIELDS.map((field) => [field, config[field]])), null, 2);
}
$('#copy-button').addEventListener('click', async () => {
  if (!validConfig) { $('#export-status').textContent = '请先修正无效参数再复制。'; return; }
  try {
    await navigator.clipboard.writeText(snippet());
    $('#export-status').textContent = '四字段片段已复制。';
  } catch {
    $('#export-status').textContent = '复制不可用；可使用下载 JSON。';
  }
});
$('#download-button').addEventListener('click', () => {
  if (!validConfig) { $('#export-status').textContent = '请先修正无效参数再下载。'; return; }
  const blob = new Blob([`${snippet()}\n`], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = 'power-config.json'; link.click();
  URL.revokeObjectURL(url);
  $('#export-status').textContent = '四字段 JSON 已下载；文件仅保存在本机。';
});

render();
