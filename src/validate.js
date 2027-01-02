import Ajv from "ajv";
import { readFileSync, readdirSync, lstatSync } from "node:fs";
import { validDay, consistent, importReport } from "./reports.js";
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const ajv = new Ajv();
const compile = (name) => ajv.compile(read("schemas/" + name + ".json"));
const isCase = compile("case"),
  isRun = compile("run"),
  isReview = compile("review"),
  isReport = compile("report");
const requireSafe = (ok) => {
  if (!ok) throw Error("Invalid or unsafe handbook record");
};
const unsafe =
  /(https?:|@|[\x00-\x1f<>\\`]|\b(?:sk-|bearer\s|api[_-]?key|localhost|javascript:|script\b)|\b(?:\d{1,3}\.){3}\d{1,3}\b|\/(?:home|Users|tmp|root)\/)/i;
export function validate(cases, runs, reviews) {
  const ids = new Set(),
    events = new Set();
  const today = new Date().toISOString().slice(0, 10);
  for (const c of cases) {
    requireSafe(
      isCase(c) &&
        !ids.has(c.id) &&
        c.id !== "index" &&
        consistent(c) &&
        (!c.date || (validDay(c.date) && c.date <= today)),
    );
    requireSafe(
      Object.values(c).every((x) => typeof x !== "string" || !unsafe.test(x)),
    );
    ids.add(c.id);
  }
  for (const r of runs) {
    requireSafe(
      isRun(r) &&
        ids.has(r.caseId) &&
        !events.has(r.runId) &&
        validDay(r.at) &&
        r.at <= today &&
        consistent(r),
    );
    events.add(r.runId);
  }
  const last = new Map();
  for (const v of reviews) {
    requireSafe(
      isReview(v) &&
        ids.has(v.caseId) &&
        validDay(v.at) &&
        v.at <= today &&
        v.at >= (last.get(v.caseId) ?? "") &&
        !unsafe.test(v.resolution),
    );
    const reviewed = runs.filter(
      (r) => r.caseId === v.caseId && r.verified && r.at <= v.at,
    );
    requireSafe(
      v.runs.every((id) =>
        reviewed.some(
          (r) => r.runId === id && (!v.approved || r.person !== v.reviewer),
        ),
      ) &&
        v.resolved.every(
          (id) =>
            v.runs.includes(id) &&
            reviewed.some((r) => r.runId === id && r.counter),
        ),
    );
    if (v.resolved.length) requireSafe(v.resolution.trim());
    last.set(v.caseId, v.at);
  }
}
export function validateSubmissions(dir) {
  for (const name of readdirSync(dir)) {
    const file = dir + "/" + name;
    const stat = lstatSync(file);
    requireSafe(
      /^[a-z0-9-]+\.json$/.test(name) && stat.isFile() && stat.size <= 4096,
    );
    const r = read(file);
    requireSafe(isReport(r));
    importReport(r);
  }
}
