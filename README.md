# ModelPatchbook

[首个案例：模型未找到 / Model not found](docs/cases/ollama-id-01.md) · [复测 / Contribute](CONTRIBUTING.md) · [维护 / Maintenance](docs/maintenance.md)

OpenCode 自定义模型的离线兼容手册与本机诊断工具。**不是推荐榜**。六条记录来自 Ollama 和 vLLM 各一次错误 ID、项目配置片段检查及流式工具尝试。两个模型均短答通过、工具回读失败，助手层未执行。独立复现尚缺，不发行。

Offline handbook and local diagnostics for custom OpenCode models. The six local attempts are not endorsements. Neither backend passed strict tool readback, so no real assistant pass is claimed. The Docker integration test uses a synthetic provider. No telemetry or background services.

## 试用 / Try it

Linux x64, Node.js 24 LTS (22+). Source checkout only / 源码安装：

```sh
npm ci --ignore-scripts
npm run check
npm run candidate
```

已解压的候选包无需安装依赖。直接打开 dist/index.html，搜索「模型未找到」，或打开 dist/ollama-id-01.html。首页可离线回放 30 秒终端实录。仓库中的 docs/cases 是固定日期快照，时效以实时生成的手册为准。

搜索 `moonlit-lab/tideglass:7b-q4` 没有案例时，可点「手填本地档案 · 带入 ID」填入空白 ID。仅对形如「组织/模型[:标签]」的候选项提供此操作，不要搜索密钥。手册与本地体检之间切换会在当前页面保留草稿，不写入网址或本地存储。先「验证并预览档案」，核对 JSON 后再确认下载；修改字段后须重新预览。

In an extracted candidate, skip installation. Open dist/index.html directly for offline search, case links and the 30-second terminal recording. For an unmatched namespaced ID, explicitly choose to fill a blank ID in the local draft. Preview the private JSON before confirming the download. Run these commands from the project or candidate root:

```sh
node src/cli.js inspect examples/ollama.json examples/opencode.jsonc --version 1.2.27 --source project
node src/cli.js inspect examples/vllm.json examples/vllm.jsonc --source project
node src/cli.js import submissions/example.json
node src/cli.js baseline examples/ollama.json copy.private.json
# Edit just modelId in the copy, then compare:
node src/cli.js diff examples/ollama.json copy.private.json
```

入门复测：只在配置副本中把 model 改为 local/qwen2.5:0.5b-instruct-q4_K_M，再做离线体检。来源提示应保留，模型键不符的提示应消失。只删除自己创建的副本即可撤销。

First task: correct the model reference in a copy of the JSONC sample. The missing-key warning should clear; the source caveat should remain. No workspace scanning, config writes or automatic fixes. Profiles are selected by path, not display name. Keep private files local. Delete your copies, run files and the extracted folder to clean up. Keep a previous archive for rollback.

## 主动联网 / Explicit network checks

```sh
node src/cli.js models examples/ollama.json
node src/cli.js probe examples/ollama.json --record first.private.json
node src/cli.js probe examples/ollama.json --record second.private.json
node src/cli.js history first.private.json second.private.json
node src/cli.js export first.private.json report.json
```

请先核对目标和费用；每次操作须交互输入 YES，远程 HTTPS 再次确认。不要将密钥放入档案、URL 或命令行。Bearer 仅填环境变量名，例如 `"auth":{"type":"bearer","env":"MODEL_TOKEN"}`。端点诊断共用最多 30 秒，最多三次请求，每次最多 128 输出 token，列表单独一次。服务方可能另计费。不支持强制限额时不要使用付费路径。

Supply the full API prefix, without query, credentials or fragment. No automatic /v1, redirects or retries. The models list never changes selection. Synthetic requests only; no user files are sent. Do not authorize untrusted profiles. Use `"price":{"currency":"USD","input":2,"output":4}` and `node src/cli.js cost PROFILE 1000 500` for an estimate of 0.004 USD. Missing usage is unknown. Export previews a strict allowlist and writes locally only on confirmation. Only versioned ModelPatchbook reports can be imported; never publish a private run.

## 可选隔离复测 / Optional isolated read

Use a trusted local Linux Docker engine and the pinned x64 binary. Prepare these separately, not in a project containing secrets. No network installs occur during checks.

```sh
docker pull node@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
mkdir -p .local/cli
npm pack opencode-linux-x64-baseline@1.2.27 --pack-destination .local/cli
tar -xzf .local/cli/opencode-linux-x64-baseline-1.2.27.tgz -C .local/cli
export MPB_OPENCODE="$PWD/.local/cli/package/bin/opencode"
node src/cli.js probe examples/ollama.json --assistant --record read.private.json
# Source checkout only, synthetic provider:
MPB_INTEGRATION=1 npm test
```

先过短答和工具层，再单独授权 OpenCode 1.2.27。只允许读取随机样例；网络隔离容器通过受限代理联系已确认端点，最多四次请求、120 秒。助手系统提示、合成任务与读回内容可能送到端点。不能验证隔离则跳过，不回退到宿主机执行。

The networkless container mounts only the pinned CLI, runner and synthetic marker read-only; runtime state lives in temporary memory. There is no host workspace mount. The broker requires the configured model, completed read evidence and an exact answer. Stop on missing isolation, failed prerequisites or budget. A local success is not a community recommendation.

## 本次环境 / Recorded setup

- Linux x64 CPU. Ollama 0.18.0: qwen2.5:0.5b-instruct-q4_K_M, 4096 context. vLLM 0.21.0+cpu: Qwen/Qwen2.5-0.5B-Instruct, FP32, 8192 context, auto tool choice and hermes parser.
- Append -missing to each exact ID for the negative attempt. The configuration examples intentionally reference obsolete keys. Use unchanged profiles for the tool attempts. Random markers mean outcomes can vary.
- Build output: .local/modelpatchbook.tgz, for internal checks only. No publication, redistribution or licensing approval is implied.
