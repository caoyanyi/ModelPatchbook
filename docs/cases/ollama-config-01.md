# 配置修改后仍指向旧模型

快照 2026-12-27 · 仅本机 · 2026-12-25 · Linux x64 CPU · 本机 CLI 单次验证 · 非社区复现

离线检查项目片段：model 引用旧键，provider.models 不含该键。未推断运行时生效配置。

local/qwen2.5 → local/qwen2.5:0.5b-instruct-q4_K_M

分别检查用户与项目片段，比较 model 和 provider 的键；只在副本修正引用。

撤销：丢弃副本，重新选择原始档案。

反例：命令行参数可能覆盖文件选择。缺少来源时不能确认生效值。

CONFIG

- OpenCode：1.2.27
- 后端：Ollama
- 后端版本：0.18.0
- 模型 ID：qwen2.5:0.5b-instruct-q4_K_M
- 系统：Linux x64
- 启动方式：CLI
- 配置来源：显式项目片段
- 量化 / 精度：Q4_K_M
- 上下文：4096
- 用例：config-v1
- 判定器：v1
- 短答：未执行
- 流式工具：未执行
- 助手读取：未执行