# 复测或反例 / Reproduction or counterexample

只手动提交本人有权公开的脱敏报告。每次运行一个文件，放在 submissions/ 下，文件名只用小写字母、数字与连字符，加 .json。先阅读下方模板，确认预览，勿提交原档案、主机、日志、密钥、路径、截图或脚本。无法确认公开身份的私有模型留在本地。

Only contribute a reviewed, sanitized report that you have permission to share. Use one lower-case ASCII slug per JSON file under submissions/. No logs, credentials, addresses, paths, scripts, or private profiles. Submission is manual. The example is a format sample, not independent evidence.

## PR 模板 / Copy into the PR

- 类型 / kind: reproduction or counterexample
- 固定案例 ID / case ID:
- 组合与用例完全一致？ / Exact environment, scenario and judge? yes / no / unknown
- 独立运行及顺序 / Independent runs, in order:
- 唯一改动及撤销 / Single changed field and rollback:
- 授权 / permission: I created these reports and authorize public display here. 我有权公开并同意在本手册展示这些报告。

## 审核 / Review

1. Run npm run check offline after dependency installation. Confirm the submission is declarative JSON only, date and original PR are traceable, consent is explicit and scope is public. No submitted endpoint or script is run. Never trust a report as proof of identity or isolation.
2. 人工核对案例全部字段、真实目标、读事件、标记匹配、运行顺序、作者独立性与反例。缺任一关键值仅作参考。为新组合创建新 ID，旧链接不改。Use a stable numeric contributor ID, PR number and unique run ID. Append verified rows per schemas/run.json to data/runs.json in chronological order, including failures. Mark contradictory evidence counter=true. A private alias alone is not a match.
3. Append a separate maintainer review per schemas/review.json to data/reviews.json with its own source PR. Require three consecutive assistant passes from each of two independent people; an unreviewed submission changes nothing. For conflicts preserve both rows, require new evidence, cite the resolved IDs and record a reason before reapproval. 第 31 天转待复测；争议优先。A reviewer must not approve their own evidence. Do not merge data or build changes from an untrusted contribution without review.
