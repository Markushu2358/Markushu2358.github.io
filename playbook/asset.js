const serveAction = "ProjectT.GameControlSimulator.AI.BTNodes.BT_Action_CalcServe";
const returnAction = "ProjectT.GameControlSimulator.AI.BTNodes.BT_Action_CalcReturnShot";
const ruleCondition = "ProjectT.GameControlSimulator.AI.BTNodes.BT_Condition_DirectorRule";
const selectorType = "BehaviorDesigner.Runtime.Tasks.Selector";
const sequenceType = "BehaviorDesigner.Runtime.Tasks.Sequence";
const selectorNames = { serve: "AI Playbook Serve", return: "AI Playbook Return" };
const boardActions = {
  serve: "ProjectT.GameControlSimulator.AI.BTNodes.BT_Action_PrepareServe",
  receive: "ProjectT.GameControlSimulator.AI.BTNodes.BT_Action_PrepareReceive",
  return: returnAction,
};
const intField = (name) => `Int32${name}`;

function getAssetParts(text) {
  const keyIndex = text.indexOf("JSONSerialization:");
  if (keyIndex < 0) throw new Error("未找到 BehaviorDesigner JSONSerialization 字段");
  const lineStart = text.lastIndexOf("\n", keyIndex) + 1;
  const valueStart = text.indexOf("'", keyIndex);
  const yamlFieldPrefix = text.slice(lineStart, valueStart);
  const suffixMarker = /\n\s*fieldSerializationData\s*:/g;
  suffixMarker.lastIndex = valueStart + 1;
  const suffixMatch = suffixMarker.exec(text);
  if (!suffixMatch) throw new Error("JSONSerialization 后缺少 fieldSerializationData");
  const closingQuote = text.lastIndexOf("'", suffixMatch.index);
  if (closingQuote <= valueStart) throw new Error("JSONSerialization 单引号未闭合");
  const rawJson = text.slice(valueStart + 1, closingQuote);
  const jsonText = rawJson.replace(/\r?\n[ \t]*/g, " ").replaceAll("''", "'");
  let data;
  try {
    data = JSON.parse(jsonText);
  } catch (error) {
    throw new Error(`BehaviorDesigner JSON 无法解析：${error.message}`);
  }
  return {
    data,
    prefix: text.slice(0, lineStart),
    suffix: text.slice(closingQuote + 1),
    yamlFieldPrefix,
  };
}

function childrenOf(node, expectedType) {
  if (node.Type !== expectedType || !Array.isArray(node.Children)) {
    throw new Error(`非期望节点结构：${node.Type ?? "(无类型)"}`);
  }
  return node.Children;
}

function ensureUniqueIds(data) {
  const seen = new Set();
  function visit(node) {
    if (!node || typeof node.Type !== "string" || !Number.isSafeInteger(node.ID) || node.ID < 0) {
      throw new Error("行为树节点缺少类型或有效 ID");
    }
    if (seen.has(node.ID)) throw new Error(`行为树存在重复 ID：${node.ID}`);
    seen.add(node.ID);
    if (Array.isArray(node.Children)) node.Children.forEach(visit);
  }
  visit(data.EntryTask);
  visit(data.RootTask);
  data.DetachedTasks?.forEach(visit);
  return seen;
}

function locateAction(data, actionType, stage) {
  const found = [];
  function visit(node, parent, index) {
    if (!node || typeof node !== "object") return;
    if (node.Type === selectorType && node.Name === selectorNames[stage]) {
      found.push({ node, parent, index, wrapped: true });
      return;
    }
    if (node.Type === actionType) found.push({ node, parent, index });
    if (Array.isArray(node.Children)) node.Children.forEach((child, childIndex) => visit(child, node, childIndex));
  }
  visit(data.RootTask, null, -1);
  if (found.length !== 1) throw new Error(`${actionType} 应恰好出现一次，实际 ${found.length} 次`);
  const hit = found[0];
  if (hit.parent?.Type !== sequenceType) throw new Error("Calc 动作不在可替换的顺序节点中");
  rejectDisabled(hit.node, actionType);
  if (hit.wrapped) {
    if (!Array.isArray(hit.node.Children)) throw new Error("Playbook Selector 缺少 Children");
    return hit;
  }
  return { ...hit, wrapped: false };
}

function rejectDisabled(node, label) {
  if (Object.hasOwn(node, "Disabled") || Object.hasOwn(node, "disabled")) {
    throw new Error(`${label} 含 Disabled 字段，拒绝改写`);
  }
}

function assertKeys(node, allowed, label) {
  rejectDisabled(node, label);
  const unknown = Object.keys(node).filter((key) => !allowed.has(key));
  if (unknown.length) throw new Error(`${label} 含未知字段：${unknown.join(", ")}`);
  if (!node.NodeData?.Offset || Object.keys(node.NodeData).some(key => key !== "Offset")) {
    throw new Error(`${label} 的布局含其他编辑信息，不能自动重建`);
  }
}

function readRuleNode(condition, action, stage) {
  if (condition.Type !== ruleCondition || action.Type !== (stage === "serve" ? serveAction : returnAction)) {
    throw new Error("Playbook 分支节点类型不匹配");
  }
  if (condition.Instant !== true || action.Instant !== true) throw new Error("分支动作的执行时机已改变");
  const expected = stage === "serve" ? 1 : 2;
  if (condition[intField("stage")] !== expected) throw new Error("Playbook stage 字段与 Selector 不匹配");
  const rule = {
    stage,
    goal: condition[intField("goal")],
    direction: condition[intField("direction")],
    level: condition[intField("level")],
    timing: condition[intField("timing")],
    placement: action[intField("placement")],
    spin: action[intField("spin")],
  };
  for (const key of ["score", "bounceLane", "playerLane", "bounceDepth", "playerDepth"]) {
    if (Object.hasOwn(condition, intField(key))) rule[key] = condition[intField(key)];
  }
  for (const key of ["powerPct", "recovery"]) {
    if (Object.hasOwn(action, intField(key))) rule[key] = action[intField(key)];
  }
  validateRule(rule);
  return rule;
}

function extractRules(selector, stage, fallbackType) {
  const children = childrenOf(selector, selectorType);
  assertKeys(selector, new Set(["Type", "NodeData", "ID", "Name", "Instant", "AbortTypeabortType", "Children"]), selectorNames[stage]);
  if (selector.Instant !== true || selector.AbortTypeabortType !== "None") {
    throw new Error(`${selectorNames[stage]} Selector 语义已改变`);
  }
  if (children.length < 1 || children.at(-1).Type !== fallbackType) {
    throw new Error(`${selectorNames[stage]} 缺少原 Calc 节点兜底`);
  }
  const rules = [];
  for (const sequence of children.slice(0, -1)) {
    const parts = childrenOf(sequence, sequenceType);
    assertKeys(sequence, new Set(["Type", "NodeData", "ID", "Name", "Instant", "AbortTypeabortType", "Children"]), "Playbook Sequence");
    if (sequence.Instant !== true || sequence.AbortTypeabortType !== "None") throw new Error("Playbook Sequence 语义已改变");
    if (parts.length !== 2) throw new Error("Playbook Sequence 必须恰含条件和 Calc 动作");
    assertKeys(parts[0], new Set([
      "Type", "NodeData", "ID", "Name", "Instant",
      ...["stage", "goal", "direction", "level", "timing", "score", "bounceLane", "playerLane", "bounceDepth", "playerDepth"].map(intField),
    ]), "Playbook Condition");
    assertKeys(parts[1], new Set(Object.keys(children.at(-1)).concat([
      intField("placement"), intField("spin"), intField("powerPct"), intField("recovery"),
    ])), "Playbook Calc 动作");
    rules.push(readRuleNode(parts[0], parts[1], stage));
  }
  rejectDisabled(children.at(-1), "Playbook fallback");
  return rules;
}

export function parseAsset(text) {
  const { data, prefix, suffix, yamlFieldPrefix } = getAssetParts(text);
  if (!/^\s*m_Script: .*guid: b23f08d2ae4cba14087c1ed36193d82b,/m.test(prefix)
    || !/^\s*Version: 1\.7\.13\s*$/m.test(suffix)) throw new Error("仅支持本项目 Behavior Designer 1.7.13 外部行为树");
  if (!data.EntryTask || !data.RootTask) throw new Error("BehaviorDesigner 入口或根节点缺失");
  ensureUniqueIds(data);
  const serve = locateAction(data, serveAction, "serve");
  const returning = locateAction(data, returnAction, "return");
  const rules = [];
  if (serve.wrapped) {
    rules.push(...extractRules(serve.node, "serve", serveAction));
  }
  if (returning.wrapped) {
    rules.push(...extractRules(returning.node, "return", returnAction));
  }
  return {
    rules,
    data,
    yamlPrefix: prefix,
    yamlSuffix: suffix,
    yamlFieldPrefix,
    originalText: text,
    wrappersPresent: serve.wrapped || returning.wrapped,
    serveWrapped: serve.wrapped,
    returnWrapped: returning.wrapped,
  };
}

const fields = {
  goal: [0, 1, 2],
  direction: [0, 1, 2],
  timing: [0, 1, 2],
  spin: [0, 1, 2, 3],
  score: [0, 1, 2, 3],
  bounceLane: [0, 1, 2, 3],
  playerLane: [0, 1, 2, 3],
  bounceDepth: [0, 1, 2],
  playerDepth: [0, 1, 2],
  recovery: [0, 1, 2, 3, 4],
};

function validateRule(rule) {
  if (!rule || !["serve", "return"].includes(rule.stage)) throw new Error("rule.stage 必须为 serve 或 return");
  for (const key of ["goal", "direction", "level", "timing", "placement", "spin"]) {
    if (!Number.isInteger(rule[key]) || rule[key] < 0) throw new Error(`rule.${key} 必须为非负整数`);
  }
  const maxPlacement = rule.stage === "serve" ? 2 : 9;
  if (rule.placement > maxPlacement) throw new Error(`rule.placement 超出 ${rule.stage} 阶段允许范围`);
  for (const [key, values] of Object.entries(fields)) {
    if (!Object.hasOwn(rule, key)) continue;
    if (!Number.isInteger(rule[key]) || !values.includes(rule[key])) throw new Error(`rule.${key} 超出允许范围`);
  }
  if (Object.hasOwn(rule, "powerPct")
    && (!Number.isInteger(rule.powerPct) || (rule.powerPct !== 0 && (rule.powerPct < 50 || rule.powerPct > 150)))) {
    throw new Error("rule.powerPct 必须为 0 或 50..150 的整数");
  }
  if (rule.stage === "serve" && ["bounceLane", "bounceDepth"].some(key => Object.hasOwn(rule, key) && rule[key] !== 0)) {
    throw new Error("发球规则的 bounceLane 和 bounceDepth 必须为 0");
  }
}

function nodeData(offset) {
  return { Offset: `(${offset[0]},${offset[1]})` };
}

function buildNode(type, id, name, offset, extra = {}) {
  return { Type: type, NodeData: nodeData(offset), ID: id, Name: name, Instant: true, ...extra };
}

function buildSelector(stage, rules, fallback, selectorOffset, nextId) {
  const name = selectorNames[stage];
  const stageRules = rules.filter((rule) => rule.stage === stage);
  if (stageRules.length === 0) return structuredClone(fallback);
  const branchX = index => (index - stageRules.length / 2) * 440;
  const children = stageRules.map((rule, index) => {
    const conditionFields = {
      [intField("stage")]: stage === "serve" ? 1 : 2,
      [intField("goal")]: rule.goal,
      [intField("direction")]: rule.direction,
      [intField("level")]: rule.level,
      [intField("timing")]: rule.timing,
    };
    for (const key of ["score", "bounceLane", "playerLane", "bounceDepth", "playerDepth"]) {
      if (Object.hasOwn(rule, key)) conditionFields[intField(key)] = rule[key];
    }
    const condition = buildNode(ruleCondition, nextId(), "BT Condition Director Rule", [-105, 145], conditionFields);
    const action = {
      ...structuredClone(fallback),
      ID: nextId(),
      NodeData: nodeData([105, 145]),
      [intField("placement")]: rule.placement,
      [intField("spin")]: rule.spin,
    };
    for (const key of ["powerPct", "recovery"]) {
      if (Object.hasOwn(rule, key)) action[intField(key)] = rule[key];
      else delete action[intField(key)];
    }
    return buildNode(sequenceType, nextId(), "Sequence", [branchX(index), 155], {
      AbortTypeabortType: "None",
      Children: [condition, action],
    });
  });
  const last = structuredClone(fallback);
  last.NodeData.Offset = nodeData([branchX(stageRules.length), 155]).Offset;
  children.push(last);
  return buildNode(selectorType, nextId(), name, selectorOffset, {
    AbortTypeabortType: "None",
    Children: children,
  });
}

function parseOffset(value) {
  const match = /^\((-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)\)$/.exec(value);
  if (!match) throw new Error(`无法解析 BehaviorDesigner Offset：${value}`);
  return [Number(match[1]), Number(match[2])];
}

function unwrappedFallback(location) {
  const fallback = structuredClone(location.wrapped ? location.node.Children.at(-1) : location.node);
  if (location.wrapped) fallback.NodeData.Offset = location.node.NodeData.Offset;
  return fallback;
}

export function buildAsset(parsed, rules) {
  if (!parsed?.data || !Array.isArray(rules)) throw new Error("buildAsset 需要 parseAsset 结果和 rules 数组");
  rules.forEach(validateRule);
  const byStage = (items) => ["serve", "return"].flatMap((stage) => items.filter((rule) => rule.stage === stage));
  if (JSON.stringify(byStage(parsed.rules)) === JSON.stringify(byStage(rules)) && (!parsed.wrappersPresent || rules.length > 0)) {
    return parsed.originalText;
  }
  const data = structuredClone(parsed.data);
  const serve = locateAction(data, serveAction, "serve");
  const returning = locateAction(data, returnAction, "return");
  const serveFallback = unwrappedFallback(serve);
  const returnFallback = unwrappedFallback(returning);
  serve.parent.Children[serve.index] = serveFallback;
  returning.parent.Children[returning.index] = returnFallback;
  let id = Math.max(...ensureUniqueIds(data)) + 1;
  const nextId = () => id++;
  const serveOffset = parseOffset(serve.node.NodeData?.Offset);
  const returnOffset = parseOffset(returning.node.NodeData?.Offset);
  const replacements = [
    [serve, buildSelector("serve", rules, serveFallback, serveOffset, nextId)],
    [returning, buildSelector("return", rules, returnFallback, returnOffset, nextId)],
  ];
  for (const [location, replacement] of replacements) {
    location.parent.Children[location.index] = replacement;
  }
  ensureUniqueIds(data);
  const json = JSON.stringify(data).replaceAll("'", "''");
  return `${parsed.yamlPrefix}${parsed.yamlFieldPrefix}'${json}'${parsed.yamlSuffix}`;
}

function locateBoardActions(data) {
  const found = Object.fromEntries(Object.keys(boardActions).map(stage => [stage, []]));
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (node.Type === selectorType && Object.values(selectorNames).includes(node.Name)) {
      if (!Array.isArray(node.Children) || !node.Children.length) {
        throw new Error(`${node.Name} 缺少原 Calc 节点兜底`);
      }
      visit(node.Children.at(-1));
      return;
    }
    for (const [stage, type] of Object.entries(boardActions)) {
      if (node.Type === type) found[stage].push(node);
    }
    if (Array.isArray(node.Children)) node.Children.forEach(visit);
  }
  visit(data.RootTask);
  for (const [stage, nodes] of Object.entries(found)) {
    if (nodes.length !== 1) throw new Error(`${stage} 阶段动作节点应恰好出现一次，实际 ${nodes.length} 次`);
  }
  return Object.fromEntries(Object.entries(found).map(([stage, nodes]) => [stage, nodes[0]]));
}

function readBoardJson(node, stage) {
  const value = node.StringboardJson;
  if (value == null || value === "") return null;
  if (typeof value !== "string") throw new Error(`${stage} 的 StringboardJson 必须为字符串`);
  let board;
  try {
    board = JSON.parse(value);
  } catch (error) {
    throw new Error(`${stage} 的 StringboardJson 无法解析：${error.message}`);
  }
  if (!board || typeof board !== "object" || Array.isArray(board)) {
    throw new Error(`${stage} 的画板数据必须是对象`);
  }
  return board;
}

function validateStageRules(rules, stage, version) {
  if (!Array.isArray(rules)) throw new Error(`${stage} 的 rules 必须是数组`);
  for (const rule of rules) {
    if (!rule || typeof rule !== "object" || Array.isArray(rule) || rule.stage !== stage) {
      throw new Error(`${stage} 的 rules 必须是阶段匹配的对象数组`);
    }
    if (version === 2 && (rule.playerCells?.length || rule.bounceCells?.length)) {
      throw new Error(`${stage} 多格条件必须使用画板版本 3`);
    }
  }
}

export function parseBoard(text) {
  const legacyParsed = parseAsset(text);
  const nodes = locateBoardActions(legacyParsed.data);
  const payloads = Object.entries(nodes).map(([stage, node]) => [stage, readBoardJson(node, stage)]);
  const presentPayloads = payloads.filter(([, board]) => board !== null);
  const legacyRules = legacyParsed.rules;
  if (legacyRules.length && presentPayloads.length) {
    throw new Error(`行为树同时含旧 Selector 规则和 v${presentPayloads[0][1].version} 画板规则，拒绝自动合并`);
  }
  const versions = new Set(presentPayloads.map(([, board]) => board.version));
  if ([...versions].some(version => ![2, 3, 4].includes(version)) || (versions.has(4) && versions.size > 1)) {
    throw new Error("画板版本未知，或球风树混入了旧版阶段");
  }
  const version = versions.values().next().value;
  let boardRules = [];
  let styles = null;
  let fixedStyleId = "";
  if (version === 4) {
    if (presentPayloads.length !== Object.keys(nodes).length) {
      throw new Error("v4 必须在三个阶段都保存 StringboardJson");
    }
    let referenceStyles = null;
    let referenceFixedStyleId;
    const styleRulesById = new Map();
    for (const [stage, board] of presentPayloads) {
      const unknown = Object.keys(board).filter(key => !["version", "fixedStyleId", "styles"].includes(key));
      if (unknown.length) throw new Error(`${stage} 的 StringboardJson 含未知字段：${unknown.join(", ")}`);
      if (typeof board.fixedStyleId !== "string" || !Array.isArray(board.styles) || !board.styles.length) {
        throw new Error(`${stage} 的 v4 画板缺少 fixedStyleId 或 styles`);
      }
      if (referenceFixedStyleId !== undefined && board.fixedStyleId !== referenceFixedStyleId) {
        throw new Error("三个阶段的 fixedStyleId 不一致");
      }
      referenceFixedStyleId = board.fixedStyleId;
      const identities = [];
      const stageIds = new Set();
      for (const style of board.styles) {
        if (!style || typeof style !== "object" || Array.isArray(style)) throw new Error(`${stage} 的球风必须是对象`);
        const extra = Object.keys(style).filter(key => !["id", "name", "count", "rules"].includes(key));
        if (extra.length) throw new Error(`${stage} 的球风含未知字段：${extra.join(", ")}`);
        if (typeof style.id !== "string" || !style.id.trim() || typeof style.name !== "string"
          || !Number.isSafeInteger(style.count) || style.count < 0 || stageIds.has(style.id)) {
          throw new Error(`${stage} 的球风元数据无效或 id 重复`);
        }
        stageIds.add(style.id);
        validateStageRules(style.rules, stage, 4);
        identities.push({ id: style.id, name: style.name, count: style.count });
        if (!styleRulesById.has(style.id)) styleRulesById.set(style.id, []);
        styleRulesById.get(style.id).push(...style.rules);
      }
      if (referenceStyles && JSON.stringify(identities) !== JSON.stringify(referenceStyles)) {
        throw new Error("三个阶段的球风元数据不一致");
      }
      referenceStyles = identities;
    }
    styles = referenceStyles.map(({ id, name, count }) => {
      const rules = styleRulesById.get(id);
      if (rules.length !== count) throw new Error(`球风 ${name} 的 count 与全阶段规则数不符`);
      return { id, name, rules };
    });
    validateStyles(styles, referenceFixedStyleId);
    fixedStyleId = referenceFixedStyleId;
    boardRules = styles.flatMap(style => style.rules);
  } else if (version === 2 || version === 3) {
    for (const [stage, board] of presentPayloads) {
      const unknown = Object.keys(board).filter(key => key !== "version" && key !== "rules");
      if (unknown.length) throw new Error(`${stage} 的 StringboardJson 含未知字段：${unknown.join(", ")}`);
      validateStageRules(board.rules, stage, board.version);
      if (board.rules.length > 512) throw new Error(`${stage} 阶段规则超过 512 条`);
      boardRules.push(...board.rules);
    }
  }
  if (boardRules.length > 512) throw new Error("画板规则超过 512 条");
  return {
    ...legacyParsed,
    rules: boardRules,
    styles,
    fixedStyleId,
    legacyRules,
    legacyParsed,
    boardRulesPresent: presentPayloads.length > 0,
  };
}

export function validateStyles(styles, fixedStyleId = "") {
  if (!Array.isArray(styles) || styles.length < 1) throw new Error("至少需要一个球风");
  if (styles.length > 512) throw new Error("每份树最多 512 个球风");
  if (typeof fixedStyleId !== "string") throw new Error("fixedStyleId 必须是字符串");
  const ids = new Set();
  const names = new Set();
  const ruleIds = new Set();
  let total = 0;
  for (const style of styles) {
    if (!style || typeof style !== "object" || Array.isArray(style)
      || typeof style.id !== "string" || !style.id.trim() || ids.has(style.id)) {
      throw new Error("球风 id 必须稳定、非空且唯一");
    }
    ids.add(style.id);
    if (typeof style.name !== "string" || !style.name.trim() || style.name.length > 30 || style.name !== style.name.trim()) {
      throw new Error("球风名称须为 1 至 30 个字符，首尾不能有空格");
    }
    const normalizedName = style.name.trim();
    if (names.has(normalizedName)) throw new Error(`球风名字重复：${normalizedName}`);
    names.add(normalizedName);
    if (!Array.isArray(style.rules)) throw new Error(`球风 ${style.id} 的 rules 必须是数组`);
    total += style.rules.length;
    for (const rule of style.rules) {
      if (!rule || !Object.hasOwn(boardActions, rule.stage)) throw new Error("球风规则必须属于发球、接发或回击阶段");
      if (typeof rule.id !== "string" || !rule.id.trim() || ruleIds.has(rule.id)) {
        throw new Error("规则 id 必须稳定、非空且全树唯一");
      }
      ruleIds.add(rule.id);
    }
  }
  if (total > 512) throw new Error("全树规则超过 512 条");
  if (fixedStyleId && !ids.has(fixedStyleId)) throw new Error(`指定球风不存在：${fixedStyleId}`);
  return true;
}

export function buildBoard(parsed, rules) {
  if (!parsed?.data || !Array.isArray(rules)) {
    throw new Error("buildBoard 需要 parseBoard 结果和 rules 数组");
  }
  if (parsed.styles) {
    throw new Error("v4 球风数据须使用 buildStyleBoard 保存");
  }
  if (rules.length > 512) throw new Error("画板规则超过 512 条");
  for (const rule of rules) {
    if (!rule || typeof rule !== "object" || Array.isArray(rule)
      || !Object.hasOwn(boardActions, rule.stage)) {
      throw new Error("规则必须是阶段为 serve、receive 或 return 的对象");
    }
  }
  if (parsed.originalText && JSON.stringify(parsed.rules) === JSON.stringify(rules)
    && !parsed.legacyRules?.length) {
    return parsed.originalText;
  }

  let base = parsed;
  if (parsed.legacyRules?.length) {
    const unwrappedText = buildAsset(parsed.legacyParsed, []);
    base = parseAsset(unwrappedText);
  }
  const data = structuredClone(base.data);
  const outputNodes = locateBoardActions(data);
  for (const [stage, node] of Object.entries(outputNodes)) {
    const stageRules = rules.filter(rule => rule.stage === stage);
    const version=stageRules.some(rule=>rule.playerCells?.length || rule.bounceCells?.length) ? 3 : 2;
    if (stageRules.length) node.StringboardJson = JSON.stringify({ version, rules: stageRules });
    else delete node.StringboardJson;
  }
  ensureUniqueIds(data);
  const json = JSON.stringify(data).replaceAll("'", "''");
  return `${base.yamlPrefix}${base.yamlFieldPrefix}'${json}'${base.yamlSuffix}`;
}

export function buildStyleBoard(parsed, styles, fixedStyleId = "") {
  if (!parsed?.data) throw new Error("buildStyleBoard 需要 parseBoard 结果");
  validateStyles(styles, fixedStyleId);
  if (styles.length === 1 && styles[0].id === "default" && styles[0].name === "默认球风" && !fixedStyleId) {
    return buildBoard(parsed.styles ? {...parsed, styles:null, originalText:null} : parsed, styles[0].rules);
  }
  let base = parsed;
  if (parsed.legacyRules?.length) {
    const unwrappedText = buildAsset(parsed.legacyParsed, []);
    base = parseAsset(unwrappedText);
  }
  const data = structuredClone(base.data);
  const outputNodes = locateBoardActions(data);
  for (const [stage, node] of Object.entries(outputNodes)) {
    const stageStyles = styles.map(style => ({
      id: style.id,
      name: style.name,
      count: style.rules.length,
      rules: style.rules.filter(rule => rule.stage === stage),
    }));
    node.StringboardJson = JSON.stringify({ version: 4, fixedStyleId, styles: stageStyles });
  }
  ensureUniqueIds(data);
  const json = JSON.stringify(data).replaceAll("'", "''");
  return `${base.yamlPrefix}${base.yamlFieldPrefix}'${json}'${base.yamlSuffix}`;
}
