import test from "node:test";
import assert from "node:assert/strict";
import { bindFilters } from "../web/filters.js";
import { search } from "../src/catalog.js";
import cases from "../data/cases.json" with { type: "json" };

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
