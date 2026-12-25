import test from "node:test";
import assert from "node:assert/strict";
import { assistant, judge } from "../src/assistant.js";
import p from "../examples/ollama.json" with { type: "json" };
const success = { chat: "pass", tool: "pass", assistantResult: "skip" };
test("assistant cannot infer success without all three witnesses", () => {
  for (const [target, read, match, expected] of [
    [false, true, true, "skip"],
    [true, false, true, "unknown"],
    [true, true, false, "fail"],
    [true, true, true, "pass"],
  ]) {
    assert.equal(judge({ target, read, match }).assistantResult, expected);
  }
});
test("tool failure stops before assistant consent", async () => {
  const previous = { ...success, tool: "fail" };
  assert.deepEqual(await assistant(p, previous, () => assert.fail()), previous);
});
test(
  "pinned OpenCode runs in isolation against a synthetic provider",
  { skip: !process.env.MPB_INTEGRATION, timeout: 135000 },
  async (t) => {
    let marker;
    t.mock.method(globalThis, "fetch", async (url, { body }) => {
      const input = JSON.parse(body);
      assert.equal(input.model, p.modelId);
      assert.equal(input.max_tokens, 128);
      const hasRead = input.messages.some(
        (m) => m.role === "tool" && m.content.includes(marker),
      );
      const isTask = input.tools?.some((x) => x.function.name === "read");
      const payload = hasRead ? marker : "title";
      const delta =
        isTask && !hasRead
          ? {
              tool_calls: [
                {
                  index: 0,
                  id: "call_1",
                  type: "function",
                  function: {
                    name: "read",
                    arguments: '{"filePath":"/sample/marker.txt"}',
                  },
                },
              ],
            }
          : { content: payload };
      const head = {
        id: "chatcmpl-123",
        created: 1700000000,
        model: p.modelId,
      };
      if (!input.stream)
        return Response.json({
          ...head,
          object: "chat.completion",
          choices: [
            {
              index: 0,
              message: { role: "assistant", content: payload },
              finish_reason: "stop",
            },
          ],
        });
      const chunk = (delta, finish_reason = null) =>
        "data: " +
        JSON.stringify({
          ...head,
          object: "chat.completion.chunk",
          choices: [{ index: 0, delta, finish_reason }],
        }) +
        "\n\n";
      return new Response(
        chunk({ role: "assistant" }) +
          chunk(delta) +
          chunk({}, delta.tool_calls ? "tool_calls" : "stop") +
          "data: [DONE]\n\n",
      );
    });
    const actual = await assistant(p, success, (info) => {
      marker = info.marker;
      return !info.remote;
    });
    assert.equal(actual.assistantResult, "pass", JSON.stringify(actual));
    assert(actual.assistantRequests <= 4);
  },
);
