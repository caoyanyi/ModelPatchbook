export const version = "1.2.27";
export const identity = [
  "assistant",
  "backend",
  "backendVersion",
  "modelId",
  "os",
  "launch",
  "config",
  "quantization",
  "context",
  "scenario",
  "judge",
];
export const layers = ["chat", "tool", "assistantResult"];
export const labels = {
  assistant: "OpenCode",
  backend: "后端",
  backendVersion: "后端版本",
  modelId: "模型 ID",
  os: "系统",
  launch: "启动方式",
  config: "配置来源",
  quantization: "量化 / 精度",
  context: "上下文",
  scenario: "用例",
  judge: "判定器",
  chat: "短答",
  tool: "流式工具",
  assistantResult: "助手读取",
};
export const states = {
  pass: "通过",
  fail: "失败",
  skip: "未执行",
  unknown: "证据不足",
};
export const known = (x) => x != null && x !== "" && x !== "unknown";
export function compare(a, b, keys = identity) {
  return keys.filter((k) => !known(a[k]) || !known(b[k]) || a[k] !== b[k]);
}
export function search(cases, query) {
  const words = (query.q || "").trim().toLowerCase().split(/\s+/);
  const keys = identity.filter((k) => known(query[k]));
  return cases
    .filter((c) =>
      words.every((word) =>
        [c.id, c.modelId, c.backend, c.title, c.symptom, c.code, c.category]
          .join(" ")
          .toLowerCase()
          .includes(word),
      ),
    )
    .map((c) => {
      const diff = compare(c, query, keys);
      return {
        c,
        diff,
        exact: keys.length === identity.length && !diff.length,
      };
    })
    .sort(
      (a, b) =>
        a.diff.length - b.diff.length ||
        Number(b.c.status === "争议") - Number(a.c.status === "争议"),
    );
}
function passed(r) {
  return !r.counter && layers.every((key) => r[key] === "pass");
}
export function evidence(c, runs, review, now = Date.now()) {
  const history = runs
    .filter((r) => r.caseId === c.id && r.verified)
    .sort((a, b) => a.at.localeCompare(b.at));
  const reviewed =
    review?.caseId === c.id &&
    review.approved &&
    !history.some(
      (r) => r.person === review.reviewer && review.runs.includes(r.runId),
    );
  // Same-day attempts retain their append order.
  const lastCounter = history.findLastIndex((r) => r.counter);
  const conflict = history.some(
    (r) =>
      r.counter &&
      !(
        reviewed &&
        review.resolution &&
        review.resolved.includes(r.runId) &&
        r.at <= review.at
      ),
  );
  if (
    conflict ||
    (lastCounter >= 0 &&
      !history
        .slice(lastCounter + 1)
        .some(
          (r) =>
            passed(r) && r.at <= review.at && review.runs.includes(r.runId),
        ))
  )
    return "争议";
  const date = reviewed ? review.at : c.date;
  if (date && now - Date.parse(date) > 30 * 86400000) return "待复测";
  const streak = new Map();
  for (const r of history) {
    if (!r.person) continue;
    streak.set(r.person, passed(r) ? (streak.get(r.person) || 0) + 1 : 0);
  }
  if (compare(c, c).length || !c.date) return "仅参考";
  const counts = [...streak.values()];
  if (
    reviewed &&
    review.at <= new Date(now).toISOString().slice(0, 10) &&
    history.every((r) => r.at <= review.at && review.runs.includes(r.runId)) &&
    counts.filter((n) => n >= 3).length >= 2
  )
    return "已推荐";
  return counts.filter(Boolean).length >= 2 ? "已复现" : "仅本机";
}
