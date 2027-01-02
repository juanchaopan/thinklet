# 讲题与练习编写手册

这份手册面向开发者与 AI 代理，说明如何在 thinklet 里制作任意学科的新书与题目。正文除显式隔离的学科专属设计要点（§4.5）外，全部为**跨学科通用规范**，按「架构总览与三层分工 → 组件 → 流程 → 题目、主题与教学法 → 研发与发布工作流」组织；全站通用与各学科专属的接口和组件目录集中在文末附录，绝不将单一学科的专属约定混入通用正文。

文件的底层约定与引擎原理见 `.docs/architecture.md` 的「讲题和练习的内容」和 `.docs/decisions/`（决策 0043、0044、0046、0047、0048、0049、0050、0054）；代码评审标准见 `REVIEW.md`。

## 一、架构总览与三层分工

thinklet 的互动讲题与练习由五类产物协作完成：添加一道新题只加题目文件，添加一种新流程只加流程文件，换一套配色只加主题文件，均无需修改应用代码或重新发版。

| 层级           | 形式与位置                                             | 只负责什么                                                                 | 严禁做什么                                                 |
| -------------- | ------------------------------------------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------------- |
| **组件**       | `apps/web/src/app/shared/lesson/components/<类>/<名>/` | 单一视觉/交互思维模型的绘制、物理动效、发声、缩放、自身状态与通用原子指令  | 揉成多合一“上帝组件”；硬编码具体题目流程或耦合另一学科组件 |
| **流程**       | `content/workflows/<流程名>.yaml`                      | 一种通用的“想题思路”或统一练习模式：强类型形参、接口占位、舞台排法与幕次   | 退化成“万能幻灯片播放器”；在领域占位里写死具体学科组件名   |
| **题目**       | `content/books/<书>/items/<题>/item.yaml`              | 纯声明式题目数据、组件绑定（`components:`）、具名台词与结论、正确答案      | 在题目里写命令式播放脚本；把大段讲解文案堆进视觉组件字段   |
| **主题与书本** | `content/themes/<主题>.yaml`、`book.yaml`              | 视觉色板常量（`--th-*`）、单元目录、共用资料（`shared`）与封面             | 塞入营销口号、校内学科名或外部机构品牌词                   |
| **契约与引擎** | `packages/contracts`、`packages/engine`、`apps/web`    | 展开序列、解析引用与条件、静态检查、脱敏与判分、舞台排版、切幕、资源与播放 | 出现任何具体流程名、题目名或组件名；发起任何第三方外部请求 |

### 双层引擎与播放器

- **`packages/contracts`**：定义内容文件（书、题目、流程、主题、组件清单）、主题常量与组件输入（`packages/contracts/src/lesson-inputs/`）的严格 Zod schema。
- **`packages/engine`**：只放纯规则，不画界面、不读文件、不连网络，仅依赖 `packages/contracts`。负责展开流程的 `sequence`、解析 `$` 引用与路径、求值条件、展开书的 `shared` 共用资料、内容检查（通过回调注入学科解析器如 `abcjs`、`katex`）、剥离仅后端可见的答案参数、收集旁白台词并计算散列，以及练习判分。前端引擎、后端（内容检查、导入、判分）与录旁白工具共用同一套规则。
- **`apps/web/src/app/shared/lesson/engine/`**：基于 `packages/engine` 实现浏览器端舞台，包括组件注册表、排版与自适应缩放（`StageLayout`）、切幕动画与飞行层、溢出转盘、主题渲染、统一加载遮罩与切幕等待胶囊（`LoadingScreen`、`SceneWaitOverlay`）、分级资源准备调度，以及讲题进程（`LectureProcess`）与练习进程（`PracticeProcess`）。
- **`apps/web/src/app/shared/lesson/player/`**：播放器宿主（`LessonPlayer`）与入口手势启动桥接（`preparePlaybackFromGesture`）。首次打开与播放器内换题统一采用 0.35 秒加载遮罩阈值（0.35 秒内就绪不显示遮罩，超时淡入进度页、完成后自动进入舞台，不再有“准备好了 + 开始”中转页）；点击进入题目时借原始手势同步请求自动全屏并解锁共享 `AudioContext` / 预热静默 `<audio>` 交由 `sound` 与 `narration` 认领。

引擎代码保持完全通用，不出现任何流程名、题目名或组件名。若某流程需要引擎尚不具备的能力，应抽象成对所有流程都成立的通用词汇，规则写入 `packages/engine` 并附单元测试，呈现写入前端引擎，并同步更新架构文档；不把某个组件的命令做成引擎简写。

讲题与练习页面**严禁发起任何第三方网络请求**：所有外部库、字体、采样和素材都打包进本站组件并由同源提供。

### 版本化缓存与分级资源准备

- **汇总索引与不可变版本目录（`manifests.json` + `v/<构建哈希>/`）**：
  - `apps/web/scripts/build-components.ts` 在编译并拷贝所有组件发布文件后计算整批内容哈希 `<构建哈希>`，输出版本目录 `v/<构建哈希>/<类别>/<组件名>/`（不含 `demo.html` / `demo.js`），并在输出根目录写入由 `packages/contracts` 校验的 `manifests.json`（记录 `version` 与全部组件清单）。未哈希的原路径与 `catalog.json` 照常保留，供演示页和回退使用。
  - 缓存头策略（`apps/web/scripts/write-vercel-config.ts` 与端到端静态服务器）：`/lesson/components/v/:path*` 配置 `Cache-Control: public, max-age=31536000, immutable`；`/lesson/components/manifests.json` 与 `/lesson/components/catalog.json` 配置 `Cache-Control: public, max-age=0, must-revalidate`。组件 CSS 中的相对 `url(...)` 与 JS 中的 `new URL(..., script.src)` 自动落入版本目录。
  - `ComponentRegistry` 优先以单次请求读取 `manifests.json`（打开题目时与读取题目接口并行预热 `warmIndex`），仅在 404 时回退 `catalog.json`。
- **全学科通用三级资源准备钩子**（契约见 `apps/web/src/app/shared/lesson/engine/component-contract.d.ts`；对流程 `controls` 中的占位组件传入解析后的 `input`，对经 `needs` 间接依赖的无界面组件传入 `input: undefined`）：
  - `prepareInitial(input, progress, context)`：开场阻塞阶段调用，只准备首幕/首页必需的资源（如 `narration` 只拉取清单并准备首幕第 1 句；重资源不阻塞开场）。
  - `prepareBackground(input, progress, context)`：舞台打开后后台非阻塞调用，按 `context.scenes` 顺序渐进预取剩余资源并响应 `context.signal` 中止（换题或关闭播放器立即中止；后台静默失败不打断播放）。
  - `prepareScene(input, scene, progress, context)`：切幕、换页或跳转前调用，按需等待目标幕/页所需资源；耗时超过 0.35 秒时通过 `SceneWaitOverlay` 在顶栏下方弹出深色玻璃胶囊（讲题「正在加载这一幕…」、练习「正在加载这一页…」），失败时就地变为「没加载出来，点此重试」按钮，且不遮挡顶栏导航。
  - 向后兼容：未实现上述任一分级钩子的组件仍可使用 `preload(progress)` / `prepare(input, progress)`，引擎会在开场阻塞阶段执行（如离线字体与公式字体预加载，确保排版测量前字重全部就绪）。

## 二、组件规范（Components）

### 2.1 目录结构、分类与复用决策

每个组件独立占用一个目录：`apps/web/src/app/shared/lesson/components/<类别>/<组件名>/`，并在 `apps/web/src/app/shared/lesson/components/catalog.json` 对应类别下登记组件名（每个组件只属于一个类别）：

| 类别       | 归属 | 用途                                                                 | 示例                                                                    |
| ---------- | ---- | -------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `stage`    | 通用 | 每道题都有的舞台导航、顶栏、底栏、换题菜单、小题卡、通用反馈音开关等 | `stage-glass`、`close`、`question-menu`、`narration`、`feedback-sound`  |
| `teach`    | 通用 | 跨学科通用的纸面底座、读题条、题干、结论板、基础选填与说明卡         | `teach-paper`、`statement`、`question-text`、`conclusion-stack`、`fill` |
| `base`     | 通用 | 不直接上台绘制的基础脚本、第三方库、离线字体、通用合成音效等         | `runtime`、`demo-kit`、`sound`、`katex`、`abcjs`、`font-caveat`         |
| `<学科名>` | 学科 | 仅特定学科使用的稳定视觉/交互思维模型（如 `music/`、`logic/`）       | `score`、`scale-ladder`、`expr-canvas`、`short-division`、`case-tree`   |

流程、题目和组件清单里一律只写组件名，注册表按 `catalog.json` 查找目录。组件之间只通过清单里的 `needs` 声明依赖，不设脱离组件的零散共享目录；多组件共用的外观或基础能力同样做成独立组件。

**决策顺序：直接复用 → 扩展已有组件 → 新建组件**。做决定时问四条：

1. 要画的是不是同一种视觉/交互思维模型？
2. 多个学科都会用到的能力（如离线公式排版 `base/katex`、通用合成反馈与提示音 `base/sound`）必须抽入 `base/` 或 `stage/`/`teach/`，绝不绑死某个学科组件。
3. 加入这项能力后，它会不会被迫了解另一个组件的内部逻辑？扩展后的接口还能否用几句话讲清楚？
4. 规划新组件时须具前瞻性——围绕稳定思维模型设计，兼顾同书后续单元与相邻学段的自然延伸，不为一个眼前题目画死一次性控件。

### 2.2 清单 `component.json`、外部依赖 `vendor.json` 与编译索引

每个组件目录下都有 `component.json`，由 `packages/contracts/src/lesson-files.ts` 的 `componentManifestSchema` 校验：

```json
{
  "needs": ["teach-paper", "katex", "sound"],
  "implements": ["transform", "point", "positions"],
  "scripts": ["expr-canvas.js"],
  "styles": ["expr-canvas.css"],
  "credit": "可选：第三方素材或库的署名与许可证说明"
}
```

- `needs`：依赖的其他组件名列表，注册表按拓扑顺序一次性并行挂入样式并给脚本设置 `async = false`（并行下载、严格按依赖顺序执行），每个文件只加载一次。
- `implements`：实现的接口名列表，必须与脚本调用 `LessonComponents.register(...)` 时声明的 `interfaces` 完全一致。
- `scripts` 与 `styles`：按加载顺序排列的目录内相对路径（`scripts` 写编译后的 `.js`）。凡出现网址、根路径或 `..`，注册表一律拒绝加载。
- `credit`（可选）：组件内含第三方素材或库且许可证要求署名时填写一行中文署名，家长端书本页底部会自动汇总展示本书用到的组件署名。

**引入第三方库与字体（`vendor.json`）**：将库或字体以固定版本加入 `apps/web/package.json`（如需在后端静态校验内容格式，如乐谱或公式语法，同时在 `apps/api/package.json` 锁定同版本解析库并通过回调注入 `@thinklet/engine`），在组件目录下放 `vendor.json` 指定从 `node_modules` 拷出的文件及许可证文件：

```json
{
  "package": "katex",
  "files": {
    "dist/katex.min.js": "katex.min.js",
    "dist/katex.min.css": "katex.min.css",
    "LICENSE": "LICENSE"
  }
}
```

构建脚本会按 `vendor.json` 拷出文件（`vendor.json` 本身不发布），让许可证检查（`pnpm exec task licenses`）和依赖更新自动覆盖这些依赖。字体组件在预加载阶段调用 `LessonComponents.util.loadFontFamily(family, progress)` 预加载所有关键字重。

**编译、注册与索引生成**：

- **经典脚本格式**：组件脚本是浏览器直接加载的经典脚本，整个文件包在一对裸 `{ ... }` 块中防止顶层标识符泄漏。若组件需向依赖它的组件暴露全局对象（如 `StageGlass`、`TeachPaper`、`LessonKatex`、`LessonSound`），通过 `globalThis` 挂载，并在同级编写 `*-api.d.ts` 使用 `declare var` 声明类型。
- **严格编译**：组件受严格模式 TypeScript、ESLint 与测试覆盖率约束，由 `apps/web/tsconfig.components.json` 单独编译，并由 `apps/web/scripts/build-components.ts`（`pnpm --filter web run components`）输出到 `apps/web/dist/lesson-components/`，由 Angular 发布在 `/lesson/components/`。
- **注册与流式重排**：脚本末尾调用 `LessonComponents.register(name, { interfaces?, fluid?, create?, prepareInitial?, prepareBackground?, prepareScene?, preload?, prepare? })`。`fluid: true` 表示组件能随宽度自适应重排，否则宽度变化时引擎会重建组件并用 `setState` 还原状态。
- **输入 Schema 与组件索引**：凡接受输入参数的组件，均在 `packages/contracts/src/lesson-inputs/`（按类别分文件，汇总于 `index.ts` 的 `LESSON_INPUTS`）中定义严格 Zod schema。`packages/engine/scripts/write-component-index.ts`（`pnpm exec task build` 时自动运行）会读取 `catalog.json` 与每个 `component.json` 生成被 git 忽略的 `packages/engine/src/generated/component-index.ts`（`COMPONENT_INDEX`）。增删组件或修改 `implements` / `needs` 后，须重新构建再跑 `task content`。

### 2.3 视觉极简与原子双向原语

- **画面只画对象，解说交给旁白（少字留白原则）**：
  - 视觉组件只绘制核心学科对象本身，**严禁**把大段解释性文字、每行旁注或底栏长说明铺满画面，避免信息过载让孩子不知从何看起。
  - 组件内的 `title`、`badge`、`readout`、行内 `note`、底栏 `caption` 等辅助文本字段一律可选且**默认留空**；仅在某步动作发生的瞬间呈现 2–4 字极短提示标牌（如「变号」「同一位置」「✓ 成立」「✕ 矛盾」）。
  - **组件 JS 严禁自动生成中文解说或剧透**：严禁在动画回调、默认状态或画布横幅里自动拼接中文解说句、占位提示语（如「待计算」「待对齐计算」）或公式规律剧透；读数条（`readout`）仅在调用方显式传入极短符号或数值时渲染，解说与归纳一律交给旁白与结论板。
  - **组件 CSS 严禁使用 `visibility: visible`**：引擎将未上台或待测量的组件隐藏在 `.lx-wings`（`visibility: hidden`）中；子元素若声明 `visibility: visible` 会覆盖祖先隐藏状态并在屏外产生残影，显隐切换一律改用 `opacity`（例如 `expr-canvas` 的步号显隐）或 `display`。
- **用连续动态直观建立“脑回路”，原子分步不跳变**：
  - 讲解抽象关系时，优先用符合直觉的连续物理动效展示对象的移动、拆解、合并、抵消、翻号、展开或代换，让孩子用眼睛直接“看见”推理过程。
  - 组件只暴露单一逻辑动作的通用双向原语（如拆/合、移、消、展开/收拢、对齐、正向设元/反向回代、开枝/验根/留删），不把具体业务先后顺序写死在组件内部，具体教学编排交由流程与题目层决定。
  - 跨连续变形保留的未替换元素沿用相同 `id` 与原色，保证未参与项只平滑平移、绝不消失重建或提前染高亮。
- **结构化交互控件自带稳定排布与触控尺寸**：
  - 交互输入组件（如数字/分数/符号键盘、多空填槽、多选集合）须由组件自身掌控布局结构——例如固定 4×4 计算器键位排布，数字键位永不因题目增减符号而错行打乱，不依赖题目手写扁平数组凑列数。
  - 所有可点击元素尺寸至少 44×44 CSS 像素，兼顾触屏与纯键盘操作。

### 2.4 动效工程、缩放换算、无障碍与生命周期

- **60fps 连续动效与零跳帧收尾**：
  - 核心教学变换优先使用 60fps `requestAnimationFrame` 物理动画；动画期间给动画节点加上关闭 CSS `transition` 的类（防止 CSS 过渡拖慢 rAF 帧）。
  - 预留历史条或状态条容器高度；目标坐标测量（`measureTarget`）须完整镜像容器真实内边距；目标元素在动画末段渐显落位、轨迹与提示标牌在 `u = 1.0` 前淡出，最后原地提交 DOM，确保最后一帧无 1px 跳变。
  - 画线揭开动画使用 `clip-path` 而非 `stroke-dasharray`，避免舞台缩放后虚线错位。
- **`StageLayout` CSS 缩放下的 `sx` / `sy` 坐标换算**：
  - 舞台缩放时 `getBoundingClientRect()` 返回屏幕像素，而 `offsetWidth` / `offsetHeight` 返回组件自身像素。凡在缩放容器内通过 `getBoundingClientRect()` 绘制 SVG 连线、括号或组件内飞行层，必须除以容器当前缩放比 `sx = rect.width / el.offsetWidth`、`sy = rect.height / el.offsetHeight` 还原为组件局部坐标。
  - `positions.rect` 接口的返回值则保持原始视口像素，供引擎飞行层 `env.lift(element, origin)` 跨区域飞行使用（飞完调用 `drop()` 移回；无可见内容时返回空）。
- **`prefers-reduced-motion` 策略（区分舞台装饰与领域教学动效）**：
  - `@media (prefers-reduced-motion: reduce)` 只柔化舞台外壳、按钮悬停、淡入淡出等装饰性 CSS 过渡；
  - **严禁**在领域教学组件 JS 或通配符 CSS（`*, *::before, *::after`）中因 `prefers-reduced-motion: reduce` 静默跳过核心教学演示动画（Windows 开启“调整为最佳性能”或省电模式会上报该媒体查询，直接跳过会让动态讲解退化为生硬跳帧）。仅在快进跳过（`{ hurry: true }`）、状态还原（`setState()`）或中止（`stop()`）时瞬时落定终态；同时确保最终静态画面本身仍清晰呈现全部逻辑关系。
- **样式隔离、主题常量与 CSP 规则**：
  - 每个组件的 CSS 类名、自定义属性和动画名都带组件专属前缀（如 `.st-`、`.tl-`、`.lg-ec-`），互不干扰；凡包裹第三方排版库输出（如 KaTeX 嵌套 `<span>`）的容器必须使用直接子选择器（`> span`）或明确类名，防止误伤库内部节点。
  - 组件不写死任何颜色值，全部引用主题 CSS 自定义属性 `var(--th-<name>)`（定义在 `packages/contracts/src/theme-constants.ts`），半透明色用 `color-mix(in srgb, var(--th-<name>) N%, transparent)` 调配。按语义选常量：讲题主角用纸、墨、木质与强调色，辅助控件用深色玻璃；同一组件里区分两类信息（如孩子作答与正确答案）时使用不同语义常量，对比度不低于 4.5:1。
  - 严格遵守前端 CSP（`img-src 'self'`、`media-src 'self' blob:`、禁止内联脚本）：CSS 不得写 `data:image/svg+xml`（纹理等放组件目录同源 `.svg`）；HTML 不得写内联 `<script>`；不得请求任何外部域名。
  - 覆盖全舞台的浮层（如 `question-menu`、`part-card`）使用 `position: fixed`；承载全屏浮层的祖先不得设置 `transform`、`filter`、`perspective` 或 `will-change: transform`。深色玻璃不使用 `backdrop-filter`（避免硬件加速渗色）；弹出面板偏移写在独立 `translate` 属性上避免与进场 `transform` 冲突。
  - 宽窄布局切换使用容器查询（`@container`），不用视口媒体查询；衬线字体中的独立数字设置 `font-variant-numeric: lining-nums`。
- **实例契约与双模式隔离**：
  - 绘制型组件继承 `LessonComponents.Base`，实现 `call(name, value?, context?, extra?)`、`fit(view: LessonSize | null)`、`stop()`、`getState()`、`setState(state)`。
  - `fit(view)`：根据传入的可用宽高自行缩排、换行或切换滑动视图，不出现浏览器原生滚动条。
  - `stop()`：立即干净中止全部声音、rAF 与定时器，绝不晚半拍触发回调或音效。对舞台导航控件，切幕时不调用 `stop()`，仅在拆台或重画时调用。
  - `getState()` / `setState(state)`：引擎每次挂载组件都给新的空容器；回退、跳转或重画完全依赖两者实现零动画精确还原。
  - `env.mode` 为 `lecture` 或 `practice`：讲题里多击确认的交互可在停顿 0.9 秒后再上报 `answer.given`；练习里模拟考试环境，除 `feedback-sound` 外全程静音，每次修改立即上报 `answer.given`，清空或取消上报 `answer.taken`，并完整支持 `answer.lock`、`answer.check`、`answer.reveal`。
  - 挂在 `document` 上的点击或键盘监听，回调里先检查根节点 `isConnected`，脱离页面即自动移除。

### 2.5 演示页与 Linux Playwright 截图基准

- **两类组件演示页（各司其职）**：
  1. **代码库内置 `demo.html`（`implement` 阶段）**：每个组件目录下提供无内联脚本的 `demo.html` 和 `demo.ts`（编译为 `demo.js`），基于 `base/runtime` 与 `base/demo-kit`（`ComponentDemo.show(...)`）搭建，覆盖全部命令、事件日志、典型输入（预设案例本身须满足完整因果链，不凭空蹦出中间量）及放不下时的收窄效果，服务开发自测、自动化组件测试与 Linux Playwright 截图基准。
  2. **`/design` 阶段 1 设计验收页（`scratch/` 分支，沿用 #20 与 #38 标杆格式）**：面向开发者逐个互动试用与签字确认，必须具备以下 **6 件套**：
     - **免「开始」门禁直出主舞台** + 页头标明「组件 X / N · 类别 · 一句话归属说明」+ **默认开启的「显示组件边界」开关**（蓝色虚线框与组件名角标，划清组件本体与外部舞台/按钮边界）+ **「← 返回组件总目录」**导航；
     - **直连真实主题与清单**：通过 `ThemeConstants.load` 加载真实主题 YAML（如 `starlab.yaml`）并通过 `LessonComponents.load` 按 `component.json` 加载依赖链，不在演示页手写主题 CSS 副本；
     - **分组模拟流程面板**：按「场景/示例预设」「每步动画指令」「状态、标注与模式」三组分层，必含**讲题/练习模式切换**（带舞台实时模式胶囊）、**`stop()` 立刻停**、**`setState()` 直接摆成讲完的样子**、**`hurry` 瞬间终态**、**`point.highlight` / `spotlight` / `clear`**，并在下方带时间戳日志区实时输出发出的指令与组件上报事件；
     - **独立「放不下时」联动压测区**：`360px` 点线窄盒 + **「矮高度 `fit({ width, height })` / 正常高度 `fit(null)`」**切换按钮，上方全部流程指令按钮**同步驱动主舞台与窄盒**，支持宽窄双屏同框观察动画与缩排；
     - **页底「它的接口（低耦合）」7 行契约表**：输入、外观、命令、事件、状态、放不下时、依赖；
     - **预设严守「少字留白」与 100% 原创红线**：默认将 `title`、`badge`、`caption` 留空（除非单独按钮测可选提示条），只画核心对象与动效瞬间的 2–4 字短标牌，严禁在组件内铺大段解说句。
- **行为与视觉全态自查**：每个新组件上线前须核对：
  1. 中途 `stop()` 打断无残影、无晚发声；
  2. `getState()` / `setState()` 零动画精确还原；
  3. 讲题/练习双模式行为与事件正确；
  4. `reducedMotion: 'reduce'` 下核心教学动画仍正常播放；
  5. 全部交互态（默认、选中、划除、判对、判错、亮正解、窄屏、矮高度）以及**动画飞到半空中的关键帧**清晰无裁切、对比度 ≥ 4.5:1。
- **Linux Playwright 基准**：组件测试（含 `axe` 无障碍检查及手机、平板、桌面三端截图比对）运行在 `apps/web/component-tests.Dockerfile` 构建的 Linux 容器镜像中。执行 `pnpm exec task test-component` 运行比对，执行 `pnpm exec task test-component-update` 在 Linux 容器里重新生成基准图（切勿在 Windows 或 macOS 本机直接生成截图基准）。

## 三、流程规范（Workflows）

流程文件位于 `content/workflows/<流程名>.yaml`，由 `workflowFileSchema`（`packages/contracts/src/lesson-files.ts`）严格校验。文件名由小写字母、数字和连字符组成，不超过 60 字符。

### 3.1 顶层结构、归类与强类型声明

按顺序包含以下字段：`summary`、`grades`、`params`、`controls`、`screens`（可选）、`layouts`、`scenes`、`sequence`。

```yaml
summary: 一句话说明这个流程的讲题或作答思路。
grades:
  from: grade-5
  to: grade-7
params: { ... }
controls: { ... }
screens: { ... }
layouts: { ... }
scenes: { ... }
sequence: [...]
```

- **按“想题的思路”归类**：同一套推理路径共用一个流程（可用 `kind` 区分同思路子变体）；不同思维模型各自成为独立流程；每个流程必须能服务同思路下的多道不同题目，只声明已有真实题目验证过的分支，不保留空壳分支。练习统一由跨单元练习流程驱动，通过题目 `components:` 按需绑定图示与作答组件（纯文字小题不传图示参数即不上台、不占位）。
- **`grades`**：声明流程适用的起止年级（`from`、`to`，取自数据库 `grades` 表）。当某道题所用流程的 `grades` 不包含其所属书的 `teaching_grade_id` 时，发布前的查记录任务与内容导入会打印非阻断提示；本机 `task content` 不连数据库，不做该提示。
- **`params`**：声明形参，每项可写 `type`、`required`、`note`、`each`（`list` 元素字段）、`of`（`map` 值类型）。
  - 内置参数类型：`text`、`number`、`boolean`、`list`、`map`、`folder`、`file`、`speech`、`conclusion`、`answers`、`abc`、`{ oneOf: [...] }`。
  - 台词一律声明 `type: speech`（或 `of: speech`），结论声明 `type: conclusion`（或 `of: conclusion`），方便引擎与 `task narrate` / `task content` 自动收集与校验。
  - **`answers`（仅后端可见）**：练习标准答案必须标成 `type: answers`。后端返回练习给浏览器前调用 `redactParams` / `redactItem` 剥离全部 `answers` 参数，浏览器端校验时自动用 `relaxDeclarations` 放宽必填约束。
  - **`abc`**：标为 `type: abc` 的参数由 `abcjs.parseOnly` 静态校验乐谱语法；公式文本由注入的 `katex` 校验器静态校验公式语法。
  - `required` 可为 `true` 或同层条件对象（如 `required: { $kind: [a, b] }`）。
- **`controls`**：声明组件占位，含 `needs`（必需接口）、`uses`（可选接口）、`component`（默认组件名）、`inputs`（输入映射）、`state`（初始状态）。
  - 舞台公共控件可写默认 `component:`；**领域展示与作答占位只声明 `needs` / `uses`，不写死具体学科组件名**，由每道题的 `components:` 显式绑定。
  - `inputs` 支持 `$参数`、`$` 深层路径（如 `$part.expr`）及内建上下文 `$item`（`name`、`no`）、`$book`（`units`）。
  - **自动显隐规则**：若一个占位的 `inputs` 包含引用，且当前幕里所有引用都取不到值，该占位在当前幕自动不上台（常量字段不会强留它）；只要任一引用有值，或 `inputs` 全是常量/为空，该占位就上台。
- **`screens`**：命名屏幕断点条件（CSS 像素），支持 `minWidth`、`maxWidth`、`minHeight`、`maxHeight`、`minAspect`、`maxAspect`。

### 3.2 舞台编排与流程级“先听后动”铁律

用组件 + `StageLayout` 编排连续演化画面，不做生硬的“网页翻页”：

- **读题与分问滑移**：`read` 幕将题干概览置于 `lead` 居中读题；进入各小问时，当前小问单行题干条固定在顶部 `strip` 并随讲解高亮关键词（完整题干始终可由顶栏标题展开），主工作组件平滑升入 `lead`；需要对照联动时第二组件滑入 `match`；需要规则参考时用 `pop`（`over: main`）弹出。
- **首幕不抢跑（先定格亮相，再起手变形）**：任何推演组件首次登上舞台，或在题中途通过 `load` 换入全新起手对象时，第一幕必须先静态定格呈现原对象并由旁白读清，**严禁在组件刚露面的同一幕立刻开播物理变形动画**。
- **一幕只演一拍（跨学科节奏铁律）**：每一幕只讲清并演示**一个**清晰的小阶段或小动作，严禁把多阶段过程、多次变化或多条支路塞进同一幕一口气播完，确保孩子每点一次「下一幕」都只消化一个无跳跃的因果步。
- **流程层强制“先看清听完，再起手动画，再说落地结果”**：
  - 讲题动作步（如推演步骤 `actions`）在流程层面严格按四段顺序执行：**静态操作 → 讲操作前旁白（`say`） → 变形动画 → 讲落地后旁白（`after`）**：
    1. 静态加载/高亮/聚焦/清标指令（`load`、`highlight`、`spotlight`、`clear`）入幕即执行，确保孩子先看清当前对象与关注点；
    2. 播放 `$step.say`（只描述当前画面与即将执行的操作，不提前剧透动画落地后的结果）；
    3. 所有会改变画面的变形/切分/剥离/合并/展开/代换类动画一律在 `$step.say` 讲完后顺序执行（`wait: true`），严禁与开场句塞进同一个 `together` 里导致画面抢跑；
    4. 动画完全落地后再播放 `$step.after` 宣布结果与点拨，留出消化呼吸时间。
  - 纯静态高亮或同步伴奏类配合（不改变对象结构）可使用 `together:` 与旁白同步。
- **结论预留与飞入**：有阶段结论的幕，幕首调用 `conclude.expect` 在结论板预留虚线空槽，离幕（`leave`）用 `conclude.push`（带 `from`）让结论卡片从源组件飞入对应框位；进入互动小测前，已讲完的推演组件通过 `exit: { kind: fly, to: board }` 收拢进结论板，随后作答组件居中出现。

### 3.3 多端响应式排法（`layouts`）与叠放顺序

每个命名排法包含可选默认 `place`、共享 `regions` 设置，以及按顺序匹配 `when` 的 `variants`（最后一条不写 `when` 作为兜底）。每个变体定义 CSS Grid 的 `columns`、`rows`、`areas` 与变体专属 `regions`。

- **容器与缩放**：多组件排成一行或一列时把区域声明为容器（`regions: [a, b]`，`flow: row | column`）。
  - 非缩放容器（顶栏、底栏）用 `grow` 指定吸收剩余空间的区域，用 `shrink` 指定空间不足时优先退让的区域（如让 `part-switch` 先缩窄滑动，保住标题与按钮）。
  - 缩放容器按子区域 `width` 渲染后统一等比缩放；`keepWidth: true` 让窄列内容按设定宽度排版后再整体缩小。
  - 区域属性：`fit`（`none` / `fill` / `contain` / `width` / `height`）、`width`、`keepWidth`、`height`、`zoom: [最小, 最大]`、`align` / `valign`（`start` / `center` / `end`）、`maxWidth`、`over`（叠放覆盖目标区域）、`overflow: wheel`（容器缩到下限仍放不下时自动切换为单卡转盘，换页时先撤销转盘尺寸再重新评估）。
  - 网格轨道支持固定/弹性 CSS 值（含逗号的值如 `'minmax(0, 1fr)'` 须加引号）以及 `{ share: <区域名> }` 按区域自然尺寸比例分列或分行；某区域为空隐藏时其份额为 0，其他区域平滑填满。
- **四档屏幕适配基线**：每个流程的 `layouts` 必须覆盖全部 4 类屏幕；需要图文同屏联动推演的流程（如 `logic/` 讲题流程）统一采用 `board` + `strip` + `main(lead)` + `side(match, answer)` 四区思维脑图排法：

| 变体              | 屏幕条件                         | 关键布局要求                                                                                                                                                                                       |
| ----------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wide`（桌面）    | `minWidth: 900, minAspect: 1.15` | 结论板与主舞台按 `{ share: board }, { share: main }`（图文联排时增设 `{ share: side }` 三栏，上方 `strip` 横跨 `main`/`side`，`match` 配 `width: 620, keepWidth: true`），空列自动收起为 `0fr`     |
| `short`（横手机） | `maxHeight: 520, minAspect: 1.3` | 高度紧促，适当放宽缩放下限；图文联排采用 `225px` 结论板 + `{ share: main }`（`strip`/`lead`）+ `{ share: side }`（`match`/`answer`）并配 `keepWidth: true`；练习页将「提交」按钮移入顶栏并省略底栏 |
| `tall`（竖平板）  | `minWidth: 600`                  | 结论板横置顶部且保持 `fit: fill`（有内容时才展开，切勿改为 `fit: none` 压扁），主区纵向叠放 `[strip, lead, match, answer]`                                                                         |
| 兜底（竖手机）    | 无条件                           | 顶栏、小题切换条、横置结论板、主舞台与底栏纵向排布；常规主区宽度 `420px`，图文联排流程配 `width: 560` 与 `keepWidth: true` 防算式裁切并铺满屏宽                                                    |

- **区域叠放顺序（务必遵守）**：静态区域严格按 `regions:` 中键的先后顺序绘制，**后写的盖在先写的上面**。因此顶栏 `top` / `bar`（含换题菜单与展开题干，特别是 `wide` 与 `short` 变体的 `regions` 中）和全屏浮层区域（如练习的 `card` 小题卡）必须写在 `work` / `main` / `side` 等主舞台内容区域**之后**；跨区域飞行元素自动进入引擎顶层飞行层，无需手写 `z-index`。

### 3.4 幕（`scenes`）、顺序（`sequence`）与无序多解判分

- **幕字段**：
  - `title`、`layout`、`place`（覆盖排法默认落位，写 `null` 撤下某区域）、`state`（本幕初始状态覆盖）、`params`（幕级参数含 `default`）。
  - `enter` / `exit`：占位进出场动作（`kind: fade | rise | fly | cut`，可配 `from` / `to` 指向占位、区域或 `{ control, item }`）。
  - `steps`：支持五类语句（均可带 `when` 条件）：`do: { control, call, with?, wait?, from? }`（`with` 引用未提供或目标占位未上台时自动跳过；写死 `null` 会照常传入）、`together: [...]`、`await: { control, event, item?, accept, show?, right?, wrong? }`（`wrong` 每项含可选 `steps` 与 `then: retry | show`）、`enter`、`exit`。
  - `leave`：离开本幕时执行的步骤（点“下一幕”、跳过或尾幕播完时触发）。
  - `forward: done`：本幕未完成（如互动问答未通过）前锁住“下一幕”并禁止跳过；`end: go`：步骤结束后自动进入下一幕。
  - `answer: { control, accept?, points? }`：标记练习作答页，指定作答占位与标准答案引用（单作答点用 `accept`，多作答点用 `points`）。
- **快进跳过**：孩子在讲题播到一半时点“下一幕”，引擎会以 `{ hurry: true }` 快进跑完本幕剩余步骤（跳过旁白播放、所有动画直接落到终态）再切幕；带 `forward: done` 的幕须先完成一次才可越过。
- **顺序（`sequence`）**：支持幕名、`{ scene, when?, with?, segment? }` 以及循环 `{ for: $列表, as?, when?, segment?, start?, sequence }`。
  - `segment` 用于分段切换和练习小题分组：一部分对应一段时将 `segment: $part.tag` 写在 `for` 上覆盖循环内每一幕。
  - `for.start` 放每段开头需要清空或复位的步骤，回到该段任意一幕都会先执行；`for.as` 须起新名，不与形参或保留变量 `$item`、`$book`、`$paths` 冲突。
- **单值、多点与无序集合判分**（讲题 `await.accept` 与练习 `answer` 共用 `packages/engine` 同一套规则）：
  - **单值 / 多等价答案**：标量（如 `'12'`）或可接受标量列表（如 `['12', '十二']`），按字符串精确比对。
  - **无序多解集合**：`{ set: ['2', '5', '8'] }`（答案是一个多值集合，判分时自动去重、顺序无关，提交完全匹配的集合才算对）；多组可接受的无序集合写 `{ sets: [['1', '3'], ['2', '4']] }`（命中任一组即算对）。空值、空串或空数组一律算未答（`none`）。
  - **多作答点**：写 `points` 列表，每项含 `item`（作答组件标识，如填槽 `id`）和 `answer`（支持上述标量、数组、`{ set }` 或 `{ sets }`）；小题内每点都对算 `right`，有作答但未全对算 `wrong`。
- **讲题进程与练习进程**：
  - `LectureProcess`：逐步播放旁白与动画，支持回退、重播、调速与点击结论回跳；讲到最后一幕记录“已看完”。
  - `PracticeProcess`：无旁白与提示，每个 `segment` 是一个小题，带 `answer` 的幕即作答页。一轮作答全部未做对的小题（全对时重做全部），每页单独提交并立即锁住、后台静默判分，本轮全部提交后统一标对错与亮正解并弹出小题卡；支持断网排队与联网自动补交。

## 四、题目、主题、书本与教学法（Items, Themes & Pedagogy）

### 4.1 声明式 `item.yaml` 规范

每道题是一个独立目录 `content/books/<书本编号>/items/<题目名>/`，核心文件 `item.yaml` 严格包含四项（由 `itemFileSchema` 校验）：

```yaml
workflow: sample-practice
theme: starlab
components:
  answer: logic-answer
params:
  title: 整除特征综合练习
  prompt: 选出符合条件的全部数字。
  parts:
    - tag: (a)
      input:
        shape: chips
        multi: true
        prompt: 下面哪些数字填入方框后，能让这个数被 3 整除？
        options:
          - { id: '2', text: '2' }
          - { id: '4', text: '4' }
          - { id: '5', text: '5' }
          - { id: '8', text: '8' }
      answer:
        set: ['2', '5', '8']
```

- **`workflow` / `theme`**：引用的流程名与主题名（对应 `content/workflows/<名>.yaml` 与 `content/themes/<名>.yaml`）。
- **`components`（可选）**：为流程中未指定默认组件（或需替换）的占位绑定组件名。
- **`params`（可选）**：填写流程实参。
  - **引用书的共用资料**：写成 `{ shared: '<别名>.<路径>' }`（别名定义在 `book.yaml` 的 `shared`），可整段替换，也可在列表或对象里混用；加载题目时即展开，引擎与组件无需感知共用资料。
  - **相对路径资源**：所有 `folder`、`file` 参数一律写题目目录内相对路径（如 `narration`、`images/chart.png`），严禁写网址、根路径 `/` 或 `..`。
- **YAML 易错点**：
  - 单个英文布尔关键字（`TRUE`、`FALSE`、`yes`、`no`、`on`、`off`）必须加引号（如 `{ term: 'TRUE' }`），防止解析成布尔值；
  - 含方括号、花括号、反斜杠或冒号的说明字符串加引号；
  - 同一题内多部分共用的选项或配置可用 YAML 锚点（`&name` / `*name`）复用。
- **台词、字幕分离与音字一致（`type: speech`）**：
  - 台词参数（`type: speech`）可写纯字符串（字幕与朗读一致，默认 `tone: explain`、无焦点重音），或写严格对象 `{ text, say?, tone?, focus? }`（不允许未知字段）：
    - `text`：必填非空字符串，屏幕字幕文字；
    - `say`：可选非空字符串，送入 TTS 合成的口语读稿（省略时朗读 `text`）。凡含数学公式、多位数、算式、字母表达式、罗马数字、外语词或音乐缩写（如 `pizz.`、`E4`、`C♯`）的台词，必须通过 `say` 写自然中文口语（零原始 LaTeX、零反斜杠），`text` 写干净可读的字幕；编写 `say` 须遵守以下四项通用发音与引擎规则：
      1. **数学/领域名词「和」消歧**：表达「总和/相加结果」时统一写无歧义双音节 **`…之和`** 或 **`总和`**（如 `各位数字之和`、`数字之和`、`奇数段之和`），避免裸写单字 `…和` 与连词冲突；
      2. **三项及以上并列数字自然列举**：末两项之间写 **`A、B 和 C`**（如 `十二、十八和二十`、`六、九和十`），避免纯顿号裸列触发逐字拆读；
      3. **独立小写英文字母自动大写归一化（`@thinklet/engine` 内置）**：引擎在送入 TTS 与计算散列前确定性将中文片段中所有孤立单个小写英文字母（`a`–`z`）转为大写 `A`–`Z`（屏幕字幕 `text` 不变，作者无需手动改大写），消除 `a`/`e`/`o` 被误读成汉语拼音或叹词；
      4. **外语专业术语内联多语种标记（`@thinklet/engine` 内置）**：中夹意大利语、德语、法语、英语等外语词或短语时，在 `say` 中写 `[<语种代码>:<外语原文>]`（支持 `zh`/`en`/`it`/`de`/`fr`/`ja`/`ko`/`es`/`pt`/`ru`，如 `[it:Andante con moto]`、`[it:pizzicato]`、`[de:haft]`、`[fr:très]`、`[en:live]`；`text` 字幕不写标记），引擎自动按原生语种切分并用同一 `Serena` 音色分段合成后以 45ms 气口无痕拼接；
    - `tone`：可选四档枚举 `'explain' | 'ask' | 'praise' | 'hint'`，**省略时一律默认 `explain`**（不做路径自动推断），互动提问、答对表扬与答错提示均在 `item.yaml` 中逐条显式标注；
    - `focus`：可选非空、去重字符串数组，仅在本句存在关键对比、转折、结论词或易错点拨词时按上下文克制标注需要略作强调的语义焦点词。
  - 台词写在 `item.yaml` 中，不放进书的共用资料；每句录音存放在题目的旁白文件夹中，按路径生成 `<路径化名>.mp3` 并由 `manifest.json` 登记 `path`、`text` 与 `hash`。
  - 题目名和小题 `tag` 是孩子学习记录的稳定主键，发布后不可随意改动。
- **练习复核**：答案须独立推算并在 `item.yaml` 中用注释写明推理过程供人工复核；确保每问在手机竖屏单页可放下且不触发转盘。

### 4.2 跨学科教学法与讲题节奏铁律

无论制作哪一门学科的课程，所有讲题内容必须遵守以下六条教学法则：

1. **讲题就讲题，绝不硬套无关包装**：不为追求“有趣”强行套上科幻、闯关、剧情等与题目无关的外壳；仅在题目本身确实涉及生活情境时使用自然真实的生活背景。
2. **以人为本的小问开场（自然衔接、因题而异）与极简标号**：
   - 整道题的 `read` 幕先交代清楚背景、整体结构与各小问问什么；
   - 进入每一小问 `(a)` / `(b)` / `(c)` 时，**不要求机械复读题干**，以“孩子刚把视线落到屏幕中央时，听完第一句就能明白当前在看什么、要解决什么”为准：
     - 凡引入**新条件、新对象或新符号**的小问，先用 1 句自然的话交代核心条件与目标，且画布先呈现原始状态（不要还没介绍就抢先代入或变形），避免孩子满屏找“你说的那个符号在哪儿”；
     - 凡**紧承上一问思路、且画面简洁直观**的递进小问，可直接用承上启下的自然过渡句点出目标（如「顺着刚才的思路，再来看看这一题怎么找……」），衔接流畅不啰嗦；
   - 顶栏小问标号保持极简（如 `(a)`、`(b)`、`(c)`），不放长标题挤占顶栏。
3. **严格匹配目标学段与年级（`teaching_grade_id`）**：全部标题、题干、画布短标、结论和旁白只使用目标年级孩子已学过的词汇与记号，零超纲术语与高学段符号。
4. **自然先推后结，绝不剧透也不说教**：
   - 开场幕只提出问题与观察起点，**绝不**把尚未推导出的公式或规律提前挂上结论板；
   - 任何规律顺着问题本身自然展开：先说清前提与动因，用具体直观的小例子或逐步等价推导让孩子自己看明白，水到渠成得出结论后再推上结论板；
   - **旁白绝不刻意说教或点破教学法**（不要反复出现「别急着背口诀」「不用死记硬背」「现在才轮到总结结论」「这不是硬背的公式而是自然推出来的」这类元评价），像真正的好老师一样自然讲题即可。
5. **一动只做一件事 + 一幕只演一拍 + 完整因果链**：
   - 每一幕只讲清并演示一个独立小阶段或小动作，严禁把多阶段过程、多次变化或多条支路塞进同一幕一口气播完；
   - 每次视觉动作只执行一个独立逻辑步，不把两步合并成一帧（例如“移项”与“合并”分开，“设元 → 解新元 → 回代”因果完整，绝不凭空冒出中间值）；
   - 未参与当前步的元素保持原色原态，需要标注下一拍目标时单独占一步。
6. **默认 `1.0×` 自然语速、四档克制语气、气口断句与上下文 `focus`**：
   - 旁白由本地开源模型 `Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice`（固定说话人 `Serena`）按默认 **`1.0×` 自然语速**录制，不靠拉慢音频装慢；
   - **四档统一克制语气模板**：全站统一克制骨架 `用{态度}、吐字清晰、语速适中的女老师{场景}语气说，停顿自然，不要夸张。`，由 `packages/engine` 确定性拼装 `instruct`：
     - `explain`（默认，读题、讲课、演示、总结，省略 `tone` 即为此档）：`用自然平和、吐字清晰、语速适中的女老师讲课语气说，停顿自然，不要夸张。`
     - `ask`（互动提问，显式标注 `tone: ask`）：`用自然亲切、吐字清晰、语速适中的女老师提问语气说，停顿自然，不要夸张。`
     - `praise`（答对表扬，显式标注 `tone: praise`）：`用温和微笑、吐字清晰、语速适中的女老师肯定语气说，停顿自然，不要夸张。`
     - `hint`（答错提示，显式标注 `tone: hint`）：`用温和耐心、吐字清晰、语速适中的女老师提示语气说，停顿自然，不要夸张。`
   - **`say` 口语断句、发音消歧与引擎内置规则**：保留清晰自然的现有 `say`，不做无谓的大面积口语重写；重点消除数字、概念或算式直接粘连的无停顿长串以及词性/句法歧义边界，通过逗号、短句或助词标出清晰气口（例如「三千五百二十八，末两位二十八能被四整除，各位数字之和，三加五加二加八等于十八」），并严格配合四项全站通用发音规则：
     - **名词「和」消歧**：表达相加结果一律写 `…之和` 或 `总和`（如 `各位数字之和`、`数字之和`、`奇数段之和`），不裸写单字 `…和`；
     - **三项及以上并列数字列举**：末两项之间写 `A、B 和 C`（如 `十二、十八和二十`、`六、九和十`），避免纯顿号触发拆字；
     - **独立小写字母自动大写归一化**：`@thinklet/engine` 内置将中文片段中的孤立单个小写英文字母自动转为大写 `A`–`Z`（`text` 字幕保持原样，作者无需手动改大写）；
     - **外语术语多语种内联标记**：中夹外语词写 `[it:...]` / `[de:...]` / `[fr:...]` / `[en:...]`（`text` 字幕不写标记），引擎自动按原生语种用同一 `Serena` 音色分段合成并以 45ms 无痕拼接。
   - **上下文克制 `focus` 标注细则**：由作者或 AI 通读整道题与当前小问前后完整台词后，仅在句子确有关键对比、转折、结论词或易错点拨词时按需填写 `focus`（如 `['四乘二十五', '天生', '直接放行']`），由引擎在对应语气模板末尾确定性追加 `“词A”“词B”略作强调即可。`，不向 TTS 塞入前文原句，也不预设词表、不限制数量、不强行每句堆叠重音。
   - **先听后动留呼吸**：配合流程层的“静态操作 → `say` → 变形动画 → `after`”机制：`$step.say` 只说当前画面与即将做的操作，动画落地后由 `$step.after` 公布结果与点拨；每句台词保持 1–2 句温和对话短句。

### 4.3 书本元数据、主题、版权红线与预览

#### 数据库书本表

书本元数据以 PostgreSQL 的 `books` 表为唯一来源，通过 `apps/api/drizzle/` 中的增量 SQL 迁移写入（`apps/api/src/infrastructure/database/schema.ts`）：

| 字段                                         | 说明与约束                                                             |
| -------------------------------------------- | ---------------------------------------------------------------------- |
| `id`                                         | 书本编号（`^[a-z0-9-]{1,60}$`），同时是 `content/books/<id>/` 文件夹名 |
| `title`                                      | 书名（1–30 字符）                                                      |
| `intro`                                      | 简介（1–200 字符；只客观说明知识主题与结构，无营销口号）               |
| `min_grade_id` / `min_grade_level`           | 适用最低年级及对应级别（外键关联 `grades`）                            |
| `max_grade_id` / `max_grade_level`           | 适用最高年级及对应级别（`min_grade_level <= max_grade_level`）         |
| `teaching_grade_id` / `teaching_grade_level` | 教学年级（须落在适用年级区间内，用于匹配流程 `grades` 提示）           |
| `subject_id`                                 | 学科编号（外键关联 `subjects`；新学科须在迁移中一并维护 `subjects`）   |
| `status`                                     | `active`（在书库上架）或 `inactive`（下架/未上架，已获取家庭保留）     |
| `replacement_id`                             | 可选：替代本书的新书编号（不能指向自己）                               |

`cover_type` 与 `cover_sha256` 由 `task rebuild` 导入封面时自动写入，不在迁移脚本中手填。

#### 封面与 `book.yaml`

```text
content/books/<书本编号>/
  cover.webp 或 cover.png   # 封面：不超过 300 KB，精确 3:4 宽高比
  book.yaml                 # 单元编排与共用资料映射
  shared/                   # 可选：本书多道题共用的 YAML/JSON 资料
  items/
    <题目名>/
      item.yaml             # 题目定义
      narration/            # 讲题旁白录音与 manifest.json
```

- **封面校验**（`apps/api/src/modules/book/cover-image.ts`）：仅支持 `cover.webp` 或 `cover.png`，≤ 300 KB（307,200 字节），文件头与扩展名一致，宽高比精确满足 `width * 4 === height * 3`。没有封面的书照常可用，展示默认封面。
- **`book.yaml`**（`bookFileSchema`）：只写 `units`（非空列表）和可选 `shared`。每个单元包含 1 道 `lecture`、若干道 `practices`（可为空列表）以及可选 `free: boolean`（省略默认为 `true`，免费试学；`false` 需家庭解锁）。单元号按顺序从 1 编号，单元标题取自该单元讲题的 `title`；讲题题号为单元号，练习题号为「单元号-序号」。

```yaml
shared:
  glossary: shared/glossary.yaml
units:
  - lecture: divisibility-rules
    free: true
    practices:
      - divisibility-practice-1
      - divisibility-practice-2
  - lecture: gcd-lcm-shortdiv
    free: false
    practices:
      - gcd-lcm-practice-1
```

#### 主题（`content/themes/<主题名>.yaml`）

主题文件包含可选 `summary` 与必填 `constants`，必须恰好给出 `packages/contracts/src/theme-constants.ts` 中 `THEME_CONSTANT_NAMES` 定义的全部常量，不多也不少。常量只控制配色与光影，不改变组件尺寸与行为：

- **光影与底面**：`light`、`light-warm`、`shade`、`edge`、`dark`
- **纸面与象牙白**：`paper-a`、`paper-b`、`paper-back`、`sheet-a`、`sheet-b`、`ivory`
- **纸上墨色**：`ink`、`ink-soft`、`ink-strong`、`staff`、`caption`
- **高亮与错误**：`accent`、`accent-ink`、`wrong`
- **木质与乌木**：`wood-a`、`wood-b`、`wood-ink`、`ebony`
- **气泡**：`bubble`、`bubble-ink`
- **深色玻璃与控件**：`glass`、`glass-hi`、`glass-ink`、`glass-accent`、`button`、`button-hi`、`glass-photo`、`alert`、`alert-ink`
- **玻璃上的对错色**：`glass-right`、`glass-right-ink`、`glass-wrong`、`glass-wrong-ink`（同等视觉分量，文字与图标对比度均 ≥ 4.5:1）
- **舞台环境与画框**：`backdrop-a`、`backdrop-b`、`backdrop-c`、`frame`、`frame-glow-a`、`frame-glow-b`、`frame-glow-c`、`frame-shade`

#### 原创合规与版权红线

- **100% 原创改编**：仅在本机读取开发者提供的参考资料提炼考点与题型结构，必须 100% 原创场景、数字、表达式与例题；遇到不确定的专业规则先核实，严禁凭记忆编造。
- **严禁版权泄漏**：严禁把受版权保护的真题 PDF、原卷扫描件、截图或原题文字提交到仓库任何分支。
- **合规命名红线**：书名、简介、流程、题目、旁白、界面与文档中**严禁出现**校内主科名称（如语文、数学、英语、奥数）以及任何外部培训机构或教材品牌名称。

#### 目录页、家长预览与解锁

- **孩子端**：书本目录 `/child/books/<书本编号>`（进度条展示，未做练习直达播放器，做过练习先出小题卡）；播放器 `/child/books/<书本编号>/items/<题目名>`（带 `?part=<tag>` 直达该小题）。未解锁单元仅显示「需家长解锁」且不可点击，不出现任何价格、购买或解锁码字样。
- **家长端**：书本页 `/books/<书本编号>`（按孩子查看进度、分派、底部展示本书组件 `credit` 署名）；家长预览 `/books/<书本编号>/items/<题目名>`（标题后带「预览」，讲题自动展示答案且不锁「下一幕」，练习锁定作答并把提交按钮换成「看答案」，无小题卡，零写请求）。未解锁付费单元显示试学解锁横幅与「需解锁」标签；永久解锁后展示「已永久解锁全部单元」。流程与题目无需为家长预览单独编写逻辑。
- **播放器内未解锁处理**：`question-menu` 对未解锁单元显示「需解锁」禁用态；直接访问未解锁地址弹出友好提示（「这部分还没解锁」或授权被撤销时「这本书的解锁授权已失效」），确认后返回目录页。

### 4.4 新书与新组件的三段式 `/design` 确认与多维度自动化验收流程

规划新书用 `/change`，实现走 `/issue` 的标准五步（`kickoff` → `architect` → `design` → `scaffold` → `implement`）。以 `scratch/20-music-theory-book`（#20《英皇乐理五级精讲》）的完整工程实践为标杆，**`design` 阶段在草稿分支 `scratch/<编号>-<简称>` 上严格执行三段式推进**，且**每一段交付开发者确认前都必须先跑完对应的自动化验收脚本**，把布局、动效、中断、交互、断网、家长预览与音字一致性问题全部消灭在内部自查阶段：

#### 阶段 1：独立组件设计与验收（逐个确认）

1. 为每个新组件或扩展组件建立 §2.5 所述的 6 件套设计验收页 `demo.html` 和总览目录 `components-index.html`。
2. **清单与静态审计（对应 #20 `catalogtest` / `errs`）**：
   - 核对 `catalog.json` 与磁盘组件目录一一对应、无跨类重名；
   - 核对每个 `component.json` 仅含合法字段、`needs` 依赖闭环、第三方素材带 `credit`；
   - 遍历全部组件 `demo.html` 确认零控制台/脚本错误、零第三方网络请求。
3. **组件行为与动效自动化压测（对应 #20 `stoptest` / `cleartest` / `taptest` / `timetest` / `shot`）**：
   - **中途打断（`stop`）**：动画或发声进行到一半调用 `stop()`，核对无残影、无晚发声、无悬空计时器；
   - **状态复位与无动画还原（`clear` / `getState` / `setState` / `hurry`）**：多次复位无残留，瞬间还原与最终画面像素一致；
   - **触控命中与事件（`tap`）**：所有交互点 ≥ 44×44px，讲题/练习双模式事件与静音规则准确；
   - **极简留白与零剧透断言（§2.3）**：自动检查组件默认渲染与动作终态下的 `readout` / `caption` / `title` / `badge` 及画布图元，确认不含长中文解说句、自动生成的占位提示语（如「待计算」）或公式规律剧透，且组件 CSS 不含 `visibility: visible`。
   - **窄屏防遮挡、双轴滑窗渐隐与多端关键帧**：在 `390px` 窄盒与桌面端检查零溢出/零原生滚动条；超宽或超高组件沿用 `StageGlass.slide`（`st-slide`）的 `transform` 滑窗 + 边缘 `mask-image` 渐隐策略，支持手指拖滑/滚轮回看并自动聚焦当前活跃项；逐帧核对半空运动元素绝不遮挡相邻框体文字；对核心动效生成**起态 → 中段 → 终态**成组关键帧截图，并在 `prefers-reduced-motion: reduce` 下核对领域教学动画与终态清晰完整。
4. **阶段 1 手册自查门禁（必过）**：组件交付确认前，逐条对照本手册**第二章**（极简留白/零自动解说句、CSS 禁用 `visibility: visible`、rAF 动画期关 `transition`、练习态静默、缩放与无滚动条、6 件套验收页）自查并修清。
5. 本地起静态服务（对应 #20 `serve`）供开发者在浏览器逐个互动试用，全部组件签字确认后进入阶段 2。

#### 阶段 2：独立流程与全书编排确认

1. 用结构化总表确认每个流程的思维模型、适用单元、强类型参数、低耦合接口占位、舞台编排（含“先听后动”四段时序、“一幕只演一拍”节奏与图文同屏上下文常驻）与四端排法，以及全书单元顺序；确认后再落流程 YAML。
2. **阶段 2 手册自查门禁（必过）**：流程落盘后立即逐条对照本手册**第三章**（强类型形参、领域占位只写接口不写死组件名、首幕不抢跑、先说后动四段时序、一幕只演一拍、**图文同屏上下文常驻与四端排法 `top` 末位叠放顺序**）执行静态审计并修清，切勿拖到阶段 3 结尾才统一查。

#### 阶段 3：完整声明式题目、讲题/练习全链路自动化走查与逐题试看

1. 先跑通标杆垂直切片 + 1 道书外通用性验证例题，再补齐本批全部单元的声明式讲题与练习并录制 `1.0×` 旁白。**严禁在 `scratch/` 原型目录手写独立 TTS 脚本**，一律直接运行 `pnpm exec -- task narrate -- --content prototypes/<目录>/content`（共用同一套 `Qwen3-TTS Serena` 引擎、前端归一化、多语种拼接、时长质检与 `manifest.json` 散列格式；进入 `/implement` 将原型题目迁入 `content/` 后直接 100% 命中散列零重录复用）。
2. **讲题全流程「电影帧」自动化走查（对应 #20 `lecturetest`）**：
   - 以**孩子身份**从头跑到尾：每幕亮起「下一幕」再前进；互动问答先答错 1 次看提示、再答错看演示、再答对；未答完锁住「下一幕」与后续分段但允许点「上一幕」；点结论板可跳回原幕且该条变回虚线空槽；播到一半点「下一幕」快进跳过；未轮到作答时乱点无效；`leave` 仅离幕触发且结论从源组件飞入预留槽；换题菜单全屏覆盖、仅展开当前单元、进度条对比度 ≥ 4.5:1、Esc 关闭且重播不收起；尾幕「下一幕」变「重播」并标记看完。
   - 以**家长预览身份**再跑一遍：标题旁带「预览」、作答直接示答案且不锁「下一幕」、换题菜单不画进度、零写记录。
   - **每一停强制「电影帧」断言**：四端视口（`390×844`、`844×390`、`820×1180`、`1440×900`）零滚动条、上台组件不越界、溢出处切转盘且焦点居中、静态区域严格按排法叠放、零第三方请求、零报错。
3. **练习全流程多轮与断网自动化走查（对应 #20 `practicetest`）**：
   - 第一轮（孩子）：混合答对/答错/留白提交、答满才亮「提交」、交后锁住不剧透、全交弹小题卡（标号 + 绿勾/红叉/空白、对比度 ≥ 4.5:1）、亮紫正解、按钮变「看成绩」；
   - 第二轮（重做 + 静音 + 断网补交）：从小题卡点题开新轮、静音作答、中途断网照常锁住并在轮尾提示重试、恢复网络自动补交；
   - 家长预览：锁定作答、按钮为「看答案」、无小题卡、零写记录；四端视口全量过检。
4. **旁白音字一致性与听感门禁**：逐题校验 `manifest.json` 全部 `.mp3` 存在非空，且任意两条不同 `hash` 的台词绝不共享完全相同的 `.mp3` 字节 SHA-256；核对 `task narrate` 结尾的「异常时长待复听清单」清零，并抽听含三项及以上并列数列、「之和」、独立字母与 `[lang:...]` 外语标记的代表句。
5. **阶段 3 手册自查门禁（必过）**：全部题目与旁白完成后，逐条对照本手册**第四章**（跨学科六律、对应学科专属要点——含 `logic/` 六律中的防剧透、四步建模与**图文同屏上下文常驻**、原创合规红线、`1.0×` 旁白音字一致、四端电影帧与练习多轮断网走查）自查并修清。
6. **开发者实机/浏览器逐题试看确认**：全部自动化走查与三阶段手册自查零错后，开放原型播放器供开发者在电脑与手机逐题试看并签字确认；三段全部通过后再落入正式文档（`.docs/design/`）、提交 `Step: design`，进入依赖安装（`scaffold`）与严格 TypeScript 移植、内容工作树同步、Linux 截图基准、全量测试与三项独立 AI 评审（`implement`）。

### 4.5 逻辑推理类（`logic/`）专属设计要点

> [!IMPORTANT]
> 本节为**逻辑思维学科专属约定**，独立于前文的跨学科通用规范，仅适用于 `logic/` 逻辑推理与代数几何建模类课程（如《思维探险》系列），围绕**建立动态思维（Dynamic Mindset）**、**学会如何列式思考**与**构建解题脑图**沉淀以下六条刚性设计要点：

1. **列方程应用题「四步建模律」（教“怎么列”，绝不莫名甩出成品方程）**：
   对于行程、盈亏、图形拼接、年龄/调配/工程列表、数轴动点与对折等需要自己列方程的题型，讲题必须把列方程本身作为独立节拍演透，严格走完四步：
   - **显式设元**：明确说出设哪个量为未知数及其单位（如「设慢船从出发到被追上一共开了 $t$ 秒」），优先直接设所求量，若设中间量须说明理由；
   - **逐量表征**：用含未知数的代数式在画面上分别写出每个关键量（如慢船路程 $12t$；快艇晚开 $6\text{ s}$ 只开了 $(t-6)\text{ s}$，快艇路程 $20(t-6)$），不把多层转化塞进一句口播；
   - **提炼语义等量关系**：在动态画板或表格上先点出中文/几何等量关系（如「追平时：快艇路程 $=$ 慢船路程」「第 1 次相遇：甲路程 $+$ 乙路程 $= 1$ 圈 $400\text{ m}$」「对称两点到折痕等距」），**动态画板在建模期只展示语义关系，严禁把成品方程提前塞进角落读数条偷跑**；
   - **代入拼出方程**：把前面表征好的代数式分别放进等号两边，先呈现原始代入式（如 $c - (-2) = 5 - c$、$\frac{x}{2} - \frac{x}{3} = 30 + 10$、$(4+d)+d=6$），再开始化简求解。
2. **「未知数建模 → 分步推演求值 → 动画验算」刚性先后律（严禁动画与遥测提前剧透答案）**：
   仅防 `$step.say` 嘴上剧透远远不够——动态模拟器若在列式前直接跑到待求数值终态，就会把答案直接端给孩子，让后续推导沦为马后炮：
   - **建模阶段严禁露出待求数值终态**：列式推导完成前，视觉组件只能展示已知条件、定性趋势或未知数表达（如已知先行 $6\text{ s}$ 拉开 $72\text{ m}$、未追上前的逼近趋势），严禁在遥测条、定格章、预高亮刻度、迷你函数折线、周期标签或结论板上提前露出待求答案、未推导公式或未验证周期；组件须提供探索期防泄密开关（如 `hidePlot`、`hideMinBadge`、`showPeriod: false`、`hideClock`）；
   - **凡求值、求范围或求规律，必有完整显性推导链**：核心数值必须在 `expr-canvas` / `case-tree` / `relation-table` 中一步步算出来（或推导出通式再代入），严禁靠“看动画读屏幕数字”或旁白口播跳步替代计算；
   - **精确解模拟动画一律后置作“算完再验”**：追及定格（$t=15\text{ s}$）、多次相遇定格（$t=40\text{ s}, 80\text{ s}$）、动线段双解（$t=2\text{ s}, 3\text{ s}$）、对折对称点、最值折线谷底等，一律排在 `expr-canvas` 算出结果**之后**作为视觉验算，让孩子亲眼见证自己推导出的数字在动态画面里严丝合缝；
   - **Stage 3 专项审计门禁**：增加「防动画剧透与列方程四步链逐问核对」——逐小问确认：① 首个出现最终答案数字的画面/遥测/结论板位于推导完成之后；② 凡应用建模题均走完“设元 → 表征 → 等量 → 拼方程”四步。
3. **代数推演「草稿纸竖排逐行下写律」（`logic/expr-canvas` 能力与展示规范）**：
   学生手写解方程与化简是一行一行往下抄写并对齐等号，而不是把原式擦掉覆盖在原地。因此 `logic/expr-canvas` 默认采用**竖排逐行下写模式（`layout: 'stack'`）**：
   - **保留原式、复制落写到下一行**：每次触发 `move` / `merge` / `distribute` / `divide` / `split` / `cancel` / `pack` 时，前一行原式留在原位转为柔和参照墨色，下方平滑展开新行；不变的项从上一行复制垂直落入，变形的项从上一行沿物理轨迹直接落写到下一行新位置，孩子随时可上下对照每一步变化；
   - **等号（关系符）竖向对齐**：同组等式或不等式的所有行按 `=` / `≥` / `≤` / `>` / `<` / `≠` 共享同一竖向中轴列，左侧右对齐、右侧左对齐；纯化简式居中竖排；
   - **双轴超限滑窗与渐隐聚焦**：
     - **横向超长**：算式单行不生硬折行，超出可视宽度时边缘用 `mask-image` 柔和渐隐（`28px`），支持手指左右拖滑/滚轮回看，每步动画自动聚焦到等号与当前活跃项；
     - **竖向超容**：行数超过画布高度容量（或 `fit({ height })` 紧凑态）时，上下边缘按需渐隐（`32px`），自动平滑滚动并聚焦到底部最新一行，同时支持手指上下拖滑或滚轮回看上方历史步骤，全程使用 `transform` 位移、零原生滚动条。
4. **动态数轴、几何与流程图的物理直觉与跨幕留影律**：
   - **数轴距离一律画平行直线段标尺（`├────┤`）**：严禁用拱形曲线表示数轴上的线段或距离；曲线/弧线仅用于真实的翻转、旋转或飞行轨迹；
   - **真物理运动建模**：数轴对折须做右侧纸带沿折痕 180° 三维掀起拍合（再轻缓展开留痕）；彩带多折须保持总长守恒的刚体折尺运动；
   - **跨幕接力留影**：多阶段行程/动点（`keepFreezes: true`）、多组对折（`keepPairs: true`）、多步滚动（`keepStamps: true`）、角度内外双影（`keepGhosts: true`）、流程图循环（`clearTrace: false`）与多路倒推（`append: true`）、表格多条关系弧线（`append: true`），均按“一幕只演一拍”分幕推进并保留前幕留影，同屏自然对照。
5. **分类讨论与逆向倒推的穷举验根律**：
   - 绝对值去壳、含参方程与不等式分类讨论时，`case-tree` 逐枝展开、逐枝显性检验前提范围（假解红叉淘汰、真解绿章保留）；
   - 流程图循环倒推时，每条候选路径独立一幕反推，且必须同时交代**中间回环条件校验**（确认前轮确实未提前输出）与**终止条件**（说明为何不再继续多退一轮）。
6. **「思维上下文常驻（图文同屏）律」（屏幕即大脑信息图 / 脑图）**：
   - **核心设计观**：**界面上显示的东西，就是孩子此刻脑子里应该同时装着的东西；我们是在教孩子如何建立自己大脑里的解题信息图与脑图**。孩子推导每一步时，工作记忆里同时存在着四个要素——**当前题干与高亮锚点（`strip`）**、**已锁定的阶段结论（`board`）**、**题目的几何图/数轴/罗盘/线段/比例条/烧杯/面积图/关系表/流程图/短除阶梯/数位拆块（主视觉上下文 `lead`）**，以及**正在推演的草稿算式/分类树/方程组（`match`）或作答卡（`answer`）**。**严禁在切到算式变形（`canvas`）、分类讨论（`tree`）、联立方程（`system`）或动手作答（`answer`）时把主视觉图表擦掉或移出舞台**，导致孩子对着孤零零的算式丢失“这个数是从图上哪儿来的”思维上下文。
   - **四端排法标准结构（全书所有 `logic/` 讲题流程统一采用）**：
     - **桌面宽屏（`wide`）**：采用三栏共享网格 `columns: [{ share: board }, { share: main }, { share: side }]`、`rows: [auto, auto, 'minmax(0, 1fr)', auto]`、`areas: [top top top / board strip strip / board main side / dock dock dock]`；左栏 `board` 常驻结论（`width: 250`），上方 `strip` 横跨主辅两栏展示当前小题原题干（`fit: none, maxWidth: 1080`），中间 `main`（`regions: [lead], width: 660`）常驻图形/图表，右侧 `side`（`regions: [match, answer], width: 580`，且 `match: { width: 620, keepWidth: true }` 防算式右缘裁切）并排展示算式/分支树/方程组或作答卡；无辅台时 `side` 自动收起为 `0fr`、`main` 自动居中全宽；**`top` 必须写在 `wide.regions` 末尾**以保证展开题干与换题抽屉始终浮于最顶层。
     - **手机横屏（`short`）**：采用 `columns: [225px, { share: main }, { share: side }]`，左侧结论板、中间 `main`（`strip` + `lead`，配合 `keepWidth: true` 减少题干折行）与右侧 `side`（`match` / `answer`）左右并排同屏，`top` 同样写在 `short.regions` 末尾。
     - **平板竖屏（`tall`）与手机竖屏（兜底）**：`main` 内纵向叠放 `[strip, lead, match, answer]`（手机竖屏配 `width: 560` + `keepWidth: true` 保证题干精简、算式不裁切且铺满屏宽；`overflow: wheel` 仅作极端超长兜底），保证题干、图形与算式上下连贯同屏。
   - **流程编排规则**：
     - 凡以图形或思维模型开场的小题（`dial`、`segment`、`ratio`、`area`、`axis`、`flow`、`scene`、`table`、`ladder`、`blocks`，以及先整理后分叉的 `canvas -> tree`），切入 `canvas-step` / `tree-step` / `system-step` / `answer-step` 时，主视觉控件必须继续保留在 `lead`，新推演台或作答台置于 `match` / `answer`；
     - 仅纯代数、无主图小题（如 `kind: expr` 且无配套图）才由 `canvas` 单独居中占 `lead`；
     - 回到主图做验算动画时，`side` 收起，主图平滑滑回居中放大，已推出的结果留在左栏 `board` 供对照。
   - **双阶段自动化自查门禁（阶段 2 & 阶段 3 必过）**：
     - **阶段 2 静态审计**：核对所有包含主视觉占位与推导占位的 `logic/` 流程，确认每个 `canvas`/`tree`/`system` 推演幕的 `place` 同时保留对应主视觉占位（不得孤立擦图），且 `wide`/`short` 排法中 `top` 位于 `regions` 末位；
     - **阶段 3 运行时走查**：Playwright 在桌面宽屏遍历全部图文联动推演幕时，断言主视觉组件（`lead`）与推导台（`match` 中的 `canvas`/`tree`/`system`）**同时可见（`width > 0 && height > 0`）且互不重叠、不越界、无滚动条**。

## 五、研发、校验与发布工作流（Authoring & Operations）

所有日常命令均在仓库根目录通过 `pnpm exec task <命令>` 运行。

### 5.1 内容工作树（`content/`）与独立钩子

书的内容存放在孤立分支 `content` 上，通过 git worktree 检出到仓库根目录的 `content/`。每台开发机执行一次初始化：

```bash
pnpm exec task content-worktree
```

- 命令将 `origin/content` 检出到 `content/`，启用 per-worktree 配置，并把钩子目录指向 `tools/content-hooks/`。
- `content/` 在 `main` 与 issue 分支的 `.gitignore` 中，切换代码分支不影响 `content/`；`content` 分支永不合并到 `main`。
- 在 `content/` 内提交时，独立钩子自动运行 `commitlint`（提交首行须以书的 issue 编号结尾，如 `feat(book): add units 1-7 (#38)`）和 `pnpm exec task secrets-staged-content`（`gitleaks` 防密钥泄漏）。

### 5.2 录制旁白（`task narrate`）与音字一致性检查

为讲题的 `speech` 参数生成 MP3 录音与 `manifest.json`：

```bash
# 录制整个 content/ 文件夹下缺失或台词变动的旁白
pnpm exec task narrate

# 只录指定一本书，或指定某一道题，也可按显存调整批大小（默认 6）
pnpm exec task narrate -- <bookId>
pnpm exec task narrate -- <bookId> <itemName>
pnpm exec task narrate -- <bookId>/<itemName>
pnpm exec task narrate -- --batch-size 8 <bookId>
```

- 底层通过 `uv run --project tools/narration-tts --frozen` 惰性拉起一个常驻本机 GPU Python 批处理进程（`Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice`，修订 `0c0e3051f131929182e2c023b9537f8b1c68adfe`，内置说话人 `Serena`，`bfloat16 + sdpa`，默认 `--batch-size 6`，批内按有效字数分桶并动态限制 `max_new_tokens` 防止极端长解码触发超时），一次加载模型跨题复用；无新增或变更台词时不拉起模型。需本机安装 `uv`、`ffmpeg`（含 `ffprobe`）及 NVIDIA CUDA 显卡。
- 依赖 `@thinklet/engine` 解析流程、共用资料与台词规范：通过 `normalizeSpokenForTts` 自动将中文片段中的独立单个小写英文字母归一化为大写 `A`–`Z`（保留外语标记内原文大小写），并通过 `parseNarrationSegments` 解析 `[lang:...]` 多语种内联标记（剥离非首段前导标点，单语种句走长度分桶批处理，含外语标记句用同一 `Serena` 音色单批合成各语种片段、裁剪静音边界并以 45ms 气口无痕拼接）。按 `voice|model@revision|language|instruct|normalizeSpokenForTts(spoken)` 的 SHA-256 前 16 位散列比对：未变动的保留，仅换路径的通过独立临时目录 `.narrate-stage-*` 暂存后原子替换复用已有 `.mp3`（严禁原地覆盖导致步骤序号变动时前一句音频覆盖后一句），已删除的清理旧文件，并按题写入 `manifest.json` 支持断点续录。
- **`--content <目录>` 跨阶段复用**：`/design` 阶段 3 录制原型时直接运行 `pnpm exec -- task narrate -- --content prototypes/<目录>/content`，与 `/implement` 阶段正式 `content/` 共用同一套引擎、归一化与散列规则；原型题目迁入 `content/` 后直接 100% 命中散列零重录复用。
- **转码与时长质检**：每条合成音频由 `ffmpeg` 转为 `128k` MP3 并用 `ffprobe` 校验单有效字时长（短句 ≤ 6 字 `0.10–0.65s/字`，常规句 `0.11–0.45s/字`）；超阈自动切随机种子重抽最多 3 次，仍超阈时保留最接近正常中位语速（约 `0.24s/字`）的一版落盘并在运行末尾输出「异常时长待复听清单」，不中断批录。
- **音字一致性验收门禁**：大批量增删或改写台词后，验收须逐题核对旁白目录：
  1. `manifest.json` 中每个条目对应的 `.mp3` 均存在且非空非截断（字节数正常）；
  2. 计算所有 `.mp3` 的字节 SHA-256：任意两条不同台词（`manifest.json` 中不同 `hash`）**绝不得共享完全相同的音频字节**，彻底杜绝音画或字幕错位。

### 5.3 本机静态内容检查（`task content`）

```bash
pnpm exec task content
# 或检查指定目录（如测试夹具）
pnpm exec task content -- apps/api/test/fixtures/lesson-content
```

`task content` 不连接数据库和对象存储，使用 `@thinklet/engine`、生成的 `COMPONENT_INDEX` 以及注入的 `abcjs` 和 `katex` 解析器，离线检查全部 `workflows/`、`themes/`、`books/` 的格式、引用、组件输入、相对路径资源、旁白 `manifest.json` 散列、ABC 乐谱语法和 KaTeX 公式语法。因不连数据库，不输出流程 `grades` 匹配提示。

### 5.4 本地预览（`task dev`）与自查清单

```bash
pnpm exec task dev
```

启动本机 PostgreSQL、SeaweedFS、Valkey 与模拟 OIDC 容器，执行数据库迁移与 `task rebuild`，并启动 Logto 替身、后端 API 与前端开发服务器（`http://localhost:4200`）。

- **预览路径**：
  - 组件演示页：`/lesson/components/<类别>/<组件名>/demo.html`
  - 家长书本页与预览：`/books/<bookId>`、`/books/<bookId>/items/<name>`
  - 孩子目录页与播放器：`/child/books/<bookId>`、`/child/books/<bookId>/items/<name>`（可带 `?part=<tag>`）
- **未上架（`status = 'inactive'`）新书本地预览**：严禁修改主干鉴权或后端接口，仅在草稿分支保留锁定 `localhost` 的一次性本地库授权/撤销脚本。
- **多端自查清单**：在手机竖屏（`390×844`）、手机横屏（`844×390`）、平板竖屏（`820×1180`）和桌面宽屏（`1440×900`）下检查：整页无滚动条；组件不越界不裁切；弹出菜单与小题卡盖在主内容之上；无第三方域名请求；控制台无 CSP 或脚本错误；开启「减少动态效果」后核心教学动画正常播放且终态清晰。

### 5.5 发布凭据、发布内容、删孤立记录与内容迁移

#### 配置发布凭据（`.env.publish.<target>`）

在仓库根目录为目标环境创建**不提交**的凭据文件 `.env.publish.<target>`（如 `.env.publish.staging`），只放该环境存储桶的 S3 凭据：

```dotenv
S3_ENDPOINT=https://<对象存储地址>
S3_REGION=<区域>
S3_BUCKET=<存储桶名>
S3_ACCESS_KEY_ID=<访问密钥 ID>
S3_SECRET_ACCESS_KEY=<访问密钥>
S3_FORCE_PATH_STYLE=false
```

严禁提交该文件，也严禁在终端或日志中打印密钥值；数据库直连密钥仅保存在 GitHub Actions 中。

#### 发布内容（`task publish-content`）

确认新书的数据库迁移及组件/引擎代码已合并并部署到目标环境，`content/` 已干净提交到 `content` 分支，且本机已安装并登录 `gh`：

```bash
# 先发测试环境验证
pnpm exec task publish-content -- staging

# 散列规则变更时先仅镜像存储桶（跳过旧 main 的 content-import.yml），合并 PR 后由 deploy.yml 完成导入
pnpm exec task publish-content -- staging --mirror-only

# 在测试环境核对无误后再发生产环境
pnpm exec task publish-content -- production
```

命令按五步顺序执行（`tools/bin/publish-content.ts`、`tools/src/publish-content.ts`）：

1. 读取 `.env.publish.<target>` 中的 S3 凭据（不输出密钥）。
2. 检查 `content/` 干净，跑 `pnpm exec task content`，生成紧凑的 `RECORDS_ITEMS` JSON 载荷。
3. 经 `gh` 触发 `main` 分支的 `content-records.yml`（`action=check`，执行 `pnpm exec task records -- check`）：若移除了仍有孩子学习记录的题目或小题，列出受影响范围并中止；若流程 `grades` 未涵盖书的教学年级，打印非阻断提示。
4. 镜像 `content/` 到目标 S3 存储桶：**先上传所有新文件与变化文件**（保证封面换格式时无空窗），**再删除多余旧对象**。
5. 经 `gh` 触发 `main` 分支的 `content-import.yml`（执行 `pnpm exec task rebuild`：先运行未执行的内容迁移，再校验导入封面和书的内容、更新封面散列、事务性重建 `lesson_units` 及 `free` 标记与 `lesson_items`）并等待成功。

#### 删除已移除题目/小题的学习记录（`task delete-records`）

当 `publish-content` 因移除旧题目或小题被拦截、且开发者确认永久删除孤立记录时执行：

```bash
pnpm exec task delete-records -- staging
```

校验 `content/` 干净并跑完 `task content` 后，要求手动输入目标环境名确认，经 `gh` 触发 `content-records.yml`（`action=delete`）删除孤立记录；完成后重跑 `task publish-content`。

#### 内容格式迁移（`apps/api/src/content-migrations/`）

内容文件结构发生不兼容演进、需改写对象存储中旧格式文件时：

1. 在 `apps/api/src/content-migrations/` 创建 `<四位版本数字>-<短名>.ts`，导出实现 `ContentMigration` 接口的对象（`name` 与文件名一致，`run({ storage })` 通过 `StorageService` 读写对象存储）。
2. 按顺序追加到 `apps/api/src/content-migrations/registry.ts` 的 `registeredContentMigrations` 末尾。
3. `pnpm exec task rebuild` 在内容导入前自动执行未运行的内容迁移，并在 `content_migrations` 表记录其源文件 LF 归一化后的 SHA-256。已合并运行过的迁移不可再修改或删除。

## 六、附录：组件与接口参考目录

以下目录与 `apps/web/src/app/shared/lesson/components/catalog.json`、各组件 `component.json` 及构建生成的 `COMPONENT_INDEX` 保持一致（共 51 个组件）；增删组件或改动接口时须同步更新本附录。

### 6.1 全站通用接口（跨学科共享）

| 接口                                                                 | 职责与常用命令/事件                                                                                                                                   |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `point`                                                              | 亮起、聚光、贴标签、聚焦与清除；报告点击位置                                                                                                          |
| `count`                                                              | 逐格/逐项计数                                                                                                                                         |
| `mask`                                                               | 遮住与揭开内容条目                                                                                                                                    |
| `set`                                                                | 切换显示内容或设定                                                                                                                                    |
| `claim`                                                              | 事实核对：`claim.check` 贴说法打勾/划叉或叠条件判断、`claim.clear` 撤下                                                                               |
| `word`                                                               | 词形拆解：`word.split` 拆词根词尾、`word.kin` 对照同源词                                                                                              |
| `answer`                                                             | 作答交互：等待作答、替答演示、标对错、擦除、锁住（`answer.lock`）、练习判分（`answer.check` / `answer.reveal`）；事件 `answer.given` / `answer.taken` |
| `strike`                                                             | 划掉干扰项                                                                                                                                            |
| `positions`                                                          | `positions.rect` 报告组件或内部某一项在视口中的矩形位置，供引擎飞行层使用                                                                             |
| `conclude`                                                           | 结论板：`conclude.expect` 预留虚线框、推入结论、摆出列表；点击结论触发 `go.origin`                                                                    |
| `narrate`                                                            | 旁白字幕：`narrate.say`、`narrate.wait`、`narrate.turn`、`narrate.flag`、暂停/继续/语速/静音                                                          |
| `submit`                                                             | 练习提交按钮：`submit.set`（`submit` / `sent` / `score` / `reveal`、`ready`、`enabled`）；按下发 `submit.press`                                       |
| `card`                                                               | 练习小题卡：`card.show`（小题状态或断网态）、`card.hide`；事件 `card.pick`、`card.close`、`card.retry`                                                |
| `feedback`                                                           | 练习提示音：`feedback.play`（`right` / `wrong` / `all` / `some`）、`feedback.set`（`muted`）                                                          |
| `leave`、`questions`、`parts`、`back`、`forward`、`restart`、`title` | 舞台公共控件：关闭、换题列表、分段切换、上一幕、下一幕、重播、标题与展开题干                                                                          |

### 6.2 全站通用组件（`base/*`、`stage/*`、`teach/*`，共 28 个）

| 类别    | 组件名                    | 说明                                                                                                                                      | `implements`                             | `needs`                                           |
| ------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------- |
| `base`  | `runtime`                 | 不绘制：挂载全局 `LessonComponents`、`LessonRuntime` 与公共工具                                                                           | —                                        | —                                                 |
| `base`  | `demo-kit`                | 不绘制：组件演示页公共框架与样式（`ComponentDemo`）                                                                                       | —                                        | —                                                 |
| `base`  | `sound`                   | 不绘制：点击音效、全站通用 Web Audio 合成反馈音（`chime`）、轻动效提示音（`cue`）与音频解锁                                               | —                                        | —                                                 |
| `base`  | `anim-kit`                | 不画东西的动效与几何底座：提供缓动/二次贝塞尔数学、缩放补偿坐标测量与 SVG 箭头 `<defs>` 构造，供 `logic/` 及后续动态组件通过 `needs` 复用 | —                                        | —                                                 |
| `base`  | `abcjs`                   | 不绘制：本地打包的谱库 `abcjs` 及其许可证（`vendor.json`）                                                                                | —                                        | —                                                 |
| `base`  | `katex`                   | 不绘制：本地打包离线 KaTeX 公式渲染引擎、字体与许可证（`vendor.json`，带 `credit` 署名）                                                  | —                                        | —                                                 |
| `base`  | `font-cormorant-garamond` | 不绘制：拉丁衬线字体及许可证（`vendor.json`，开讲前预加载）                                                                               | —                                        | —                                                 |
| `base`  | `font-caveat`             | 不绘制：手写体字体及许可证（`vendor.json`，开讲前预加载）                                                                                 | —                                        | —                                                 |
| `stage` | `stage-glass`             | 不单独上台：深色玻璃控件共用外观、按钮、图标与样式（`.st-*`）                                                                             | —                                        | `sound`                                           |
| `stage` | `close`                   | 关闭按钮，回到书本                                                                                                                        | `leave`                                  | `stage-glass`                                     |
| `stage` | `question-menu`           | 换题按钮与全屏单元抽屉，按单元折叠并展示进度条与解锁态                                                                                    | `questions`                              | `stage-glass`                                     |
| `stage` | `question-title`          | 墨色题号与题名，可展开题干玻璃板，家长预览显示「预览」徽标                                                                                | `title`                                  | `stage-glass`、`font-cormorant-garamond`          |
| `stage` | `part-switch`             | 横向可滑分段切换，练习中显示提交圆点、对错章与历史勾                                                                                      | `parts`                                  | `stage-glass`、`font-cormorant-garamond`          |
| `stage` | `part-card`               | 全屏练习小题卡，展示每小题对/错/未做及断网重连提示                                                                                        | `card`                                   | `stage-glass`、`font-cormorant-garamond`          |
| `stage` | `scene-prev`              | 上一幕圆形玻璃按钮                                                                                                                        | `back`                                   | `stage-glass`                                     |
| `stage` | `scene-next`              | 下一幕圆形玻璃按钮                                                                                                                        | `forward`                                | `stage-glass`                                     |
| `stage` | `replay`                  | 从头重播按钮                                                                                                                              | `restart`                                | `stage-glass`                                     |
| `stage` | `narration`               | 底部旁白字幕条，含头像、最多两行滚动字幕、进度条与调速                                                                                    | `narrate`                                | `stage-glass`                                     |
| `stage` | `submit-button`           | 练习主按钮（提交 / 已提交 / 看成绩 / 看答案）                                                                                             | `submit`                                 | `stage-glass`                                     |
| `stage` | `feedback-sound`          | 练习提示音静音开关，使用 `base/sound` 通用合成音（彻底解耦 `music/piano`）                                                                | `feedback`                               | `stage-glass`、`sound`                            |
| `teach` | `teach-paper`             | 不单独上台：纸面教学工具共用外观与富文本辅助（页面已加载 `katex` 时自动支持行内公式渲染）                                                 | —                                        | `sound`、`font-cormorant-garamond`、`font-caveat` |
| `teach` | `choice`                  | 选项列表或谱下勾叉框，支持中英双行、短谱选项、划掉与练习批改                                                                              | `answer`、`point`、`strike`、`positions` | `teach-paper`、`abcjs`、`piano`                   |
| `teach` | `fill`                    | 句中填空或谱下填框加软键盘，支持 `whole` 单键填满与手写体答案                                                                             | `answer`、`point`、`positions`           | `teach-paper`                                     |
| `teach` | `statement`               | 带标词高亮、下划线、词位置上报及 KaTeX 公式支持的句子条                                                                                   | `point`、`positions`                     | `teach-paper`                                     |
| `teach` | `question-text`           | 练习常驻只读题干条（支持 KaTeX 行内公式与双语副文）                                                                                       | —                                        | `teach-paper`                                     |
| `teach` | `conclusion-stack`        | 深色玻璃结论板，支持虚线预留、飞入、因果连线、KaTeX 公式、回跳与溢出转盘                                                                  | `conclude`、`point`、`mask`、`positions` | `teach-paper`、`stage-glass`                      |
| `teach` | `fact-card`               | 说明卡，支持文字/短谱/音域行、按字段筛显及 `claim` 核对                                                                                   | `point`、`mask`、`claim`                 | `teach-paper`、`abcjs`、`stage-glass`、`piano`    |
| `teach` | `word-card`               | 外语词卡，支持字母亮起、语种盖章、词根拆解与亲戚词对照                                                                                    | `point`、`word`                          | `teach-paper`                                     |

### 6.3 学科专属组件与接口

#### 音乐学科（`music/*`，共 9 个组件）

**专属接口**：

| 接口    | 职责与常用命令                                                                                 |
| ------- | ---------------------------------------------------------------------------------------------- |
| `meter` | 拍尺放进拍号与细分                                                                             |
| `play`  | 播放与停止（乐谱播放、音级梯 `play.run`、走向图按原速 `play.run`）                             |
| `chord` | 和弦柱操作：`chord.stand` 立柱、`chord.match` 亮配对柱、`chord.bass` 标转位、`chord.play` 弹奏 |
| `trace` | 走向图：`trace.draw` 落音连线并弹奏、`trace.ghost` 叠放或撤下参照样式带                        |
| `seat`  | 座位图：`seat.take` 飞入落座、`seat.order` 画排内高低箭头、`seat.clear` 清空                   |

**组件清单**：

| 组件名             | 说明                                                         | `implements`                                     | `needs`                                        |
| ------------------ | ------------------------------------------------------------ | ------------------------------------------------ | ---------------------------------------------- |
| `piano`            | 不绘制：本地钢琴采样（FluidR3_GM，带 `credit` 署名）         | —                                                | `sound`                                        |
| `score`            | ABC 乐谱展示、点击发声、数线间、括号、小节号、短谱与声部收拢 | `point`、`count`、`play`、`positions`            | `teach-paper`、`abcjs`、`piano`                |
| `keyboard`         | 钢琴键盘高亮、标注与半音逐键计数                             | `point`、`count`                                 | `teach-paper`、`stage-glass`、`piano`          |
| `beat-grid`        | 按时值等比例展开的节拍尺，支持分拍、计数与细分               | `point`、`count`、`meter`、`set`、`play`         | `teach-paper`、`abcjs`、`piano`                |
| `note-place`       | 谱面交互写音与升降号输入，支持计数与练习正确答案并列标注     | `answer`、`point`、`count`、`positions`          | `teach-paper`、`abcjs`、`stage-glass`、`piano` |
| `scale-ladder`     | 按半音比例绘制的音级梯，支持换调、和弦柱立起、配对与转位标注 | `point`、`count`、`mask`、`set`、`play`、`chord` | `teach-paper`、`abcjs`、`stage-glass`、`piano` |
| `contour`          | 音高时值走向图，支持落音连线播放与叠放参照样式带             | `point`、`trace`、`play`                         | `teach-paper`、`piano`                         |
| `circle-of-fifths` | 五度圈，支持步进走调、关系大小调框选与中间谱号切换           | `point`、`count`、`mask`、`set`                  | `teach-paper`、`abcjs`、`piano`                |
| `orchestra`        | 俯视弧形座位图，支持飞入落座、高低箭头、聚光与窄屏镜头推近   | `point`、`seat`、`positions`                     | `teach-paper`                                  |

#### 逻辑思维学科（`logic/*`，共 14 个组件）

**专属接口**：

| 接口        | 原语命令                                                                          |
| ----------- | --------------------------------------------------------------------------------- |
| `transform` | `load`、`set`、`split`、`pack`、`move`、`merge`、`cancel`、`distribute`、`divide` |
| `ladder`    | `load`、`step`、`gcd`、`lcm`、`coprime`                                           |
| `blocks`    | `load`、`slice`、`group`、`bundle`、`bound`、`check`                              |
| `branch`    | `load`、`open`、`keep`、`dismiss`、`test`、`summary`                              |
| `system`    | `load`、`derive`、`align`、`substitute`、`verdict`                                |
| `axis`      | `load`、`set`、`zones`、`interval`、`slide`、`motion`、`fold`、`roll`             |
| `scene`     | `load`、`set`、`sweep`、`assemble`、`brace`、`foldCompare`、`run`                 |
| `flow`      | `load`、`set`、`run`、`backtrack`、`clearTrace`                                   |
| `table`     | `load`、`set`、`reveal`、`shift`、`link`、`progress`、`clear`                     |
| `segment`   | `load`、`set`、`count`、`divide`、`ghost`、`unfold`、`overlay`                    |
| `dial`      | `load`、`set`、`dmsStep`、`rotate`、`ghost`、`angle`                              |
| `ratio`     | `load`、`set`、`bridge`、`scaleBar`、`tagK`、`pour`                               |
| `area`      | `load`、`set`、`stretch`、`overlap`、`cut`                                        |

**组件清单**：

| 组件名            | 说明                                                                                                                                                                | `implements`                                     | `needs`                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------- |
| `expr-canvas`     | 算式/方程/不等式 60fps 连续物理变形画布（默认竖排逐行下写 `layout: 'stack'`、关系符竖向对齐、步号用 `opacity` 显隐防屏外残影、双轴滑窗渐隐聚焦；兼容单行模式）      | `transform`、`point`、`positions`                | `teach-paper`、`katex`、`sound`、`anim-kit` |
| `short-division`  | 两数/三数（照抄虚线箭头）/字母短除梯子，支持逐层展开、公因数与 L 形公倍数                                                                                           | `ladder`、`point`、`positions`                   | `teach-paper`、`katex`、`sound`、`anim-kit` |
| `place-blocks`    | 数位拆块、虚线切段、重复块打包与上下界估算卡尺                                                                                                                      | `blocks`、`point`、`positions`                   | `teach-paper`、`katex`、`sound`、`anim-kit` |
| `case-tree`       | 带 SVG 连线的分情况决策树与候选解逐个检验                                                                                                                           | `branch`、`point`、`positions`                   | `teach-paper`、`katex`、`sound`、`anim-kit` |
| `equation-system` | 大括号联立方程组、加减消元、结构对齐与双向整体设元/回代                                                                                                             | `system`、`point`、`positions`                   | `teach-paper`、`katex`、`sound`、`anim-kit` |
| `logic-answer`    | 轻量结构化作答：单选/无序多选、多空填槽、标准 4×4 数字分数键盘与多解框（讲题模式下 `keypad` / `multi-entry` 提供显式「确认答案」按钮，防输入多位数首键即误判）      | `answer`、`point`、`strike`、`positions`         | `teach-paper`、`katex`、`sound`             |
| `number-line`     | 动态数轴与区间推演台（平行直线段标尺、零点分区、区间滑移、动点/动线段定格含 `countIntegers`/`hideCount` 整点覆盖、`speedZones` 变速区与 `bounds` 折返、对折、滚动） | `axis`、`answer`、`point`、`strike`、`positions` | `teach-paper`、`katex`、`sound`、`anim-kit` |
| `geo-motion`      | 动态几何与行程运动画板（角旋转与双影射线、图形拼接与对边等长括号、总长守恒刚体折尺彩带对比、直道/流水/环形跑道追踪与多解定格）                                      | `scene`、`point`、`positions`                    | `teach-paper`、`katex`、`sound`、`anim-kit` |
| `flow-chart`      | 动态流程图执行与逆向倒推工作台（60fps 光球沿路穿梭、循环轮次追踪条、逆运算回推与候选输入合法性核验）                                                                | `flow`、`point`、`positions`                     | `teach-paper`、`katex`、`sound`、`anim-kit` |
| `relation-table`  | 动态数量关系列表与分段进度条（行列/单元格渐进揭示、时间/调配平移飞囊、零重叠 SVG 关系弧线与分段进度条联动）                                                         | `table`、`point`、`positions`                    | `teach-paper`、`katex`、`sound`、`anim-kit` |
| `segment-board`   | 一维线段与折线动态板（直线/射线/线段扫弧计数、按比例 `k` 设元切分、一维双解虚影、折线拉直展平、折绳剪开与多组等分刻度叠加去重）                                     | `segment`、`point`、`positions`                  | `teach-paper`、`katex`、`sound`、`anim-kit` |
| `angle-dial`      | 动态角与旋转仪表板（度分秒六十进制进退位竖式、旋转射线折返与联动角平分线、方位角罗盘、时钟双针追及与双三角板旋转重叠）                                              | `dial`、`point`、`positions`                     | `teach-paper`、`katex`、`sound`、`anim-kit` |
| `ratio-model`     | 比例条与烧杯浓度板（连比公共项通分桥接、设 `k` 贴片、单位“1”百分数缩放与反比例联动条、物理烧杯加溶质/加水稀释/双杯混合及防剧透浓度开关）                            | `ratio`、`point`、`positions`                    | `teach-paper`、`katex`、`sound`、`anim-kit` |
| `scale-area`      | 比例尺与面积比动态板（1D 边长到 2D 面积平方倍增、矩形等大正方形裁切、双图形滑入重叠占比桥梁与等高三角形/十字矩形面积分割）                                          | `area`、`point`、`positions`                     | `teach-paper`、`katex`、`sound`、`anim-kit` |
