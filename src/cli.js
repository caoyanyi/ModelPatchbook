import { parseArgs } from "node:util";
import { readFile, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { estimate, inspect, changes, Problem, profile } from "./profile.js";
import { listModels, probe, reason, hints } from "./probe.js";
import { labels, states, layers } from "./catalog.js";
import { assistant } from "./assistant.js";
import { history, importReport, redact } from "./reports.js";
import { version } from "./catalog.js";
import { randomUUID } from "node:crypto";

const help = `ModelPatchbook — 本地 CLI / local CLI
  inspect PROFILE CONFIG [--version 1.2.27] [--source explicit]
  baseline PROFILE OUTPUT
  diff BASELINE PROFILE
  models PROFILE
  cost PROFILE INPUT_TOKENS OUTPUT_TOKENS
  probe PROFILE [--assistant] [--record PRIVATE_RUN]
  history PRIVATE_RUN [PRIVATE_RUN ...]
  export PRIVATE_RUN REPORT
  import REPORT
网络请求逐次授权。配置与报告默认离线；不会修改输入文件。
`;
const json = (x) => JSON.stringify(x, null, 2);
const read = async (file) => {
  if (!file) throw new Problem("缺少输入文件 / Input required");
  return readFile(file, "utf8");
};
const load = async (file) => {
  try {
    return JSON.parse(await read(file));
  } catch {
    throw new Problem("无法读取 JSON 输入 / Invalid JSON input");
  }
};
const loadProfile = async (file) => profile(await load(file));
const save = async (file, value) => {
  if (!file) throw new Problem("缺少输出文件 / Output required");
  await writeFile(file, json(value) + "\n", { flag: "wx", mode: 0o600 });
};
const show = (x) => console.log(json(x));
async function confirm(info) {
  show(info);
  if (!process.stdin.isTTY) return false;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (
      (await rl.question("输入 YES 授权 / Type YES to continue: ")) === "YES"
    );
  } finally {
    rl.close();
  }
}
function display(result) {
  const out = Object.fromEntries(
    layers.map((k) => [labels[k], states[result[k]]]),
  );
  show({
    ...out,
    原因: result.code,
    下一步: hints[result.code],
    请求: result.requests,
    服务回报用量: result.usage,
    助手用量: result.assistantUsage,
    预估费用: result.estimatedCost ?? "未知",
  });
}
async function main() {
  const {
    positionals: [cmd, file, arg, extra, ...rest],
    values: flags,
  } = parseArgs({
    allowPositionals: true,
    options: {
      version: { type: "string" },
      source: { type: "string" },
      record: { type: "string" },
      assistant: { type: "boolean" },
    },
  });
  if (!cmd || cmd === "help") {
    console.log(help);
    return;
  }
  if (cmd === "import") return show(importReport(await load(file)));
  if (cmd === "export") {
    const report = redact(await load(file));
    if (
      await confirm({
        preview: report,
        action: "仅保存至本机 / Save locally only",
      })
    )
      await save(arg, report);
    return;
  }
  if (cmd === "history")
    return show(
      history(
        await Promise.all(
          [file, arg, extra, ...rest].filter(Boolean).map(load),
        ),
      ),
    );
  const p = await loadProfile(file);
  switch (cmd) {
    case "inspect":
      show(inspect(await read(arg), p, flags.version, flags.source));
      break;
    case "baseline": {
      await save(arg, p);
      console.log("快照已保存；编辑档案副本，撤销时丢弃副本。");
      break;
    }
    case "diff": {
      const delta = changes(p, await loadProfile(arg));
      show({
        变化: delta,
        结论:
          delta.length === 1
            ? "只变一项；用同用例复测"
            : "不判断因果；建议拆开改动",
        撤销: "丢弃修改后的档案副本",
      });
      break;
    }
    case "models":
      show(await listModels(p, confirm));
      break;
    case "cost":
      show({
        currency: p.price?.currency ?? null,
        estimate: estimate(
          p.price,
          arg?.trim() ? Number(arg) : null,
          extra?.trim() ? Number(extra) : null,
        ),
      });
      break;
    case "probe": {
      let result = await probe(p, confirm);
      if (flags.assistant) result = await assistant(p, result, confirm);
      display(result);
      if (flags.record)
        await save(flags.record, {
          schemaVersion: 1,
          at: new Date().toISOString(),
          runId: randomUUID(),
          environment: {
            assistant: version,
            os: process.platform,
            arch: process.arch,
            isolation: flags.assistant ? "docker-read-v1" : "none",
          },
          scenario: flags.assistant ? "read-v1" : "endpoint-v1",
          judge: "v1",
          profile: p,
          result,
        });
      break;
    }
    default:
      throw new Problem("未知命令 / Unknown command");
  }
}
main().catch((err) => {
  const code = reason(err);
  console.error(
    hints[err?.message] ??
      (err instanceof Problem
        ? err.message
        : err?.code === "EEXIST"
          ? "输出已存在，未覆盖"
          : "操作失败 / Operation failed: " + code),
  );
  process.exitCode = 1;
});
