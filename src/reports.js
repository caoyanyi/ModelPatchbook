import { Problem, changes, profile } from "./profile.js";
import { layers, states, version } from "./catalog.js";
import schema from "../schemas/report.json" with { type: "json" };
const reject = () => {
  throw new Problem(
    "仅支持 ModelPatchbook v1 结构化报告，请改为手填 / Unsupported report",
  );
};
export function validDay(s) {
  return (
    typeof s === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().startsWith(s)
  );
}
export function consistent(run) {
  return (
    ((run.tool !== "pass" && run.tool !== "fail") || run.chat === "pass") &&
    ((run.assistantResult !== "pass" && run.assistantResult !== "fail") ||
      (run.chat === "pass" && run.tool === "pass"))
  );
}
export function importReport(r) {
  if (
    !r ||
    typeof r !== "object" ||
    !schema.required.every((k) => Object.hasOwn(r, k)) ||
    !validDay(r.date)
  )
    reject();
  for (const [k, v] of Object.entries(r)) {
    if (!Object.hasOwn(schema.properties, k)) reject();
    const rule = schema.properties[k];
    if (
      ("const" in rule && rule.const !== v) ||
      (rule.enum && !rule.enum.includes(v))
    )
      reject();
  }
  if (
    !consistent(r) ||
    (r.scenario !== "read-v1" &&
      r.assistantResult &&
      r.assistantResult !== "skip")
  )
    reject();
  return {
    ...r,
    ...Object.fromEntries(layers.map((k) => [k, r[k] ?? "skip"])),
    code: r.code ?? "UNKNOWN",
  };
}
export function redact(record) {
  if (
    record?.schemaVersion !== 1 ||
    typeof record.at !== "string" ||
    !record.result
  )
    reject();
  const { chat, tool, assistantResult, code } = record.result;
  return importReport({
    kind: "ModelPatchbook",
    schemaVersion: 1,
    source: "local-cli",
    model: "local-01",
    date: record.at.slice(0, 10),
    scenario: record.scenario,
    judge: record.judge,
    chat,
    tool,
    assistantResult,
    code,
  });
}
export function history(records) {
  let before,
    streak = 0,
    attempt = 0;
  const seen = new Set();
  return records.map((r) => {
    const report = redact(r);
    if (
      !r.profile ||
      r.environment?.assistant !== version ||
      !r.runId ||
      seen.has(r.runId) ||
      !Number.isFinite(Date.parse(r.at)) ||
      (before && r.at <= before.at)
    )
      reject();
    seen.add(r.runId);
    profile(r.profile);
    const fields = before
      ? [
          ...changes(before.profile, r.profile),
          ...changes(before.environment, r.environment, "environment"),
          ...changes(before.scenario, r.scenario, "scenario"),
        ].map((c) => c.field)
      : [];
    if (fields.length) {
      attempt = 0;
      streak = 0;
    }
    const outcome = layers.map((k) => report[k]);
    streak = report.assistantResult === "pass" ? streak + 1 : 0;
    const recovered = before
      ? layers.filter(
          (k) => before.result[k] === "fail" && report[k] === "pass",
        )
      : [];
    before = r;
    return {
      date: report.date,
      attempt: ++attempt,
      changed: fields,
      recovered,
      streak,
      outcome,
    };
  });
}
