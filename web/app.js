import {
  search,
  compare,
  identity,
  layers,
  labels,
  states,
  evidence,
} from "../src/catalog.js";
import { bindFilters } from "./filters.js";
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
const brand = `<a href="./index.html" class="brand"><svg width="34" height="34" viewBox="0 0 36 36"><rect width="36" height="36" rx="10" fill="#3456d7"/><path d="M7 10l11 4 11-4v15l-11 4-11-4z" fill="white"/><path d="M18 14v15M7 15l11 4 11-4" fill="none" stroke="#3456d7" stroke-width="2"/></svg>ModelPatchbook</a>`;
app.innerHTML = `<header><div class="wrap">${brand}<nav><a href="./index.html" class="active">兼容手册</a><a href="./index.html#check">本地体检</a></nav><small class="safe">● 离线模式</small></div></header><main class="wrap"></main><footer class="wrap">ModelPatchbook &nbsp; / &nbsp; 快照 ${stamp} · Schema v1 <a href="./index.json" download>下载索引 ↓</a></footer>`;
const main = app.querySelector("main");
function handbook() {
  main.innerHTML = `<section class="hero"><div class="kicker">OPENCODE &nbsp; / &nbsp; COMPATIBILITY</div><h1>模型兼容性手册</h1><p>从报错定位到具体版本。先核对差异，再改一项复测。</p>
<svg class="art" viewBox="0 0 240 140" fill="none" aria-hidden="true">${[2, 1, 0].map((i) => `<path d="M123 ${6 + i * 23}l87 38-87 38-87-38z" fill="${["#395be5", "#9fb3ff", "#d8e3ff"][i]}" stroke="white" stroke-width="2"/>`).join("")}<path d="M99 42l18 9 29-16" stroke="white" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg></section>
<form id="filters"><label class="search"><svg width="21" height="21" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="9" r="7"/><path d="M14 14l6 6"/></svg><input name="q" placeholder="搜索报错、模型或案例编号，例如「模型未找到」" aria-label="搜索"><kbd>/</kbd></label>
<div class="fields">${["backend", "assistant", "backendVersion", "modelId"].map((k) => `<label>${labels[k]}<input name="${k}" list="${k}" placeholder="全部"><datalist id="${k}">${options([...new Set(cases.map((c) => c[k]))])}</datalist></label>`).join("")}<button type="reset">清除筛选</button></div></form>
<div class="row"><h2>排查案例 <small id="count"></small></h2><a href="#check">手填本地档案 →</a></div><div id="results"></div>`;
  const form = document.querySelector("form");
  function update() {
    const query = Object.fromEntries(new FormData(form));
    const results = search(cases, query);
    document.querySelector("#count").textContent = results.length + " 条";
    document.querySelector("#results").innerHTML =
      results
        .map(
          ({ c, diff }) =>
            `<a class="card" href="./${c.id}.html"><div class="row"><span class="provider ${c.backend === "vLLM" ? "violet" : ""}">${esc(c.backend)} <span>${esc(c.backendVersion)}</span></span><small>${esc(c.status)}</small></div><h3>${esc(c.title)}</h3><code>${esc(c.modelId)}</code><div class="sub">${diff.length ? "相近 · 差异：" + diff.map((k) => labels[k]).join("、") : "OpenCode " + esc(c.assistant) + " · " + esc(c.category)} <b>→</b></div></a>`,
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
function check() {
  main.innerHTML = `<section class="panel"><div class="kicker">LOCAL PROFILE</div><h1>本地档案</h1><p>填写未收录的模型，下载供命令行体检使用。数据不上传。</p><form class="profile"><label>名称<input name="name" required value="本地模型"></label><label>后端<input name="backend" required value="Ollama"></label><label>Base URL<input name="baseURL" type="url" required value="http://127.0.0.1:11434/v1"></label><label>精确模型 ID<input name="modelId" required placeholder="组织/模型:标签"></label><label>别名<input name="alias"></label><button>下载档案 ↓</button></form><p id="notice"></p></section>`;
  main.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    const p = {
      schemaVersion: 1,
      ...Object.fromEntries(new FormData(e.target)),
      auth: { type: "none" },
      probe: { stream: true, maxOutput: 128, timeoutSec: 30 },
    };
    const url = new URL(p.baseURL);
    if (
      url.username ||
      url.password ||
      /[?#]/.test(p.baseURL) ||
      !(
        url.protocol === "https:" ||
        (url.protocol === "http:" && url.hostname === "127.0.0.1")
      )
    ) {
      document.querySelector("#notice").textContent =
        "请检查协议和地址，禁止凭据、查询和片段。";
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(p, null, 2)]));
    a.download = "model.private.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
}
function render() {
  document.onkeydown = null;
  const local = location.hash === "#check";
  app
    .querySelectorAll("nav a")
    .forEach((el, i) => el.classList.toggle("active", local === Boolean(i)));
  if (detail) article(detail);
  else if (local) check();
  else handbook();
}
window.onhashchange = render;
render();
