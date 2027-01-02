import {
  search,
  compare,
  identity,
  layers,
  labels,
  states,
  evidence,
} from "../src/catalog.js";
import { bindFilters, suggestedId } from "./filters.js";
import {
  profile,
  inspect,
  estimate,
  Problem,
  modelIdError,
} from "../src/profile.js";
import { importReport } from "../src/reports.js";
const { stamp, cases, runs, reviews } = BOOK;
for (const c of cases)
  c.status = evidence(
    c,
    runs,
    reviews.findLast((r) => r.caseId === c.id),
    Date.parse(new Date().toISOString().slice(0, 10)),
  );
const page = document.body.dataset.page;
const detail = cases.find((c) => c.id === page);
const esc = (x) =>
  String(x ?? "未知").replace(/[&<>"']/g, (s) => "&#" + s.charCodeAt(0) + ";");
const options = (values) =>
  values.map((x) => `<option>${esc(x)}</option>`).join("");
const app = document.querySelector("#app");
const home = detail ? "./index.html" : "#";
const brand = `<a href="${home}" class="brand"><svg width="34" height="34" viewBox="0 0 36 36"><rect width="36" height="36" rx="10" fill="#3456d7"/><path d="M7 10l11 4 11-4v15l-11 4-11-4z" fill="white"/><path d="M18 14v15M7 15l11 4 11-4" fill="none" stroke="#3456d7" stroke-width="2"/></svg>ModelPatchbook</a>`;
app.innerHTML = `<header><div class="wrap">${brand}<nav><a href="${home}" class="active">兼容手册</a><a href="${detail ? "./index.html" : ""}#check">本地体检</a></nav><small class="safe">● 离线模式</small></div></header><main class="wrap"></main><footer class="wrap">ModelPatchbook &nbsp; / &nbsp; 快照 ${stamp} · Schema v1 <a href="./index.json" download>下载索引 ↓</a></footer>`;
const main = app.querySelector("main");
const draft = document.createElement("div");
function profileDraft() {
  if (!draft.hasChildNodes()) check(draft);
  return draft;
}
let playback = [];
function demo() {
  main.innerHTML =
    '<section class="panel"><a href="#">← 返回手册</a><h1>30 秒实录 · 定位配置不一致</h1><p>本机终端实录：检查两个项目片段，导入工具回读失败报告。不会执行命令。</p><button>重新播放</button><pre class="terminal"></pre></section>';
  const play = () => {
    playback.forEach(clearTimeout);
    const terminal = main.querySelector("pre");
    terminal.textContent = "";
    playback = DEMO.map(([t, , s]) =>
      setTimeout(() => (terminal.textContent += s), t * 1000),
    );
  };
  main.querySelector("button").onclick = play;
  play();
}
function handbook() {
  main.innerHTML = `<section class="hero"><div class="kicker">OPENCODE &nbsp; / &nbsp; COMPATIBILITY</div><h1>模型兼容性手册</h1><p>从报错定位到具体版本。先核对差异，再改一项复测。</p>
<svg class="art" viewBox="0 0 240 140" fill="none" aria-hidden="true">${[2, 1, 0].map((i) => `<path d="M123 ${6 + i * 23}l87 38-87 38-87-38z" fill="${["#395be5", "#9fb3ff", "#d8e3ff"][i]}" stroke="white" stroke-width="2"/>`).join("")}<path d="M99 42l18 9 29-16" stroke="white" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg></section>
<form id="filters"><label class="search"><svg width="21" height="21" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="9" r="7"/><path d="M14 14l6 6"/></svg><input name="q" placeholder="搜索报错、模型或案例编号" aria-label="搜索" aria-describedby="search-example"><kbd>/</kbd></label>
<small id="search-example">例如「模型未找到」</small>
<div class="fields">${["backend", "assistant", "backendVersion", "modelId"].map((k) => `<label>${labels[k]}<input name="${k}" list="${k}" placeholder="全部"><datalist id="${k}">${options([...new Set(cases.map((c) => c[k]))])}</datalist></label>`).join("")}<button type="reset">清除筛选</button></div></form>
<div class="row"><h2>排查案例 <small id="count"></small></h2><a href="#check">手填本地档案 →</a></div><div id="results"></div>`;
  main
    .querySelector(".hero p")
    .insertAdjacentHTML("beforeend", ' <a href="#demo">看 30 秒实录 →</a>');
  const form = document.querySelector("form");
  form.insertAdjacentHTML(
    "beforeend",
    `<details><summary>更多环境字段 · 全部已知且一致才算精确匹配</summary><div class="fields">${identity
      .slice(4)
      .map(
        (k) =>
          `<label>${labels[k]}<input name="${k}" list="${k}" placeholder="未知"><datalist id="${k}">${options([...new Set(cases.map((c) => c[k]))])}</datalist></label>`,
      )
      .join("")}</div></details>`,
  );
  form.onsubmit = (e) => e.preventDefault();
  const manual = main.querySelector('a[href="#check"]');
  function update() {
    const query = Object.fromEntries(new FormData(form));
    const results = search(cases, query);
    const id = !results.length && suggestedId(query.q);
    const canFill = id && !draft.querySelector("[name=modelId]")?.value;
    manual.textContent = canFill ? "手填本地档案 · 带入 ID" : "手填本地档案 →";
    manual.onclick = canFill
      ? (event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
            return;
          const field = profileDraft().querySelector("[name=modelId]");
          if (!field.value) {
            field.value = id;
            field.dispatchEvent(new Event("input", { bubbles: true }));
          }
        }
      : null;
    document.querySelector("#count").textContent = results.length + " 条";
    document.querySelector("#results").innerHTML =
      results
        .map(
          ({ c, diff, exact }) =>
            `<a class="card" href="./${c.id}.html"><div class="row"><span class="provider ${c.backend === "vLLM" ? "violet" : ""}">${esc(c.backend)} <span>${esc(c.backendVersion)}</span></span><small>${exact ? "精确匹配 · " : ""}${!exact && c.status === "已推荐" ? "仅参考" : esc(c.status)}</small></div><h3>${esc(c.title)}</h3><code>${esc(c.modelId)}</code><div class="sub">${diff.length ? "相近 · 差异：" + diff.map((k) => labels[k]).join("、") : "OpenCode " + esc(c.assistant) + " · " + esc(c.category)} <b>→</b></div></a>`,
        )
        .join("") || "<p>没有匹配案例，请清除筛选或手填本地档案。</p>";
  }
  bindFilters(form, update);
  document.onkeydown = (e) => {
    if (e.key === "/" && e.target === document.body) {
      e.preventDefault();
      form.elements.q.focus();
    }
  };
  update();
}
function article(c) {
  const others = cases.filter((x) => x.modelId === c.modelId && x.id !== c.id);
  main.innerHTML = `<div class="row"><a href="./index.html">← 所有案例</a><a download href="./${c.id}.md">Markdown ↓</a></div>
<section class="panel"><div class="kicker">${esc(c.id)} &nbsp; / &nbsp; ${esc(c.status)}</div><h1>${esc(c.title)}</h1><p>${esc(c.symptom)}</p><div class="facts">${identity.map((k) => `<div><small>${labels[k]}</small><br>${esc(c[k])}</div>`).join("")}</div>
<h2>复测证据</h2><p>${esc(c.source)} · ${esc(c.date)} · ${esc(c.code)}</p>
<div class="facts">${layers.map((k) => `<div>${labels[k]} · ${states[c[k]]}</div>`).join("")}</div>
<h2>单项对照</h2><code>${esc(c.before)} → ${esc(c.after)}</code><p>${esc(c.steps)}</p><p>撤销：${esc(c.rollback)}</p><p>反例：${esc(c.counter)}</p>
<h2>同模型对照</h2><select aria-label="选择对照记录"><option value="">选择另一条记录</option>${options(others.map((x) => x.id))}</select><div id="delta"><p>没有同用例历史？用 CLI 保存本地基线。</p></div></section>`;
  const verified = runs.filter((r) => r.caseId === c.id && r.verified);
  const history = reviews.filter((r) => r.caseId === c.id);
  if (verified.length || history.length)
    main
      .querySelector(".panel")
      .insertAdjacentHTML(
        "beforeend",
        `<h2>社区证据与审核</h2>${verified.map((r) => `<p>${r.at} · PR #${r.sourcePR} · ${r.counter ? "反例" : "复测"} · ${layers.map((k) => states[r[k]]).join(" / ")}</p>`).join("")}${history.map((r) => `<p>${r.at} · PR #${r.sourcePR} · ${r.approved ? "审核通过" : "暂停"} · ${esc(r.resolution)}</p>`).join("")}`,
      );
  const select = main.querySelector("select");
  select.onchange = () => {
    const other = others.find((x) => x.id === select.value);
    const [a, b] = [c, other].sort((x, y) =>
      (x.date ?? "9999").localeCompare(y.date ?? "9999"),
    );
    document.querySelector("#delta").innerHTML = other
      ? `<p>${a.id} → ${b.id} · ${a.scenario !== b.scenario || a.judge !== b.judge ? "用例或判定器不同，仅供对照" : "不继承推荐"}</p>` +
        [...compare(a, b), ...layers]
          .map(
            (k) =>
              `<p>${labels[k]}：${esc(states[a[k]] ?? a[k])} → ${!b.date || b[k] === "skip" ? "新版未测" : esc(states[b[k]] ?? b[k])}</p>`,
          )
          .join("")
      : "";
  };
}
function check(main) {
  const field = (label, name, attrs = "") =>
    `<label>${label}<input name="${name}" ${attrs}></label>`;
  const num = (label, name, attrs = "") =>
    field(label, name, 'type="number" ' + attrs);
  const select = (label, name, choices) =>
    `<label>${label}<select name="${name}">${options(choices)}</select></label>`;
  main.innerHTML = `<section class="panel"><div class="kicker">LOCAL PROFILE</div><h1>本地体检</h1><p>只读取所选片段。不上传、不写回，也不访问模型端点。</p>
 <form class="profile">
 ${field("名称", "name", 'required value="本地模型"')}${field("后端", "backend", 'required value="Ollama"')}
 ${field("Base URL", "baseURL", 'required value="http://127.0.0.1:11434/v1"')}<label>精确模型 ID<input name="modelId" placeholder="组织/模型:标签" aria-required="true" aria-describedby="model-error"><span id="model-error" role="alert"></span></label>
 ${field("后端版本", "backendVersion")}${field("别名（仅展示）", "alias")}
 ${select("认证", "auth", ["none", "bearer"])}${field("环境变量名（勿填密钥）", "env")}
 ${num("声明上下文", "context", 'min="1"')}${num("运行读数", "observed", 'min="1"')}
 ${select("流式", "stream", ["开启", "关闭"])}${select("工具声明", "tools", ["未知", "支持", "不支持"])}
 ${num("输出上限", "maxOutput", 'required min="1" max="128" value="128"')}${num("超时（秒）", "timeoutSec", 'required min="1" max="30" value="30"')}
 ${num("温度", "temperature", 'min="0" max="2" step="any"')}${field("OpenCode 版本", "assistant", 'value="1.2.27"')}
 ${select("配置来源", "source", ["unknown", "user", "project", "explicit"])}${field("配置片段", "config", 'type="file" accept=".json,.jsonc"')}
 <button value="inspect">体检所选片段</button><button value="preview">验证并预览档案</button>
 </form><pre id="notice" role="status"></pre>
 <section id="preview" hidden><h2>档案预览</h2><p>请核对以下 JSON，确认后再下载。档案包含本地地址，请勿公开。</p>
 <pre></pre><button type="button">确认下载档案 ↓</button></section></section>
 <section class="panel"><h2>费用计算 · 每百万 token</h2><p>实际用量以服务回报为准，助手用量另计。下载档案时一并保存单价。</p>
 <form class="profile" id="cost">${num("输入单价", "input", 'min="0" step="any"')}${num("输出单价", "output", 'min="0" step="any"')}${num("输入 token", "inTokens", 'min="0"')}${num("输出 token", "outTokens", 'min="0"')}${field("币种", "currency", 'placeholder="USD" maxlength="3"')}<output>未知</output></form></section>
 <section class="panel"><h2>离线报告导入</h2><p>仅读取 ModelPatchbook v1，不改变证据等级。</p>${field("报告", "report", 'type="file" accept=".json"')}<pre id="report-out" role="status"></pre></section>`;
  const cost = main.querySelector("#cost");
  const form = main.querySelector("form");
  const out = main.querySelector("#notice");
  const preview = main.querySelector("#preview");
  const json = preview.querySelector("pre");
  const model = form.elements.modelId;
  const error = form.querySelector("#model-error");
  const clearPreview = () => {
    preview.hidden = true;
    json.textContent = "";
    out.textContent = "";
  };
  form.oninput = clearPreview;
  model.oninput = () => {
    error.textContent = "";
    model.removeAttribute("aria-invalid");
  };
  const values = (form) => Object.fromEntries(new FormData(form));
  const price = ({ input, output, currency }) => ({
    currency,
    ...(input ? { input: +input } : {}),
    ...(output ? { output: +output } : {}),
  });
  cost.onsubmit = (e) => e.preventDefault();
  cost.oninput = (e) => {
    if (
      !preview.hidden &&
      ["input", "output", "currency"].includes(e.target.name)
    )
      clearPreview();
    const f = values(cost),
      amount = estimate(
        price(f),
        f.inTokens ? +f.inTokens : null,
        f.outTokens ? +f.outTokens : null,
      );
    cost.querySelector("output").textContent =
      amount == null || !/^[A-Z]{3}$/.test(f.currency)
        ? "未知"
        : f.currency + " " + amount;
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    clearPreview();
    const f = values(e.target),
      c = values(cost);
    const p = {
      schemaVersion: 1,
      name: f.name,
      backend: f.backend,
      backendVersion: f.backendVersion,
      alias: f.alias,
      modelId: f.modelId,
      baseURL: f.baseURL,
      auth:
        f.auth === "none" ? { type: "none" } : { type: "bearer", env: f.env },
      declared: {
        ...(f.context ? { context: +f.context } : {}),
        ...(f.tools === "未知" ? {} : { tools: f.tools === "支持" }),
      },
      observed: f.observed ? { context: +f.observed } : {},
      probe: {
        stream: f.stream === "开启",
        maxOutput: +f.maxOutput,
        timeoutSec: +f.timeoutSec,
        ...(f.temperature ? { temperature: +f.temperature } : {}),
      },
      ...(c.currency || c.input || c.output ? { price: price(c) } : {}),
    };
    try {
      profile(p);
      if (e.submitter?.value === "inspect") {
        if (!f.config?.size || f.config.size > 1048576) {
          out.textContent = "请选择不超过 1 MiB 的 JSON 或 JSONC 文件。";
          return;
        }
        out.textContent = inspect(
          await f.config.text(),
          p,
          f.assistant,
          f.source,
        ).join("\n");
      } else {
        json.textContent = JSON.stringify(p, null, 2);
        preview.hidden = false;
        preview.scrollIntoView({ block: "nearest" });
      }
    } catch (err) {
      if (err instanceof Problem && err.message === modelIdError) {
        error.textContent = err.message;
        model.setAttribute("aria-invalid", "true");
        model.focus();
        return;
      }
      out.textContent =
        err instanceof Problem ? err.message : "无法读取所选片段。";
    }
  };
  preview.querySelector("button").onclick = () => {
    if (preview.hidden) return;
    const a = document.createElement("a");
    const url = URL.createObjectURL(
      new Blob([json.textContent], { type: "application/json" }),
    );
    a.href = url;
    a.download = "model.private.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    out.textContent = "档案仅保存在本机。请用 CLI 单独确认网络检查。";
  };
  main.querySelector("[name=report]").onchange = async (e) => {
    const f = e.target.files[0],
      out = main.querySelector("#report-out");
    out.textContent = "";
    if (!f) return;
    try {
      if (f.size > 4096) throw Error();
      const r = importReport(JSON.parse(await f.text()));
      out.textContent = [
        r.date,
        r.source,
        r.scenario,
        ...layers.map((k) => labels[k] + "：" + states[r[k]]),
        r.code,
      ].join("\n");
    } catch {
      out.textContent = "格式不支持，请导入 ModelPatchbook v1 报告或手填档案。";
    }
  };
}
function render() {
  playback.forEach(clearTimeout);
  document.onkeydown = null;
  const local = location.hash === "#check";
  app
    .querySelectorAll("nav a")
    .forEach((el, i) => el.classList.toggle("active", local === Boolean(i)));
  if (detail) article(detail);
  else if (location.hash === "#demo") demo();
  else if (local) main.replaceChildren(profileDraft());
  else handbook();
}
window.onhashchange = render;
render();
