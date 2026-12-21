# What finished units of #20 leave the next ones

Paths of the web lesson code are under `apps/web/src/app/shared/lesson/` unless they say otherwise.

## Units 1–5

- **Covers (unit 1)**: sample covers are test fixtures in `apps/api/test/fixtures/sample-covers/<id>/cover.png`. The cover import reads only the bucket; a book with no cover gets a null hash. `task dev` uploads the sample covers through `tools/bin/sample-covers.ts`.
- **Database (unit 2)**: migration `0009_lessons` adds `lesson_units`, `lesson_items`, `practice_results`, `lecture_views`, `study_sessions` and `content_migrations`. The record tables cascade from `book_assignments`. The migration inserts the music subject and the book `abrsm-theory-grade-5`.
- **`packages/engine` (units 3–4)**: pure rules, imports only contracts (dependency-cruiser rule `engine-only-to-contracts`).
  - Covers params, sequence expansion, references, conditions and shared values.
  - Content checks live in `src/check/`. `ItemCheck.redacted` checks a practice the way the browser receives it.
  - Scoring: `answerParts`, `scorePart`, and `pagePoints(scene)`, which gives a page's points even when its answers are stripped.
  - Redaction: `redactParams`, `redactItem`, `relaxDeclarations`.
  - Narration: `spokenLines`, `narrationHash` (sha256 of `voice|tool|words`, first 16 hex), `recordingFile`.
  - `buildComponentIndex`: `COMPONENT_INDEX` is generated at build into the gitignored `src/generated/component-index.ts`.
  - ABC parsers are passed in by the caller.
- **Scenes**: a scene's `answer: {control, accept, points}` marks the practice page where the child answers. A point's id is `String(item ?? index)`. Answers compare as strings, and an empty answer counts as not answered.
- **Components (unit 5)**:
  - Each is a classic script in a bare `{}` block, with its globals in a sibling `*-api.d.ts` (`declare var`) and set through `globalThis`.
  - Each ends with `LessonComponents.register(name, {interfaces?, fluid?, create?, preload?, prepare?})`. The registered interfaces must equal `implements` in the manifest.
  - Compiled by `apps/web/tsconfig.components.json` and `scripts/build-components.ts`, and published at `lesson/components/`.
  - `vendor.json` `{package, files}` copies outside libraries and fonts, with their licenses.
  - The catalog is `components/catalog.json`.
  - The registry offers `lessonComponents.load(names, base?)`, `preload(names, progress)`, and `util.sleep`, `clone`, `list` and `loadFontFamily`.
- **CSP**: `media-src 'self' blob:`. Inline scripts are forbidden, so demo and test pages load external scripts.

## Unit 6 (layout, motion, wheel, loading) in `engine/`

- **Layout**: the layout creates the slots, and components mount on `mountHost(name)`. Lookups and actions: `rectOf`, `regionOf`, `focus`, `crossfade`, `forget`, `anew`, `fit`, `destroy`.
- **Flight layer**: components reach it as `layout.flights` and `layout.lift`.
- **Loading**:
  - The player calls `ItemPreparations.prepare(key, progress)` for the opened item, then `ahead(nextKey)`.
  - `LoadingScreen.open(tasks, start)` calls `start` inside the 开始 click; `cover(task)` handles later items.
- **Engine specs in the Linux image**: `scripts/run-component-specs.sh 'src/app/shared/lesson/engine/**/*.spec.ts'`.

## Unit 7 (lecture and practice processes)

### For the player pages (unit 20)

- **Before opening**:
  - `itemComponents(workflow, item)` gives the components to pass to `lessonComponents.load()` and preload.
  - `createProcess(kind, options)` returns a `LectureProcess` or a `PracticeProcess`.
  - `options`: `{ item, workflow, theme, name, book?, address?, role?: 'child' | 'parent', registry?, results?: { [tag]: 'right' | 'wrong' | 'none' }, submitted?: boolean, part?: tag }`.
  - `submitted` comes from the contents API (design e14153d). A child's practice opened with it shows the part card first.
- **Starting**: check `process.problems` and do not start when there are any (`start()` throws). Run `await process.prepare(progress)` under the loading screen, then `process.start(stageElement)`.
- **While open**:
  - `process.on(listener)` returns an unsubscribe.
  - `process.setBook(units)` on progress changes. A child's practice holds the new book until the round is scored.
  - `process.destroy()` closes.
- **Practice only**:
  - `process.scored(tag, { result, points: [{ id, right, correct }] })` takes the submission response.
  - `process.setOffline(bool)`.
  - The page owns the send queue and sends again on `retry`.
- **Events**:
  - `leave`, `pick {item}`, `problem {text}`.
  - `watched`: lecture, child only, once per opening.
  - `submit {part, answers}`: practice, child only. POST it to `.../parts/{tag}/submission`.
  - `retry`.
- **Parent preview**: `role: 'parent'`, with the unredacted item.
  - Lecture: shows each answer at once, and 下一幕 is never held.
  - Practice: answers are locked, submit reveals the answers, there is no card and nothing is sent.
  - The title gets `title.set {preview: true}`.
- **Fullscreen** is the player page's job.

### For every lesson component

- **The process calls**:
  - `answer.clear`, `check(point, ctx, right)`, `demo(point, ctx)`, `lock(bool)`, `reveal(point)`, with point `{item, value}`.
  - `positions.rect(item)`.
  - A control's `<firstInterface>.set` receives the workflow's `state` values.
- **Answer controls emit** `answer.given {item, value}` and `answer.taken {item}`. A page's lone point uses item null.
- **Shapes**: `ctx` is `{hurry, ref, from}`; `env` is `{mode: 'lecture' | 'practice', moveMs, swap(change), lift(el, origin)}`.
- In a lecture, the slot of a control an `await` waits on is `inert` except during the child's turn.
- Components implement `fit(view | null)`, which receives null when the room is the component's own size (`engine/component-contract.d.ts`).

## Unit 8 (stage components, runtime split, demo kit)

- **Runtime**: the runtime components touch is the classic script `components/base/runtime/runtime.ts`. It sets `LessonComponents`: register/get, `Base` and `util`.
  - `engine/registry.ts` builds on it: zod checks, the index, loading by catalog and needs, and preload. It loads the runtime first.
  - `src/testing/setup.ts` puts the runtime on the test page.
- **Demo pages**:
  - `demo.html` lists its scripts explicitly: the runtime, `base/demo-kit`, the needs, the component, then its own `demo.js` (from `demo.ts`).
  - The demo kit gives mock stages at 390, 768 and 1180 px, a sample theme, a button per command and an event log. It collects errors into `ComponentDemo.errors`.
  - The demo-kit spec opens every catalogued demo page and presses every button.
  - `.jscpd.json` ignores `components/**/demo.html`; coverage excludes `components/**/demo.ts` and `base/demo-kit/*.ts`.
- **Input schemas**: `packages/contracts/src/lesson-inputs/` (`LESSON_INPUTS`, `lessonInputsSchema(name)`). Components with no inputs use a strict empty object.
- **Test helper** `engine/testing/stage-controls.ts`: `drawControl`, `drawLectureControl`, `controlStage`, `useComponentStyles`, `removeStages` (async, stops instances), `eventNames`, `publishedFile`, `CONTROL_THEME`.
  - The browser page remembers whether the last focus came from a key or a press, which flips keyboard focus rings in screenshots. So the helpers end with a real mouse press.
- **Stage component basics**: every stage component needs `stage-glass`, which needs `sound`. A command a component does not know throws `<name>: <command>`.
- **The stage components** (interface in parentheses):
  - close (leave), scene-prev (back), scene-next (forward), replay (restart), submit-button (submit), question-title (title), part-switch (parts), part-card (card).
  - feedback-sound (feedback): needs piano.
  - question-menu (questions): inputs `units: [{no, title, items: [{id, kind, progress?: {done, got, total} | null}]}], current`.
  - narration (narrate): inputs `folder`, `buttons?`, `portrait?`, `rate?`, `muted?`.
    - `prepare(input)` downloads and measures every recording in the folder's manifest.
    - Events: `narrate.lineStart`, `lineEnd`, `lineFail`, `lineRetry`, `replay`, `seek`, `pause`, `resume`, `rate`.
- **Transforms**: `position: fixed` layers (part-card, question-menu and the question-title panel) are trapped by any ancestor with a `transform`. The layout and the player page must not put a transform on an ancestor of these controls.
- **Recordings**: `narrate.say` given a literal value with no recording shows the words and waits as "missing", so every line needs a recording.

## Unit 9 (teach tools I: teach-paper, choice, fill, statement, question-text)

- **`teach/teach-paper/`** is the shared base. Every teach tool lists it in `needs`, together with `abcjs`. Its global is `TeachPaper` (`teach-paper-api.d.ts`):
  - building a tool: `ui`, `mount`, `commands`, `view`, `keyboard`;
  - drawing: `element`, `drawing`, `write`, `hold`, `staff`, `cover`;
  - marks and presses: `seal`, `badge`, `sink`, `ripple`, `nearest`, `rect`;
  - reading inputs: `text`, `record`, `words`.

  CSS uses the class prefix `tl-`, colours from `--th-*`, and the shared `--tl-paper-face` / `--tl-paper-rim`. New teach tools build on it instead of repeating helpers (jscpd).
- **Commands**: the signature is `call(name, value?, context?, extra)`. `context {hurry: true}` is instant, and `extra` is `answer.check`'s right flag.
- **choice**: interfaces answer, point, strike, positions.
  - Inputs: shape `list | marks`, tag, prompt, options `[{id, parts: [{text} | {term} | {abc, signs?}], name}]`, pick, boxes, labels, tempo.
  - Events: `answer.given` and `answer.taken {item: null | box index, value}`. The value is the option id, or `tick` / `cross` for a box.
  - In a lecture, options with notes sound on the `Piano` global.
- **fill**: interfaces answer, point, positions.
  - Inputs: shape `line | row`, tag, fields, keys (default 0–9), labels, and prompt parts `{text} | {term} | {field: {id, size, name, whole}} | {stack: [f, f]}`.
  - A lecture emits `answer.given` once a box is full. A practice emits on every change, and `taken {value: null}` when a box is emptied.
- **statement**: interfaces point, positions; fluid.
  - Inputs: `lines [{tag, parts [{text, mark?, as?: glow | line}], gloss?}]`, `only?`.
  - Event: `point.tap {item}`.
- **question-text**: no interfaces; fluid. Inputs `{text, gloss?}`.
- **Test helpers**: `apps/web/src/testing/teach-tools.ts` (`useTeachTools`, `expectToolAtEverySize`, `expectWritingToFit`, `press`, `pause`, `part`).
  - Specs that need `Piano` stub the global instead of importing piano.ts, because of chunk order.

## Unit 10 (teach tools II: conclusion-stack, fact-card, word-card)

- **conclusion-stack**: depends on stage-glass.
  - Commands: `conclude.expect`, `conclude.push`, `conclude.set`, `point.*`, `mask.*`, `positions.rect`.
  - Event: `go.origin {ref}`.
  - State: `{order, pending}`.
  - A conclusion's `from` key is resolved to the element it flies from. A tap on the pending blank only turns the wheel, and taps do nothing in a practice.
- **fact-card**: depends on stage-glass (`StageGlass.slide`).
  - Commands: `point.highlight`, `point.spotlight`, `point.label`, `point.clear`, `mask.hide`, `mask.reveal`, `claim.check` (`{field, text, holds}` or `{field, low, high}`), `claim.clear`.
  - Event: `point.tap {item}`, in a lecture only.
  - The verdict words can be overridden through `words`.
  - A range row is named by its label, and the range is said through `aria-describedby`.
- **word-card**:
  - Commands: `point.spotlight` (an id, a list or null), `point.highlight` (`[{id, at}]`), `point.label`, `point.clear`, `word.split`, `word.kin`.
  - Event: `point.tap {item, part}`.
- **Running the teach specs**: `PREBUILD="pnpm run components" scripts/run-component-specs.sh 'src/app/shared/lesson/components/teach/**/*.spec.ts'`. Without PREBUILD the component CSS does not load.

## Design e14153d

- The contents API gives each practice `submitted`: true when the child handed in at least one part, blank ones included.
