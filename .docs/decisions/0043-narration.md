# 0043 旁白录音

## 背景

讲题的老师有声音和字幕，孩子能一幕一幕地往回、往前、重播这一幕和调语速。不能用按量付费的远程 AI 模型，且面向收费课程上线必须具备完全清晰、无限制的商用许可与零第三方人声版权风险；同时需要真实自然的老师讲课口吻、稳定支持指定焦点词重音与清晰气口停顿，彻底消除早期 `edge-tts` 的播音腔、无官方商用授权风险与连读错断句。

## 比较过的方案

- 引擎与声音（在 #58 于本机 RTX 4080 Laptop GPU 12 GB 实测并试听对比）：
  - `Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice`（阿里 Qwen，代码与权重均 Apache-2.0），内置固定说话人 `Serena` 与 `Vivian`，支持逐句自然语言 `instruct` 精确控制语气与焦点词重音；`bfloat16 + sdpa + batch=6~10` 下峰值显存约 6.4 GB、RTF 约 0.91，全站约 2,688 句预计 3–5.4 小时。
  - `Fun-CosyVoice3-0.5B-2512`（Apache-2.0）：音色流畅但 `<strong>` 重音控制在 `instruct2` / `cross_lingual` 下均几乎无明显变化，无法可靠实现指定词重音。
  - `VoxCPM2 2B`（Apache-2.0）：自然度偏弱，句首独立乐理音名 `D` 易误读偏近 `G`，且 Windows 原生显存与耗时偏高。
  - `IndexTTS-2.5`（非标准 Apache-2.0 商用门槛许可）、`Fish Speech / OpenAudio`（可撤销/限营收社区许可）、`F5-TTS / Spark-TTS`（CC-BY-NC-SA 不可商用）：均因许可受限淘汰。
  - `edge-tts` 晓晓（`zh-CN-XiaoxiaoNeural`）：微软非官方逆向接口，无正式收费课程商用授权且不支持重音控制，彻底移除。
- Python 运行环境与锁定方式：仓库内维护独立 `uv` 项目 `tools/narration-tts/`（`pyproject.toml` + `uv.lock`）；`uvx --with` 临时环境；开发机手动维护外部虚拟环境。
- 语气与重音控制表达：`packages/contracts` 正式定义 `speech` schema（纯字符串或 `{ text, say?, tone?, focus? }`）并由 `packages/engine` 确定性拼装 `instruct` 计入散列；允许自由文本 `instruct`；放进 `narration/` 独立 sidecar JSON。
- 录音存放与切流：MP3 与 `manifest.json` 随题目放进工作文件夹 `content/` 与 `content` 分支、由内容发布传进对象存储；新旧引擎散列不兼容时，为 `task publish-content` 增加 `--mirror-only` 标志完成无红灯两步切流，而不是先让部署红灯或临时双轨兼容 `edge-tts`。

## 决定

- **配音引擎与音色**：全面采用本机 GPU 开源模型 **`Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice`**（Apache-2.0，HuggingFace 修订哈希锁定为 `0c0e3051f131929182e2c023b9537f8b1c68adfe`），全站统一使用内置说话人 **`Serena`**（零第三方人声版权风险），推理使用 `bfloat16`、`sdpa` 与可配批大小（默认 `batch=6`，支持按显存调整），输出经本机 `ffmpeg` 转为 `128k` MP3。
- **本机运行环境与版本锁定**：
  - 仓库在 `tools/narration-tts/` 下维护独立 `uv` Python 项目（`pyproject.toml` + `uv.lock`），锁死 Python `3.12`、`torch`（CUDA 12.4 wheel）、`qwen-tts`、`soundfile`、`huggingface-hub`、`safetensors` 等精确版本；`.gitignore` 忽略 `tools/narration-tts/.venv/` 与 `__pycache__/`。
  - `task narrate` 通过 `uv run --project tools/narration-tts --frozen` 启动常驻批处理 Python 子进程（一次加载模型、跨题批量合成，保持增量录音、搬迁复用、过期清理与按题提交进度以支持断点续录）。
  - 推理脚本内置两项工程保障：Windows 无 `mmap` 流式读取 `safetensors` 补丁（规避 `os error 1455` 页面文件上限），以及基于 `ffprobe` 的单字时长异常阈值检测与自动重抽（避免自回归采样偶发过慢、过快或尾部拖长）。
  - 仅开发机录旁白时需要安装 `uv`、`ffmpeg`（含 `ffprobe`）和 NVIDIA CUDA 显卡，并在首次运行前自动或手动缓存 HuggingFace 权重；CI、CD 与线上运行时均不安装、不运行 Python 或 GPU 依赖。`renovate.json` 忽略 `tools/narration-tts/**`，仅在专门的旁白升级 issue 中手动更新，避免自动升级破坏 CUDA 兼容或使全站录音散列失效。
- **四档通用语气模板与重音契约**：
  - `packages/contracts` 正式定义 `speech` 校验：支持纯字符串，或对象 `{ text, say?, tone?, focus? }`。
  - `tone` 为可选 4 档枚举，省略时一律默认 `explain`（不做路径自动推断，提问、表扬、提示均在 `item.yaml` 中逐条显式标注 `tone`），全站统一克制人设骨架 `用{态度}、吐字清晰、语速适中的女老师{场景}语气说，停顿自然，不要夸张。`：
    - `explain`：`用自然平和、吐字清晰、语速适中的女老师讲课语气说，停顿自然，不要夸张。`
    - `ask`：`用自然亲切、吐字清晰、语速适中的女老师提问语气说，停顿自然，不要夸张。`
    - `praise`：`用温和微笑、吐字清晰、语速适中的女老师肯定语气说，停顿自然，不要夸张。`
    - `hint`：`用温和耐心、吐字清晰、语速适中的女老师提示语气说，停顿自然，不要夸张。`
  - `focus` 为可选非空字符串数组，由上游作者或 AI 通读整道题/小问上下文后按需标注真正需要突出的语义焦点词；`packages/engine` 仅在提供 `focus` 时于模板末尾确定性追加 `“词A”“词B”略作强调即可。`，不塞入前文原句。
- **清单与散列校验**：
  - MP3 仍放在题目文件夹的 `narration/` 里，随内容留在 `content` 分支并由内容发布镜像到对象存储（决策 0047）；`manifest.json` 保持 `{ path, text, hash }` 结构不变，前端播放器零改动，播放时继续用浏览器 `playbackRate` 变速且保持音高。
  - `packages/engine` 的 `NARRATION_VOICE` 锁定说话人（`voice`）、模型（`model`）、修订哈希（`revision`）与默认语言（`language`）；`narrationHash` 将 `NARRATION_VOICE`、由 `tone` 与 `focus` 解析出的完整 `instruct` 以及经 `normalizeSpokenForTts` 归一化后的朗读文本（`say ?? text`）一起做 SHA-256 取前 16 位十六进制，使改台词、改 `say`、改 `tone` 或改 `focus` 都能被 `task content` 和 `task narrate` 精确识别。
- **staging 切流衔接**：
  - 为 `task publish-content` 增加可选 `--mirror-only` 标志：依然严格执行 `content/` 干净校验、本机 `task content` 校验与云端 `content-records.yml` 检查，仅执行对象存储镜像上传而跳过旧 `main` 上的 `content-import.yml`。
  - 切换旁白引擎（导致新旧散列规则不兼容）时，合并 PR 前先执行 `task publish-content -- staging --mirror-only` 将全部新录音与新 `manifest.json` 上传到 staging 存储桶（旧前端只读取 `manifest.json` 的 `path`/`text` 与同名 `.mp3`，不受影响），随即合并 PR，由 `main` 上自动触发的 `deploy.yml` 用新代码执行 `task rebuild` 一次全绿通过并跑完冒烟测试。

## 理由

- Apache-2.0 代码与权重加内置 `Serena` 音色在收费课程商用合规上零隐患，彻底去除微软非官方接口风险。
- 实测听感真实自然、无播音腔，中英乐理音名与数字读音准确，且能真正听懂 4 档克制模板与指定焦点词重音。
- 仓库内 `pyproject.toml` + `uv.lock` 加 HuggingFace 修订哈希保证跨开发机可复现；常驻批处理子进程避免逐句冷加载模型。
- 契约限定 `tone` + `focus` 而不是自由 `instruct`，既满足上下文重音需求，又保证全站多本书声音人设长期统一、不漂移。
- `--mirror-only` 两步切流避免首次部署红灯，也无需在代码里保留过渡期 `edge-tts` 双轨逻辑。

## 代价

- 录旁白依赖具备 NVIDIA CUDA 显卡的开发机（12 GB 显存批处理全站约 2,688 句需 3–5 小时），并需额外安装 `uv`、`ffmpeg` 及约 3.5 GB 本地模型缓存。
- 自回归模型单句偶发语速漂移，需依赖 `ffprobe` 时长质检与自动重抽把关。
- 录音历史保存在 `content` 分支上，全量重录会使内容分支仓库体积增加约 300–500 MB（MP3 128k 比特率）。

## 何时重新考虑

- 出现速度显著更快、听感同等或更佳且同样为 Apache-2.0 / MIT 商用无限制的本地开源中文 TTS 模型。
- 团队需要频繁在无本地 GPU 的机器上大批量录制旁白时，可评估切换为同源阿里云百炼 `Qwen3-TTS` 等正规商用云端 API。

Last changed: #59 (2026-12-31)
