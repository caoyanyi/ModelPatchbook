import { mkdtemp, rm, readFile, writeFile, copyFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { spawn, spawnSync } from "node:child_process";
import { join } from "node:path";
import { version } from "./catalog.js";
import { authorize, reason } from "./probe.js";
import { Problem } from "./profile.js";

const image =
  "node@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202";
const digest =
  "648872c0e6004e2d2cc45140dc125fb48a302b45ac494fcdc95a21e8ceee5723";
const blocked = () => {
  throw new Problem("BLOCKED");
};
export function judge({ target, read, match, failed }) {
  if (!target) return { assistantResult: "skip", code: "BLOCKED" };
  if (failed) return { assistantResult: "fail", code: "READ" };
  if (!read) return { assistantResult: "unknown", code: "UNKNOWN" };
  return match
    ? { assistantResult: "pass", code: "OK" }
    : { assistantResult: "fail", code: "READ" };
}
function verifyResponse(text, model) {
  const chunks = text.startsWith("data:")
    ? text
        .split(/\r?\n/)
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trim())
        .filter((s) => s !== "[DONE]")
    : [text];
  if (!chunks.length) blocked();
  let usage;
  for (const line of chunks) {
    const part = JSON.parse(line);
    if (part.model !== model) blocked();
    if (part.usage) usage = part.usage;
  }
  return {
    input: Number.isSafeInteger(usage?.prompt_tokens)
      ? usage.prompt_tokens
      : null,
    output: Number.isSafeInteger(usage?.completion_tokens)
      ? usage.completion_tokens
      : null,
  };
}
async function isolated(dir, name, { request, info }, stats) {
  const args = [
    "run",
    "--rm",
    "-i",
    "--name",
    name,
    "--pull=never",
    "--network=none",
    "--read-only",
    "--user=1000:1000",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    "--pids-limit=128",
    "--memory=768m",
    "--tmpfs",
    "/tmp:rw,nosuid,nodev,noexec,size=128m",
    "-w",
    "/sample",
    "--entrypoint",
    "node",
  ];
  for (const [file, target] of [
    ["opencode", "/opencode"],
    ["runner.mjs", "/runner.mjs"],
    ["marker.txt", "/sample/marker.txt"],
  ])
    args.push(
      "--mount",
      "type=bind,src=" + join(dir, file) + ",dst=" + target + ",readonly",
    );
  const child = spawn("docker", [...args, image, "/runner.mjs"], {
    stdio: ["pipe", "pipe", "ignore"],
  });
  const timeout = AbortSignal.timeout(120000);
  const stop = () => child.kill("SIGKILL");
  child.on("error", stop);
  child.stdin.on("error", stop);
  timeout.addEventListener("abort", stop, { once: true });
  const send = (msg) => child.stdin.write(JSON.stringify(msg) + "\n");
  try {
    send({ model: info.modelId, version });
    for await (const line of createInterface({ input: child.stdout })) {
      if (timeout.aborted) throw new Problem("TIMEOUT");
      const packet = JSON.parse(line);
      if (packet.result)
        return judge({
          ...packet.result,
          target: stats.assistantUsage.length > 0,
        });
      const body = packet.request;
      if (!body || body.model !== info.modelId || !Array.isArray(body.messages))
        blocked();
      if (++stats.assistantRequests > 4) throw new Problem("LIMIT");
      const payload = {
        model: info.modelId,
        messages: body.messages,
        stream: body.stream === true,
        max_tokens: info.maxOutput,
      };
      if (body.tools)
        payload.tools = body.tools.filter((t) => t.function?.name === "read");
      const response = await request(payload, timeout);
      stats.assistantUsage.push(verifyResponse(response, info.modelId));
      send({ response });
    }
    if (timeout.aborted) throw new Problem("TIMEOUT");
    blocked();
  } finally {
    timeout.removeEventListener("abort", stop);
    child.stdin.end();
    spawnSync("docker", ["rm", "-f", name], {
      timeout: 10000,
      stdio: "ignore",
    });
    stop();
  }
}
export async function assistant(p, result, confirm) {
  if (result.chat !== "pass" || result.tool !== "pass") return result;
  const stats = { assistantRequests: 0, assistantUsage: [] };
  let dir;
  try {
    if (
      process.platform !== "linux" ||
      process.arch !== "x64" ||
      !process.env.MPB_OPENCODE
    )
      blocked();
    const binary = await readFile(process.env.MPB_OPENCODE);
    if (createHash("sha256").update(binary).digest("hex") !== digest) blocked();
    const access = await authorize(p, "assistant", confirm);
    dir = await mkdtemp("/tmp/patchbook-");
    await writeFile(join(dir, "opencode"), binary, { mode: 0o555 });
    await copyFile(
      new URL("../sandbox/runner.mjs", import.meta.url),
      join(dir, "runner.mjs"),
    );
    await writeFile(join(dir, "marker.txt"), access.info.marker, {
      mode: 0o444,
    });
    const outcome = await isolated(dir, "mpb-" + randomUUID(), access, stats);
    return { ...result, ...stats, ...outcome };
  } catch (err) {
    const code =
      err instanceof Problem || err.name === "TimeoutError"
        ? reason(err)
        : "BLOCKED";
    return {
      ...result,
      ...stats,
      assistantResult: ["BLOCKED", "CANCEL", "AUTH"].includes(code)
        ? "skip"
        : "fail",
      code,
    };
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}
