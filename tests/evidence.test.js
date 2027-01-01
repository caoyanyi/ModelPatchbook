import test from "node:test";
import assert from "node:assert/strict";
import { evidence, search } from "../src/catalog.js";
import { history, redact, importReport } from "../src/reports.js";
import { validate } from "../src/validate.js";
import cases from "../data/cases.json" with { type: "json" };
import profile from "../examples/ollama.json" with { type: "json" };
import sample from "../submissions/example.json" with { type: "json" };
const c = { ...cases[0], date: "2026-01-01" };
const success = { chat: "pass", tool: "pass", assistantResult: "pass" };
const runs = Array.from({ length: 6 }, (_, i) => ({
  schemaVersion: 1,
  person: (i % 2) + 1,
  runId: i + 1,
  at: c.date,
  caseId: c.id,
  verified: true,
  consent: true,
  sourcePR: 1,
  counter: false,
  ...success,
}));
const review = {
  schemaVersion: 1,
  caseId: c.id,
  at: c.date,
  approved: true,
  resolved: [],
  resolution: "",
  runs: runs.map((r) => r.runId),
  reviewer: 3,
  sourcePR: 1,
};
test("review and expiry are independent from passing counts", () => {
  const now = Date.parse(c.date) + 30 * 86400000;
  const status = (rows, record = review) => evidence(c, rows, record, now);
  validate([c], runs, [review]);
  assert.equal(status(runs), "已推荐");
  assert.equal(status(runs, null), "已复现");
  assert.equal(status(runs.map((r) => ({ ...r, person: 1 }))), "仅本机");
  assert.equal(
    status(runs.map((r) => ({ ...r, assistantResult: "skip" }))),
    "仅本机",
  );
  assert.equal(evidence({ ...c, context: null }, runs, review, now), "仅参考");
  assert.equal(evidence(c, runs, review, now + 86400000), "待复测");
  const conflict = {
    ...runs[0],
    runId: 7,
    counter: true,
    assistantResult: "fail",
  };
  assert.equal(
    evidence(c, [...runs, conflict], review, now + 86400000),
    "争议",
  );
  assert.equal(status([...runs, conflict]), "争议");
  assert.throws(() => validate([c], [...runs, runs[0]], []));
  assert.throws(() =>
    validate([{ ...c, title: "https://example.com" }], [], []),
  );
});
test("a third party counterexample requires a reviewed new assistant pass", () => {
  const counter = {
    ...runs[0],
    person: 4,
    runId: 7,
    counter: true,
    assistantResult: "fail",
  };
  const fresh = { ...runs[0], runId: 8 };
  const rows = [...runs, counter];
  const decision = {
    ...review,
    resolved: [7],
    resolution: "Retested",
    runs: [...review.runs, 7],
  };
  const status = (records, r = decision) =>
    evidence(c, records, r, Date.parse(c.date));
  assert.equal(status(rows), "争议");
  assert.equal(status([...rows, fresh]), "争议");
  const approval = { ...decision, runs: [...decision.runs, 8] };
  assert.equal(
    status([...rows, { ...fresh, assistantResult: "skip" }], approval),
    "争议",
  );
  assert.equal(status([...rows, fresh], approval), "已推荐");
});
test("reviewer 1 cannot approve their own three runs alongside contributor 2", () => {
  const own = { ...review, reviewer: 1 };
  assert.throws(() => validate([c], runs, [own]));
  validate([c], runs, [review]);
  assert.notEqual(evidence(c, runs, own, Date.parse(c.date)), "已推荐");
});
test("search ranks exact records, unknown never exact", () => {
  assert.equal(search(cases, { q: "模型未找到" }).length, 2);
  assert.equal(search(cases, { ...c, context: null })[0].exact, false);
  assert.equal(search(cases, c)[0].exact, true);
  const thousand = Array.from(
    { length: 1000 },
    (_, i) => cases[i % cases.length],
  );
  const durations = Array.from({ length: 30 }, () => {
    const t = performance.now();
    search(thousand, { q: "模型", backend: "Ollama" });
    return performance.now() - t;
  });
  assert(durations.sort((a, b) => a - b)[28] < 300);
});
const run = {
  runId: "1",
  at: "2026-01-01T00:00:00Z",
  schemaVersion: 1,
  scenario: "read-v1",
  judge: "v1",
  profile,
  environment: { assistant: "1.2.27" },
  result: { ...success, code: "OK" },
};
test("allowlist never echoes private data; reject unsupported structure", () => {
  const secret = "sk-fake /home/user http://private.internal";
  const safe = redact({
    ...run,
    tag: secret,
    profile: { name: secret },
    result: { ...run.result, raw: secret },
  });
  assert(!JSON.stringify(safe).includes("private"));
  assert.deepEqual(importReport(sample), sample);
  assert.throws(() => importReport({ ...sample, raw: secret }));
  assert.throws(() => importReport({ ...sample, schemaVersion: 2 }));
  assert.throws(() => importReport({ ...sample, assistantResult: "pass" }));
  const { tool, ...missing } = sample;
  assert.equal(importReport(missing).tool, "skip");
});
test("retest starts over on failure or version change", () => {
  const records = [1, 2, 3, 4, 5].map((i) => ({
    ...run,
    at: "2026-01-0" + i + "T00:00:00Z",
    runId: String(i),
  }));
  records[2].result = { ...run.result, assistantResult: "fail", code: "READ" };
  records[4].profile = { ...profile, backendVersion: "other" };
  const summary = history(records);
  assert.deepEqual(
    summary.map((x) => x.streak),
    [1, 2, 0, 1, 1],
  );
  assert.deepEqual(summary[3].recovered, ["assistantResult"]);
  assert.deepEqual(summary[4].changed, ["backendVersion"]);
  assert.throws(() => history([run, run]));
});
