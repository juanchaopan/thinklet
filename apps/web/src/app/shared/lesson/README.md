# 讲题与练习编写手册

这份手册面向开发者与 AI 代理，说明如何在 thinklet 里制作一本新书：书、题目、流程、主题和组件分别是什么、放在哪里、有哪些约定，什么时候复用、扩展或新建，使用 `/change` 和 `/issue` 加书时的工作流与确认节点，以及校验、录旁白、本地预览、内容分支、发布和删除学习记录的完整操作。

文件的底层约定与引擎原理见 `.docs/architecture.md` 的「讲题和练习的内容」和 `.docs/decisions/`（决策 0043、0044、0047、0048、0049）；代码评审标准见 `REVIEW.md`。本手册聚焦面向作者与开发者的通用实践，书本专属细节记录在对应书的 issue 与内容文件中。

## 整体结构与分工

| 产物                               | 形式与位置                                                                       | 何时编写             |
| ---------------------------------- | -------------------------------------------------------------------------------- | -------------------- |
| 书（含封面）、题目、流程、主题     | 声明式 YAML、图片与录音，放在内容工作文件夹 `content/`，发布到兼容 S3 的对象存储 | 每次加书、加题时写   |
| 内容文件格式、组件输入 schema      | TypeScript + Zod，在 `packages/contracts/src/`                                   | 需要新数据结构时写   |
| 引擎规则（展开、取值、检查、判分） | 纯 TypeScript，在 `packages/engine/src/`                                         | 需要新引擎能力时写   |
| 前端引擎、播放器、舞台组件与接口   | 严格模式 TypeScript，在 `apps/web/src/app/shared/lesson/`                        | 需要新视觉或交互时写 |

添加一道新题只加题目文件；添加一种新流程只加流程文件；换一套配色只加主题文件，均无需修改应用代码或发版。

**引擎分两层：**

- **`packages/engine`**：只放纯规则，不画界面、不读文件、不连网络，仅依赖 `packages/contracts`。负责展开流程的 `sequence`、解析 `$` 引用与路径、求值条件、展开书的 `shared` 共用资料、内容检查、剥离仅后端可见的答案参数、收集旁白台词并计算散列，以及练习判分。前端引擎、后端（内容检查、内容导入、判分）和录旁白工具共用同一套规则，保证检查、播放与判分完全一致。
- **`apps/web/src/app/shared/lesson/engine/`**：基于 `packages/engine` 实现浏览器端舞台，包括组件注册表、排版与自适应缩放、切幕动画与飞行层、溢出转盘、主题渲染、统一加载遮罩与切幕等待胶囊（`LoadingScreen`、`SceneWaitOverlay`）、分级资源准备调度，以及讲题进程（`LectureProcess`）与练习进程（`PracticeProcess`）。
- **`apps/web/src/app/shared/lesson/player/`**：播放器宿主（`LessonPlayer`）与入口手势启动桥接（`preparePlaybackFromGesture`）。首次打开与播放器内换题统一采用 0.35 秒加载遮罩阈值（0.35 秒内就绪不显示遮罩，超时淡入进度页、完成后自动进入舞台，不再有「准备好了 + 开始」中转页）；从书本页、目录页或小题卡片点击进入题目时，借原始点击手势同步请求自动全屏并解锁共享 `AudioContext` / 预热静默 `<audio>` 交由 `sound` 和 `narration` 认领。

引擎代码保持完全通用，不出现任何流程名、题目名或组件名。若某流程需要引擎尚不具备的能力，应抽象成对所有流程都成立的通用词汇，规则部分写入 `packages/engine` 并附单元测试，呈现部分写入前端引擎，并同步更新架构文档；不把某个组件的命令做成引擎简写。

讲题与练习页面严禁发起任何第三方网络请求：所有外部库、字体、采样和素材都打包进本站组件并由同源提供。

## 组件（Components）

### 目录结构与分类

每个组件独立占用一个目录：`apps/web/src/app/shared/lesson/components/<类别>/<组件名>/`，并在 `apps/web/src/app/shared/lesson/components/catalog.json` 对应类别下登记组件名（每个组件只属于一个类别）：

| 类别     | 用途                                     | 示例                                                              |
| -------- | ---------------------------------------- | ----------------------------------------------------------------- |
| `stage`  | 每道题都有的舞台导航与公共控件           | `stage-glass`、`close`、`question-menu`、`narration`、`part-card` |
| `teach`  | 跨学科通用的讲题与作答工具               | `teach-paper`、`choice`、`fill`、`fact-card`、`word-card`         |
| 学科类别 | 仅特定学科使用的领域组件（如 `music`）   | `piano`、`score`、`keyboard`、`scale-ladder`、`orchestra`         |
| `base`   | 不直接上台绘制的基础脚本、第三方库与字体 | `runtime`、`demo-kit`、`sound`、`abcjs`、`font-caveat`            |

流程、题目和组件清单里一律只写组件名，注册表按 `catalog.json` 查找目录。组件之间只通过清单里的 `needs` 声明依赖，不设脱离组件的零散共享目录；多组件共用的外观或工具同样做成独立组件（如 `stage-glass`、`teach-paper`）。

### 清单 `component.json` 与外部依赖 `vendor.json`

每个组件目录下都有 `component.json`，由 `packages/contracts/src/lesson-files.ts` 的 `componentManifestSchema` 校验：

```json
{
  "needs": ["teach-paper", "piano"],
  "implements": ["point", "count", "play", "positions"],
  "scripts": ["score.js"],
  "styles": ["score.css"],
  "credit": "可选：第三方素材的署名与许可证说明"
}
```

- `needs`：依赖的其他组件名列表，注册表按拓扑顺序一次性并行挂入样式并给脚本设置 `async = false`（浏览器并行下载、严格按依赖顺序执行），每个文件只加载一次。
- `implements`：实现的接口名列表，必须与脚本调用 `LessonComponents.register(...)` 时声明的 `interfaces` 完全一致。
- `scripts` 与 `styles`：按加载顺序排列的文件路径，必须是组件目录内的相对路径（`scripts` 写编译后的 `.js`）。凡出现网址、根路径或 `..`，注册表一律拒绝加载。
- `credit`（可选）：组件内含第三方素材且许可证要求署名时填写一行中文署名（如 `music/piano` 的采样署名），家长端书本页底部会自动汇总展示本书用到的组件署名。

**组件构建版本化缓存与汇总索引（`manifests.json` + `v/<构建哈希>/`）**：

- `apps/web/scripts/build-components.ts` 在编译并拷贝所有组件发布文件后，计算整批内容哈希 `<构建哈希>`，输出版本目录 `v/<构建哈希>/<类别>/<组件名>/`（不含 `demo.html` / `demo.js`），并在输出根目录写入由 `packages/contracts` 校验的汇总索引 `manifests.json`（记录 `version` 与全部组件清单）。未哈希的原路径 `<类别>/<组件名>/` 与 `catalog.json` 照常保留，供 `demo.html` 演示页以及无 `manifests.json` 环境使用。
- 静态缓存头策略（`apps/web/scripts/write-vercel-config.ts` 与端到端静态服务器）：`/lesson/components/v/:path*` 配置 `Cache-Control: public, max-age=31536000, immutable`；`/lesson/components/manifests.json` 与 `/lesson/components/catalog.json` 配置 `Cache-Control: public, max-age=0, must-revalidate`。组件 CSS 中的相对 `url(...)` 与 JS 中的 `new URL(..., script.src)` 自动落入版本目录，享受一年不可变缓存与发版自动失效。
- `ComponentRegistry` 优先以单次请求读取 `manifests.json`（播放器在打开题目时与读取题目接口并行预热 `warmIndex`），仅当 `manifests.json` 返回 404 时回退到 `catalog.json` 并按依赖分波读取 `component.json`。

**引入第三方库与字体（`vendor.json`）**：将库或字体以固定版本加入 `apps/web/package.json`，在组件目录下放 `vendor.json` 指定要从 `node_modules` 拷出的文件（连同许可证文件一并拷出）：

```json
{
  "package": "abcjs",
  "files": {
    "dist/abcjs-basic-min.js": "abcjs-basic-min.js",
    "dist/abcjs-basic-min.js.LICENSE": "abcjs-basic-min.js.LICENSE",
    "LICENSE.md": "LICENSE.md"
  }
}
```

构建脚本会按 `vendor.json` 把文件拷入输出目录（`vendor.json` 本身不发布），从而让许可证检查（`pnpm exec task licenses`）和依赖更新自动覆盖这些依赖。字体组件在 `preload` 中调用 `LessonComponents.util.loadFontFamily(family, progress)` 预加载所有字重。

### 脚本编译、注册与索引生成

- **经典脚本格式**：组件脚本是浏览器直接加载的经典脚本，整个文件包在一对裸 `{ ... }` 块中，防止顶层标识符泄漏到全局作用域。若组件需向依赖它的组件暴露全局对象（如 `StageGlass`、`TeachPaper`），通过 `globalThis` 挂载，并在同级编写 `*-api.d.ts` 使用 `declare var` 声明类型。
- **编译与发布**：组件受严格模式 TypeScript、ESLint 与测试覆盖率约束，由 `apps/web/tsconfig.components.json` 单独编译，并由 `apps/web/scripts/build-components.ts`（`pnpm --filter web run components`）打包输出到 `apps/web/dist/lesson-components/`（包含 `manifests.json`、`v/<构建哈希>/` 版本目录以及供演示页和回退使用的原目录），由 Angular 发布在 `/lesson/components/`。
- **注册与分级准备约定**：脚本末尾调用 `LessonComponents.register(name, { interfaces?, fluid?, create?, prepareInitial?, prepareBackground?, prepareScene?, preload?, prepare? })`（契约见 `apps/web/src/app/shared/lesson/engine/component-contract.d.ts`）。`fluid: true` 表示组件能随宽度自适应重排，否则宽度变化时引擎会重建组件并用 `setState` 还原状态。资源准备采用全学科通用的三级钩子（引擎对流程 `controls` 中的占位组件传入解析后的 `input`，对经 `needs` 间接依赖的无界面组件传入 `input: undefined`）：
  - `prepareInitial(input, progress, context)`：开场阻塞阶段调用，只准备首幕/首页必需的资源（例如 `narration` 只拉取清单并准备首幕第 1 句；`piano` 不阻塞开场）。
  - `prepareBackground(input, progress, context)`：舞台打开后在后台非阻塞调用，按 `context.scenes` 顺序渐进预取剩余资源并响应 `context.signal` 中止（切换题目或关闭播放器时立即中止；后台静默失败不打断当前播放）。
  - `prepareScene(input, scene, progress, context)`：切幕、换页或中途跳转前调用，按需等待目标幕/页所需资源；若耗时超过 0.35 秒，引擎通过 `SceneWaitOverlay` 在顶栏下方弹出深色玻璃胶囊（讲题「正在加载这一幕…」、练习「正在加载这一页…」），失败时就地变为「没加载出来，点此重试」按钮，且不遮挡顶栏导航。
  - 向后兼容：未实现上述任一分级钩子的组件仍可使用原有 `preload(progress)` / `prepare(input, progress)`，引擎会在开场阻塞阶段执行它们（如字体组件 `font-caveat`、`font-cormorant-garamond`，确保排版测量前字重全部就绪）。
- **输入 Schema**：凡接受输入参数的组件，均在 `packages/contracts/src/lesson-inputs/`（按类别分在 `stage.ts`、`teach.ts`、`music.ts`，汇总于 `index.ts` 的 `LESSON_INPUTS`）中定义严格的 Zod schema，供本机检查、后端导入和前端引擎共用。
- **组件索引生成**：`packages/engine/scripts/write-component-index.ts`（`pnpm --filter @thinklet/engine run component-index`，在 `pnpm exec task build` 时自动运行）会读取 `catalog.json` 与每个 `component.json`，生成被 git 忽略的 `packages/engine/src/generated/component-index.ts`（导出 `COMPONENT_INDEX`）。后端内容检查靠它校验组件与接口匹配，不依赖 `apps/web`。增删组件或修改 `implements`/`needs` 后，须重新构建再跑 `task content`。

### 样式、主题与 CSP 规则

- **独立前缀**：每个组件的 CSS 类名、自定义属性和动画名都带组件专属前缀（如 `score` 用 `.tl-sc-` / `--tl-sc-`，`teach-paper` 用 `.tl-`，`stage-glass` 用 `.st-`），互不干扰。
- **只用主题常量**：组件只管形状、大小、行为和接口，不写死任何颜色值。所有颜色引用主题 CSS 自定义属性 `var(--th-<name>)`（全部常量定义在 `packages/contracts/src/theme-constants.ts`），半透明色用 `color-mix(in srgb, var(--th-<name>) N%, transparent)` 调配。按角色选常量：讲题主角用纸、墨和木头，辅助控件用深色玻璃；同一组件里区分两类信息（如孩子作答与正确答案、对象名与判断说法）时使用不同语义的常量，而非同一常量的深浅。
- **同源与 CSP**：前端 CSP 规定 `img-src 'self'`、`media-src 'self' blob:` 且禁止内联脚本。CSS 里不得写 `data:image/svg+xml`（纸张纹理等遮罩应放在组件目录内的同源 `.svg` 文件，如 `grain.svg`）；不得在 HTML 中写内联 `<script>`；不得请求任何外部域名。
- **`position: fixed` 全屏层**：覆盖全舞台的浮层（如 `question-menu`、`part-card`）使用 `position: fixed`。浏览器规范下，只要任一祖先元素带有 CSS `transform`、`filter`、`perspective` 或 `will-change: transform`，`fixed` 就会退化为相对该祖先定位。因此播放器路由必须位于 `AppShell` 之外，组件自身也不能给承载全屏浮层的祖先设置这些属性。
- **玻璃与浮层细节**：深色玻璃采用高不透明度纯色/叠层，不使用 `backdrop-filter`，避免硬件加速下相邻玻璃层互相渗色；弹出面板的偏移定位写在独立属性 `translate` 上而不占 `transform`，以免被进场动画覆盖。

### 生命周期与交互要点

- **实例契约**：绘制型组件继承 `LessonComponents.Base`，实现 `call(name, value?, context?, extra?)`、`fit(view: LessonSize | null)`、`stop()`、`getState()`、`setState(state)`。
  - `fit(view)`：引擎传入组件在自身像素下可占用的最大宽高（或 `null` 表示由外部给定尺寸），组件据此自行缩排、换行或切换滑动视图，不出现浏览器原生滚动条。
  - `stop()`：停止声音、定时器与动画。对舞台导航控件，引擎切幕时不调用其 `stop()`，仅在拆台或重画时调用。
  - `getState()` / `setState(state)`：引擎每次挂载组件都给一个新的空容器；回退、跳转或重画完全依赖 `getState()` 保存画面全部状态并由 `setState()` 一次性无动画还原。
  - `positions.rect` 与飞行层：需要作为飞入目标或飞出起点的组件实现 `positions.rect`（无可见内容时返回空）；跨区域飞行通过创建时拿到的 `env.lift(element, origin)` 提升到引擎飞行层，飞完调用 `drop()` 移回。
- **讲题模式与练习模式**：创建时 `env.mode` 为 `lecture` 或 `practice`。讲题里点击谱面或选项可弹出乐音，需多次点击才能确定的作答（如切换勾叉、放音加升降号）在停顿 0.9 秒后再上报 `answer.given`；练习里模拟考试环境，除 `feedback-sound` 外的组件都不出声，每次修改立即上报 `answer.given`，清空或取消时上报 `answer.taken`，并完整支持 `answer.lock`、`answer.check`、`answer.reveal`。
- **响应式与缩放细节**：
  - 耗时命令返回 Promise，跳过本幕时立刻落到终态且不出声；所有逻辑关系都在最终静态画面上清晰可见，兼容系统的“减少动态效果”。
  - 宽窄布局切换使用容器查询（`@container`），不用视口媒体查询。
  - 舞台缩放时 `getBoundingClientRect()` 返回屏幕像素而 `offsetWidth` 返回组件自身像素，换算时须除以缩放比；画线动画使用 `clip-path` 揭开而非 `stroke-dasharray`，防止舞台缩放后虚线错位。
  - 挂在 `document` 上的点击或键盘监听，回调里先检查根节点 `isConnected`，脱离页面即自动移除。
  - 衬线字体中的独立数字（标号、页码、按钮数字）设置 `font-variant-numeric: lining-nums`，防止旧式数字 `1` 与罗马数字 `I` 混淆。

### 演示页与截图基准

- **演示页**：每个组件目录下提供 `demo.html` 和 `demo.ts`（编译为 `demo.js`），基于 `base/runtime` 与 `base/demo-kit`（`ComponentDemo.show(...)`）搭建，禁止内联脚本。演示页应覆盖全部命令、事件日志、典型输入及放不下时的收窄效果。
- **Linux Playwright 截图基准**：前端组件测试（含 `axe` 无障碍检查以及手机、平板、桌面三端截图比对）运行在由 `apps/web/component-tests.Dockerfile` 构建的 Linux 容器镜像中。执行 `pnpm exec task test-component` 运行比对，执行 `pnpm exec task test-component-update` 在 Linux 镜像里重新生成基准图（切勿在 Windows 或 macOS 本机直接生成截图基准）。

## 流程（Workflows）

流程文件位于 `content/workflows/<流程名>.yaml`，由 `workflowFileSchema`（`packages/contracts/src/lesson-files.ts`）严格校验。文件名由小写字母、数字和连字符组成，不超过 60 字符。

### 顶层结构

按顺序包含以下字段：`summary`、`grades`、`params`、`controls`、`screens`（可选）、`layouts`、`scenes`、`sequence`。

```yaml
summary: 一句话说明这个流程的讲题或作答思路。
grades:
  from: grade-4
  to: grade-8
params: { ... }
controls: { ... }
screens: { ... }
layouts: { ... }
scenes: { ... }
sequence: [...]
```

- **`grades`**：声明流程适用的起止年级（`from`、`to`，取自数据库 `grades` 表）。它仅作参考提示：当某道题所用流程的 `grades` 不包含其所属书的 `teaching_grade_id` 时，发布前的查记录任务与内容导入会打印提示，但不阻断发布；本机 `task content` 不连数据库，不做这项提示。
- **`params`**：声明形参，每项可写 `type`、`required`、`note`、`each`（`list` 元素字段）、`of`（`map` 值类型）。
  - 内置参数类型：`text`、`number`、`boolean`、`list`、`map`、`folder`、`file`、`speech`、`{ oneOf: [...] }`。
  - **`answers`（仅后端可见）**：练习的标准答案必须标成 `type: answers`。后端返回练习给浏览器前，会调用 `redactParams` / `redactItem` 删除所有 `answers` 参数，防止答案下发到客户端；浏览器端校验时自动用 `relaxDeclarations` 放宽这些字段的必填约束。
  - **`abc`**：标记为 `type: abc` 的参数会在本机 `task content` 与后端导入时交由 `abcjs.parseOnly` 校验乐谱语法与警告。
  - 未列于内置词表的类型名（如接口输入 `answer-input`）或省略 `type` 时，允许任意结构，由组件输入 schema 进一步校验。
  - `required` 可为 `true`，或写同层条件对象（如 `required: { $kind: [a, b] }`）。
- **`controls`**：声明组件占位，含 `needs`（必需接口）、`uses`（可选接口）、`component`（默认组件名）、`inputs`（输入映射）、`state`（初始状态）。
  - `inputs` 支持 `$参数`、`$` 深层路径（如 `$part.score`）及内建上下文 `$item`（`name`、`no`）、`$book`（`units`）。
  - **自动显隐规则**：若一个占位的 `inputs` 包含引用，且在当前幕里所有引用都取不到值，则该占位在当前幕自动不上台（常量字段不会强留它）；只要有任一引用取得到值，或 `inputs` 全是常量/为空，该占位就上台。
- **`screens`**：命名屏幕断点条件（CSS 像素），支持 `minWidth`、`maxWidth`、`minHeight`、`maxHeight`、`minAspect`、`maxAspect`。

### 排版（`layouts`）

每个命名排法包含可选默认 `place`、共享 `regions` 设置，以及至少一个 `variants`（按顺序匹配第一个命中的 `when` 屏幕条件，最后一条不写 `when` 作为兜底）。每个变体定义 CSS Grid 的 `columns`、`rows`、`areas` 与变体专属 `regions`。

- **容器与缩放**：一个区域放一个组件；若要多个组件排成一行或一列，把区域声明为容器（`regions: [a, b]`，`flow: row | column`）。
  - 非缩放容器（如顶栏、底栏）用 `grow` 指定吸收剩余空间的区域，用 `shrink` 指定空间不足时优先退让的区域（例如让 `part-switch` 先缩窄滑动，保住标题与按钮完整）。
  - 缩放容器按子区域各自的 `width` 渲染后统一等比缩放，顺着排布方向按自然尺寸分配空间；`keepWidth: true` 让窄列内的乐谱按设定宽度排版后再整体缩小，避免每行只挤一小节。
  - 区域属性：`fit`（`none` / `fill` / `contain` / `width` / `height`）、`width`、`keepWidth`、`height`、`zoom: [最小, 最大]`、`align` / `valign`（`start` / `center` / `end`）、`maxWidth`、`over`（叠放覆盖目标区域）、`overflow: wheel`（容器整体缩到下限仍放不下时切换为单卡转盘，换页时先撤销转盘尺寸再重新评估）。
  - 网格轨道支持固定/弹性 CSS 值（含逗号的值如 `'minmax(0, 1fr)'` 须加引号）以及 `{ share: <区域名> }` 按区域自然尺寸比例分列或分行；某区域为空隐藏时其份额为 0，其他区域平滑填满。
- **区域叠放顺序（务必遵守）**：静态区域严格按 `regions:` 中键的先后顺序绘制，**后写的盖在先写的上面**。因此：
  - 顶栏 `bar`（包含换题菜单与展开题干）和全屏浮层区域（如练习的 `card` 小题卡）必须写在 `work` 等主舞台内容区域**之后**，防止弹出菜单、题干玻璃板或小题卡被内容区域遮挡。
  - 某变体独有的区域排在公共区域之后；跨区域飞行的元素自动进入引擎顶层飞行层，无需设置 `z-index`。
- **多端排法经验**：竖长主角（如五度圈、音级梯）在宽屏独立一列、在竖屏并入主列；横屏手机高度极小，练习页可取消底栏并把提交按钮移进顶栏，中间左右两列按 `{ share: ... }` 分摊宽度。

### 幕（`scenes`）与顺序（`sequence`）

- **幕字段**：
  - `title`、`layout`、`place`（覆盖排法默认落位，写 `null` 撤下某区域）、`state`（本幕初始状态覆盖）。
  - `enter` / `exit`：占位进出场动作（`kind: fade | rise | fly | cut`，可配 `from` / `to` 指向占位、区域或 `{ control, item }`）。
  - `steps`：步骤列表，支持五类语句（均可带 `when` 条件）：
    - `do: { control, call, with?, wait?, from? }`（调用接口命令；`with` 引用的参数未提供、或目标占位本幕未上台时自动跳过；写死 `null` 会照常传入）。
    - `together: [ ... ]`（并发执行多步）。
    - `await: { control, event, item?, accept, show?, right?, wrong? }`（讲题中的互动问答，`wrong` 列表每项含可选 `steps` 与 `then: retry | show`）。
    - `enter` / `exit`（幕内动态上下台）。
  - `leave`：离开本幕时执行的步骤（孩子点“下一幕”、跳过本幕或尾幕播完时触发）。讲题中习惯在幕首用 `conclude.expect` 留出虚线框，在 `leave` 里把本幕结论推上结论板。
  - `forward: done`：本幕未完成（例如作答未通过）前锁住“下一幕”并禁止跳过。
  - `end: go`：本幕步骤结束后自动进入下一幕，不等孩子点击。
  - `params`：幕级参数（含 `default`），可让同一幕模板在不同部分替换主角或作答控件。
  - `answer: { control, accept?, points? }`：标记练习中的作答页，指定作答占位与标准答案引用（单作答点用 `accept`，多作答点用 `points`）。
- **讲题跳过行为**：当孩子在幕播到一半时点“下一幕”，引擎会快进跑完本幕剩余步骤（跳过旁白播放、所有标记直接落到终态）再切幕；带 `forward: done` 的幕须先完成一次才可越过。
- **顺序（`sequence`）**：支持直接写幕名、`{ scene, when?, with?, segment? }`，以及列表循环 `{ for: $列表, as?, when?, segment?, start?, sequence }`。
  - `segment` 用于给分段切换和练习小题分组：一部分对应一段时把 `segment: $part.tag` 写在 `for` 上，使其覆盖循环内的每一幕。
  - `for.start` 放每段开头需要清空或复位的步骤（如清空结论板、恢复整份谱例），回到该段任意一幕都会先执行。
  - `for.as` 须起新名字，不能与形参或保留变量 `$item`、`$book`、`$paths` 冲突。

### 讲题流程与练习流程的共同点与差异

讲题与练习共用同一种流程文件格式和同一套排版、动画引擎：

- **讲题流程**：由 `LectureProcess` 驱动，逐步播放旁白与动画，支持回退、重播、调速和点击结论回跳；讲到最后一幕记录“已看完”。
- **练习流程**：由 `PracticeProcess` 驱动，无旁白与提示。展开后的每个 `segment` 是一个小题，带 `answer` 的幕即作答页。流程通常包含 `submit`（`submit-button`）、`card`（`part-card`）、`feedback`（`feedback-sound`）三个占位。一轮作答全部未做对的小题（全对时重做全部），每页单独提交并立即锁住、后台静默判分，本轮全部提交后才统一标出对错与正确答案并弹出小题卡；支持断网排队与联网自动补交。

## 题目（Items）

每道题是一个独立目录 `content/books/<书本编号>/items/<题目名>/`，核心文件是 `item.yaml`（严格四项，由 `itemFileSchema` 校验）：

```yaml
workflow: sample-practice
theme: warm-paper
components:
  score: score
  answer: choice
params:
  title: 拍号选择
  prompt: 选出每一小节对应的拍号。
  parts:
    - tag: (a)
      score: |
        X:1
        M:3/4
        L:1/4
        K:C
        C E G |
      input:
        shape: list
        tag: (a)
        prompt:
          - text: 这一小节是哪一种拍号？
        options:
          - id: '2/4'
            parts:
              - text: '2/4'
          - id: '3/4'
            parts:
              - text: '3/4'
      answer:
        - '3/4'
```

- **`workflow` / `theme`**：引用的流程名与主题名（对应 `content/workflows/<名>.yaml` 与 `content/themes/<名>.yaml`）。
- **`components`（可选）**：为流程中未指定默认组件（或需要替换）的占位指定组件名。
- **`params`（可选）**：填写流程要求的实参。
  - **引用书的共用资料**：写成 `{ shared: '<别名>.<路径>' }`（别名定义在 `book.yaml` 的 `shared`），可整段替换，也可在列表或对象里与本题特有条目混用。加载题目时即展开，引擎和组件无需感知共用资料。
  - **相对路径资源**：所有 `folder`、`file` 参数一律写题目文件夹内的相对路径（如 `narration`、`images/chart.png`），严禁写网址、根路径 `/` 或 `..`。
- **YAML 易错点**：
  - 单个英文布尔关键字（`TRUE`、`FALSE`、`yes`、`no`、`on`、`off`）必须加引号（如 `{ term: 'TRUE' }`），否则 YAML 会解析成布尔值。
  - 含方括号、花括号或冒号的中文说明整句加引号。
  - 同一题内多部分共用的说明卡、选项或配置可用 YAML 锚点（`&name` / `*name`）复用。
- **乐谱与语言规范**：
  - 独立短谱写完整 ABC（`X:` 开头）；嵌入结论、选项或说明卡的小段谱写 `L:`、`M:`、`K:` 与音符。多声部谱例用 `V:`、`%%score` 与 `[V:声部编号]` 逐声部书写，以便 `score` 按声部和小节收拢；只画升降号而不画音符的调号选项加 `signs: true`；无拍号小节写 `M:none`。
  - 乐谱记号和考试原卷术语保持考试原文；简体中文仅用于旁白、字幕、中文题干和界面控件。
  - 说明卡与选项里的序数用汉字（如“第一级”），避免衬线旧式数字与罗马数字混淆；结论中不在数字旁紧挨罗马数字（写“框 1 → I”）。
- **旁白台词与录音**：
  - 台词参数（`type: speech`）可写纯字符串，或写 `{ text, say }`：`text` 用于字幕显示，`say` 用于语音合成（处理罗马数字和弦级数如 `I`/`IV`、带八度音名、中文语音读不准的外语词或缩写等）。台词里的升降号写成“降 E”“重升 F”，结论和选项里写 `E♭`、`F𝄪`（组件会自动替换为谱库形状）。
  - 台词写在题目 `item.yaml` 里，不放进书的共用资料；每句录音存放在题目的旁白文件夹中，按路径生成 `<路径化名>.mp3` 并由 `manifest.json` 登记 `path`、`text` 与 `hash`。
- **答案与判分**：
  - 单作答点在小题上写 `answer`（标量或可接受答案列表，多解全写）；多作答点写 `points` 列表，每项含 `item`（作答组件标识，如填空框 `id`）和 `answer`（作答点编号为 `String(item ?? index)`）。
  - 判分统一按字符串比对，空值或空串算未答（`none`）；小题内每点都对算 `right`，有作答但未全对算 `wrong`。
  - 题目名和小题 `tag` 是学习记录的稳定主键，发布后不可随意改动。
- **讲题与练习的内容要求**：
  - 讲题读题时台上应有可视材料（乐谱、词卡、句子条、图表等），每部分作答前先推出支撑结论。
  - 练习忠实还原原卷的题型、小题划分和作答形态（原卷纯文字小题不额外画谱）；答案须自行推算并在 `item.yaml` 中用注释写明推理过程供人工复核；有大段谱例的练习须把每问收拢到手机竖屏可单页放下且不触发转盘的范围。

## 书与主题（Books & Themes）

### 数据库书本表

书本元数据以 PostgreSQL 的 `books` 表为唯一来源，通过 `apps/api/drizzle/` 中的 SQL 迁移脚本写入（`apps/api/src/infrastructure/database/schema.ts`）：

| 字段                                         | 说明与约束                                                             |
| -------------------------------------------- | ---------------------------------------------------------------------- |
| `id`                                         | 书本编号（`^[a-z0-9-]{1,60}$`），同时是 `content/books/<id>/` 文件夹名 |
| `title`                                      | 书名（1–30 字符）                                                      |
| `intro`                                      | 简介（1–200 字符）                                                     |
| `min_grade_id` / `min_grade_level`           | 适用最低年级及对应级别（外键关联 `grades`）                            |
| `max_grade_id` / `max_grade_level`           | 适用最高年级及对应级别（`min_grade_level <= max_grade_level`）         |
| `teaching_grade_id` / `teaching_grade_level` | 教学年级（须落在适用年级区间内，用于匹配流程 `grades` 提示）           |
| `subject_id`                                 | 学科编号（外键关联 `subjects`；新学科须在迁移中一并插入 `subjects`）   |
| `status`                                     | `active`（在书库上架）或 `inactive`（下架，已获取家庭保留）            |
| `replacement_id`                             | 可选：替代本书的新书编号（不能指向自己）                               |

`cover_type` 与 `cover_sha256` 由 `task rebuild` 导入封面时自动写入，不在迁移脚本中手填。

### 封面与 `book.yaml`

书的内容目录为 `content/books/<书本编号>/`：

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

- **封面校验规则**（`apps/api/src/modules/book/cover-image.ts`）：仅支持 `cover.webp` 或 `cover.png`，字节数不超过 300 KB（307,200 字节），文件头与扩展名一致，宽高比精确满足 `width * 4 === height * 3`。没有封面的书照常可用，展示默认封面。
- **`book.yaml`**（`bookFileSchema`）：只写 `units`（非空列表）和可选 `shared`。每个单元包含 1 道 `lecture`、若干道 `practices`（允许空列表）以及可选的 `free: boolean`（省略时默认为 `true`，表示免费试学；写 `free: false` 表示需要家庭解锁的付费单元）。单元号按数组顺序从 1 编号，单元标题自动取自该单元讲题的 `title` 参数；讲题题号为单元号，练习题号为“单元号-序号”。

```yaml
shared:
  glossary: shared/glossary.yaml
units:
  - lecture: rhythm-intro
    free: true
    practices:
      - rhythm-practice-1
      - rhythm-practice-2
  - lecture: pitch-intro
    free: false
    practices:
      - pitch-practice-1
```

### 主题（`content/themes/<主题名>.yaml`）

主题文件包含可选 `summary` 与必填 `constants`，必须恰好给出 `packages/contracts/src/theme-constants.ts` 中 `THEME_CONSTANT_NAMES` 定义的全部常量，不多也不少。所有常量只控制配色与光影，不改变组件尺寸与行为：

- **光影与底面**：`light`、`light-warm`、`shade`、`edge`、`dark`
- **纸面与象牙白**：`paper-a`、`paper-b`、`paper-back`、`sheet-a`、`sheet-b`、`ivory`
- **纸上墨色**：`ink`、`ink-soft`、`ink-strong`、`staff`、`caption`
- **高亮与错误**：`accent`、`accent-ink`、`wrong`
- **木质与乌木**：`wood-a`、`wood-b`、`wood-ink`、`ebony`
- **气泡**：`bubble`、`bubble-ink`
- **深色玻璃与控件**：`glass`、`glass-hi`、`glass-ink`、`glass-accent`、`button`、`button-hi`、`glass-photo`、`alert`、`alert-ink`
- **玻璃上的对错色**：`glass-right`、`glass-right-ink`、`glass-wrong`、`glass-wrong-ink`（成对使用同等视觉分量，文字与图标对比度均不低于 4.5:1）
- **舞台环境与画框**：`backdrop-a`、`backdrop-b`、`backdrop-c`、`frame`、`frame-glow-a`、`frame-glow-b`、`frame-glow-c`、`frame-shade`

### 目录页与家长预览

- **孩子端**：书本目录 `/child/books/<书本编号>`（每道题是一根绿色进度条，未做练习直达播放器，做过练习先出小题卡）；播放器 `/child/books/<书本编号>/items/<题目名>`（带 `?part=<tag>` 时跳过小题卡直达该小题）。对未解锁单元，孩子目录页显示「需家长解锁」标签与不可点击行，不出现任何价格、购买或解锁码字样。
- **家长端**：书本页 `/books/<书本编号>`（可按孩子切换查看进度、分派或取消分派，底部列出本书组件的 `credit` 署名）；家长预览 `/books/<书本编号>/items/<题目名>`（标题后带“预览”，讲题自动展示答案且不锁“下一幕”，练习锁定作答并把提交按钮换成“看答案”，无小题卡，零写请求）。当本书含付费单元且当前家庭尚未解锁时，家长书本页在目录上方展示试学解锁横幅，未解锁单元带「需解锁」标签且行不可点击；永久解锁后，头部显示「已永久解锁全部单元」徽标且全部单元开放预览与学习。流程与题目无需为家长预览单独编写逻辑。
- **播放器内未解锁处理**：换题抽屉（`question-menu`）对未解锁单元展示「需解锁」标签与禁用按钮；直接访问未解锁题目的地址时，播放器弹出友好提示框（未解锁提示「这部分还没解锁」，授权在学习中途被撤销则提示「这本书的解锁授权已失效」），确认后返回书本或目录页。

## 复用、扩展还是新建

### 组件决策

判断顺序：**直接复用 → 扩展已有组件 → 新建组件**。做决定时问三个问题：

1. 要画的是不是同一种视觉/交互对象？
2. 加入这项能力后，它会不会被迫了解另一个组件的内部逻辑？
3. 扩展后的接口还能否用几句话讲清楚？

| 选择         | 判断标准                                         | 典型例子                                                                                                                                                                                                                                                  |
| ------------ | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **直接复用** | 现有组件与接口已覆盖需求，仅换输入数据           | 各类知识点说明直接用 `fact-card`；判断题用 `choice` 的“对/错”两项；多谱号调号题用 `choice` 的 `signs: true` 短谱；综合读谱例全用已有组件（`score`、`statement`、`fact-card`、`keyboard`、`choice`、`fill`）                                               |
| **扩展已有** | 画的是同一样东西，只加一类自然延伸的能力或接口   | `fact-card` 扩展 `claim` 接口支持说法核对与音域比对；`score` 扩展数线间、括号标注、多声部收拢与短谱模式；`scale-ladder` 扩展 `chord` 接口支持和弦柱与转位；`fill` 扩展 `whole` 单键填满；作答组件扩展练习锁住、判对错与亮答案                             |
| **新建组件** | 是全新的视觉对象，或硬塞进已有组件会让其职责混杂 | 外语词拆根认亲 → `teach/word-card`；音高时值走向对比 → `music/contour`；带词标定位的句子条 → `teach/statement`；弧形座位图 → `music/orchestra`；练习常驻题干 → `teach/question-text`；练习舞台控件 → `stage/submit-button`、`part-card`、`feedback-sound` |

凡是多个组件共同依赖的基础能力（外观、音频、乐谱记号绘制、外部库），抽成独立组件通过 `needs` 复用（如 `stage-glass`、`teach-paper`、`sound`、`abcjs`）。

### 流程决策

按**想题的思路**归类，而不是按题面外表归类：

| 选择         | 判断标准                                           | 典型例子                                                                                                                                                                                              |
| ------------ | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **直接复用** | 想题思路与幕的骨架一致，只需换参数或替换占位组件   | 全部单元的练习共用 `answer-sheet` 流程，靠题目选择 `choice`、`fill` 或 `note-place` 决定作答形态                                                                                                      |
| **扩展已有** | 属于同一种想题思路，只多一种问法或可选辅助要素     | 判断拍号、单复拍改写、数拍子、符尾组合、休止符写法都属于“把节奏放上拍尺量”，共用同一节奏流程并按 `kind` 走不同幕；`answer-sheet` 用可选 `extract` 支持大谱例、用第二占位 `blank` 支持同题混用两种作答 |
| **新建流程** | 想题链路、作答结构或判分方式截然不同，无法自然纳入 | “先数线间再数半音”、“先定调再找音级”、“先排和弦再对谱音”、“拆词认义”、“看装饰音走向”、“放上乐队图”、“读谱例综合判断”各自成独立流程                                                                    |

流程里只声明已经有真实题目跑通过的部分种类，避免保留未经真题检验的空壳分支。

### 接口与层次边界

- **接口复用优先**：多个组件做同一类动作共用同一个接口（如拍尺、乐谱、键盘、写音谱、五度圈、音级梯的逐格计数都用 `count`；选项、填空、写音谱都用 `answer`）；确实出现新动作类别时才定义新接口（如 `chord`、`word`、`trace`、`seat`、`claim`、`submit`、`card`、`feedback`）。
- **层次边界**：
  - 组件管画法、动效、发声与自身状态；
  - 流程管何时出现、哪几幕成段、在哪作答、什么算对；
  - `packages/engine` 管顺序展开、引用求值、检查规则与判分规则；
  - 前端引擎管加载、排版、动作、飞行层与交互推进；
  - 后端管数据存储、答案剥离、接口判分、学习记录与进度计算。

## 用 `/change` 和 `/issue` 做一本新书

### 开发者极简模板

规划一本新书时（`/change`）：

```text
/change 做一本新书
材料：<本机文件路径，一行一个>
要求：<一句话，如：每个考点 1 道讲题、3 道练习>
```

进入实现阶段时（`/issue` 或指定编号）：

```text
/issue
```

### 代理步骤与开发者确认检查点

代理按以下顺序推进，并在每个检查点停下来等开发者明确确认：

1. **读材料与版权红线**：
   - 仅在本机读取开发者提供的参考资料（扫描件文字模糊时渲染成图核对，译文有误以原文为准）。
   - **严禁提交**受版权保护的真题 PDF、原卷图片或考点分类笔记到仓库任何分支。
   - **严禁照搬**真题原谱或原句，必须按相同题型换音、换调、换乐器、换说法原创改编。
   - 遇到不确定的专业规则或术语，先查阅可靠资料核实，**严禁凭记忆编造**。
2. **盘点分类与拆 issue（`/change` 检查点）**：
   - 按考点和想题思路归类，对照本手册末尾清单列出要复用、扩展和新建的组件与流程。
   - 提出书本元数据草案（`id`、`title`、`intro`、适用年级、教学年级、学科）供开发者确认。
   - 拆分 issue：代码改动（新组件、组件扩展、引擎能力、书本表数据库迁移）走常规 issue 分支与 PR；书的内容文件写在 `content/` 并提交到 `content` 分支。
3. **逐个确认新组件与扩展（先于流程）**：
   - 每个新建或扩展的组件先完成可点击演示页（`demo.html` + `demo.ts`）与核心逻辑，在多宽度下检查放不下时的表现，交开发者试用确认后再写依赖它的流程。
4. **确认流程设计（逐流程推进）**：
   - 每次只做一个流程，先向开发者讲清为什么这样归类、形参与占位如何设计、多端排法与分幕思路，确认后再编写流程文件。
   - 挑选能走全该流程各分支的代表性题目作为第一道真题，联调流程与第一道题。
5. **确认书与每道题的元数据**：
   - 确认 `book.yaml` 的单元顺序、各单元免费试学与付费解锁（`free`）的划分、共用资料划分，以及每道题的题目名、流程、主题和关键参数设置。
6. **每道讲题与练习先审分镜再写题**：
   - 动笔前先展示分镜：如何讲解、哪些元素常驻台上、哪些元素按步骤弹出或退场、结论如何逐条推出，开发者同意后再编写 `item.yaml` 与台词。
7. **逐题验证与审阅（过一道再做下一道）**：
   - 每道题写完后执行 `pnpm exec task narrate`（讲题）与 `pnpm exec task content`，在本机多端尺寸（手机竖屏、手机横屏、平板、笔记本、宽屏）核对排版、字号、答案推算与家长预览。
   - 交开发者逐题审阅确认，通过后再推进下一道题或下一批练习；练习批量编写时，每道题都须按 YAML 注释逐项复核答案，并确认手机竖屏单页可放下、不触发转盘。

## 校验、录旁白、预览、内容分支、发布与删记录

所有命令均在仓库根目录通过 `pnpm exec task <命令>` 运行。

### 1. 初始化与使用内容分支（`content/`）

书的内容存放在孤立分支 `content` 上，通过 git worktree 检出到仓库根目录的 `content/`。每台开发机执行一次初始化：

```bash
pnpm exec task content-worktree
```

- 该命令把 `origin/content` 检出到 `content/`，启用 git 的 per-worktree 配置，并把 `content/` 的钩子目录指向 `tools/content-hooks/`。
- `content/` 在 `main` 与 issue 分支的 `.gitignore` 中，切换代码分支不会影响 `content/`；`content` 分支永不合并到 `main`。
- 在 `content/` 内提交改动时，其独立钩子会自动运行 `commitlint`（提交信息首行须以书的 issue 编号结尾，如 `feat(book): add unit 1 lecture (#20)`）以及 `pnpm exec task secrets-staged-content`（`gitleaks` 扫描暂存区防密钥泄漏）。

### 2. 录制旁白（`task narrate`）

为讲题的 `speech` 参数生成 MP3 录音与 `manifest.json`：

```bash
# 录制整个 content/ 文件夹下缺失或台词变动的旁白
pnpm exec task narrate

# 只录指定一本书，或指定某一道题
pnpm exec task narrate -- <bookId>
pnpm exec task narrate -- <bookId> <itemName>
pnpm exec task narrate -- <bookId>/<itemName>
```

- 底层调用 `uvx --python 3.12 edge-tts==7.3.1`（语音 `zh-CN-XiaoxiaoNeural`，默认语速与音高）。
- 依赖 `@thinklet/engine` 解析流程与共用资料，按 `voice|tool|spoken` 的 SHA-256 前 16 位散列比对：未变动的跳过，仅换路径的复用已有 `.mp3`，已删除的清理旧文件，并重写旁白目录下的 `manifest.json`。
- 可通过 `--content <目录>` 指定其他内容目录进行测试。

### 3. 本机静态内容检查（`task content`）

```bash
pnpm exec task content
# 或检查指定目录（如测试夹具）
pnpm exec task content -- apps/api/test/fixtures/lesson-content
```

`task content` 不连接数据库和对象存储，使用 `@thinklet/engine`、生成的 `COMPONENT_INDEX` 和 `abcjs` 检查全部 `workflows/`、`themes/`、`books/` 的格式、引用、组件输入、相对路径资源、旁白 `manifest.json` 散列与 ABC 乐谱语法。它不读取数据库书本表，因此不输出流程 `grades` 匹配提示。

### 4. 本机预览与验证

- **启动本地全套环境**：

  ```bash
  pnpm exec task dev
  ```

  启动本机 PostgreSQL、SeaweedFS、Valkey 和模拟 OIDC 容器，执行数据库迁移、示例封面上传与 `task rebuild`，并启动 Authing 替身、后端 API 与前端开发服务器（`http://localhost:4200`）。

- **预览路径**：
  - 组件演示页：`/lesson/components/<类别>/<组件名>/demo.html`
  - 家长书本页与预览：`/books/<bookId>`、`/books/<bookId>/items/<name>`
  - 孩子目录页与播放器：`/child/books/<bookId>`、`/child/books/<bookId>/items/<name>`（可带 `?part=<tag>`）
- **自查清单**：在手机竖屏、手机横屏、平板、笔记本和宽屏下检查：整页无滚动条；组件不越界不裁切；弹出菜单与小题卡盖在主内容之上；无第三方域名请求；控制台无 CSP 或脚本错误；开启“减少动态效果”后终态依然清晰。

### 5. 配置发布凭据（`.env.publish.<target>`）

在仓库根目录为目标环境创建**不提交**的凭据文件 `.env.publish.<target>`（例如 `.env.publish.staging`），只存放对该环境存储桶有读写权限的 S3 凭据：

```dotenv
S3_ENDPOINT=https://<对象存储地址>
S3_REGION=<区域>
S3_BUCKET=<存储桶名>
S3_ACCESS_KEY_ID=<访问密钥 ID>
S3_SECRET_ACCESS_KEY=<访问密钥>
S3_FORCE_PATH_STYLE=false
```

严禁将该文件提交到任何分支，也严禁在终端或日志中打印密钥值。数据库的直连密钥仅保存在 GitHub Actions 中，开发机无需也不持有数据库密钥。

### 6. 发布内容（`task publish-content`）

发布前确认：新书的数据库迁移以及用到的新组件/引擎代码已经合并并部署到目标环境，`content/` 中的所有修改均已提交到 `content` 分支，且本机已安装并登录 `gh`。

```bash
# 先发测试环境验证
pnpm exec task publish-content -- staging

# 在测试环境核对无误后再发生产环境
pnpm exec task publish-content -- production
```

命令按以下五步严格顺序执行（实现见 `tools/bin/publish-content.ts` 与 `tools/src/publish-content.ts`）：

1. 读取 `.env.publish.<target>` 中的 S3 凭据（不输出密钥内容）。
2. 检查 `content/` 工作区完全干净，运行 `pnpm exec task content`，并生成紧凑的 `RECORDS_ITEMS` JSON 载荷。
3. 通过 `gh` 触发 `main` 分支的 `content-records.yml`（`action=check`，执行 `pnpm exec task records -- check`）并等待结束：若新内容中移除了仍有孩子学习记录的题目或小题，任务列出书、题目、小题与受影响孩子数并中止发布；若流程 `grades` 未涵盖书的教学年级，打印非阻断提示。
4. 将 `content/` 镜像到目标 S3 存储桶：**先上传所有新文件与内容变化的文件**（确保封面换格式如 `cover.png` 换成 `cover.webp` 时不会出现无封面空窗），**再删除存储桶里多余的旧对象**。
5. 通过 `gh` 触发 `main` 分支的 `content-import.yml`（执行 `pnpm exec task rebuild`：先运行未执行的内容迁移，再校验并导入封面和书的内容、更新封面散列、事务性重建 `lesson_units`（同步每个单元的 `free` 标记到 `lesson_units.free`）与 `lesson_items`）并等待成功。

### 7. 删除已移除题目/小题的学习记录（`task delete-records`）

当 `publish-content` 因移除旧题目或旧小题被查记录任务拦截，且开发者明确确认要永久删除这些孤立记录时，执行：

```bash
pnpm exec task delete-records -- staging
```

命令校验 `content/` 干净并跑完 `task content` 后，要求开发者手动输入目标环境名确认；确认后通过 `gh` 触发 `content-records.yml`（`action=delete`，执行 `pnpm exec task records -- delete`）按 `RECORDS_ITEMS` 删除孤立记录。删除完成后重新运行 `pnpm exec task publish-content -- <target>` 即可发布。

### 8. 内容格式迁移（`apps/api/src/content-migrations/`）

若内容文件结构发生不兼容演进、需要把对象存储里的旧格式文件自动改写为目标格式，可编写内容迁移脚本：

1. 在 `apps/api/src/content-migrations/` 下创建 `<四位版本数字>-<短名>.ts`，导出实现 `ContentMigration` 接口的对象（`name` 与文件名一致，`run({ storage })` 通过 `StorageService` 读写对象存储）。
2. 将迁移对象按执行顺序追加到 `apps/api/src/content-migrations/registry.ts` 的 `registeredContentMigrations` 末尾。
3. `pnpm exec task rebuild` 在内容导入前会自动执行所有未运行的内容迁移，并在数据库的 `content_migrations` 表记录其源文件 LF 归一化后的 SHA-256。已合并运行过的迁移文件不可再修改或删除。

## 附录：现有能力接口与组件清单

以下清单与代码库中 `apps/web/src/app/shared/lesson/components/catalog.json` 及构建生成的 `COMPONENT_INDEX` 保持一致；增删组件或改动接口时同步更新此表。

### 能力接口

| 接口                                                                 | 职责与常用命令/事件                                                                                                                                   |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `point`                                                              | 亮起、聚光、贴标签、聚焦与清除；报告点击位置。如谱面支持调号亮起、多小节/和弦亮起、文字亮起与 `point.focus` 声部小节收拢                              |
| `count`                                                              | 逐格计数（拍尺按时值、乐谱数线间、键盘数半音、写音谱数格、五度圈按五度步进、音级梯逐级计数）                                                          |
| `meter`                                                              | 拍尺放进拍号与细分                                                                                                                                    |
| `play`                                                               | 播放与停止（如乐谱播放、音级梯 `play.run`、走向图按原速 `play.run`）                                                                                  |
| `mask`                                                               | 遮住与揭开（结论板条目、音级梯音名、五度圈调名与调号、说明卡内容）                                                                                    |
| `set`                                                                | 切换显示内容或设定（如拍尺换节奏、音级梯 `set.key`、五度圈 `set.clef`）                                                                               |
| `chord`                                                              | 和弦柱操作：`chord.stand` 立柱、`chord.match` 亮配对柱、`chord.bass` 标转位、`chord.play` 顺序弹奏                                                    |
| `word`                                                               | 外语词拆解：`word.split` 拆词根词尾、`word.kin` 对照同源亲戚词                                                                                        |
| `trace`                                                              | 走向图：`trace.draw` 落音连线并弹奏、`trace.ghost` 叠放或撤下参照样式带                                                                               |
| `seat`                                                               | 座位图：`seat.take` 飞入落座、`seat.order` 画排内高低箭头、`seat.clear` 清空                                                                          |
| `claim`                                                              | 事实核对：`claim.check` 贴说法打勾/划叉或叠音域判断、`claim.clear` 撤下                                                                               |
| `answer`                                                             | 作答交互：等待作答、替答演示、标对错、擦除、锁住（`answer.lock`）、练习判分（`answer.check` / `answer.reveal`）；事件 `answer.given` / `answer.taken` |
| `strike`                                                             | 划掉干扰项                                                                                                                                            |
| `positions`                                                          | `positions.rect` 报告组件或内部某一项在屏幕上的矩形位置，供飞行动画使用                                                                               |
| `conclude`                                                           | 结论板：`conclude.expect` 预留虚线框、推入结论、摆出列表；点击结论触发 `go.origin`                                                                    |
| `narrate`                                                            | 旁白字幕：`narrate.say`、`narrate.wait`、`narrate.turn`、`narrate.flag`、暂停/继续/语速/静音                                                          |
| `submit`                                                             | 练习提交按钮：`submit.set`（`submit` / `sent` / `score` / `reveal`、`ready`、`enabled`）；按下发 `submit.press`                                       |
| `card`                                                               | 练习小题卡：`card.show`（小题状态或断网态）、`card.hide`；事件 `card.pick`、`card.close`、`card.retry`                                                |
| `feedback`                                                           | 练习提示音：`feedback.play`（`right` / `wrong` / `all` / `some`）、`feedback.set`（`muted`）                                                          |
| `leave`、`questions`、`parts`、`back`、`forward`、`restart`、`title` | 舞台公共控件：关闭、换题列表、分段切换、上一幕、下一幕、重播、标题与展开题干                                                                          |

### 现有组件（共 35 个）

| 类别    | 组件名                    | 说明                                                            | `implements`                                     | `needs`                                                    |
| ------- | ------------------------- | --------------------------------------------------------------- | ------------------------------------------------ | ---------------------------------------------------------- |
| `base`  | `runtime`                 | 不绘制：挂载全局 `LessonComponents`、`LessonRuntime` 与公共工具 | —                                                | —                                                          |
| `base`  | `demo-kit`                | 不绘制：组件演示页公共框架与样式（`ComponentDemo`）             | —                                                | —                                                          |
| `base`  | `sound`                   | 不绘制：无音高点击音效与移动端可用的音频输出                    | —                                                | —                                                          |
| `base`  | `abcjs`                   | 不绘制：本地打包的谱库 `abcjs` 及其许可证（`vendor.json`）      | —                                                | —                                                          |
| `base`  | `font-cormorant-garamond` | 不绘制：拉丁衬线字体及许可证（`vendor.json`，开讲前预加载）     | —                                                | —                                                          |
| `base`  | `font-caveat`             | 不绘制：手写体字体及许可证（`vendor.json`，开讲前预加载）       | —                                                | —                                                          |
| `stage` | `stage-glass`             | 不单独上台：深色玻璃控件共用外观、按钮、图标与样式（`.st-*`）   | —                                                | `sound`                                                    |
| `stage` | `close`                   | 关闭按钮，回到书本                                              | `leave`                                          | `stage-glass`                                              |
| `stage` | `question-menu`           | 换题按钮与全屏单元抽屉，按单元折叠并展示进度条                  | `questions`                                      | `stage-glass`                                              |
| `stage` | `question-title`          | 墨色题号与题名，可展开题干玻璃板，家长预览显示“预览”徽标        | `title`                                          | `stage-glass`、`font-cormorant-garamond`                   |
| `stage` | `part-switch`             | 横向可滑分段切换，练习中显示提交圆点、对错章与历史勾            | `parts`                                          | `stage-glass`、`font-cormorant-garamond`                   |
| `stage` | `part-card`               | 全屏练习小题卡，展示每小题对/错/未做及断网重连提示              | `card`                                           | `stage-glass`、`font-cormorant-garamond`                   |
| `stage` | `scene-prev`              | 上一幕圆形玻璃按钮                                              | `back`                                           | `stage-glass`                                              |
| `stage` | `scene-next`              | 下一幕圆形玻璃按钮                                              | `forward`                                        | `stage-glass`                                              |
| `stage` | `replay`                  | 从头重播按钮                                                    | `restart`                                        | `stage-glass`                                              |
| `stage` | `narration`               | 底部旁白字幕条，含头像、最多两行滚动字幕、进度条与调速          | `narrate`                                        | `stage-glass`                                              |
| `stage` | `submit-button`           | 练习主按钮（提交 / 已提交 / 看成绩 / 看答案）                   | `submit`                                         | `stage-glass`                                              |
| `stage` | `feedback-sound`          | 练习提示音静音开关，以钢琴音色播放对错与通关提示                | `feedback`                                       | `stage-glass`、`piano`                                     |
| `teach` | `teach-paper`             | 不单独上台：纸面教学工具共用外观、谱库升降号字形与辅助方法      | —                                                | `sound`、`abcjs`、`font-cormorant-garamond`、`font-caveat` |
| `teach` | `choice`                  | 选项列表或谱下勾叉框，支持中英双行、短谱选项、划掉与练习批改    | `answer`、`point`、`strike`、`positions`         | `teach-paper`、`piano`                                     |
| `teach` | `fill`                    | 句中填空或谱下填框加软键盘，支持 `whole` 单键填满与手写体答案   | `answer`、`point`、`positions`                   | `teach-paper`                                              |
| `teach` | `statement`               | 带标词高亮、下划线及词位置上报的句子条                          | `point`、`positions`                             | `teach-paper`                                              |
| `teach` | `question-text`           | 练习常驻只读题干条（中文主文加英文原文）                        | —                                                | `teach-paper`                                              |
| `teach` | `conclusion-stack`        | 深色玻璃结论板，支持虚线预留、飞入、因果连线、回跳与溢出转盘    | `conclude`、`point`、`mask`、`positions`         | `teach-paper`、`stage-glass`                               |
| `teach` | `fact-card`               | 说明卡，支持文字/短谱/音域行、按字段筛显及 `claim` 核对         | `point`、`mask`、`claim`                         | `teach-paper`、`stage-glass`、`piano`                      |
| `teach` | `word-card`               | 外语词卡，支持字母亮起、语种盖章、词根拆解与亲戚词对照          | `point`、`word`                                  | `teach-paper`                                              |
| `music` | `piano`                   | 不绘制：本地钢琴采样（FluidR3_GM，带 `credit` 署名）            | —                                                | `sound`                                                    |
| `music` | `score`                   | ABC 乐谱展示、点击发声、数线间、括号、小节号、短谱与声部收拢    | `point`、`count`、`play`、`positions`            | `teach-paper`、`piano`                                     |
| `music` | `keyboard`                | 钢琴键盘高亮、标注与半音逐键计数                                | `point`、`count`                                 | `teach-paper`、`stage-glass`、`piano`                      |
| `music` | `beat-grid`               | 按时值等比例展开的节拍尺，支持分拍、计数与细分                  | `point`、`count`、`meter`、`set`、`play`         | `teach-paper`、`piano`                                     |
| `music` | `note-place`              | 谱面交互写音与升降号输入，支持计数与练习正确答案并列标注        | `answer`、`point`、`count`、`positions`          | `teach-paper`、`stage-glass`、`piano`                      |
| `music` | `scale-ladder`            | 按半音比例绘制的音级梯，支持换调、和弦柱立起、配对与转位标注    | `point`、`count`、`mask`、`set`、`play`、`chord` | `teach-paper`、`stage-glass`、`piano`                      |
| `music` | `contour`                 | 音高时值走向图，支持落音连线播放与叠放参照样式带                | `point`、`trace`、`play`                         | `teach-paper`、`piano`                                     |
| `music` | `circle-of-fifths`        | 五度圈，支持步进走调、关系大小调框选与中间谱号切换              | `point`、`count`、`mask`、`set`                  | `teach-paper`、`piano`                                     |
| `music` | `orchestra`               | 俯视弧形座位图，支持飞入落座、高低箭头、聚光与窄屏镜头推近      | `point`、`seat`、`positions`                     | `teach-paper`                                              |
