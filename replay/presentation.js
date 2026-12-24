import { DEFAULT_SETTINGS, displayDuration, operationTransition } from './model.js?v=final-term-20261130';

export const DEFAULT_HIGHLIGHT_TIMINGS = { single: 2, pair: 1.5, multiple: .6 };

export function highlightDuration(count, timings = DEFAULT_HIGHLIGHT_TIMINGS) {
  if (count <= 0) return 0;
  return timings[count === 1 ? 'single' : count === 2 ? 'pair' : 'multiple'];
}

const EPSILON = 1e-9;
const settingsFor = (scene, settings) => ({ ...DEFAULT_SETTINGS, ...scene.defaults, clipEnd: scene.duration, ...settings });
const shotIdFor = (scene, time) => {
  const shots = scene.shots.filter(shot => shot.actor === scene.mainActor);
  const shot = shots.find(shot => shot.time >= time) || shots.at(-1);
  return `${scene.id}:shot:${scene.shots.indexOf(shot)}`;
};

// 以下都是未接真实判定器的演示事件；数组已按档位、类型及判定表顺序排列。
function sceneEvents(scene, mode) {
  const events = [];
  const contact = scene.keyContacts.at(-1);
  const add = (kind, sourceTime, items, shotId = shotIdFor(scene, sourceTime)) => {
    if (Number.isFinite(sourceTime)) events.push({ id: `${scene.id}:${kind}:${sourceTime}`, shotId, sourceTime, items });
  };
  if (mode !== 'scene') {
    const items = mode === 'pair' ? ['压线球', '高速球']
      : mode === 'multiple' ? ['“马拉松”', '压线球', '高速球', '快速调整']
        : ['快速反应'];
    add('sample', contact, items);
  } else {
    switch (scene.id) {
      case 'adjust':
        add('release', scene.operation?.gestures.at(-1)?.end, ['快速调整', '大幅调整']);
        add('contact', contact, ['高速球']);
        break;
      case 'react':
        add('release', scene.operation?.gestures.at(-1)?.end, ['快速反应']);
        add('contact', contact, ['高速球']);
        break;
      case 'winner':
        add('contact', contact, ['压线球', '高速球', '抓住空挡']);
        break;
      case 'serve':
        add('contact', contact, ['高速球']);
        break;
      case 'rescue':
        add('contact', contact, ['极限救球']);
        break;
      case 'combo': {
        const first = scene.shots.find(shot => shot.actor === scene.mainActor);
        add('first-contact', first?.time, ['放短球']);
        add('contact', contact, ['短球调动', '挑高穿越', '抓住空挡']);
        break;
      }
      case 'rally':
        for (const shot of scene.shots.filter(shot => shot.actor === scene.mainActor)) {
          add('contact', shot.time, shot.time === contact
            ? ['“马拉松”', '连续追球', '压线球', '高速球']
            : ['“马拉松”', '高速球']);
        }
        break;
    }
  }
  const won = scene.result?.winner === scene.mainActor;
  // 未得分保留空事件，停止接入下一条，当前已显示的词条仍走完剩余时长。
  add('result', scene.result?.time, won ? (scene.id === 'serve' ? ['发球得分', '本拍得分'] : ['本拍得分']) : []);
  return events;
}

// 纯事件适配器，供独立测试去重及覆盖；输入词条已经完成业务排序。
export function buildTimelineFromEvents(scene, settings, events) {
  const config = settingsFor(scene, settings);
  const clipStart = Math.max(0, Math.min(scene.duration, config.clipStart));
  const clipEnd = Math.max(clipStart, Math.min(scene.duration, config.clipEnd));
  const transition = operationTransition(scene, config);
  const seenByShot = new Map();
  const timeline = [];
  const ordered = events.filter(event => event.sourceTime >= clipStart && event.sourceTime < clipEnd)
    .map((event, order) => ({ ...event, order }))
    .sort((a, b) => a.sourceTime - b.sourceTime || a.order - b.order);
  for (const event of ordered) {
    let seen = seenByShot.get(event.shotId);
    if (!seen) seenByShot.set(event.shotId, seen = new Set());
    const items = [];
    for (const name of event.items) {
      if (typeof name !== 'string' || !name.trim() || seen.has(name)) continue;
      seen.add(name);
      items.push(name);
    }
    const time = displayDuration(scene, config, event.sourceTime)
      + (transition && event.sourceTime > transition.time ? transition.duration : 0);
    const previous = timeline.at(-1);
    if (previous && previous.sourceTime === event.sourceTime) {
      previous.items.push(...items);
    } else {
      timeline.push({ id: event.id, shotId: event.shotId, sourceTime: event.sourceTime, time, items });
    }
  }
  return timeline;
}

export function buildHighlightTimeline(scene, settings, mode = 'scene') {
  return buildTimelineFromEvents(scene, settings, sceneEvents(scene, mode));
}

export function highlightAt(timeline, elapsed, timings = DEFAULT_HIGHLIGHT_TIMINGS, stopAt = Infinity) {
  if (!Number.isFinite(elapsed) || elapsed < 0) return null;
  let event = null;
  let cutoff = stopAt;
  for (const candidate of timeline) {
    if (candidate.time >= stopAt || candidate.time > elapsed + EPSILON) break;
    if (candidate.items.length) {
      event = candidate;
      cutoff = stopAt;
    } else if (event) {
      cutoff = Math.min(cutoff, candidate.time);
    }
  }
  if (!event) return null;
  const count = event.items.length;
  const duration = highlightDuration(count, timings);
  if (!(duration > 0) || !Number.isFinite(duration)) return null;
  const age = Math.max(0, elapsed - event.time);
  // 停止接入新词条后，只走完截止前已显示这一条，不启动组内下一条。
  const index = elapsed + EPSILON >= cutoff
    ? Math.max(0, Math.ceil((cutoff - event.time - EPSILON) / duration) - 1)
    : Math.floor((age + EPSILON) / duration);
  if (index >= count) return null;
  const remaining = duration * (index + 1) - age;
  if (remaining <= EPSILON) return null;
  return {
    id: event.id,
    key: `${event.id}:${index}`,
    name: event.items[index],
    index,
    count,
    duration,
    remaining: Math.min(duration, remaining),
    eventTime: event.time,
    sourceTime: event.sourceTime,
  };
}

export function highlightTailDuration(timeline, stopAt, timings = DEFAULT_HIGHLIGHT_TIMINGS) {
  return highlightAt(timeline, stopAt, timings, stopAt)?.remaining || 0;
}
