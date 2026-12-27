# 0054 逻辑思维底座、本地公式排版与学科书本迁移

## 背景

好奇星球需要建立合规的「逻辑思维」学科并立项新系列书本《思维探险六级》（初始以 `inactive` 状态入库，待后续约 40% 材料补齐后统一上架）。新学科需要脱离乐理框架：不能依赖 `music/` 组件，不能在全站界面保留未使用的主科名称，且讲题与练习组件需要高质量排版分数、乘方、绝对值、不等号、方程组等数学表达式，同时严格遵守零第三方网络请求与现有 CSP 规则。

## 比较过的方案

- 公式渲染库：
  - **KaTeX（MIT，固定版本）**：同步渲染速度快、体积小、纯 HTML+CSS+`.woff2` 字体，不需要 `eval` 或内联脚本，完全兼容现有严格 CSP；且可在 Node 端调用 `katex.renderToString` 静态校验公式语法。
  - MathJax：排版覆盖面更广但体积和异步渲染初始化开销明显更大，不适合频繁切幕和动画变形的轻量交互舞台。
  - 仅前端引入 KaTeX vs 前后端均引入 KaTeX：仅前端引入可少加一个后端依赖，但题目 YAML 中的公式拼写错误要到浏览器播放时才暴露；前后端同时引入（类比 `abcjs`）可在 `task content` 与 `task rebuild` 阶段提早拦截错误。
- 通用反馈与交互音效归属：
  - **放进通用底座 `base/sound`，由 `stage/feedback-sound` 与各学科组件共用**：`base/sound` 统一提供 Web Audio 实时合成的清脆反馈提示音（答对、答错、全对、部分答对）和轻巧交互/动画音效，与按键点击声、手机静音解锁一并作为平台通用声音底座；`stage/feedback-sound` 仅依赖 `stage-glass` 和 `base/sound`，专责静音开关与 `feedback` 接口，彻底剥离对 `music/piano` 的依赖，逻辑思维等任何非音乐学科也能直接调用 `base/sound`。
  - 只放在 `stage/feedback-sound` 内部或为逻辑思维另建专属反馈组件：其他学科组件无法复用通用轻交互音效，或需多维护一套重复的 `feedback` 组件。
- 学科表清理与排序：
  - 删除未使用的 `chinese`、`math`、`english`，保留 `science`、`coding`、`music`，新增 `logic-thinking`（逻辑思维）并排在首位（`position = 1`，其余依次为 `music = 2`、`science = 3`、`coding = 4`）。
  - 仅追加 `logic-thinking` 到末尾（`position = 7`）：不改旧学科序号，但新重点学科排在列表末尾。

## 决定

- **前后端均引入固定版本 `katex`**（MIT 许可证，版本写死在 `apps/web/package.json` 和 `apps/api/package.json` 中，受许可证检查与 Renovate 管理）：
  - 前端在 `apps/web/src/app/shared/lesson/components/base/katex/` 实现同源基础组件 `base/katex`，通过 `vendor.json` 将 `katex.min.js`、`katex.min.css`、`.woff2` 字体文件与 `LICENSE` 打包进本站组件版本目录（`v/<构建哈希>/base/katex/`），零外网请求、不放宽现有 CSP；并在开场预加载关键字重防止排版测量跳动。
  - 后端在 `task content`（`check-content.ts`）与 `task rebuild`（内容导入）中注入 `katex` 解析器回调给 `@thinklet/engine` 的内容检查规则，静态校验公式语法错误，同时保持 `packages/engine` 本身不直接引入第三方运行时库。
- **通用声音底座 `base/sound` 与 `stage/feedback-sound` 解耦**：将全站通用的 Web Audio 实时合成音效（练习的答对/答错/全对/部分答对提示音，以及轻巧的交互/动画提示音）归入 `base/sound`，`stage/feedback-sound` 改为仅依赖 `stage-glass` 与 `base/sound`（移除对 `music/piano` 的依赖），全站所有学科练习统一复用；`music/piano` 仅服务音乐课程讲题（见决策 0046 修订）。
- **新增组件类别 `logic/`**：在 `apps/web/src/app/shared/lesson/components/catalog.json` 新增 `logic` 类别目录，并在 `packages/contracts/src/lesson-inputs/` 新增对应的严格输入 schema，承接逻辑思维专属动态组件，与 `music/` 彻底解耦。
- **增量 SQL 迁移更新学科与书本**：在 `apps/api/drizzle/` 新增一条增量迁移脚本，安全删除未使用的 `chinese`、`math`、`english`，新增 `logic-thinking`（`逻辑思维`，`position = 1`）并将保留学科调整为 `music = 2`、`science = 3`、`coding = 4`；同时插入新书 `thinking-adventure-grade-6`（书名《思维探险六级》，适用 `grade-5`～`grade-7`，教学年级 `grade-6`，学科 `logic-thinking`，状态 `inactive`）。

## 理由

- KaTeX 同步渲染且只产出同源 HTML、CSS 与 `.woff2` 字体，契合舞台频繁布局测量的需求，且不触碰严格 CSP。
- 前后端共用同一版本的 `katex` 校验公式（延续 `abcjs` 的成功模式），可在内容提交与导入前就发现 `\frac` 括号不匹配等笔误；将解析器以回调注入 `packages/engine` 维持了引擎包零第三方依赖的架构边界。
- 将提示音和轻巧交互音效收敛到跨学科通用底座 `base/sound`，让音效成为所有学科共享的基础能力而非音乐课附属功能；非音乐学科零采样体积、无需展示钢琴采样的 CC BY 3.0 署名。
- 清理未使用的主科记录并把合规的 `logic-thinking` 置于首位，既符合合规要求，也让新学科在书库筛选中自然排在前方。

## 代价

- 前端组件发布包增加 KaTeX 脚本、样式与 `.woff2` 字体资源（仅在引用 `base/katex` 的题目按需加载并享受一年不可变缓存）。
- `apps/api` 增加一个纯 JS 依赖 `katex`，需要随 Renovate 一起维护升级。
- 现有引用 `chinese`、`math`、`english` 的测试夹具需要同步迁移到保留学科或 `logic-thinking`。

## 何时重新考虑

- 未来出现 KaTeX 不支持的特殊排版语法（如复杂化学式或自定义宏生态），或浏览器原生 MathML 渲染质量在全部目标浏览器上完全统一。

Last changed: #38 (2026-12-26)
