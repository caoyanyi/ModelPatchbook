# 维护与自愿反馈 / Maintenance & voluntary feedback

仅经同意在本地保存匿名代号，不提交私人记录。无后台采集。未发布，关注度未采集。
Keep voluntary rows locally, never commit identities. No telemetry. Attention metrics are uncollected prior to release.

| 周 / week | 匿名人 / person | case ID | cohort | 首次结果 / first outcome | seconds | first failed layer | consent |
| --- | --- | --- | --- | --- | --- | --- | --- |

同一人同条目只计首次，保留放弃项；10 分钟内成功读回人数 / 入组人数（含放弃），按组报告分子和分母。独立复现人数和案例数分别去重。不要按 stars / visitors 推断个人转化。
Deduplicate by participant and case; withdrawals stay in the denominator. Count unique people and reproduced cases separately.

| 周 / week | 期初 stars | 期末 stars | net | unique visitors | sources | comments |
| --- | --- | --- | --- | --- | --- | --- |

- 每周核对固定版本、反例、权限与第 31 天记录；过期暂停推荐并征集复测。Review conflicts first, then age, then independent pass streaks.
- Retain the prior reviewed archive and source revision before replacing a snapshot. For a false positive suspend approval, preserve counterexamples and rebuild from the prior reviewed rules with disputed status intact. Never remove the only dispute record during rollback.
- 许可清单：核对项目名、代码及原创手册授权、每项证据授权、依赖许可与转引范围。未确认前不发行。Check project, code, docs and data permissions before distribution. Bundle only jsonc-parser (Microsoft MIT, notice included); Ajv (MIT), esbuild (MIT) and Prettier (MIT) are build/development dependencies. Node, Docker, OpenCode, backend binaries and weights are not included.
- ModelStackCheck's quick profile and optional assistant edit task do not attest this exact read-only isolation and judge. Only ModelPatchbook v1 reports are accepted; other formats require manual entry.
