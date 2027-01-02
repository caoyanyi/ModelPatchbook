import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { build } from "esbuild";
import { validate, validateSubmissions } from "./src/validate.js";
import { identity, layers, labels, states, evidence } from "./src/catalog.js";
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const cases = read("data/cases.json"),
  runs = read("data/runs.json"),
  reviews = read("data/reviews.json");
validate(cases, runs, reviews);
validateSubmissions("submissions");
const stamp = new Date().toISOString().slice(0, 10);
const seen = new Set();
mkdirSync("dist", { recursive: true });
const write = (file, data) => writeFileSync("dist/" + file, data);
for (const c of cases) {
  seen.add(c.id);
  c.status = evidence(
    c,
    runs,
    reviews.findLast((r) => r.caseId === c.id),
    Date.parse(stamp),
  );
  const meta = [...identity, ...layers].map(
    (k) =>
      "- " +
      labels[k] +
      "：" +
      (layers.includes(k) ? states[c[k]] : (c[k] ?? "未知")),
  );
  write(
    c.id + ".md",
    [
      "# " + c.title,
      "快照 " +
        stamp +
        " · " +
        c.status +
        " · " +
        (c.date ?? "未测") +
        " · " +
        c.source,
      c.symptom,
      c.before + " → " + c.after,
      c.steps,
      "撤销：" + c.rollback,
      "反例：" + c.counter,
      c.code,
      meta.join("\n"),
    ].join("\n\n"),
  );
}
const index = { stamp, cases, runs, reviews };
const demo = readFileSync("docs/demo.cast", "utf8")
  .trim()
  .split("\n")
  .slice(1)
  .map((line) => JSON.parse(line));
write("index.json", JSON.stringify(index));
await build({
  entryPoints: ["web/app.js"],
  bundle: true,
  minify: true,
  outfile: "dist/app.js",
  define: { BOOK: JSON.stringify(index), DEMO: JSON.stringify(demo) },
});
write("style.css", readFileSync("web/style.css"));
for (const id of ["index", ...seen])
  write(
    id + ".html",
    `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'"><title>ModelPatchbook · OpenCode 兼容性手册</title><link rel="stylesheet" href="./style.css"><body data-page="${id}"><div id="app"></div><script src="./app.js"></script></body></html>`,
  );
