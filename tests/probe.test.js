import test from "node:test";
import assert from "node:assert/strict";
import { probe, listModels, toolCall } from "../src/probe.js";
import base from "../examples/vllm.json" with { type: "json" };
const p = { ...base, modelId: "Org/Unknown:Q", alias: "not-sent" };
const yes = async () => true;
const fragment = (f) =>
  "data: " +
  JSON.stringify({
    choices: [{ index: 0, delta: { tool_calls: [{ index: 0, ...f }] } }],
  }) +
  "\n\n";
const first = fragment({
  id: "call",
  function: { name: "patch_lookup", arguments: '{"key":' },
});
const last = fragment({ function: { arguments: '"sample"}' } });
const end =
  'data: {"choices":[{"index":0,"finish_reason":"tool_calls","delta":{}}]}\n\ndata: [DONE]\n';
test("SSE requires a complete unambiguous simulated call", () => {
  assert.equal(toolCall(first + last + end).id, "call");
  for (const body of [
    last + first + end,
    first + end,
    first + last,
    first + last + last + end,
    (first + last + end).replace("lookup", "other"),
  ])
    assert.throws(() => toolCall(body));
});
test("a confirmed model mismatch takes precedence over malformed trailing events", () => {
  const mismatch = 'data: {"model":"other"}\n\n';
  for (const suffix of ["data: invalid\n", end + "data: [DONE]\n"]) {
    assert.throws(() => toolCall(mismatch + suffix, p.modelId), /MODEL/);
    assert.throws(() => toolCall(first + last + suffix), /STREAM/);
  }
});
test("no network on cancellation, invalid input, remote denial or missing auth", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", () => assert.fail());
  await assert.rejects(
    probe(p, () => false),
    /CANCEL/,
  );
  await assert.rejects(
    probe(
      { ...p, baseURL: "https://example.org" },
      (info) => !info.remoteHTTPS,
    ),
    /CANCEL/,
  );
  await assert.rejects(probe({ ...p, baseURL: "http://example.org" }, yes));
  await assert.rejects(
    probe(
      { ...p, auth: { type: "bearer", env: "MPB_TEST_MISSING_VARIABLE" } },
      yes,
    ),
    /AUTH/,
  );
  assert.equal(mock.mock.callCount(), 0);
});
test("no retry, no redirect, no leaking the response; distinguish path from model", async (t) => {
  for (const [status, body, code] of [
    [302, "", "REDIRECT"],
    [429, "", "LIMIT"],
    [403, "", "AUTH"],
    [401, "", "AUTH"],
    [404, "{}", "PATH"],
    [404, '{"error":{"code":"model_not_found"}}', "MODEL"],
    [200, "secret", "FORMAT"],
    [0, "", "TIMEOUT"],
  ]) {
    const mock = t.mock.method(globalThis, "fetch", async () => {
      if (!status) throw new DOMException("secret", "TimeoutError");
      return new Response(body, { status });
    });
    const result = await probe(p, yes);
    assert.equal(mock.mock.callCount(), 1);
    assert.equal(mock.mock.calls[0].arguments[1].redirect, "manual");
    assert.equal(result.code, code);
    assert.equal(result.tool, "skip");
    assert(!JSON.stringify(result).includes("secret"));
    mock.mock.restore();
  }
});
test("a substitute model is rejected even with correct text or valid SSE fragments", async (t) => {
  for (const stage of [1, 2, 3]) {
    let n = 0;
    const fetch = t.mock.method(globalThis, "fetch", async (_, { body }) => {
      const { stream, messages } = JSON.parse(body);
      const model = ++n === stage ? "other" : p.modelId;
      if (stream)
        return new Response(
          first +
            last.replace("{", JSON.stringify({ model }).slice(0, -1) + ",") +
            end,
        );
      const content =
        n === 1
          ? messages[0].content.split(" ").at(-1)
          : messages.at(-1).content;
      return Response.json({ model, choices: [{ message: { content } }] });
    });
    const result = await probe(p, yes);
    assert.equal(result.code, "MODEL");
    assert.equal(result.requests, stage);
    assert.equal(result.assistantResult, "skip");
    fetch.mock.restore();
  }
});
test("a rejected tool stream still counts reported usage, including a trailing usage chunk", async (t) => {
  const price = { currency: "USD", input: 2, output: 4 };
  const usage = { prompt_tokens: 10, completion_tokens: 5 };
  const event = (data) => "data: " + JSON.stringify(data) + "\n\n";
  for (const [identity, code, reported] of [
    [event({ model: "other" }) + event({ model: p.modelId }), "MODEL", true],
    ["", "UNKNOWN", true],
    [event({ model: "other" }), "MODEL", false],
  ]) {
    const fetch = t.mock.method(globalThis, "fetch", async (_, { body }) => {
      const { stream, messages, model } = JSON.parse(body);
      if (stream) {
        const tail = reported ? event({ choices: [], usage }) : "";
        return new Response(
          identity +
            first +
            last +
            end.replace("data: [DONE]", tail + "data: [DONE]"),
        );
      }
      const content = messages[0].content.split(" ").at(-1);
      return Response.json({
        model,
        usage,
        choices: [{ message: { content } }],
      });
    });
    const result = await probe({ ...p, price }, yes);
    assert.equal(result.code, code);
    assert.equal(result.tool, code === "MODEL" ? "fail" : "unknown");
    assert.equal(fetch.mock.callCount(), 2);
    if (reported) assert.deepEqual(result.usage[1], { input: 10, output: 5 });
    assert.equal(result.estimatedCost, reported ? 0.00008 : null);
    fetch.mock.restore();
  }
});
test("three calls, no context or alias, strict readback; stream can be disabled", async (t) => {
  let wrong = false;
  const bodies = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const body = JSON.parse(init.body);
    bodies.push(body);
    if (body.stream)
      return new Response(
        "data: " +
          JSON.stringify({ model: p.modelId }) +
          "\n\n" +
          first +
          last +
          end,
      );
    const content =
      body.messages.length === 1
        ? body.messages[0].content.split(" ").at(-1)
        : wrong
          ? "no"
          : body.messages.at(-1).content;
    return Response.json({
      model: p.modelId,
      choices: [{ message: { content } }],
    });
  });
  assert.equal((await probe(p, yes)).tool, "pass");
  assert.equal(bodies.length, 3);
  assert(
    bodies.every(
      (b) => b.model === p.modelId && !("context" in b) && !("alias" in b),
    ),
  );
  wrong = true;
  const result = await probe(p, yes);
  assert.equal(result.tool, "fail");
  assert.equal(result.assistantResult, "skip");
  const noStream = await probe(
    { ...p, probe: { ...p.probe, stream: false } },
    yes,
  );
  assert.equal(noStream.requests, 1);
  assert.equal(noStream.tool, "skip");
});
test("a tool request cannot get a second 30s budget after a slow short answer", async (t) => {
  const timers = [];
  t.mock.method(AbortSignal, "timeout", () => {
    const timer = new AbortController();
    timers.push(timer);
    return timer.signal;
  });
  t.mock.method(globalThis, "fetch", async (_, { body, signal }) => {
    const { messages, stream } = JSON.parse(body);
    if (stream) {
      timers[0].abort(new DOMException("deadline", "TimeoutError"));
      signal.throwIfAborted();
      return new Response("unexpected extra budget");
    }
    const content = messages[0].content.split(" ").at(-1);
    return Response.json({
      model: p.modelId,
      choices: [{ message: { content } }],
    });
  });
  const result = await probe(p, yes);
  assert.equal(result.chat, "pass");
  assert.equal(result.code, "TIMEOUT");
  assert.equal(result.requests, 2);
  assert.equal(timers.length, 1);
});
test("listing is independent of profile selection", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ data: [{ id: "A" }] }),
  );
  assert.deepEqual(await listModels(p, yes), ["A"]);
  assert.equal(p.modelId, "Org/Unknown:Q");
});
