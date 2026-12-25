"use strict";

const get = (id) => document.getElementById(id);
const hosted = document.body.hasAttribute("data-toolbox");
const exact = new Intl.NumberFormat("zh-CN");
const compact = new Intl.NumberFormat("zh-CN", { notation: "compact", maximumFractionDigits: 2 });
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 4 });
const bedrockRates = new Map([
  ["bedrock_mantle/openai.gpt-6-luna", [[.11, .011, .55], [.22, .022, .825]]],
  ["bedrock_mantle/openai.gpt-6.1-sol", [[2.2, .11, 11], [4.4, .22, 16.5]]],
  ["bedrock_mantle/openai.gpt-6.2-sol", [[2.2, .11, 11], [4.4, .22, 16.5]]],
  ["bedrock_mantle/openai.gpt-6.3-astra", [[8.8, .44, 44], [17.6, .88, 66]]],
  ["global.openai.gpt-6-luna", [[.1, .01, .5], [.2, .02, .75]]],
  ["global.openai.gpt-6.1-sol", [[2, .1, 10], [4, .2, 15]]],
  ["global.openai.gpt-6.2-sol", [[2, .1, 10], [4, .2, 15]]],
  ["global.openai.gpt-6.3-astra", [[8, .4, 40], [16, .8, 60]]],
]);
const fields = ["input", "cached", "output", "reasoning"];
const empty = () => ({ input: 0, cached: 0, output: 0, reasoning: 0 });
const total = (usage) => usage.input + usage.output;
const fresh = (usage) => usage.input - usage.cached;
const add = (usage, row) => {
  for (const field of fields) usage[field] += row[field];
  return usage;
};
let snapshot;
let loading = false;
let refreshTimer;
let inspectedPoint;
let logDirectory;
let rememberedDirectory;
let directoryCache = new Map();
let snapshotMode = "sample";
const loadDirectoryTools = () => import("./usage-reader.js");
const modelColors = new Map();
const palette = ["#80b5ff", "#72d9c2", "#baa8f6", "#ffab91", "#f5cf77", "#86d3ef", "#acd38b", "#f0a6d0"];
let pieData;
let compactPie;
const clock = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const shortClock = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const calendar = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" });
const logTime = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  fractionalSecondDigits: 3, hourCycle: "h23",
});

function svgElement(name, attributes) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

function localDay(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
}

function daysAgo(count) {
  const date = new Date();
  date.setDate(date.getDate() - count);
  return localDay(date);
}

function aggregate(rows, keyOf) {
  const groups = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (!groups.has(key)) groups.set(key, empty());
    add(groups.get(key), row);
  }
  return groups;
}

function options(id, rows, field, label) {
  const select = get(id);
  const selected = select.value;
  const values = [...new Set(rows.map((row) => row[field]).filter(Boolean))].sort();
  if (select.options.length === values.length + 1 && values.every((value, index) => select.options[index + 1].value === value)) return;
  select.replaceChildren(new Option(label, ""), ...values.map((value) => new Option(value, value)));
  if (values.includes(selected)) select.value = selected;
}

function metric(id, value) {
  const target = get(id);
  target.textContent = value >= 100000 ? compact.format(value) : exact.format(value);
  target.title = `${exact.format(value)} token`;
}

function estimateBedrock(rows) {
  const cost = { fresh: 0, cached: 0, output: 0 };
  const unknown = new Set();
  let covered = 0;
  let missingContext = false;
  let usesGlobal = false;
  for (const row of rows) {
    if (!total(row)) continue;
    const model = row.model?.toLowerCase();
    const rates = bedrockRates.get(model);
    if (!rates) {
      unknown.add(row.model || "未知模型");
      continue;
    }
    covered += total(row);
    usesGlobal ||= model.startsWith("global.");
    const long = row.long_context;
    const validLong = long && ["input", "cached", "output"].every((name) =>
      Number.isSafeInteger(long[name]) && long[name] >= 0 && long[name] <= row[name])
      && long.cached <= long.input && fresh(long) <= fresh(row);
    if (!validLong) missingContext = true;
    const longTokens = validLong ? [fresh(long), long.cached, long.output] : [0, 0, 0];
    const tokens = [fresh(row), row.cached, row.output];
    for (const [index, kind] of ["fresh", "cached", "output"].entries()) {
      cost[kind] += ((tokens[index] - longTokens[index]) * rates[0][index] + longTokens[index] * rates[1][index]) / 1000000;
    }
  }
  return { cost, covered, unknown, missingContext, usesGlobal };
}

function renderPrices(rows) {
  const { cost, covered, unknown, missingContext, usesGlobal } = estimateBedrock(rows);
  const caption = unknown.size ? "已覆盖估算" : "估算";
  for (const [kind, amount] of Object.entries({ ...cost, total: cost.fresh + cost.cached + cost.output })) {
    get(`price-${kind}`).textContent = `${caption} ${!covered && unknown.size ? "—" :
      amount > 0 && amount < .0001 ? "< $0.0001" : dollars.format(amount)}`;
  }
  const notes = [];
  if (usesGlobal) notes.push("global 路由以 AWS 全球跨区价作参考，不代表代理账单。");
  if (missingContext) notes.push("部分历史数据缺少单次上下文档位，已按短上下文估算。");
  if (unknown.size) notes.push(`未计入无公开费率的模型：${[...unknown].join("、")}。`);
  get("price-coverage").textContent = notes.join(" ");
}

function drawChart(rows, period) {
  const chart = get("chart");
  const detail = get("chart-detail");
  const legend = get("trend-legend");
  chart.replaceChildren();
  legend.replaceChildren();
  detail.textContent = "";
  if (!rows.length && !period) {
    const message = document.createElement("p");
    message.className = "empty";
    message.textContent = "当前筛选条件下没有用量记录。";
    chart.append(message);
    return;
  }
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.day)) groups.set(row.day, new Map());
    const models = groups.get(row.day);
    const model = row.model || "未知模型";
    models.set(model, (models.get(model) || 0) + total(row));
  }
  const models = [...new Set(rows.map(({ model }) => model || "未知模型"))].sort();
  const totalLegend = document.createElement("span");
  const lineKey = document.createElement("i");
  lineKey.className = "trend-line-key";
  totalLegend.append(lineKey, "每日总量");
  legend.append(totalLegend);
  for (const model of models) {
    const item = document.createElement("span");
    const swatch = document.createElement("i");
    swatch.className = "swatch";
    swatch.style.backgroundColor = modelColor(model);
    item.append(swatch, shortModel(model));
    item.title = model;
    legend.append(item);
  }
  const keys = period
    ? Array.from({ length: period }, (_, index) => daysAgo(period - index - 1))
    : [...groups.keys()].sort();
  const buckets = keys.map((key) => {
    const usage = groups.get(key) || new Map();
    return { key, usage, amount: [...usage.values()].reduce((sum, value) => sum + value, 0) };
  });
  const peak = buckets.reduce((max, { amount }) => Math.max(max, amount), 1);
  const width = Math.max(720, buckets.length * 26);
  const stride = width / buckets.length;
  const barWidth = Math.min(stride * .72, 65);
  const ordinate = (amount) => 159 - amount / peak * 151;
  const svg = svgElement("svg", { viewBox: `0 0 ${width} 164`, preserveAspectRatio: "none", role: "group", "aria-label": "每日用量：模型堆叠柱与每日总量折线" });
  for (const height of [1, 40, 80, 120, 159]) {
    svg.append(svgElement("line", { x1: 0, x2: width, y1: height, y2: height, class: "gridline" }));
  }
  let selected;
  for (const [index, { key, usage, amount }] of buckets.entries()) {
    const left = index * stride;
    const center = left + (stride - barWidth) / 2;
    const text = [`${key} · 共 ${exact.format(amount)} token`, ...[...usage].sort((left, right) => right[1] - left[1])
      .map(([model, value]) => `${shortModel(model)} ${exact.format(value)}`)].join(" · ");
    const group = svgElement("g", { "data-key": key, "aria-label": text });
    group.setAttribute("tabindex", "0");
    const title = svgElement("title", {});
    title.textContent = text;
    group.append(title);
    let top = 159;
    if (!amount) group.append(svgElement("rect", { x: center, y: 157, width: barWidth, height: 2, fill: "#c6d1de" }));
    for (const model of models) {
      const value = usage.get(model) || 0;
      const height = value / peak * 151;
      if (!height) continue;
      top -= height;
      group.append(svgElement("rect", { x: center, y: top, width: barWidth, height, fill: modelColor(model), "data-model": model }));
    }
    group.append(svgElement("rect", { x: left, y: 0, width: stride, height: 160, class: "hit" }));
    const show = () => {
      selected?.classList.remove("selected");
      selected = group;
      group.classList.add("selected");
      detail.textContent = text;
    };
    group.addEventListener("pointerenter", show);
    group.addEventListener("focus", show);
    group.addEventListener("click", show);
    svg.append(group);
  }
  if (rows.length) {
    const positions = buckets.map(({ amount }, index) => [(index + .5) * stride, ordinate(amount)]);
    const overlay = svgElement("g", { class: "trend-total", "aria-hidden": "true" });
    if (positions.length > 1) overlay.append(svgElement("polyline", { points: positions.map((point) => point.join(",")).join(" ") }));
    const dots = positions.map(([x, y]) => `M${x} ${y}h0`).join(" ");
    overlay.append(svgElement("path", { d: dots, class: "trend-dot-outline" }),
      svgElement("path", { d: dots, class: "trend-dot-center" }));
    svg.append(overlay);
  }
  const labels = document.createElement("div");
  labels.className = "plot-labels";
  for (const index of new Set([0, Math.floor(keys.length / 2), keys.length - 1])) {
    const label = document.createElement("span");
    label.textContent = keys[index];
    label.style.left = `${Math.min(94, Math.max(6, (index + .5) / keys.length * 100))}%`;
    labels.append(label);
  }
  chart.append(svg, labels);
  detail.textContent = rows.length ? "悬停、点击或用 Tab 查看当天的模型用量。" : "这个范围或筛选下没有用量记录。";
}

function shortModel(model) {
  return model.replace(/^bedrock_mantle\/openai\./, "").replace(/^global\.openai\./, "") +
    (model.startsWith("global.openai.") ? " · Global" : "");
}

function modelColor(model) {
  if (!modelColors.has(model)) {
    const index = modelColors.size;
    modelColors.set(model, palette[index] || `hsl(${Math.round(index * 137.508) % 360} 65% 72%)`);
  }
  return modelColors.get(model);
}

function nearestPoint(points, timestamp, pointerY, ordinate) {
  let lower = 0;
  let upper = points.length;
  while (lower < upper) {
    const middle = Math.floor((lower + upper) / 2);
    if (points[middle].timestamp < timestamp) lower = middle + 1;
    else upper = middle;
  }
  let closest = lower === points.length || (lower > 0
    && timestamp - points[lower - 1].timestamp < points[lower].timestamp - timestamp) ? lower - 1 : lower;
  const time = points[closest].timestamp;
  while (closest > 0 && points[closest - 1].timestamp === time) closest--;
  let best = closest;
  for (let index = closest + 1; points[index]?.timestamp === time; index++) {
    if (Math.abs(pointerY - ordinate(points[index])) < Math.abs(pointerY - ordinate(points[best]))) best = index;
  }
  return best;
}

function drawLive() {
  if (!snapshot) return;
  const chart = get("live-chart");
  const detail = get("live-detail");
  const legend = get("live-legend");
  const end = snapshot.generated_at ?? Date.now();
  const minutes = Number(get("live-range").value);
  const start = end - minutes * 60000;
  const points = (snapshot.points ?? []).filter((point) => point.timestamp >= start && point.timestamp <= end);
  const series = new Map();
  let peak = 0;
  for (const point of points) {
    if (!series.has(point.model)) series.set(point.model, []);
    series.get(point.model).push(point);
    peak = Math.max(peak, total(point));
  }

  const tickStep = 10 ** Math.floor(Math.log10(Math.max(1, peak / 4)));
  const tickSize = Math.ceil(Math.max(1, peak / 4) / tickStep) * tickStep;
  const width = 1000;
  const height = 216;
  const abscissa = (point) => (point.timestamp - start) / (end - start) * width;
  const ordinate = (point) => height - total(point) / (tickSize * 4) * height;
  const plot = document.createElement("div");
  plot.className = "live-plot";
  const yAxis = document.createElement("div");
  yAxis.className = "live-y";
  const frame = document.createElement("div");
  frame.className = "live-frame";
  const svg = svgElement("svg", { viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: "none", "aria-hidden": "true" });
  svg.append(svgElement("rect", { width, height, fill: "transparent" }));
  for (let index = 0; index <= 4; index++) {
    const level = height * index / 4;
    svg.append(svgElement("line", { x1: 0, x2: width, y1: level, y2: level, class: "gridline" }));
    const label = document.createElement("span");
    label.textContent = peak ? compact.format(tickSize * (4 - index)) : index === 4 ? "0" : "";
    yAxis.append(label);
  }

  const keys = [...series.keys()].sort();
  const labels = keys.map((model) => {
    const color = modelColor(model);
    const coords = series.get(model).map((point) => `${abscissa(point).toFixed(3)} ${ordinate(point).toFixed(3)}`);
    if (coords.length > 1) svg.append(svgElement("path", { d: `M${coords.join("L")}`, stroke: color, class: "live-series" }));
    svg.append(svgElement("path", { d: coords.map((coord) => `M${coord}h0`).join(""), stroke: color, class: "live-dots" }));
    const label = document.createElement("span");
    const dot = svgElement("svg", { viewBox: "0 0 10 10", "aria-hidden": "true" });
    dot.append(svgElement("circle", { cx: 5, cy: 5, r: 4, fill: color }));
    const name = document.createElement("b");
    name.textContent = model;
    label.append(dot, name);
    return label;
  });
  legend.replaceChildren(...labels);
  legend.hidden = !keys.length;
  if (points.length) chart.tabIndex = 0;
  else chart.removeAttribute("tabindex");

  const xAxis = document.createElement("div");
  xAxis.className = "live-x";
  const formatter = minutes <= 30 ? clock : shortClock;
  const crossesDay = localDay(new Date(start)) !== localDay(new Date(end));
  for (let index = 0; index <= 4; index++) {
    const time = start + (end - start) * index / 4;
    const label = document.createElement("span");
    label.textContent = formatter.format(time);
    if (crossesDay) {
      const day = document.createElement("small");
      day.textContent = calendar.format(time);
      label.append(day);
    }
    xAxis.append(label);
  }
  frame.append(svg, xAxis);
  plot.append(yAxis, frame);
  chart.replaceChildren(plot);
  const help = points.length
    ? `${exact.format(points.length)} 条日志 · 本机时间 · 悬停或使用 ← → 查看单条用量`
    : snapshot.points ? "这个时间范围内没有匹配的用量日志。" : "请重启本地用量台服务以获取实时数据。";
  detail.textContent = help;
  if (!points.length) {
    const message = document.createElement("p");
    message.className = "empty live-empty";
    message.textContent = "暂无实时用量";
    frame.append(message);
    chart.onkeydown = null;
    inspectedPoint = undefined;
    return;
  }

  const cursor = svgElement("line", { y1: 0, y2: height, class: "live-cursor" });
  const marker = svgElement("path", { class: "live-dots" });
  let selected = points.findIndex((point) => inspectedPoint && point.timestamp === inspectedPoint.timestamp
    && point.model === inspectedPoint.model && point.session === inspectedPoint.session && total(point) === total(inspectedPoint));
  function show(index) {
    selected = index;
    const point = points[index];
    inspectedPoint = point;
    const xpos = abscissa(point);
    cursor.setAttribute("x1", xpos);
    cursor.setAttribute("x2", xpos);
    marker.setAttribute("d", `M${xpos} ${ordinate(point)}h0`);
    marker.setAttribute("stroke", modelColor(point.model));
    if (!cursor.parentNode) svg.append(cursor, marker);
    detail.textContent = `${logTime.format(point.timestamp)} · ${point.model} · ${exact.format(total(point))} token（输入 ${exact.format(point.input)}，输出 ${exact.format(point.output)}）`;
  }
  if (selected >= 0) show(selected);
  else inspectedPoint = undefined;
  function inspect(event) {
    const bounds = svg.getBoundingClientRect();
    const timestamp = start + (event.clientX - bounds.left) / bounds.width * (end - start);
    const pointerY = (event.clientY - bounds.top) / bounds.height * height;
    show(nearestPoint(points, timestamp, pointerY, ordinate));
  }
  svg.addEventListener("pointermove", inspect);
  svg.addEventListener("click", inspect);
  svg.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "touch" || document.activeElement === chart) return;
    selected = -1;
    inspectedPoint = undefined;
    cursor.remove();
    marker.remove();
    detail.textContent = help;
  });
  chart.onkeydown = (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "Home") return show(0);
    if (event.key === "End" || selected < 0) return show(points.length - 1);
    show(Math.max(0, Math.min(points.length - 1, selected + (event.key === "ArrowLeft" ? -1 : 1))));
  };
}

function drawTable(rows) {
  const type = get("group").value;
  const parents = new Map(snapshot.rows.filter((row) => row.parent).map((row) => [row.session, row.parent]));
  function root(row) {
    let id = row.session;
    const seen = new Set();
    while (parents.has(id) && !seen.has(id)) {
      seen.add(id);
      id = parents.get(id);
    }
    return id;
  }
  const groupings = {
    model: ["模型 / 代理", (row) => `${row.model || "未知模型"} · ${row.parent ? "子代理" : "主代理"}`],
    daily: ["日期", (row) => row.day],
    session: ["主对话 ID", root],
  };
  const [header, keyOf] = groupings[type];
  get("group-header").textContent = header;
  const entries = [...aggregate(rows, keyOf)].sort((left, right) => total(right[1]) - total(left[1]));
  drawBreakdownPie(entries, type);
  const table = get("rows");
  table.replaceChildren();
  for (const [key, usage] of entries) {
    const row = table.insertRow();
    for (const value of [key, fresh(usage), usage.cached, usage.output, total(usage)]) {
      row.insertCell().textContent = typeof value === "number" ? exact.format(value) : value;
    }
  }
  if (!entries.length) {
    const cell = table.insertRow().insertCell();
    cell.colSpan = 5;
    cell.className = "empty";
    cell.textContent = "暂无用量明细。";
  }
}

function drawBreakdownPie(entries, type) {
  const chart = get("breakdown-pie");
  pieData = { entries, type };
  chart.replaceChildren();
  const positive = entries.filter(([, usage]) => total(usage) > 0);
  const sum = positive.reduce((amount, [, usage]) => amount + total(usage), 0);
  chart.hidden = !sum;
  if (!sum) return;
  compactPie = chart.clientWidth < 500;
  const width = compactPie ? 440 : 660;
  const height = compactPie ? 240 : 338;
  const centerX = width / 2;
  const centerY = height / 2;
  const radius = compactPie ? 89 : 138;
  const keyLabel = (key) => {
    if (type === "model") {
      const modelKey = key.replace(/ · (?:主|子)代理$/, "");
      const model = modelKey.replace(/^.*[/.](?=gpt-)/i, "");
      const match = model.match(/^gpt-(\d+(?:\.\d+)?)-(sol|astra|luna|terra)$/i);
      const label = match ? `GPT-${match[1]} ${match[2][0].toUpperCase()}${match[2].slice(1).toLowerCase()}` : model;
      const agent = key.endsWith(" · 子代理") ? "子" : "主";
      const route = /^bedrock(?:[_-]mantle)?[/.]/i.test(modelKey) ? " (BD)" : "";
      return `${label}${route} · ${agent}`;
    }
    if (type === "session") return key ? `${key.slice(0, 7)}…${key.slice(-4)}` : "未标记对话";
    return key;
  };
  const leading = positive.slice(0, positive.length > palette.length ? palette.length - 1 : palette.length);
  const slices = leading.map(([key, usage], index) => ({
    label: keyLabel(key), fullLabel: key || "未标记对话", amount: total(usage),
    color: palette[index],
  }));
  const rest = positive.slice(leading.length);
  if (rest.length) slices.push({
    label: `其他（${rest.length} 组）`, fullLabel: `其他（${rest.length} 组）`,
    amount: rest.reduce((amount, [, usage]) => amount + total(usage), 0), color: "#c5d0e1",
  });
  const pie = svgElement("svg", { viewBox: `0 0 ${width} ${height}`, class: "usage-pie", role: "img",
    "aria-label": "各组用量占比，完整数值见下方表格" });
  const labels = svgElement("g", { class: "pie-labels" });
  const callouts = { left: [], right: [] };
  const point = (angle, distance) => [centerX + Math.cos(angle) * distance, centerY + Math.sin(angle) * distance];
  function labelAt(slice, x, y, anchor, outside) {
    const text = svgElement("text", { x, y, "text-anchor": anchor, "dominant-baseline": "middle",
      class: outside ? "pie-label outside" : "pie-label inside" });
    text.textContent = slice.label;
    labels.append(text);
    const maxWidth = outside ? (anchor === "end" ? x : width - x) - 5 : radius * .95;
    if (text.getComputedTextLength() > maxWidth) {
      text.setAttribute("textLength", maxWidth);
      text.setAttribute("lengthAdjust", "spacingAndGlyphs");
    }
  }
  let angle = -Math.PI / 2;
  chart.append(pie);
  pie.append(labels);
  for (const slice of slices) {
    const ratio = slice.amount / sum;
    const sweep = ratio * 2 * Math.PI;
    const middle = angle + sweep / 2;
    const start = point(angle, radius).join(" ");
    const end = point(angle + sweep, radius).join(" ");
    const wedge = slices.length === 1
      ? svgElement("circle", { cx: centerX, cy: centerY, r: radius, fill: slice.color })
      : svgElement("path", { d: `M${centerX} ${centerY} L${start} A${radius} ${radius} 0 ${sweep > Math.PI ? 1 : 0} 1 ${end} Z`, fill: slice.color });
    wedge.setAttribute("class", "pie-slice");
    const percentage = ratio < .001 ? "<0.1%" : `${(ratio * 100).toFixed(1)}%`;
    const title = svgElement("title", {});
    title.textContent = `${slice.fullLabel} · ${exact.format(slice.amount)} token · ${percentage}`;
    wedge.append(title);
    pie.insertBefore(wedge, labels);
    if (ratio >= (compactPie ? .20 : .145)) {
      const [x, y] = point(middle, slices.length === 1 ? 0 : radius * .58);
      labelAt(slice, x, y, "middle", false);
    } else {
      const side = Math.cos(middle) < 0 ? "left" : "right";
      callouts[side].push({ slice, edge: point(middle, radius - 2), elbow: point(middle, radius + 11) });
    }
    angle += sweep;
  }
  for (const [side, items] of Object.entries(callouts)) {
    const direction = side === "left" ? -1 : 1;
    const bend = centerX + direction * (radius + (compactPie ? 17 : 27));
    const gap = compactPie ? 27 : 33;
    items.sort((left, right) => left.elbow[1] - right.elbow[1]);
    for (const [index, item] of items.entries()) {
      const minimum = index ? items[index - 1].y + gap : 16;
      item.y = Math.min(height - 18 - (items.length - index - 1) * gap, Math.max(minimum, item.elbow[1]));
      labels.append(svgElement("polyline", { points: [item.edge, item.elbow, [bend, item.y],
        [bend + direction * 8, item.y]].map((pair) => pair.join(",")).join(" "), stroke: item.slice.color, class: "pie-leader" }));
      labelAt(item.slice, bend + direction * 12, item.y, side === "left" ? "end" : "start", true);
    }
  }
}

new ResizeObserver(() => {
  const chart = get("breakdown-pie");
  if (pieData && !chart.hidden && (chart.clientWidth < 500) !== compactPie) drawBreakdownPie(pieData.entries, pieData.type);
}).observe(get("breakdown-pie"));

function matchesFilters(row) {
  const project = get("project").value;
  const model = get("model").value;
  const agent = get("agent").value;
  return (!project || row.project === project) && (!model || row.model === model)
    && (!agent || (agent === "sub") === Boolean(row.parent));
}

function dateWindow(period) {
  const lower = period ? daysAgo(period - 1) : "";
  const today = localDay(new Date());
  return {
    label: period === 1 ? `${today} · 本机时区` : lower ? `${lower} 至 ${today} · 本机时区` : "全部时间 · 本机时区",
    rows: snapshot.rows.filter((row) => row.day >= lower && row.day <= today),
  };
}

function renderSummary() {
  if (!snapshot) return;
  const { label, rows } = dateWindow(Number(get("summary-period").value));
  const usage = rows.reduce(add, empty());
  metric("total", total(usage));
  metric("fresh", fresh(usage));
  metric("cached", usage.cached);
  metric("output", usage.output);
  renderPrices(rows);
  get("cache-rate").textContent = usage.input ? `占输入 ${(usage.cached / usage.input * 100).toFixed(1)}%` : "当前无输入 token";
  get("reasoning").textContent = `含 ${exact.format(usage.reasoning)} 推理 token`;
  get("summary-range").textContent = label;
}

function renderHistory() {
  if (!snapshot) return;
  const period = Number(get("period").value);
  const range = dateWindow(period);
  const rows = range.rows.filter(matchesFilters);
  get("trend-range").textContent = `${range.label} · 按模型堆叠`;
  drawChart(rows, period);
  drawTable(rows);
}

function render() {
  renderSummary();
  renderHistory();
  drawLive();
}

async function refresh() {
  if (loading) return;
  loading = true;
  get("refresh").disabled = true;
  const status = get("status");
  try {
    if (logDirectory) {
      if (!snapshot) status.textContent = "正在浏览器内扫描 Codex 日志…";
      const { rolloutFiles, scanUsage } = await loadDirectoryTools();
      snapshot = await scanUsage(rolloutFiles(logDirectory), Date.now(), directoryCache);
      snapshotMode = "directory";
    } else if (hosted) {
      snapshot = sampleSnapshot();
      snapshotMode = "sample";
    } else {
      const response = await fetch("/api/usage", { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      snapshot = await response.json();
    }
    options("project", snapshot.rows, "project", "全部项目");
    options("model", snapshot.rows, "model", "全部模型");
    render();
    const time = new Date().toLocaleTimeString("zh-CN");
    status.classList.remove("error");
    status.textContent = logDirectory ? `${time} 更新 · 本机目录 · ${exact.format(snapshot.scanned)} 个日志文件` :
      hosted ? "当前显示虚构示例 · 选择 Codex 目录可查看自己的数据" :
      `${time} 更新 · 扫描 ${exact.format(snapshot.scanned)} 个日志文件`
      + (snapshot.skipped ? ` · 有 ${exact.format(snapshot.skipped)} 项未纳入统计` : "");
    if (hosted) showUsageMode();
    return true;
  } catch (error) {
    status.classList.add("error");
    status.textContent = logDirectory ? `读取失败：${error.message}（原数据未替换）` :
      snapshot ? "刷新失败，当前显示上次成功读取的数据。" : "无法读取本机日志，请确认本地服务已启动。";
    if (logDirectory && error.name === "NotAllowedError" && rememberedDirectory) {
      logDirectory = undefined;
      syncDirectoryUI();
      get("status").textContent = "网页已失去读取权限，点击「重新授权上次目录」继续。";
    }
    return false;
  } finally {
    loading = false;
    get("refresh").disabled = false;
  }
}

function scheduleRefresh() {
  clearInterval(refreshTimer);
  const interval = Number(get("live-refresh").value);
  if (!interval || (hosted && !logDirectory)) return;
  refreshTimer = setInterval(() => { if (!document.hidden) refresh(); }, interval * 1000);
}

function showUsageMode() {
  const [badge, title] = snapshotMode === "snapshot" ? ["导入快照", "快照 Token 用量"] :
    snapshotMode === "directory" ? (logDirectory ? ["本机目录 · 实时刷新", "实时 Token 用量"] :
      ["上次读数 · 已暂停", "最近一次 Token 用量"]) :
      ["示例数据", "Token 用量示例"];
  get("toolbox-usage-mode").textContent = badge;
  get("live-title").textContent = title;
}

function syncDirectoryUI() {
  const active = Boolean(logDirectory);
  get("toolbox-usage-hint").hidden = active;
  get("toolbox-usage-reconnect").hidden = active || !rememberedDirectory;
  get("toolbox-usage-directory").textContent = active ? "更换 Codex 目录" : "选择 Codex 目录";
  get("refresh").hidden = !active;
  get("toolbox-usage-live").hidden = !active;
  showUsageMode();
  scheduleRefresh();
}

async function openLogDirectory(directory) {
  const previous = logDirectory;
  const previousCache = directoryCache;
  logDirectory = directory;
  directoryCache = new Map();
  if (!await refresh()) {
    logDirectory = previous;
    directoryCache = previousCache;
    syncDirectoryUI();
    return false;
  }
  syncDirectoryUI();
  return true;
}

async function startHosted() {
  const choose = get("toolbox-usage-directory");
  choose.disabled = true;
  try {
    const { readRememberedDirectory } = await loadDirectoryTools();
    rememberedDirectory = await readRememberedDirectory();
    if (rememberedDirectory && await rememberedDirectory.queryPermission({ mode: "read" }) === "granted") {
      if (await openLogDirectory(rememberedDirectory)) return;
    }
    await refresh();
    if (rememberedDirectory) get("status").textContent = "当前显示示例 · 可重新授权上次目录";
  } catch {
    if (!snapshot) await refresh();
  } finally {
    choose.disabled = false;
    syncDirectoryUI();
  }
}

function sampleSnapshot() {
  const now = Date.now();
  const points = Array.from({ length: 32 }, (_, index) => {
    const timestamp = now - (32 - index) * 45000;
    const input = 1000 + (index * 1391) % 8800;
    return {
      timestamp, day: localDay(new Date(timestamp)), input, cached: Math.floor(input * .55),
      output: 200 + index * 29, reasoning: index * 7,
      project: "示例项目", model: index % 3 ? "bedrock_mantle/openai.gpt-6.2-sol" : "bedrock_mantle/openai.gpt-6-luna",
      long_context: { input: 0, cached: 0, output: 0 },
      session: index % 3 ? "demo-main" : "demo-sub", parent: index % 3 ? "" : "demo-main",
    };
  });
  const history = Array.from({ length: 12 }, (_, index) => points.slice(0, 6).map((row, sample) => ({
    ...row, day: daysAgo(index + 1), input: row.input * (2 + (index + sample) % 5),
  }))).flat();
  return { generated_at: now, points, rows: [...history, ...points] };
}

function importSnapshot(value) {
  const validUsage = (row) => row && fields.every((field) => Number.isSafeInteger(row[field]) && row[field] >= 0)
    && row.cached <= row.input && row.reasoning <= row.output
    && ["project", "model", "session", "parent"].every((field) => row[field] == null || typeof row[field] === "string");
  const validTime = (time) => Number.isFinite(time) && time >= 0 && time <= 8640000000000000;
  if (!Array.isArray(value?.rows)
    || !value.rows.every((row) => validUsage(row) && typeof row.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.day))
    || (value.points !== undefined && (!Array.isArray(value.points) || !validTime(value.generated_at)
      || !value.points.every((row) => validUsage(row) && validTime(row.timestamp))))) {
    throw new Error("请选择本机 Codex 用量台导出的 JSON 快照。");
  }
  snapshot = value;
  snapshotMode = "snapshot";
  logDirectory = undefined;
  directoryCache = new Map();
  syncDirectoryUI();
  options("project", snapshot.rows, "project", "全部项目");
  options("model", snapshot.rows, "model", "全部模型");
  get("period").value = "0";
  get("summary-period").value = "0";
  render();
  get("status").classList.remove("error");
  get("status").textContent = "当前显示手动导入的快照 · 文件未上传 · 不会实时刷新";
}

for (const id of ["period", "model", "project", "agent", "group"]) get(id).addEventListener("change", renderHistory);
get("summary-period").addEventListener("change", renderSummary);
get("live-range").addEventListener("change", drawLive);
get("refresh").addEventListener("click", refresh);
get("live-refresh").addEventListener("change", () => {
  scheduleRefresh();
  if (!hosted || logDirectory) refresh();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && Number(get("live-refresh").value) && (!hosted || logDirectory)) refresh();
});
if (hosted) {
  const sourceMenu = get("source-menu");
  sourceMenu.addEventListener("click", (event) => {
    if (event.target.closest("button")) sourceMenu.open = false;
  });
  document.addEventListener("click", (event) => {
    if (!sourceMenu.contains(event.target)) sourceMenu.open = false;
  });
  sourceMenu.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && sourceMenu.open) {
      sourceMenu.open = false;
      sourceMenu.querySelector("summary").focus();
    }
  });
  get("toolbox-usage-sample").onclick = async () => {
    if (loading) return;
    logDirectory = undefined;
    directoryCache = new Map();
    syncDirectoryUI();
    await refresh();
  };
  get("toolbox-usage-directory").onclick = async () => {
    if (loading) return;
    try {
      if (!window.showDirectoryPicker) throw new Error("当前浏览器不支持选目录，请用 Chrome、Edge 或导入快照。");
      const directory = await window.showDirectoryPicker({ id: "projectt-codex-usage" });
      if (!await openLogDirectory(directory)) return;
      rememberedDirectory = directory;
      try {
        const { rememberDirectory } = await loadDirectoryTools();
        await rememberDirectory(directory);
      } catch {
        get("status").textContent += " · 浏览器未能保存目录";
      }
    } catch (error) {
      if (error.name === "AbortError") return;
      get("status").classList.add("error");
      get("status").textContent = error.message;
    }
  };
  get("toolbox-usage-reconnect").onclick = async () => {
    if (loading || !rememberedDirectory) return;
    try {
      if (await rememberedDirectory.requestPermission({ mode: "read" }) !== "granted") {
        throw new Error("目录仍未授权，请再次授权或重新选择目录。");
      }
      await openLogDirectory(rememberedDirectory);
    } catch (error) {
      get("status").classList.add("error");
      get("status").textContent = error.message;
    }
  };
  get("toolbox-usage-import").onclick = () => get("toolbox-usage-file").click();
  get("toolbox-usage-file").onchange = async (event) => {
    const [file] = event.target.files;
    if (!file) return;
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error("快照超过 20 MB。");
      const value = JSON.parse(await file.text());
      if (loading) throw new Error("目录正在刷新，请稍后重试。");
      importSnapshot(value);
    } catch (error) {
      get("status").classList.add("error");
      get("status").textContent = `导入失败：${error.message}`;
    } finally {
      event.target.value = "";
    }
  };
  startHosted();
} else {
  scheduleRefresh();
  refresh();
}
