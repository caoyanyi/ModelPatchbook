import test from "node:test";
test("adding or removing both context and tools counts as two leaf changes", () => {
  const group = { declared: { context: 8192, tools: true } };
  for (const [before, after] of [
    [{}, group],
    [group, {}],
  ]) {
    assert.deepEqual(
      changes(before, after).map((x) => x.field),
      ["declared.context", "declared.tools"],
    );
  }
});
import assert from "node:assert/strict";
import {
  profile,
  inspect,
  estimate,
  changes,
  destination,
} from "../src/profile.js";
import p from "../examples/ollama.json" with { type: "json" };

test("profile preserves exact identity; rejects stray fields and invalid budgets", () => {
  for (const modelId of ["", "   ", " Lab/Model:Q4", "Lab/Model:Q4 "])
    assert.throws(() => profile({ ...p, modelId }), /请填写精确模型 ID/);
  assert.equal(
    profile({ ...p, modelId: "X/Case:Q", alias: "alias" }).modelId,
    "X/Case:Q",
  );
  for (const patch of [
    { key: "ignored" },
    { probe: { ...p.probe, timeoutSec: 0 } },
    { declared: { context: -1 } },
    { auth: { type: "bearer", env: "a b" } },
    { price: { currency: "USD", input: -1 } },
  ])
    assert.throws(() => profile({ ...p, ...patch }));
  for (const url of [
    "https://name:pw@host",
    "http://example.org",
    "http://localhost?",
    "http://localhost/#info",
    "https://host/chat/completions",
  ])
    assert.throws(() => destination(url));
  assert.equal(
    destination("https://example.org/v2/").root,
    "https://example.org/v2",
  );
});
test("price needs both readings; baseline changes one field without mutation", () => {
  const price = { currency: "USD", input: 2, output: 4 };
  assert.equal(estimate(price, 1000, 500), 0.004);
  assert.equal(estimate(price, undefined, 0), null);
  assert.deepEqual(changes(p, { ...p, modelId: "new" }), [
    { field: "modelId", before: p.modelId, after: "new" },
  ]);
});
test("JSONC handles syntax, duplicate keys, unknown sources, namespaces and aliases", () => {
  assert.throws(() => inspect("{\n@}", p), /第 2 行/);
  assert.throws(() => inspect('{"model":0,"model":1}', p), /重复/);
  const config = {
    model: "demo/key",
    provider: {
      demo: {
        options: { baseURL: p.baseURL },
        models: { key: { id: p.modelId } },
      },
    },
  };
  assert.equal(
    inspect("// comment\n" + JSON.stringify(config), p, "1.2.27", "project")
      .length,
    1,
  );
  const notes = inspect('{"unknown":1,}', p, "0").join(" ");
  assert.match(notes, /版本未知/);
  assert.match(notes, /未核对字段/);
});
