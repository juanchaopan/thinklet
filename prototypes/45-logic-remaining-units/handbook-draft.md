# 编写手册修订备忘（Issue #45，将于 implement 步骤并入 `apps/web/src/app/shared/lesson/README.md`）

1. **§2.3「视觉极简与原子双向原语」补强**：
   - 将 `readout` 显式纳入默认留空清单：`title`、`badge`、`readout`、行内 `note`、底栏 `caption` 等辅助文本字段一律可选且默认留空；
   - 新增刚性禁令：**组件 JS 严禁在动画回调、默认状态或画布横幅里自动拼接中文解说句、占位提示语（如「待计算」「待对齐计算」）或公式规律剧透**；读数条仅在调用方显式传入极短符号/数值时渲染，解说与归纳一律交给旁白与结论板。

2. **§3.x「四端排法」与 §4.5「逻辑推理类（`logic/`）专属设计要点」新增第六条刚性法则——「思维上下文常驻（图文同屏）律」**：
   - **核心设计观（「屏幕即大脑信息图 / 脑图」）**：**界面上显示的东西，就是孩子此刻脑子里应该同时装着的东西；我们是在教孩子如何建立自己大脑里的解题信息图与脑图**。孩子推导每一步时，工作记忆里同时存在着四个要素——**当前题干与高亮锚点（`strip`）**、**已锁定的阶段结论（`board`）**、**题目的几何图/数轴/罗盘/线段/比例条/烧杯/面积图/关系表/流程图/短除阶梯/数位拆块（主视觉上下文 `lead`）**，以及**正在推演的草稿算式/分类树/方程组（`match`）**。**严禁在切到算式变形（`canvas`）、分类讨论（`tree`）、联立方程（`system`）或动手作答（`answer`）时把主视觉图表擦掉/移出舞台**，导致孩子对着孤零零的算式丢失“这个数是从图上哪儿来的”思维上下文。
   - **四端排法标准结构（全书所有 `logic/` 讲题流程统一采用）**：
     - **桌面宽屏（`wide`）**：采用三栏共享网格 `columns: [{ share: board }, { share: main }, { share: side }]`、`rows: [auto, auto, 'minmax(0, 1fr)', auto]`、`areas: [top top top / board strip strip / board main side / dock dock dock]`；左栏 `board` 常驻结论（`width: 250`），上方 `strip` 横跨主辅两栏展示当前小题原题干（`fit: none, maxWidth: 1080`），中间 `main`（`regions: [lead], width: 660`）常驻图形/图表，右侧 `side`（`regions: [match, answer], width: 580`，且 `match: { width: 620, keepWidth: true }` 防算式右缘裁切）并排展示算式/分支树/方程组或作答卡；无辅台时 `side` 自动收起为 `0fr`、`main` 自动居中全宽；**`top` 必须写在 `wide.regions` 末尾以保证展开题干与换题抽屉始终浮于最顶层**。
     - **手机横屏（`short`）**：采用 `columns: [225px, { share: main }, { share: side }]`，左侧结论板、中间 `main`（`strip` + `lead`，配合 `keepWidth: true` 减少题干折行）与右侧 `side`（`match` / `answer`）左右并排同屏。
     - **平板竖屏（`tall`）与手机竖屏（兜底）**：`main` 内纵向叠放 `[strip, lead, match, answer]`（手机竖屏配 `width: 560` + `keepWidth: true` 保证题干精简、算式不裁切且铺满屏宽；`overflow: wheel` 仅作极端超长兜底），保证题干、图形与算式上下连贯同屏。
   - **流程编排规则**：
     - 凡以图形/模型开场的小题（`dial`、`segment`、`ratio`、`area`、`axis`、`flow`、`scene`、`table`、`ladder`、`blocks`，以及先整理后分叉的 `canvas -> tree`），切入 `canvas-step` / `tree-step` / `system-step` / `answer-step` 时，主视觉控件必须继续保留在 `lead`，新推演台或作答台置于 `match` / `answer`；
     - 仅纯代数/无主图小题（如 `kind: expr` 且无配套图）才由 `canvas` 单独居中占 `lead`；
     - 回到主图做验算动画时，`side` 收起，主图平滑滑回居中放大，且已推出的结果保留在左栏 `board` 供对照。
   - **自动化自查门禁（阶段 2 & 阶段 3 必过）**：
     - 阶段 2（流程审计）：静态核对所有包含主视觉占位与推导占位的 `logic/` 流程，确认每个 `canvas`/`tree`/`system` 推演幕的 `place` 同时保留对应主视觉占位（不得孤立擦图），且 `wide`/`short` 排法中 `top` 位于 `regions` 末位；
     - 阶段 3（讲题走查）：Playwright 在桌面宽屏遍历全部图文联动推演幕时，断言主视觉组件与推导台（`canvas`/`tree`/`system`）**同时可见（`width > 0 && height > 0`）且互不重叠、不越界、无滚动条**。

3. **§4.4「三段式 `/design` 确认与多维度自动化验收流程」新增逐阶段自查门禁**：
   - 阶段 1 自动化压测补充 Handbook §2.3 极简留白断言（核查 `readout`/`caption`/`title`/`badge` 与画布图元不含长中文解说句）；
   - 在 `design` 的**每一步完成之后**均强制执行对应章节的手册自查，而非只等最后一把查：
     - **阶段 1（组件）完成后**：逐条对照本手册第二章（极简留白/零自动解说句、rAF 动画期关 `transition`、练习态静默、缩放与无滚动条、6 件套验收页）自查并修清；
     - **阶段 2（流程）完成后**：逐条对照本手册第三章（强类型形参、领域占位只写接口不写死组件名、首幕不抢跑、先说后动四段时序、一幕只演一拍、**图文同屏上下文常驻与四端排法叠放顺序**）自查并修清；
     - **阶段 3（题目与旁白）完成后**：逐条对照本手册第四章（跨学科六律、Logic 六律——含防剧透、四步建模与**图文同屏上下文常驻**、原创合规红线、1.0× 旁白音字一致、四端电影帧与练习多轮断网走查）自查并修清，全部通过后再提交 `Step: design`。

4. **§6.3 附录《逻辑思维学科组件与接口》更新**：
   - 登记新增 4 个独立组件（`segment-board`、`angle-dial`、`ratio-model`、`scale-area`）及其专属接口（`segment`、`dial`、`ratio`、`area`），全站组件总数由 47 增至 51；
   - 更新 `number-line` 说明（补充 `motion` 的 `countIntegers` 整点覆盖、`speedZones` 变速区与 `bounds` 碰壁折返）；
   - 更新 `logic-answer` 说明（补充讲题模式下 `keypad` / `multi-entry` 的显式「确认答案」按钮）。
