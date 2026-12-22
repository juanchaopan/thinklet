# 0024 风险规则

## 背景

每个 PR 按改到的文件分成低、中、高三级风险。中、高风险的 PR 合并前要有人批准。

## 比较过的方案

- 用常见的起点，改成本项目的路径。
- 另外把 `packages/contracts/**` 也算作高风险。
- 低风险里去掉 `**/*.md` 和 `**/*.txt`。
- 存家长和孩子数据的后端模块：逐个列进高风险；把 `apps/api/src/modules/**` 整个算作高风险。

## 决定

用常见的起点，改成本项目的路径，写在仓库根目录的 `risk-rules.yml` 里。具体路径见 `architecture.md` 的“风险规则”一节。

- 高风险：流程和检查本身（含 Claude Code、Codex、Antigravity 的配置目录 `**/.claude/**`、`**/.codex/**`、`**/.agents/**`、`**/.agent/**`、`**/_agents/**`、`**/_agent/**`，以及根目录和任意子目录下的 `**/AGENTS.md`、`**/AGENTS.override.md`、`**/CLAUDE.md`、`**/CLAUDE.local.md`、`**/GEMINI.md`）、截图基准图、登录认证、存家长和孩子数据的后端模块、迁移脚本、环境文件、部署配置、`apps/api/src/infrastructure/**`。
- 存家长和孩子数据的后端模块逐个列出：`auth` 由 `**/auth/**` 覆盖，`family` 是 `apps/api/src/modules/family/**`，`child` 是 `apps/api/src/modules/child/**`，`book` 是 `apps/api/src/modules/book/**`。以后新加这类模块的 issue，把它的路径加进来。
- 代码写的数据迁移会改孩子的密文：`apps/api/src/data-migrations/**` 和入口 `apps/api/src/migrate-data.ts` 是高风险。
- 名字里带 Dockerfile 的文件（`**/*Dockerfile*`）是高风险：组件测试的镜像决定截图的渲染环境。
- 低风险：`.docs/**`、`**/*.md`、`**/*.txt`、`LICENSE`。
- 同时属于两边的，按高风险算。
- 发版 PR 一律是高风险。

## 理由

- 放宽检查、改基准图、改 CI 都必须有人看过。改截图的渲染环境等于改全部基准图的比较标准，也要有人看过；按名字匹配，以后新加的镜像也算在内。
- 接口约定包几乎每个功能都会改，算成高风险会让大部分 PR 都变成高风险。
- 家长和孩子的个人信息、家庭成员和权限出错，代价最大。书本目录本身不含个人信息，但它和获取、分派（哪个孩子在用哪本书）放在同一个 `book` 模块里，所以整个模块算高风险。

## 代价

- 改界面的 PR 一般会更新截图基准图，所以都是高风险。
- 新加的存个人信息的模块要记得列进来，漏了就只是中风险。

## 何时重新考虑

- 加了存孩子数据的模块。
- 高风险的 PR 多到批准成为负担。

Last changed: #26 (2026-12-22)
