const fail = (message) => {
  throw new Error(message);
};

const isInteger = (value) => Number.isSafeInteger(value);

export function simulate(config, input) {
  if (!config || typeof config !== "object") fail("配置必须是对象");
  for (const key of ["options", "flows", "levels", "constants"]) {
    if (!Array.isArray(config[key])) fail(`配置 ${key} 必须是数组`);
  }
  if (!input || typeof input !== "object") fail("输入必须是对象");

  const {
    option,
    player,
    bot,
    extended,
    matchPoint,
    k: requestedK,
    opportunity,
  } = input;
  if (!isInteger(option) || option <= 0) fail("option 必须是正整数");
  if (!isInteger(player) || player < 0) fail("player 必须是非负整数");
  if (!isInteger(bot) || bot < 0) fail("bot 必须是非负整数");
  if (!isInteger(extended) || extended < 0) fail("extended 必须是非负整数");
  if (typeof matchPoint !== "boolean") fail("matchPoint 必须是布尔值");
  if (requestedK !== null && !isInteger(requestedK)) fail("k 必须是整数或 null");
  if (!isInteger(opportunity) || opportunity < 1) fail("opportunity 必须是正整数");

  const selectedOption = config.options.find((row) => row?.id === option);
  if (!selectedOption) fail("找不到指定 option");
  if (selectedOption.player_result !== 0 && selectedOption.player_result !== 1) {
    fail("option.player_result 必须是 0 或 1");
  }

  const stages = config.flows
    .filter((row) => row?.flow_id === option)
    .slice()
    .sort((a, b) => a.seq - b.seq);
  if (stages.length === 0) fail("找不到 option 对应的 flow");
  if (
    stages[0].total_points !== 0 ||
    stages.some((stage, index) =>
      !isInteger(stage.seq) ||
      !isInteger(stage.total_points) ||
      !isInteger(stage.target_diff) ||
      (index > 0 &&
        (stage.seq <= stages[index - 1].seq ||
          stage.total_points <= stages[index - 1].total_points)),
    )
  ) {
    fail("flow 阶段配置无效");
  }
  if (Math.sign(stages.at(-1).target_diff) !== (selectedOption.player_result ? 1 : -1)) {
    fail("flow 末阶段目标与 option 结果不一致");
  }

  const exitConfig = config.constants.find((row) => row?.id === 2);
  const extendedLimit = Number(exitConfig?.value);
  if (!Number.isSafeInteger(extendedLimit) || extendedLimit <= 0) {
    fail("常量 id=2 必须是正整数");
  }

  const levels = config.levels.slice();
  if (
    levels.length === 0 ||
    levels.some(
      (level) =>
        !isInteger(level?.id) ||
        level.id <= 0 ||
        !isInteger(level.priority) ||
        !isInteger(level.k_min) ||
        level.k_min <= 0 ||
        !isInteger(level.k_max) ||
        level.k_max < level.k_min ||
        !isInteger(level.max_score_min) ||
        (level.deviation_min !== undefined &&
          level.deviation_min !== null &&
          !isInteger(level.deviation_min)),
    ) ||
    new Set(levels.map((level) => level.id)).size !== levels.length
  ) {
    fail("紧迫档位配置无效");
  }
  levels.sort((a, b) => a.priority - b.priority || a.id - b.id);

  const totalPoints = player + bot;
  let targetDiff = stages[0].target_diff;
  for (const stage of stages) {
    if (totalPoints >= stage.total_points) targetDiff = stage.target_diff;
    else break;
  }

  const finishing = extended >= extendedLimit;
  const scoreDiff = player - bot;
  const deviation = Math.abs(scoreDiff - targetDiff);
  const currentPlayerResult = finishing
    ? 1 - selectedOption.player_result
    : selectedOption.player_result;
  const goal = currentPlayerResult === 1 ? 2 : 1;
  let direction;
  let reason;

  if (finishing || matchPoint || scoreDiff === targetDiff) {
    direction = currentPlayerResult === 1 ? 2 : 1;
    reason = finishing
      ? "达到延长上限，按翻转目标收尾"
      : matchPoint
        ? "赛点按本场目标定向"
        : "分差命中阶段目标";
  } else if (scoreDiff < targetDiff) {
    direction = 2;
    reason = "玩家分差低于阶段目标，让分追近";
  } else {
    direction = 1;
    reason = "玩家分差高于阶段目标，AI 争分";
  }

  const level = levels.find(
    (row) =>
      (!finishing &&
        row.deviation_min !== undefined &&
        row.deviation_min !== null &&
        deviation >= row.deviation_min) ||
      Math.max(player, bot) >= row.max_score_min,
  );
  if (!level) fail("当前比分没有命中紧迫档位");

  const k = Math.max(level.k_min, Math.min(level.k_max, requestedK ?? level.k_min));
  return {
    goal,
    score: bot > player ? 1 : bot === player ? 2 : 3,
    direction,
    level: level.id,
    timing: opportunity >= k ? 2 : 1,
    k,
    targetDiff,
    scoreDiff,
    deviation,
    finishing,
    reason,
  };
}
