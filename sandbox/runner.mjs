// Inside the networkless container. Only the broker owns the provider connection.
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { spawn, execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import { readFileSync, accessSync, constants } from "node:fs";
const send = (value) => console.log(JSON.stringify(value));
function blocked() {
  send({ blocked: true });
  process.exit(1);
}
process.on("uncaughtException", blocked);
const lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]();
const receive = async () => JSON.parse((await lines.next()).value);
const { model, version } = await receive();
if (
  Object.keys(networkInterfaces()).some((x) => x !== "lo") ||
  process.getuid() === 0 ||
  process.cwd() !== "/sample"
)
  blocked();
for (const path of ["/sample", "/sample/marker.txt", "/"]) {
  try {
    accessSync(path, constants.W_OK);
    blocked();
  } catch (e) {
    if (!["EROFS", "EACCES"].includes(e.code)) blocked();
  }
}
const env = {
  HOME: "/tmp",
  PATH: "/usr/local/bin:/usr/bin:/bin",
  OPENCODE_DISABLE_MODELS_FETCH: "1",
  OPENCODE_DISABLE_AUTOUPDATE: "1",
  OPENCODE_DISABLE_DEFAULT_PLUGINS: "1",
  OPENCODE_DISABLE_PROJECT_CONFIG: "1",
  OPENCODE_DISABLE_EXTERNAL_SKILLS: "1",
  OPENCODE_DISABLE_CLAUDE_CODE: "1",
  OPENCODE_DISABLE_LSP_DOWNLOAD: "1",
  OPENCODE_DISABLE_SHARE: "1",
  DO_NOT_TRACK: "1",
};
if (
  execFileSync("/opencode", ["--version"], {
    env,
    stdio: ["ignore", "pipe", "ignore"],
  })
    .toString()
    .trim() !== version
)
  blocked();
const server = createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/v1/chat/completions") blocked();
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 262144) blocked();
  }
  const body = JSON.parse(text);
  send({ request: body });
  const { response } = await receive();
  res.setHeader(
    "Content-Type",
    body.stream ? "text/event-stream" : "application/json",
  );
  res.end(response);
});
server.listen(0, "127.0.0.1", () => {
  const config = {
    model: "fixture/target",
    small_model: "fixture/target",
    enabled_providers: ["fixture"],
    share: "disabled",
    autoupdate: false,
    provider: {
      fixture: {
        npm: "@ai-sdk/openai-compatible",
        name: "Fixture",
        options: {
          baseURL: "http://127.0.0.1:" + server.address().port + "/v1",
          apiKey: "local",
        },
        models: {
          target: {
            id: model,
            name: "Target",
            tool_call: true,
            limit: { context: 8192, output: 128 },
          },
        },
      },
    },
    permission: {
      "*": "deny",
      read: { "*": "deny", "/sample/marker.txt": "allow" },
    },
    mcp: {},
    plugin: [],
    lsp: false,
    formatter: false,
  };
  env.OPENCODE_CONFIG_CONTENT = JSON.stringify(config);
  const cli = spawn(
    "/opencode",
    [
      "run",
      "--format",
      "json",
      "--model",
      "fixture/target",
      "Read /sample/marker.txt using the read tool. Reply with only its exact content.",
    ],
    { env, stdio: ["ignore", "pipe", "ignore"] },
  );
  const marker = readFileSync("/sample/marker.txt", "utf8");
  let read = false,
    answer = "",
    failed = false;
  const events = createInterface({ input: cli.stdout });
  events.on("line", (line) => {
    const { type, part } = JSON.parse(line);
    if (type === "error") failed = true;
    if (type === "tool_use") {
      if (
        part.tool !== "read" ||
        part.state?.input?.filePath !== "/sample/marker.txt"
      )
        blocked();
      if (
        part.state.status === "completed" &&
        part.state.output?.includes(marker)
      )
        read = true;
      else failed = true;
    }
    if (type === "text") answer += part.text;
  });
  cli.on("close", (code) => {
    send({
      result: {
        read,
        match: answer.trim() === marker,
        failed: failed || code !== 0,
      },
    });
    server.close();
    process.exit(0);
  });
});
