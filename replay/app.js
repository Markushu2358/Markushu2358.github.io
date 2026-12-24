import { SCENARIOS, DEFAULT_SETTINGS, activeShot, advanceReplay, clamp, displayDuration, events, inOperation, operationTransition, playbackDuration, playbackRate, slowWindows, timeSlices } from './model.js?v=final-term-20261130';
import { ReplayRenderer } from './renderer.js?v=final-term-20261130';
import { buildHighlightTimeline, DEFAULT_HIGHLIGHT_TIMINGS, highlightTailDuration } from './presentation.js?v=final-term-20261130';
import { PresentationView } from './presentation-view.js?v=final-term-20261130';

const element = id => document.getElementById(id);
const renderer = new ReplayRenderer(element('replay-canvas'));
const presentation = new PresentationView(element('stage'));
const termTimings = { ...DEFAULT_HIGHLIGHT_TIMINGS };
const savedSettings = new Map();
let highlightTimeline = [];
let currentHighlight = null;
let outroFrame = null;
let termTailDuration = 0;
let termTailElapsed = 0;
let scene = SCENARIOS.find(s => s.id === 'adjust');
let settings = { ...DEFAULT_SETTINGS, ...scene.defaults, clipEnd: scene.duration };
let sourceTime = 0;
let phase = 'intro';
let phaseTime = 0;
let operationTransitionTime = 0;
let operationTransitionDone = false;
let playing = true;
let lastFrame = null;
let nextContactIndex = 0;
let nextBounceIndex = 0;
let replayDuration = 0;
let outroIncluded = false;
let timelinePlayhead;
let drawCount = 0;
let lastOutputFrame = -Infinity;

const controls = {
  'hit-enabled': 'hitEnabled', 'hit-speed': 'hitSpeed', 'hit-before': 'hitBefore', 'hit-after': 'hitAfter',
  'bounce-enabled': 'bounceEnabled', 'bounce-speed': 'bounceSpeed', 'bounce-before': 'bounceBefore', 'bounce-after': 'bounceAfter',
  'landing-pitch': 'landingPitch', 'landing-padding': 'landingPadding', 'camera-cut-before': 'cameraCutBefore', 'camera-cut-after': 'cameraCutAfter',
  'base-speed': 'baseSpeed', 'operation-slow-enabled': 'operationSlowEnabled', 'operation-speed': 'operationSpeed',
  'operation-slow-start': 'operationSlowStart', 'operation-slow-end': 'operationSlowEnd', 'clip-start': 'clipStart', 'clip-end': 'clipEnd',
  'camera-mode': 'cameraMode', 'actor-view': 'actorView',
};

function feedback(message) {
  element('settings-feedback').textContent = message;
}

function operationRangeLabel() {
  return `${settings.operationSlowStart}%～${settings.operationSlowEnd}%`;
}

function operationRhythmNote() {
  return `最后一次划动0～${settings.operationSlowStart}%原速、${operationRangeLabel()}慢放；${settings.operationSlowEnd}%起，手势、球员、球和镜头一起恢复1倍，保持到实际触球才进入碰拍慢放。前面的划动保持原速。`;
}

function syncControls() {
  for (const [id, key] of Object.entries(controls)) {
    const control = element(id);
    if (control.type === 'checkbox') control.checked = settings[key];
    else control.value = String(settings[key]);
  }
  element('normal-speed').setAttribute('aria-pressed', String(settings.normalSpeed));
  element('normal-speed').textContent = settings.normalSpeed ? '结束常速对照' : '常速对照';
  element('timeline').min = String(settings.clipStart);
  element('timeline').max = String(settings.clipEnd);
  element('clip-start').max = String(scene.duration - .1);
  element('clip-end').max = String(scene.duration);
  for (const id of ['hit-speed', 'bounce-speed', 'operation-speed', 'base-speed']) element(id + '-value').textContent = Number(element(id).value).toFixed(2) + '×';
  for (const id of ['hit-before', 'hit-after', 'bounce-before', 'bounce-after']) element(id + '-value').textContent = Number(element(id).value).toFixed(2) + ' 秒';
  element('landing-pitch-value').textContent = settings.landingPitch.toFixed(0) + '°';
  element('landing-padding-value').textContent = settings.landingPadding.toFixed(2) + '×';
  element('camera-cut-before-value').textContent = settings.cameraCutBefore.toFixed(2) + ' 秒';
  element('camera-cut-after-value').textContent = settings.cameraCutAfter.toFixed(2) + ' 秒';
  element('operation-range-value').textContent = operationRangeLabel();
  element('operation-rhythm-note').textContent = operationRhythmNote() + '百分比按按下到松手的原比赛时间计算，划动指示随原比赛时间变化，词条按实际播放时间轮播。';
  element('operation-slow-range').style.setProperty('--range-start', `${settings.operationSlowStart}%`);
  element('operation-slow-range').style.setProperty('--range-end', `${settings.operationSlowEnd}%`);
  element('operation-slow-start').setAttribute('aria-valuetext', `${settings.operationSlowStart}%`);
  element('operation-slow-start').setAttribute('aria-valuemax', String(settings.operationSlowEnd - 1));
  element('operation-slow-end').setAttribute('aria-valuetext', `${settings.operationSlowEnd}%`);
  element('operation-slow-end').setAttribute('aria-valuemin', String(settings.operationSlowStart + 1));
}

function buildTrack() {
  const track = element('shot-track');
  track.replaceChildren();
  const length = Math.max(.001, settings.clipEnd - settings.clipStart);
  for (const slice of timeSlices(scene, settings)) {
    const segment = document.createElement('span');
    segment.className = 'slow-segment';
    segment.style.left = `${(slice.start - settings.clipStart) / length * 100}%`;
    segment.style.width = `${(slice.end - slice.start) / length * 100}%`;
    segment.style.background = slice.rate < .99 ? '#e8b674' : '#dce2e6';
    segment.title = `${slice.start.toFixed(2)}～${slice.end.toFixed(2)}秒 · ${slice.rate.toFixed(2)}倍`;
    track.append(segment);
  }
  for (const event of events(scene)) {
    if (event.time < settings.clipStart || event.time > settings.clipEnd) continue;
    const marker = document.createElement('span');
    marker.className = 'event-marker';
    marker.style.left = `${(event.time - settings.clipStart) / length * 100}%`;
    marker.style.background = event.key ? '#253b33' : '#8d99a2';
    marker.title = `${event.label} · ${event.time.toFixed(2)}秒`;
    track.append(marker);
  }
  timelinePlayhead = document.createElement('span');
  timelinePlayhead.className = 'playhead';
  track.append(timelinePlayhead);
  const buttons = element('event-buttons');
  buttons.replaceChildren();
  for (const event of events(scene).filter(e => e.key || e.type === 'operation' || e.type === 'transition' || e.type === 'result')) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${event.time.toFixed(2)}秒 · ${event.label}`;
    button.addEventListener('click', () => seek(event.time));
    buttons.append(button);
  }
}

function refreshSettings() {
  settings.operationSlowStart = clamp(Math.round(settings.operationSlowStart), 0, 99);
  settings.operationSlowEnd = clamp(Math.round(settings.operationSlowEnd), settings.operationSlowStart + 1, 100);
  settings.clipStart = clamp(settings.clipStart, 0, Math.max(0, scene.duration - .1));
  settings.clipEnd = clamp(settings.clipEnd, settings.clipStart + .1, scene.duration);
  const previousTime = sourceTime;
  sourceTime = clamp(sourceTime, settings.clipStart, settings.clipEnd);
  if (sourceTime !== previousTime) resetOperationTransition();
  syncControls();
  replayDuration = playbackDuration(scene, settings);
  highlightTimeline = buildHighlightTimeline(scene, settings, element('highlight-mode').value);
  termTailDuration = highlightTailDuration(highlightTimeline, replayDuration, termTimings);
  if (phase === 'term-tail') termTailElapsed = Math.min(termTailElapsed, termTailDuration);
  const intro = element('include-intro').checked;
  element('raw-duration').textContent = (settings.clipEnd - settings.clipStart).toFixed(2) + ' 秒';
  element('total-duration').textContent = (replayDuration + termTailDuration + (intro ? 3 : 0)).toFixed(2) + ' 秒';
  const over = replayDuration > 12;
  element('duration-note').textContent = `重演 ${replayDuration.toFixed(2)} 秒 · ${over ? `比12秒目标多 ${(replayDuration - 12).toFixed(2)}秒，按完整表现播放` : '以12秒为设计目标，不自动拉伸凑时长'}${termTailDuration > 0 ? ` · 末条播完另计 ${termTailDuration.toFixed(2)}秒` : ''}${intro ? ' · 开场2秒＋结尾转场1秒另计' : ''}。`;
  element('duration-note').dataset.over = String(over);
  const explanation = element('slow-explanation');
  explanation.replaceChildren();
  const actual = timeSlices(scene, settings);
  for (const window of slowWindows(scene, settings)) {
    const start = Math.max(settings.clipStart, window.start), end = Math.min(settings.clipEnd, window.end);
    if (end <= start) continue;
    let display = 0;
    for (const slice of actual) display += Math.max(0, Math.min(end, slice.end) - Math.max(start, slice.start)) / slice.rate;
    const p = document.createElement('p');
    p.textContent = `${window.type === 'operation' ? `最后一次划动${operationRangeLabel()}` : window.type === 'hit' ? '碰拍' : '首次触地'} ${start.toFixed(2)}～${end.toFixed(2)}秒：原过程 ${(end - start).toFixed(2)}秒 → 播放 ${display.toFixed(2)}秒`;
    explanation.append(p);
  }
  const transition = operationTransition(scene, settings);
  if (transition) {
    const p = document.createElement('p');
    p.textContent = `最后松手 ${transition.time.toFixed(2)}秒：暂停原比赛时间，播放${transition.duration.toFixed(2)}秒转场，随后从主角身后继续。`;
    explanation.append(p);
  }
  const note = document.createElement('p');
  note.textContent = settings.normalSpeed ? '常速对照中：实际全部按1倍播放，镜头位置不变。' : scene.operation ? operationRhythmNote() : '窗口重叠时取较慢速度，不重复相乘。';
  explanation.append(note);
  buildTrack();
  savedSettings.set(scene.id, { ...settings });
  updateScreen();
}

function resetOperationTransition() {
  termTailElapsed = 0;
  const transition = operationTransition(scene, settings);
  operationTransitionTime = 0;
  operationTransitionDone = !transition || sourceTime > transition.time + 1e-9;
}

function selectScene(id) {
  presentation.reset();
  outroFrame = null;
  savedSettings.set(scene.id, { ...settings });
  scene = SCENARIOS.find(s => s.id === id);
  outroIncluded = false;
  settings = savedSettings.get(id) ? { ...savedSettings.get(id) } : { ...DEFAULT_SETTINGS, ...scene.defaults, clipEnd: scene.duration };
  sourceTime = settings.clipStart;
  resetOperationTransition();
  phase = element('include-intro').checked ? 'intro' : 'replay';
  phaseTime = 0;
  nextContactIndex = 0;
  nextBounceIndex = 0;
  playing = true;
  lastFrame = null;
  lastOutputFrame = -Infinity;
  for (const button of element('scenario-list').children) button.setAttribute('aria-selected', String(button.dataset.scene === id));
  element('scenario-description').textContent = `${scene.template}。${scene.description}`;
  element('next-operation').disabled = !scene.operation;
  element('next-bounce').disabled = !scene.keyBounces.length;
  feedback('');
  refreshSettings();
}

function seek(time) {
  outroFrame = null;
  outroIncluded = false;
  sourceTime = clamp(time, settings.clipStart, settings.clipEnd);
  resetOperationTransition();
  phase = 'replay';
  phaseTime = 0;
  playing = false;
  updateScreen();
}

function restart() {
  presentation.reset();
  outroFrame = null;
  outroIncluded = false;
  sourceTime = settings.clipStart;
  resetOperationTransition();
  phase = element('include-intro').checked ? 'intro' : 'replay';
  phaseTime = 0;
  playing = true;
  lastFrame = null;
  lastOutputFrame = -Infinity;
  updateScreen();
}

function startOutro() {
  if (phase !== 'outro' && phase !== 'done') {
    if (phase === 'term-tail') renderer.draw(scene, sourceTime, { ...settings, showPath: element('show-path').checked }, 'term-tail');
    outroFrame = document.createElement('canvas');
    outroFrame.width = renderer.canvas.width;
    outroFrame.height = renderer.canvas.height;
    outroFrame.getContext('2d').drawImage(renderer.canvas, 0, 0);
    outroIncluded = true;
    phase = 'outro';
    phaseTime = 0;
  }
  playing = true;
  lastFrame = null;
  lastOutputFrame = -Infinity;
}

function finishReplay() {
  termTailElapsed = termTailDuration;
  if (element('include-intro').checked) startOutro();
  else { phase = 'done'; phaseTime = 0; }
}

function previewHighlights() {
  const event = highlightTimeline.find(item => item.items.length && Math.abs(item.sourceTime - scene.keyContacts.at(-1)) < 1e-6)
    || highlightTimeline.find(item => item.items.length);
  if (!event) { feedback('当前节选里没有词条事件，请恢复场景范围后再试。'); return; }
  outroFrame = null;
  outroIncluded = false;
  sourceTime = event.sourceTime;
  resetOperationTransition();
  phase = 'replay';
  phaseTime = 0;
  playing = true;
  presentation.reset();
  lastFrame = null;
  lastOutputFrame = -Infinity;
  updateScreen();
}

function updateScreen() {
  const transition = operationTransition(scene, settings);
  const transitioning = phase === 'replay' && transition && !operationTransitionDone && sourceTime >= transition.time - 1e-9;
  const rate = phase === 'replay' ? transitioning ? 0 : playbackRate(scene, sourceTime, settings) : 1;
  const transitionElapsed = transition ? operationTransitionDone ? transition.duration : operationTransitionTime : 0;
  const elapsed = displayDuration(scene, settings, sourceTime) + transitionElapsed + termTailElapsed;
  const camera = renderer.draw(scene, sourceTime, { ...settings, showPath: element('show-path').checked, outroFrame }, transitioning ? 'operation-transition' : phase, transitioning ? operationTransitionTime : phaseTime, rate, elapsed);
  const previousHighlight = currentHighlight;
  currentHighlight = presentation.update({ phase, phaseTime, elapsed, actorView: settings.actorView, timeline: highlightTimeline, timings: termTimings, playing, stopAt: replayDuration });
  if (currentHighlight?.key !== previousHighlight?.key || presentation.phaseChanged) lastOutputFrame = -Infinity;
  drawCount++;
  const now = performance.now();
  if (playing && now - lastOutputFrame < 90) return;
  lastOutputFrame = now;
  element('camera-name').textContent = camera.label;
  element('playback-rate').textContent = transitioning ? '暂停比赛时间 · 转场0.20秒' : rate.toFixed(2) + '×' + (rate < .99 ? ' · 慢放' : '');
  element('phase-name').textContent = transitioning ? '操作屏幕 → 主角身后：快速转场' : phase === 'intro' ? '开场亮相及转场' : phase === 'term-tail' ? '末条播报：走完剩余展示时间' : phase === 'outro' ? '结尾转场' : phase === 'done' ? '结算' : camera.type === 'gameplay' ? inOperation(scene, sourceTime) ? sourceTime >= scene.operation.gestures.at(-1).end ? '松手后：游戏视角看碰拍' : rate < 1 ? `最后划动${operationRangeLabel()}：慢放` : '划动期间：游戏视角' : sourceTime >= scene.keyContacts.at(-1) ? '刚离拍：游戏视角' : '来球前情：游戏视角' : camera.type === 'behind' ? '击球者后背：来球与走位' : camera.type === 'top' ? '短球顶视：落点与对手回球' : camera.type === 'line' ? '压线：球与界线特写' : sourceTime < scene.keyContacts.at(-1) + .35 ? '对面后背：击球动作' : '对面后背：连续跟球';
  element('viewed-player').textContent = settings.actorView === 'away' ? '对手球员示例' : '本方球员示例';
  let action = '本拍无划动展示';
  if (scene.operation) {
    if (transitioning) action = '最后松手 · 转场中';
    else if (settings.cameraMode === 'auto' && sourceTime >= scene.operation.gestures.at(-1).end) action = '划动已结束 · 已转身后视角';
    else if (inOperation(scene, sourceTime)) {
      const active = scene.operation.gestures.find(g => sourceTime >= g.start && sourceTime <= g.end);
      const latest = scene.operation.gestures.filter(g => g.end < sourceTime).at(-1);
      action = active ? active.name + ' · 滑动中' : latest ? latest.name + ' · 已松手' : '输入窗口开放';
    } else action = sourceTime >= scene.operation.end ? '输入已结束' : '等待输入窗口';
  }
  element('action-status').textContent = action;
  let sequence = '来球与击球过程';
  if (transitioning) sequence = '暂停在松手时刻，转场后从主角身后继续';
  else if (phase === 'intro') sequence = '主角亮相及开场转场';
  else if (phase === 'term-tail') sequence = '不再新增词条，当前这一条走完后转场';
  else if (phase === 'outro') sequence = '从当前画面转场进入结算';
  else if (phase === 'done') sequence = '本次示例播放结束';
  else if (sourceTime >= scene.result.time) sequence = scene.result.label;
  else if (scene.continuous) {
    const current = scene.shots.filter(s => s.actor === scene.mainActor && s.time <= sourceTime).at(-1);
    sequence = `原连续次数 ${current?.count || 12} · 节选未重新计数`;
  } else if (scene.combo) {
    sequence = sourceTime < 3.5 ? '先放短，将对手调到网前' : sourceTime < 5 ? '对手在网前接回' : '下一拍挑高，交代前后关系';
  }
  element('sequence-status').textContent = sequence;
  element('source-clock').textContent = sourceTime.toFixed(2) + ' / ' + scene.duration.toFixed(2) + ' 秒';
  element('playback-clock').textContent = (elapsed + (element('include-intro').checked ? phase === 'intro' ? -elapsed + phaseTime : 2 : 0) + (outroIncluded && (phase === 'outro' || phase === 'done') ? Math.min(1, phaseTime) : 0)).toFixed(2) + ' 秒';
  element('timeline').value = String(sourceTime);
  if (timelinePlayhead) timelinePlayhead.style.left = `${(sourceTime - settings.clipStart) / Math.max(.001, settings.clipEnd - settings.clipStart) * 100}%`;
  element('play-toggle').textContent = playing ? '暂停' : '播放';
  element('play-toggle').setAttribute('aria-pressed', String(playing));
  element('highlight-status').textContent = currentHighlight
    ? `${currentHighlight.name} · 本组 ${currentHighlight.index + 1}/${currentHighlight.count} 条 · 每条${currentHighlight.duration.toFixed(1)}秒 · 当前还剩${currentHighlight.remaining.toFixed(1)}秒${phase === 'term-tail' ? ' · 只播完当前这一条' : ''}`
    : phase === 'intro' ? '亮相：本场最佳＋主角姓名'
      : phase === 'outro' || phase === 'done' ? '词条随回放结束，不带入结算'
        : '本组已播完或等待下一个事件';
}

function tick(timestamp) {
  const dt = lastFrame === null ? 0 : Math.min(.06, (timestamp - lastFrame) / 1000);
  lastFrame = timestamp;
  if (playing) {
    if (phase === 'intro') {
      phaseTime += dt;
      if (phaseTime >= 2) { phase = 'replay'; phaseTime = 0; }
    } else if (phase === 'replay') {
      const next = advanceReplay(scene, { time: sourceTime, transitionTime: operationTransitionTime, transitionDone: operationTransitionDone }, dt, settings);
      sourceTime = next.time;
      operationTransitionTime = next.transitionTime;
      operationTransitionDone = next.transitionDone;
      if (sourceTime >= settings.clipEnd - .000001) {
        sourceTime = settings.clipEnd;
        if (termTailDuration > 1e-9) {
          phase = 'term-tail';
          phaseTime = 0;
          termTailElapsed = 0;
        } else finishReplay();
      }
    } else if (phase === 'term-tail') {
      termTailElapsed = Math.min(termTailDuration, termTailElapsed + dt);
      if (termTailElapsed >= termTailDuration - 1e-9) finishReplay();
    } else if (phase === 'outro') {
      phaseTime += dt;
      if (phaseTime >= 1) { phase = 'done'; phaseTime = 1; }
    } else {
      if (element('loop-toggle').checked) {
        phaseTime += dt;
        if (phaseTime > 1.8) restart();
      } else playing = false;
    }
  }
  updateScreen();
  requestAnimationFrame(tick);
}

for (const s of SCENARIOS) {
  const button = document.createElement('button');
  button.type = 'button'; button.role = 'tab'; button.textContent = s.name;
  button.dataset.scene = s.id; button.setAttribute('aria-selected', String(s.id === scene.id));
  button.addEventListener('click', () => selectScene(s.id));
  element('scenario-list').append(button);
}

for (const [id, key] of Object.entries(controls)) {
  const control = element(id);
  control.addEventListener(control.tagName === 'SELECT' || control.type === 'checkbox' ? 'change' : 'input', () => {
    if (control.type === 'checkbox') settings[key] = control.checked;
    else if (control.tagName === 'SELECT') settings[key] = control.value;
    else {
      const value = Number(control.value);
      if (!Number.isFinite(value) || control.value === '') return;
      settings[key] = key === 'operationSlowStart' ? clamp(Math.round(value), 0, settings.operationSlowEnd - 1) : key === 'operationSlowEnd' ? clamp(Math.round(value), settings.operationSlowStart + 1, 100) : value;
    }
    if (key === 'cameraMode') resetOperationTransition();
    refreshSettings();
  });
}

for (const id of ['include-intro', 'show-path', 'loop-toggle']) element(id).addEventListener('change', () => { if (id === 'include-intro') restart(); refreshSettings(); });
element('play-toggle').addEventListener('click', () => { if (phase === 'done') restart(); else playing = !playing; updateScreen(); });
element('restart').addEventListener('click', restart);
element('preview-intro').addEventListener('click', () => { element('include-intro').checked = true; refreshSettings(); restart(); });
element('preview-highlights').addEventListener('click', previewHighlights);
element('replay-skip').addEventListener('click', () => { startOutro(); updateScreen(); });
element('highlight-mode').addEventListener('change', () => { refreshSettings(); previewHighlights(); });
for (const [id, key] of Object.entries({ 'term-duration-single': 'single', 'term-duration-pair': 'pair', 'term-duration-multiple': 'multiple' })) {
  element(id).addEventListener('input', () => {
    const value = Number(element(id).value);
    if (!Number.isFinite(value) || value < .2 || value > 8) return;
    termTimings[key] = value;
    refreshSettings();
  });
}
element('presentation-sound').addEventListener('change', () => presentation.setSound(element('presentation-sound').checked));
element('normal-speed').addEventListener('click', () => { settings.normalSpeed = !settings.normalSpeed; refreshSettings(); restart(); });
element('timeline').addEventListener('input', () => seek(Number(element('timeline').value)));
element('next-contact').addEventListener('click', () => { seek(scene.keyContacts[nextContactIndex % scene.keyContacts.length]); nextContactIndex++; });
element('next-bounce').addEventListener('click', () => { seek(scene.keyBounces[nextBounceIndex % scene.keyBounces.length]); nextBounceIndex++; });
element('next-operation').addEventListener('click', () => { if (scene.operation) seek(scene.operation.gestures[0].start + .15); });
element('clip-reset').addEventListener('click', () => { settings.clipStart = 0; settings.clipEnd = scene.duration; refreshSettings(); restart(); });
element('key-window').addEventListener('click', () => { settings.clipStart = Math.max(0, scene.keyContacts.at(-1) - 1.4); settings.clipEnd = scene.duration; refreshSettings(); restart(); });
element('layout-mode').addEventListener('change', () => { element('stage').dataset.layout = element('layout-mode').value; updateScreen(); });
element('hit-reset').addEventListener('click', () => { for (const key of ['hitEnabled', 'hitSpeed', 'hitBefore', 'hitAfter']) settings[key] = DEFAULT_SETTINGS[key]; refreshSettings(); });
element('bounce-reset').addEventListener('click', () => { for (const key of ['bounceEnabled', 'bounceSpeed', 'bounceBefore', 'bounceAfter', 'landingPitch', 'landingPadding']) settings[key] = DEFAULT_SETTINGS[key]; refreshSettings(); });
element('skip-ending').addEventListener('click', () => { startOutro(); updateScreen(); });
element('export-settings').addEventListener('click', () => {
  const data = { demo: 'ProjectT replay wireframe experiment', scenario: scene.id, scenarioName: scene.name, settings, presentation: { mode: element('highlight-mode').value, timings: { ...termTimings } }, sourceDuration: settings.clipEnd - settings.clipStart, displayDuration: replayDuration, finalTermSeconds: termTailDuration, introSeconds: 2, outroSeconds: 1, note: '仅演示参数，不是正式游戏规则。' };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = `replay-${scene.id}-settings.json`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  feedback('已导出当前场景参数，后续可以按这个配置继续讨论。');
});

new ResizeObserver(() => updateScreen()).observe(element('stage'));
window.addEventListener('keydown', event => {
  if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(event.target.tagName)) return;
  if (event.code === 'Space') { event.preventDefault(); element('play-toggle').click(); }
  if (event.key === 'ArrowRight') { event.preventDefault(); seek(sourceTime + .05); }
  if (event.key === 'ArrowLeft') { event.preventDefault(); seek(sourceTime - .05); }
});
window.replayDemo = {
  getState: () => ({ scenario: scene.id, settings: { ...settings }, sourceTime, phase, phaseTime, playing, operationTransitionTime, operationTransitionDone, rawDuration: settings.clipEnd - settings.clipStart, displayDuration: replayDuration, termTailDuration, termTailElapsed, frame: { ...renderer.metrics }, drawCount, presentation: { mode: element('highlight-mode').value, timings: { ...termTimings }, current: currentHighlight ? { ...currentHighlight } : null, introPlayer: element('intro-player').textContent, timeline: highlightTimeline.map(event => ({ ...event, items: [...event.items] })) } }),
};
selectScene(scene.id);
requestAnimationFrame(tick);
