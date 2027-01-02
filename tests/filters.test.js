import test from "node:test";
import assert from "node:assert/strict";
import { bindFilters, suggestedId } from "../web/filters.js";
import { search } from "../src/catalog.js";
import cases from "../data/cases.json" with { type: "json" };

test("only suggest standalone namespaced model IDs, preserving exact spelling", () => {
  for (const id of ["moonlit-lab/tideglass:7b-q4", "Org/Model_A.2"])
    assert.equal(suggestedId(id), id);
  for (const query of [
    "",
    "模型未找到",
    "404/NotFound",
    "HTTP/500",
    "model/not-found",
    "error/bad-id",
    "model not found: lab/model",
    "foo:bar",
    "https://example.org/v1",
    "/home/dev/private",
    "lab/model?token=value",
    "Bearer example",
    "lab/sk-test",
    "hf_example/model",
    "org/model:token",
    "org/api-key",
    "org/name@host",
    "x/<script>",
  ])
    assert.equal(suggestedId(query), "");
});

test("committing a focused search does not replace the card being tapped", () => {
  const form = {};
  let cards;
  bindFilters(form, () => {
    cards = search(cases, { q: "模型未找到" });
  });
  form.oninput();
  const target = cards.find(({ c }) => c.backend === "Ollama");
  assert.ok(target);
  form.onchange?.();
  assert.ok(cards.includes(target));
});

test("reset restores the count and all results before the native reset action", () => {
  const fields = [
    { name: "q", value: "模型未找到", defaultValue: "" },
    { name: "backend", value: "vLLM", defaultValue: "" },
  ];
  const form = { querySelectorAll: () => fields };
  let results,
    cancelled = false;
  bindFilters(form, () => {
    results = search(
      cases,
      Object.fromEntries(fields.map((f) => [f.name, f.value])),
    );
  });
  form.oninput();
  assert.equal(results.length, 2);
  form.onreset({
    preventDefault: () => {
      cancelled = true;
    },
  });
  assert.ok(cancelled);
  assert.equal(results.length, cases.length);
  assert.ok(results.every((r) => r.diff.length === 0));
  assert.ok(fields.every((f) => f.value === ""));
});
