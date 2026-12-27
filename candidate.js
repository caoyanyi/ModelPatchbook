import { build } from "esbuild";
import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname } from "node:path";

const dir = ".local/candidate";
const files = [
  "README.md",
  "CONTRIBUTING.md",
  "docs/maintenance.md",
  "docs/demo.cast",
  "examples/ollama.json",
  "examples/vllm.json",
  "examples/opencode.jsonc",
  "examples/vllm.jsonc",
  "submissions/example.json",
  "sandbox/runner.mjs",
  "dist/style.css",
  "dist/app.js",
  "dist/index.json",
  "dist/index.html",
];
const { cases } = JSON.parse(readFileSync("dist/index.json", "utf8"));
for (const c of cases)
  files.push("dist/" + c.id + ".html", "dist/" + c.id + ".md");
for (const file of files) {
  const out = dir + "/" + file;
  mkdirSync(dirname(out), { recursive: true });
  copyFileSync(file, out);
}
copyFileSync(
  "node_modules/jsonc-parser/LICENSE.md",
  dir + "/jsonc-parser-LICENSE.md",
);
writeFileSync(
  dir + "/package.json",
  JSON.stringify({ private: true, type: "module" }),
);
await build({
  entryPoints: ["src/cli.js"],
  bundle: true,
  format: "esm",
  platform: "node",
  mainFields: ["module", "main"],
  target: "node22",
  outfile: dir + "/src/cli.js",
});
execFileSync("tar", [
  "-czf",
  ".local/modelpatchbook.tgz",
  "-C",
  dir,
  "package.json",
  "src/cli.js",
  "jsonc-parser-LICENSE.md",
  ...files,
]);
