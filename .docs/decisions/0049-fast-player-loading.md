# 0049 播放器无中转开场、组件并行缓存与全学科通用分级加载

取代决策 0045 里「第一次打开加载完成后出现『开始』按钮、加载页全量下载组件所有资源、组件清单按依赖逐波拉取且脚本串行加载」的部分，以及决策 0046 里「钢琴采样在加载页全部下载并解码完才开始」的部分；决策 0045、0046、0047 的其余决定照旧。

## 背景

先前打开任意一道讲题或练习时，播放器会依次串行拉取 `catalog.json`、按 `needs` 深度分波拉取几十个 `component.json`、逐个串行下载并执行组件 `.js` 文件，再在加载页里等待钢琴全部 21 个采样和整道题的全部旁白录音下载解码完毕，最后还要孩子再点一次「开始」才进入舞台；且 `/lesson/components/` 下的静态文件没有配置不可变缓存头，重复打开仍要反复校验。这些开销与具体学科无关，导致冷启动和首屏等待偏长、操作多一步。

## 比较过的方案

- **组件清单索引与静态资源版本缓存**：
  - 按整批构建哈希分目录（`v/<构建哈希>/<类别>/<组件名>/`）+ `immutable` 一年缓存，构建时生成汇总索引 `manifests.json`（`max-age=0, must-revalidate`）。
  - 按组件独立内容哈希分目录（`h/<类别>/<组件名>/<哈希>/`）+ `immutable` 一年缓存。
  - 保留原路径不加哈希目录，仅汇总 `manifests.json` + ETag 304 协商。
- **全学科通用的分级资源准备契约**：
  - 拆分为三个独立钩子 `prepareInitial`、`prepareBackground`、`prepareScene`，同时向后兼容原有 `preload` 和 `prepare`。
  - 在 `preload` / `prepare` 中增加 `phase` 上下文参数复用同一函数。
  - 仅给 `preload` 加 `blocking` 开关，由组件自行决定加载顺序。
- **去掉「开始」页后的冷启动音频解锁与自动全屏**：
  - 在题目入口点击时通过轻量启动桥接同步请求全屏、解锁共享 `AudioContext` 并预热静默 `<audio>` 元素，待 `sound` 和 `narration` 加载后认领复用。
  - 进入书本页/目录页时提前加载 `runtime`、`sound` 与 `narration` 脚本。

## 决定

### 1. 组件清单汇总索引、并行脚本加载与整批构建哈希缓存

- `apps/web/scripts/build-components.ts` 在编译并复制组件文件后，计算所有发布组件文件的整批内容哈希 `<构建哈希>`，输出版本目录 `v/<构建哈希>/<类别>/<组件名>/`（不含 `demo.html` / `demo.js`），并在输出根目录写入汇总索引 `manifests.json`（格式由 `packages/contracts` 里的 Zod schema 校验），记录 `version`（版本目录前缀 `v/<构建哈希>/`）及全部组件的类别、`needs`、`implements`、`scripts`、`styles`、`credit`。
- 未哈希的原路径 `<类别>/<组件名>/` 和 `catalog.json` 照常保留，供 `demo.html` 演示页以及组件文件夹独立拷贝到无 `manifests.json` 的环境时回退使用。
- `ComponentRegistry` 优先用一次请求读取 `manifests.json` 拿到全部组件元数据和带哈希的版本目录；仅当 `manifests.json` 不存在（404）时回退到 `catalog.json` 与分波读取 `component.json`。
- 所有组件样式并行挂入；所有组件脚本按依赖拓扑顺序一次性挂入页面并设置 `async = false`，由浏览器并行下载并严格按依赖顺序执行。
- 播放器打开题目时，互不依赖的题目获取、`manifests.json` 读取、组件加载与开场准备步骤尽量并行重叠。
- `apps/web/scripts/write-vercel-config.ts` 和端到端静态服务器对 `/lesson/components/v/:path*` 设置 `Cache-Control: public, max-age=31536000, immutable`，对 `/lesson/components/manifests.json` 和 `/lesson/components/catalog.json` 设置 `Cache-Control: public, max-age=0, must-revalidate`。组件 CSS 里的 `url(...)` 与 JS 里的 `new URL(..., script.src)`（如字体、纹理、`piano.json`、`teacher.webp`）均通过相对路径自动落入 `v/<构建哈希>/` 并享受不可变缓存与发版自动失效；不依赖任何平台专属重写规则，Vercel 与未来国内云通用。CSP 规则不变。

### 2. 全学科通用的分级准备契约（`prepareInitial` / `prepareBackground` / `prepareScene`）

- 在 `apps/web/src/app/shared/lesson/engine/component-contract.d.ts` 中，组件定义新增三个可选的通用钩子，引擎不写死任何学科或组件名：
  - `prepareInitial(input, progress, context)`：开场阻塞阶段调用，只准备首幕/首页必需的资源。
  - `prepareBackground(input, progress, context)`：舞台打开后立即在后台调用，按 `context.scenes` 顺序渐进准备剩余资源，响应 `context.signal` 中止。
  - `prepareScene(input, scene, progress, context)`：切幕、换页或中途跳转时调用，优先拉取并等待目标幕/页所需资源；若耗时超过加载提示阈值，由引擎统一显示轻量加载提示，失败可重试。
- `context` 由引擎从任意流程展开后的幕列表通用生成，包含 `mode`（`'lecture' | 'practice'`）、`role`（`'child' | 'parent'`）、`startScene`、`scenes`（按播放顺序、每幕记录本占位被调用到的命令名及解析后的参数值与引用路径）和 `signal`（`AbortSignal`）。
- 引擎对**所有参与本题的组件**统一调度上述钩子：既包括流程 `controls` 中的占位组件（传入解析后的 `input`），也包括通过 `needs` 间接依赖的无界面组件（传入 `input: undefined`，如 `piano`）。
- 向后兼容：未实现新钩子但实现了原有 `preload` / `prepare` 的组件（如 `font-caveat`、`font-cormorant-garamond`），继续在开场阶段阻塞执行，确保字体在排版测量前就绪。
- 切换题目或关闭播放器时，引擎立即中止旧题目的 `AbortController`，停止旧题的后台资源拉取；跨题共享的组件级资源（如 `piano.json`）在同一页面内复用已开始或已完成的下载解码，仅在无活跃消费者或关闭播放器时中止未完成请求。
- 现有较重组件接入方式：
  - `narration`：`prepareInitial` 只拉取 `manifest.json` 并准备首幕开头必需的旁白录音；`prepareBackground` 按 `context.scenes` 顺序逐句后台预取并解码其余录音；`prepareScene` 优先确保目标幕用到的旁白已就绪；单条录音中途拉取失败时可重试恢复，不打断当前播放。
  - `piano`：`prepareInitial` 不阻塞开场；`prepareBackground` 后台下载并解码 `piano.json`；`prepareScene` 在目标幕需要发声命令时按需等待采样就绪（练习模式或未发声的幕不等待）。

### 3. 去掉「准备好了 + 开始」与入口手势启动桥接

- 首次打开题目与在播放器内切换题目统一采用同一加载遮罩规则：0.35 秒内准备好不显示加载页；超过 0.35 秒显示加载进度页，准备好后自动隐藏并进入舞台；加载失败显示「再试一次」，重试成功后自动进入舞台。
- 在 `apps/web/src/app/shared/lesson/` 提供极轻量的启动桥接模块，供书本页、目录页和小题卡片在点击题目入口时于同一用户点击手势内同步调用：
  1. 在支持 Fullscreen API 的浏览器中同步请求全屏（不支持或被拒绝时静默降级）。
  2. 同步设置 `navigator.audioSession.type = 'playback'`（若支持）、创建并恢复共享 `AudioContext`、唤醒播放一段极短静音缓冲，并预热静默 `<audio>` 元素存入页面共享交接槽。
- `sound` 与 `narration` 脚本加载完成后自动认领交接槽中的 `AudioContext` 与已预热 `<audio>` 元素，避免重复创建；若直接通过链接或刷新打开（无点击手势、交接槽为空），组件按原逻辑自建，自动播放被浏览器拦截时由字幕条停在第一句等待点击播放。

## 理由

- 整批构建哈希目录实现最简洁，与 `manifests.json` 搭配即可让所有相对路径资源（CSS 字体/纹理与 JS 采样/图片）自动获得一年不可变缓存和发版精准失效，且不绑定 Vercel 重写特性。
- 将开场、后台、单幕拆成三个语义独立的钩子，组件作者一眼能分清各阶段职责，引擎则以完全通用的幕命令引用上下文驱动任何学科的音频、图片、音色、字体或数据包。
- 去掉「开始」按钮后，入口点击是冷启动唯一可靠的用户手势；同步启动桥接能在组件脚本下载前抓住手势完成全屏与音频解锁，又不增加浏览书本页时的无谓预加载。

## 代价

- 改动任意一个组件后，下一次发版时整批构建哈希变化，所有组件（含 `piano.json` 和字体）会重新下载一次。
- 发布产物中保留未哈希的原目录供 `demo.html` 与无索引回退使用，静态输出体积多约 1.5 MB（不影响用户实际下载流量，播放器只请求 `v/<构建哈希>/` 下的文件）。
- 组件契约同时存在新旧两组准备钩子（为兼容字体等全量开场组件），需要在编写手册与类型定义中写清优先级与分工。

## 何时重新考虑

- 未来组件体量大幅增长（例如引入多套大型音色库或模型数据包），每次改动单个组件导致全部静态组件缓存失效的代价过高时，改为按组件独立内容哈希分目录。
- 所有组件都迁移到分级准备钩子后，可评估移除旧的 `preload` / `prepare` 兼容路径。

Last changed: #25 (2026-12-22)
