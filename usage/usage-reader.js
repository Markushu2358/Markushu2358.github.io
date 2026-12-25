const keys = {
  input: "input_tokens",
  cached: "cached_input_tokens",
  output: "output_tokens",
  reasoning: "reasoning_output_tokens",
};
const fields = Object.keys(keys);
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const counts = (value) => Object.fromEntries(fields.map((name) => {
  const amount = value?.[keys[name]];
  return [name, Number.isSafeInteger(amount) && amount > 0 ? amount : 0];
}));
const string = (value) => String(value || "");
const total = (usage) => usage.input + usage.output;
const localDay = (date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()]
  .map((part) => String(part).padStart(2, "0")).join("-");

export async function* rolloutFiles(directory) {
  const pending = [];
  for (const folder of ["sessions", "archived_sessions"]) {
    try { pending.push([folder, await directory.getDirectoryHandle(folder)]); }
    catch (error) { if (error.name !== "NotFoundError") throw error; }
  }
  if (!pending.length) throw new Error("找不到 sessions 或 archived_sessions，请选择 .codex 或自定义的 Codex 数据目录。");
  while (pending.length) {
    const [prefix, folder] = pending.pop();
    for await (const child of folder.values()) {
      const key = `${prefix}/${child.name}`;
      if (child.kind === "directory") pending.push([key, child]);
      else if (/^rollout-.*\.jsonl$/.test(child.name)) {
        try { yield { key, file: await child.getFile() }; }
        catch (error) { if (error.name !== "NotFoundError") throw error; }
      }
    }
  }
}

async function directoryStore(mode, operation) {
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open("projectt-toolbox-usage", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("preferences");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction("preferences", mode);
      const request = operation(transaction.objectStore("preferences"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export const readRememberedDirectory = () => directoryStore("readonly", (store) => store.get("directory"));
export const rememberDirectory = (directory) => directoryStore("readwrite", (store) => store.put(directory, "directory"));

async function readRecords(file) {
  const records = [];
  function read(line) {
    let record;
    try { record = JSON.parse(line); } catch { return; }
    if (!isObject(record)) return;
    if (["session_meta", "turn_context", "token_usage_record"].includes(record.type)
      || (record.type === "event_msg" && record.payload?.type === "token_count")) {
      records.push({ type: record.type, timestamp: record.timestamp, payload: record.payload });
    }
  }
  let carry = "";
  for await (const chunk of file.stream().pipeThrough(new TextDecoderStream())) {
    const lines = (carry + chunk).split("\n");
    carry = lines.pop();
    for (const line of lines) read(line);
  }
  if (carry) read(carry);
  return records;
}

export async function scanUsage(files, now = Date.now(), cache = new Map()) {
  const sessions = new Map();
  const present = new Set();
  let scanned = 0;
  let skipped = 0;
  for await (const entry of files) {
    const { key, file = entry } = entry;
    if (key !== undefined) present.add(key);
    let records;
    try {
      const cached = cache.get(key);
      if (cached?.mtime === file.lastModified && cached.size === file.size) {
        records = cached.records;
      } else {
        records = await readRecords(file);
        if (key !== undefined) cache.set(key, { mtime: file.lastModified, size: file.size, records });
      }
    }
    catch (error) {
      if (!["NotFoundError", "NotReadableError"].includes(error.name)) throw error;
      skipped++;
      continue;
    }
    if (!records.length) {
      skipped++;
      continue;
    }
    scanned++;
    const info = records.find(({ type, payload }) => type === "session_meta" && isObject(payload))?.payload ?? {};
    const session = string(info.id || file.name.slice(8, -6));
    if (!sessions.has(session)) sessions.set(session, []);
    sessions.get(session).push({ info, records, mtime: file.lastModified });
  }
  for (const key of cache.keys()) if (!present.has(key)) cache.delete(key);
  const rows = new Map();
  const points = [];
  const seen = new Set();
  const sources = [...sessions].flatMap(([session, copies]) =>
    copies.sort((left, right) => right.records.length - left.records.length || right.mtime - left.mtime)
      .map((copy, index) => ({ ...copy, session, supplemental: index > 0 })));
  for (const { session, supplemental, info, records, mtime } of sources) {
    const parent = string(info.parent_thread_id || info.source?.subagent?.thread_spawn?.parent_thread_id);
    const provider = string(info.model_provider);
    let project = string(info.cwd);
    let model = string(info.model);
    let previous = counts();
    const modern = supplemental || records.some(({ type, payload }) => type === "token_usage_record"
      && (isObject(payload?.usage) || isObject(payload?.thread_token_usage)));
    for (const { type, timestamp, payload } of records) {
      if (!isObject(payload)) {
        skipped++;
        continue;
      }
      if (type === "turn_context") {
        model = string(payload.model || model);
        project = string(payload.cwd || project);
        continue;
      }
      let perResponse;
      let cumulative;
      if (modern && type === "token_usage_record") {
        if (string(payload.thread_id || session) !== session) continue;
        const response = string(payload.response_id);
        if (supplemental && (!response || !isObject(payload.usage))) continue;
        if (response && seen.has(response)) continue;
        if (response) seen.add(response);
        perResponse = payload.usage;
        cumulative = payload.thread_token_usage;
      } else if (!modern && type === "event_msg" && isObject(payload.info)) {
        cumulative = payload.info.total_token_usage;
        if (!isObject(cumulative)) perResponse = payload.info.last_token_usage;
      } else continue;
      let delta = counts(perResponse);
      if (isObject(cumulative)) {
        const current = counts(cumulative);
        if (!isObject(perResponse)) {
          delta = total(current) < total(previous) ? { ...current } :
            Object.fromEntries(fields.map((name) => [name, Math.max(0, current[name] - previous[name])]));
        }
        previous = current;
      }
      delta.cached = Math.min(delta.cached, delta.input);
      delta.reasoning = Math.min(delta.reasoning, delta.output);
      if (!fields.some((name) => delta[name])) continue;
      const time = Date.parse(timestamp);
      const day = localDay(new Date(Number.isFinite(time) ? time : mtime));
      const metadata = { model: string(payload.model || model || "unknown"), provider, session, parent, project };
      const key = JSON.stringify([day, ...Object.values(metadata)]);
      if (!rows.has(key)) rows.set(key, { day, ...metadata, ...counts(), long_context: { input: 0, cached: 0, output: 0 } });
      const row = rows.get(key);
      for (const name of fields) row[name] += delta[name];
      if (delta.input > 272000) {
        for (const name of Object.keys(row.long_context)) row.long_context[name] += delta[name];
      }
      if (time >= now - 86400000 && time <= now) points.push({ timestamp: time, ...metadata, ...delta });
    }
  }
  points.sort((left, right) => left.timestamp - right.timestamp);
  return { rows: [...rows.values()], points, generated_at: now, scanned, skipped };
}
