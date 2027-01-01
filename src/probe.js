import { randomBytes } from "node:crypto";
import { profile, destination, estimate, Problem } from "./profile.js";
export const hints = {
  AUTH: "检查认证方式与变量",
  NETWORK: "核对主机与连接",
  REDIRECT: "拒绝重定向，核对最终地址",
  MODEL: "核对精确模型 ID",
  PATH: "核对 API 前缀",
  STREAM: "核对 SSE 结束符与参数分片",
  TOOL: "核对工具名、参数和回传内容",
  TIMEOUT: "已超时；再次运行须确认",
  LIMIT: "已到达预算或服务限流",
  FORMAT: "核对 Chat Completions 格式",
  ANSWER: "短标记不符",
  BLOCKED: "隔离或目标不可验证",
  UNKNOWN: "缺少完整读取证据",
  READ: "读取或回答不符",
  DISABLED: "未启用流式或工具",
  OK: "本层通过",
  CANCEL: "未授权",
  HTTP: "核对服务状态",
};
const fail = (code) => {
  throw new Problem(code);
};
const token = () => randomBytes(6).toString("hex");
const parse = (text, code = "FORMAT") => {
  try {
    return JSON.parse(text);
  } catch {
    fail(code);
  }
};
export function reason(err) {
  return err instanceof Problem && Object.hasOwn(hints, err.message)
    ? err.message
    : err.name === "TimeoutError"
      ? "TIMEOUT"
      : "NETWORK";
}
export function plan(p, mode) {
  profile(p);
  const { root, remote } = destination(p.baseURL);
  const list = mode === "models",
    assistant = mode === "assistant";
  const tools = p.probe.stream && p.declared?.tools !== false;
  const marker = assistant ? token() : String(randomBytes(3).readUIntBE(0, 3)),
    value = token();
  return {
    mode,
    url: root + (list ? "/models" : "/chat/completions"),
    remote,
    modelId: p.modelId,
    auth: p.auth,
    requests: list ? 1 : assistant ? 4 : tools ? 3 : 1,
    timeoutSec: p.probe.timeoutSec,
    maxOutput: list ? 0 : p.probe.maxOutput,
    currency: p.price?.currency ?? null,
    price: p.price ?? null,
    marker,
    content: list
      ? []
      : assistant
        ? [
            "OpenCode system prompt + read /sample/marker.txt; reply only with the file content.",
            "Synthetic file: " + marker,
          ]
        : [
            "Output only this number: " + marker,
            ...(tools
              ? [
                  'Call patch_lookup with key "sample". Repeat only the returned value.',
                  value,
                ]
              : []),
          ],
  };
}
export async function authorize(p, mode, confirm) {
  const info = plan(p, mode);
  const headers = { "content-type": "application/json" };
  if (p.auth.type === "bearer") {
    const secret = process.env[p.auth.env];
    if (!secret || !/^\S+$/.test(secret)) fail("AUTH");
    headers.authorization = "Bearer " + secret;
  }
  if (!(await confirm(info))) fail("CANCEL");
  if (
    info.remote &&
    !(await confirm({
      remoteHTTPS: info.url,
      warning: "远程可能计费，服务端限额须另行核实",
    }))
  )
    fail("CANCEL");
  const budget =
    mode === "probe" ? AbortSignal.timeout(info.timeoutSec * 1000) : null;
  let count = 0;
  return {
    info,
    request: async (body, deadline) => {
      if (++count > info.requests) fail("LIMIT");
      const signal = budget ?? AbortSignal.timeout(info.timeoutSec * 1000);
      signal.throwIfAborted();
      const res = await fetch(info.url, {
        headers,
        redirect: "manual",
        method: body ? "POST" : "GET",
        body: body ? JSON.stringify(body) : undefined,
        signal: deadline ? AbortSignal.any([signal, deadline]) : signal,
      });
      if (res.status >= 300 && res.status < 400) fail("REDIRECT");
      if ([401, 403].includes(res.status)) fail("AUTH");
      if (res.status === 429) fail("LIMIT");
      let text = "";
      const decoder = new TextDecoder();
      if (res.body)
        for await (const part of res.body) {
          text += decoder.decode(part, { stream: true });
          if (text.length > 1048576) fail("LIMIT");
        }
      text += decoder.decode();
      if (!res.ok) {
        let err;
        try {
          err = JSON.parse(text)?.error;
        } catch {}
        if (
          err?.code === "model_not_found" ||
          /\bmodel\b.{0,256}(not found|does not exist)/i.test(
            typeof err === "string" ? err : err?.message,
          )
        )
          fail("MODEL");
        fail(res.status === 404 ? "PATH" : "HTTP");
      }
      return text;
    },
  };
}
function readToolStream(text, modelId, recordUsage) {
  const chunks = [];
  let done = false,
    malformed = false,
    usage;
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    if (done) {
      malformed = true;
      break;
    }
    if (data === "[DONE]") {
      done = true;
      continue;
    }
    try {
      const msg = JSON.parse(data);
      if (msg?.usage) usage = msg.usage;
      chunks.push(msg);
    } catch {
      malformed = true;
    }
  }
  recordUsage?.(usage ?? null);
  if (
    modelId &&
    chunks.some((msg) => msg?.model != null && msg.model !== modelId)
  )
    fail("MODEL");
  if (malformed || !done) fail("STREAM");
  return { chunks, usage };
}
export function toolCall(text, modelId, recordUsage) {
  const { chunks, usage } = readToolStream(text, modelId, recordUsage);
  const calls = new Map();
  let finished = false;
  for (const msg of chunks) {
    const choice = msg?.choices?.[0];
    if (!choice) continue;
    if (finished || msg.choices.length !== 1 || choice.index !== 0)
      fail("STREAM");
    const fragments = choice.delta?.tool_calls ?? [];
    if (!Array.isArray(fragments)) fail("STREAM");
    for (const f of fragments) {
      if (!Number.isSafeInteger(f?.index) || f.index < 0) fail("STREAM");
      const call = calls.get(f.index) ?? { id: "", name: "", args: "" };
      if (f.type && f.type !== "function") fail("TOOL");
      for (const [k, v] of [
        ["id", f.id],
        ["name", f.function?.name],
        ["args", f.function?.arguments],
      ]) {
        if (v == null) continue;
        if (typeof v !== "string") fail("STREAM");
        call[k] += v;
      }
      calls.set(f.index, call);
    }
    if (choice.finish_reason)
      finished = ["tool_calls", "stop"].includes(choice.finish_reason);
  }
  if (!finished) fail("STREAM");
  if (modelId && !chunks.some((msg) => msg?.model === modelId)) fail("UNKNOWN");
  const call = calls.get(0);
  if (calls.size !== 1 || !call?.id || call.name !== "patch_lookup")
    fail("TOOL");
  const args = parse(call.args, "STREAM");
  if (args?.key !== "sample" || Object.keys(args).length !== 1) fail("TOOL");
  return { id: call.id, usage };
}
export async function listModels(p, confirm) {
  const { request } = await authorize(p, "models", confirm);
  const ids = parse(await request())?.data;
  if (!Array.isArray(ids)) fail("FORMAT");
  return ids
    .map((x) => x?.id)
    .filter(
      (x) =>
        typeof x === "string" && x.length <= 512 && !/[\x00-\x1f\x7f]/.test(x),
    );
}
export async function probe(p, confirm) {
  const { info, request } = await authorize(p, "probe", confirm);
  const result = {
    chat: "skip",
    tool: "skip",
    assistantResult: "skip",
    code: "OK",
    requests: 0,
    usage: [],
  };
  const [prompt, instruction, value] = info.content;
  const user = (content) => ({ role: "user", content });
  const send = async (messages, extra = {}) => {
    result.requests++;
    return request({
      model: info.modelId,
      messages,
      max_tokens: info.maxOutput,
      temperature: p.probe.temperature,
      stream: false,
      ...extra,
    });
  };
  const answer = async (messages, expected, code) => {
    const msg = parse(await send(messages));
    result.usage.push(msg?.usage ?? null);
    const content = msg?.choices?.[0]?.message?.content;
    if (typeof content !== "string") fail("FORMAT");
    if (msg.model == null) fail("UNKNOWN");
    if (msg.model !== info.modelId) fail("MODEL");
    if (content.trim() !== expected) fail(code);
  };
  try {
    await answer([user(prompt)], info.marker, "ANSWER");
    result.chat = "pass";
    if (!instruction) {
      result.code = "DISABLED";
      return result;
    }
    const fn = {
      name: "patch_lookup",
      parameters: {
        type: "object",
        properties: { key: { type: "string", enum: ["sample"] } },
        required: ["key"],
        additionalProperties: false,
      },
    };
    const messages = [user(instruction)];
    const { id } = toolCall(
      await send(messages, {
        stream: true,
        tools: [{ type: "function", function: fn }],
      }),
      info.modelId,
      (usage) => result.usage.push(usage),
    );
    messages.push(
      {
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id,
            type: "function",
            function: { name: fn.name, arguments: '{"key":"sample"}' },
          },
        ],
      },
      { role: "tool", tool_call_id: id, content: value },
    );
    await answer(messages, value, "TOOL");
    result.tool = "pass";
  } catch (err) {
    result.code = reason(err);
    result[result.chat === "pass" ? "tool" : "chat"] =
      result.code === "UNKNOWN" ? "unknown" : "fail";
  } finally {
    result.usage = result.usage.map((u) => ({
      input: Number.isSafeInteger(u?.prompt_tokens) ? u.prompt_tokens : null,
      output: Number.isSafeInteger(u?.completion_tokens)
        ? u.completion_tokens
        : null,
    }));
    const total = (k) =>
      result.usage.length === result.requests &&
      result.usage.every((u) => u[k] != null)
        ? result.usage.reduce((n, u) => n + u[k], 0)
        : null;
    result.estimatedCost = estimate(p.price, total("input"), total("output"));
  }
  return result;
}
