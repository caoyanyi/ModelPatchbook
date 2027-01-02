import { parse, visit } from "jsonc-parser";
import { version } from "./catalog.js";
export class Problem extends Error {}
function check(ok, field) {
  if (!ok) throw new Problem(field);
}
function fields(obj, keys, path) {
  check(
    obj &&
      typeof obj === "object" &&
      !Array.isArray(obj) &&
      Object.keys(obj).every((k) => keys.includes(k)),
    path + "：结构或字段不支持",
  );
}
const clean = (s) =>
  typeof s === "string" &&
  s.length <= 512 &&
  s.trim() === s &&
  s.length &&
  !/[\x00-\x1f\x7f]/.test(s);
export function destination(base) {
  check(
    clean(base) && /^https?:\/\/[^/]/.test(base) && !/[?#@\\\s]/.test(base),
    "baseURL：禁止凭据、查询、片段或空白",
  );
  let url;
  try {
    url = new URL(base);
  } catch {
    throw new Problem("baseURL：地址格式错误");
  }
  const remote = !["127.0.0.1", "[::1]", "localhost"].includes(url.hostname);
  check(
    !remote || url.protocol === "https:",
    "baseURL：非回环地址必须使用 HTTPS",
  );
  check(
    !/\/chat\/completions\/*$/.test(url.pathname),
    "baseURL：仅填 API 前缀",
  );
  return { root: url.href.replace(/\/+$/, ""), remote };
}
export const modelIdError =
  "请填写精确模型 ID（modelId），例如组织/模型:标签；不能留空或包含首尾空格。";
export function profile(p) {
  fields(
    p,
    [
      "schemaVersion",
      "name",
      "backend",
      "backendVersion",
      "modelId",
      "baseURL",
      "alias",
      "auth",
      "declared",
      "observed",
      "probe",
      "price",
      "quantization",
      "digest",
    ],
    "profile",
  );
  check(p.schemaVersion === 1, "schemaVersion：仅支持 v1");
  for (const k of ["name", "backend"]) check(clean(p[k]), k);
  check(clean(p.modelId), modelIdError);
  for (const k of ["alias", "backendVersion", "quantization", "digest"])
    if (k in p && p[k] !== "") check(clean(p[k]), k);
  destination(p.baseURL);
  fields(p.auth, ["type", "env"], "auth");
  check(
    p.auth.type === "none"
      ? !("env" in p.auth)
      : p.auth.type === "bearer" &&
          typeof p.auth.env === "string" &&
          /^[A-Za-z_][A-Za-z0-9_]*$/.test(p.auth.env),
    "auth：仅支持 none 或 bearer + env",
  );
  for (const key of ["declared", "observed"]) {
    const v = p[key];
    if (v === undefined) continue;
    fields(v, ["context", "tools"], key);
    if ("context" in v)
      check(Number.isSafeInteger(v.context) && v.context > 0, key + ".context");
    if ("tools" in v) check(typeof v.tools === "boolean", key + ".tools");
  }
  const b = p.probe;
  fields(b, ["timeoutSec", "maxOutput", "temperature", "stream"], "probe");
  check(
    Number.isInteger(b.timeoutSec) && b.timeoutSec >= 1 && b.timeoutSec <= 30,
    "probe.timeoutSec：1–30",
  );
  check(
    Number.isInteger(b.maxOutput) && b.maxOutput >= 1 && b.maxOutput <= 128,
    "probe.maxOutput：1–128",
  );
  check(typeof b.stream === "boolean", "probe.stream");
  if ("temperature" in b)
    check(
      Number.isFinite(b.temperature) &&
        b.temperature >= 0 &&
        b.temperature <= 2,
      "probe.temperature：0–2",
    );
  if ("price" in p) {
    fields(p.price, ["currency", "input", "output"], "price");
    check(
      typeof p.price.currency === "string" &&
        /^[A-Z]{3}$/.test(p.price.currency),
      "price.currency",
    );
    for (const k of ["input", "output"])
      if (k in p.price)
        check(Number.isFinite(p.price[k]) && p.price[k] >= 0, "price." + k);
  }
  return p;
}
export function estimate(price, input, output) {
  return [price?.input, price?.output, input, output].every(
    (x) => Number.isFinite(x) && x >= 0,
  )
    ? (input * price.input + output * price.output) / 1e6
    : null;
}
export function inspect(text, p, cli = version, source = "unknown") {
  profile(p);
  const errors = [],
    config = parse(text, errors, { allowTrailingComma: true });
  if (errors.length) {
    const prefix = text.slice(0, errors[0].offset).split(/\r\n?|\n/);
    throw new Problem(
      "JSONC：第 " +
        prefix.length +
        " 行，第 " +
        (prefix.at(-1).length + 1) +
        " 列",
    );
  }
  const stack = [];
  visit(text, {
    onObjectBegin: () => stack.push(new Set()),
    onObjectEnd: () => stack.pop(),
    onObjectProperty: (k) => {
      check(!stack.at(-1).has(k), "JSONC：重复字段");
      stack.at(-1).add(k);
    },
  });
  check(
    config && typeof config === "object" && !Array.isArray(config),
    "JSONC：需要对象",
  );
  const notes = [];
  if (cli !== version) notes.push("OpenCode 版本未知，仅列疑点");
  notes.push(
    ["project", "user", "explicit"].includes(source)
      ? "来源：" + source + "；未检查其他覆盖项"
      : "配置来源未知；检查项目、用户与命令行覆盖",
  );
  if (
    Object.keys(config).some(
      (k) =>
        ![
          "$schema",
          "provider",
          "model",
          "small_model",
          "permission",
          "agent",
        ].includes(k),
    )
  )
    notes.push("含未核对字段");
  const ref = typeof config.model === "string" ? config.model : "";
  const i = ref.indexOf("/"),
    name = ref.slice(0, i),
    id = ref.slice(i + 1);
  const provider =
    i > 0 && Object.hasOwn(config.provider ?? {}, name)
      ? config.provider[name]
      : null;
  if (!provider) notes.push("model：缺少对应 provider");
  if (!Object.hasOwn(provider?.models ?? {}, id))
    notes.push("provider.models：缺少对应模型键");
  if ((provider?.models?.[id]?.id ?? id) !== p.modelId)
    notes.push("model：精确 ID 不符，检查别名和标签");
  const url = provider?.options?.baseURL;
  if (
    typeof url !== "string" ||
    url.replace(/\/+$/, "") !== p.baseURL.replace(/\/+$/, "")
  )
    notes.push("provider.options.baseURL：核对 API 前缀");
  if (provider?.options?.apiKey) notes.push("请只使用环境变量引用，不保存密钥");
  return notes;
}
export function changes(before, after, path = "") {
  if (before === after) return [];
  if (before === undefined && after && typeof after === "object") before = {};
  if (after === undefined && before && typeof before === "object") after = {};
  if (
    before &&
    after &&
    typeof before === "object" &&
    typeof after === "object"
  ) {
    return [
      ...new Set([...Object.keys(before), ...Object.keys(after)]),
    ].flatMap((k) => changes(before[k], after[k], path ? path + "." + k : k));
  }
  return [{ field: path, before: before ?? null, after: after ?? null }];
}
