import { SKILLS, stepAt } from './skill-data.js';
import { advance, clamp } from './motion.js';
import { SkillRenderer } from './renderer.js';

const $ = id => document.getElementById(id);
const elements = Object.fromEntries(['skill-tabs', 'skill-style', 'skill-name', 'skill-subtitle', 'skill-effect', 'skill-situation', 'skill-focus', 'skill-cue', 'skill-scope', 'scene-skill', 'phase-num', 'phase-name', 'current-focus', 'steps', 'timeline-segments', 'time-now', 'time-total', 'seek', 'play', 'replay', 'previous', 'next', 'speed', 'loop', 'trajectory', 'skeleton', 'view-label', 'loading'].map(id => [id, $(id)]));
const renderer = new SkillRenderer($('scene'));
let skill = SKILLS[0];
let state = { time: 0, playing: false, speed: 1, loop: false };
let last = null;
let animationId = 0;
let currentStep = -1;
let renderedTime = -1;
const buttons = [];
const segments = [];

function render() {
  renderer.draw(skill, state.time, { trajectory: elements.trajectory.checked, skeleton: elements.skeleton.checked });
  const index = stepAt(skill, state.time);
  if (index !== currentStep) {
    currentStep = index;
    const step = skill.steps[index];
    elements['phase-num'].textContent = String(index + 1).padStart(2, '0');
    elements['phase-name'].textContent = step.name;
    elements['current-focus'].textContent = step.focus;
    buttons.forEach((button, i) => i === index ? button.setAttribute('aria-current', 'step') : button.removeAttribute('aria-current'));
    segments.forEach((segment, i) => segment.classList.toggle('active', i === index));
  }
  elements.seek.value = state.time;
  elements.seek.setAttribute('aria-valuetext', `${state.time.toFixed(2)} 秒，${skill.steps[index].name}`);
  elements['time-now'].textContent = `${state.time.toFixed(2)} 秒`;
  elements.play.textContent = state.playing ? 'Ⅱ 暂停' : state.time >= skill.duration ? '▶ 再次播放' : state.time > 0 ? '▶ 继续' : '▶ 播放';
  elements.play.setAttribute('aria-pressed', String(state.playing));
  elements.previous.disabled = state.time <= 0;
  elements.next.disabled = state.time >= skill.steps.at(-1).key;
  renderedTime = state.time;
}

function tick(now) {
  animationId = 0;
  if (state.playing && !document.hidden) {
    const dt = last === null ? 0 : Math.min((now - last) / 1000, .1);
    state = advance(state, dt, skill);
  }
  last = now;
  if (renderedTime !== state.time) render();
  if (state.playing && !document.hidden) animationId = requestAnimationFrame(tick);
}

function schedule() {
  if (!animationId && state.playing && !document.hidden) {
    last = null;
    animationId = requestAnimationFrame(tick);
  }
}

function pause() {
  state.playing = false;
  if (animationId) cancelAnimationFrame(animationId);
  animationId = 0;
  last = null;
}

function seek(time) {
  pause();
  state.time = clamp(time, 0, skill.duration);
  render();
}

function toggle() {
  if (state.playing) pause();
  else {
    if (state.time >= skill.duration) state.time = 0;
    state.playing = true;
    schedule();
  }
  render();
}

function replay() {
  pause();
  state.time = 0;
  state.playing = true;
  render();
  schedule();
}

function selectSkill(id) {
  pause();
  skill = SKILLS.find(item => item.id === id) || SKILLS[0];
  state.time = 0;
  currentStep = -1;
  document.documentElement.style.setProperty('--accent', skill.color);
  document.querySelectorAll('.skill-tab').forEach(button => button.setAttribute('aria-selected', String(button.dataset.skill === skill.id)));
  elements['skill-style'].textContent = `${skill.style} / ${skill.english}`;
  for (const [key, value] of [['skill-name', skill.name], ['skill-subtitle', skill.subtitle], ['skill-effect', skill.effect], ['skill-situation', skill.situation], ['skill-focus', skill.focus], ['skill-cue', skill.cue], ['skill-scope', skill.scope], ['scene-skill', skill.name]]) elements[key].textContent = value;
  elements.seek.max = skill.duration;
  elements['time-total'].textContent = `${skill.duration.toFixed(2)} 秒`;
  elements.steps.replaceChildren();
  elements['timeline-segments'].replaceChildren();
  buttons.length = 0;
  segments.length = 0;
  skill.steps.forEach((step, index) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.className = 'step-button';
    button.setAttribute('aria-label', `步骤${index + 1}：${step.name}，定位关键姿态`);
    button.innerHTML = `<span class="step-num">${String(index + 1).padStart(2, '0')}</span><div class="step-body"><div class="step-title"><span>${step.name}</span><time>${step.start.toFixed(2)}—${step.end.toFixed(2)}s</time></div><p>${step.text}</p></div>`;
    button.addEventListener('click', () => seek(step.key));
    li.append(button);
    elements.steps.append(li);
    buttons.push(button);
    const segment = document.createElement('button');
    segment.style.flex = String(step.end - step.start);
    segment.textContent = `${index + 1} ${step.name}`;
    segment.title = `${step.name}：点击查看关键姿态`;
    segment.setAttribute('aria-label', `时间轴：${step.name}`);
    segment.addEventListener('click', () => seek(step.key));
    segments.push(segment);
    elements['timeline-segments'].append(segment);
  });
  render();
}

SKILLS.forEach((item, index) => {
  const button = document.createElement('button');
  button.className = 'skill-tab';
  button.dataset.skill = item.id;
  button.setAttribute('role', 'tab');
  button.setAttribute('aria-selected', 'false');
  button.setAttribute('aria-label', `${item.style}：${item.name}`);
  button.innerHTML = `<span class="tab-number">0${index + 1}</span><span class="tab-text"><strong>${item.name}</strong><small>${item.style}</small></span><span class="tab-arrow">↗</span>`;
  button.addEventListener('click', () => selectSkill(item.id));
  elements['skill-tabs'].append(button);
});
elements['skill-tabs'].setAttribute('role', 'tablist');
elements.play.addEventListener('click', toggle);
elements.replay.addEventListener('click', replay);
elements.seek.addEventListener('input', event => seek(Number(event.target.value)));
elements.speed.addEventListener('change', event => { state.speed = Number(event.target.value); });
elements.loop.addEventListener('change', event => { state.loop = event.target.checked; });
elements.previous.addEventListener('click', () => {
  const previous = skill.steps.filter(step => step.key < state.time - .01).at(-1);
  seek(previous?.key ?? 0);
});
elements.next.addEventListener('click', () => {
  const next = skill.steps.find(step => step.key > state.time + .01);
  seek(next?.key ?? skill.duration);
});
for (const id of ['trajectory', 'skeleton']) elements[id].addEventListener('change', render);
for (const button of document.querySelectorAll('[data-view]')) {
  button.addEventListener('click', () => {
    renderer.setView(button.dataset.view);
    document.querySelectorAll('[data-view]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    elements['view-label'].textContent = { hero: '侧前视角', side: '侧面视角', court: '全场视角', top: '俯视视角' }[button.dataset.view];
    render();
  });
}
renderer.onChange = render;
new ResizeObserver(render).observe($('stage'));
document.addEventListener('visibilitychange', () => {
  last = null;
  if (!document.hidden) schedule();
});
document.addEventListener('keydown', event => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  if (event.code === 'Space') { event.preventDefault(); toggle(); }
  if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
    event.preventDefault();
    seek(state.time + (event.code === 'ArrowLeft' ? -1 : 1) / 60);
  }
});
window.addEventListener('error', event => {
  elements.loading.textContent = `演示遇到错误：${event.message}`;
  elements.loading.className = 'loading error';
});

// 为本地回归提供只读采样，不替代界面交互。
window.skillDemo = { snapshot: () => ({ ...state, skill: skill.id, step: currentStep, metrics: renderer.metrics }) };
selectSkill('baseline');
elements.loading.classList.add('hidden');
