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

## Unit 11 (music I: score, keyboard)

- **Shared test pieces**: `apps/web/src/testing/piano.ts` gives `usePiano()` (a silent `Piano` unless the real one is loaded) and `spyPiano(voice?)` (spies on `Piano.play`). `PAPER_COLOURS` in `engine/testing/stage-controls.ts` holds the music colours `sheet-a`, `sheet-b`, `ink-strong` and `staff`.
- **score** (fluid): interfaces point, count, play, positions; needs teach-paper and piano; CSS prefix `tl-sc-`.
  - Inputs: `abc`, `playable`, `compact`, `short`, `caption`, `brackets` (`{bar,label,above}`, `{bar,chord,label,above}` or `{from:{bar,chord},to:{bar,chord},label,above}`), `barNumbers`.
  - Naming notes: `{bar,voice,notes:[k],key}` (bars from 1, `k` within the bar from 0, rests not counted), `{bar,chord,low}`, `{text,bar,voice}`, or a list of these. The voice is the ABC voice id, or `'0'` for a tune with one voice.
  - Commands: `point.focus {voices,bars}|null`, `point.spotlight {bar}|null`, `point.highlight`, `point.label [{bar,voice,notes,label}]`, `point.clear`, `count.run {bar,voice,notes:[a,b]}` (lines and spaces), `play.run {bars:[first,last]}|null`, `play.stop`, `positions.rect`.
  - `play.run` settles when the music has played; with hurry it returns at once; in a practice it does nothing. The play button shows in lectures only. Tempo is 84 crotchets a minute; the playhead follows the first voice.
  - Event: `point.tap {item:{bar,voice,notes:[k]}}`, lectures only. State `{focus, spot, hl, key, labels, steps}`.
  - Ornaments and grace notes are played out inside the note's length. Score, fact-card and teach-paper each keep their own pitch and ornament tables.
- **keyboard**: interfaces point, count; needs teach-paper, stage-glass and piano; CSS prefix `tl-kb-`.
  - Inputs: `from`, `to` (pitches like `E♭4`, `F#4`, or MIDI numbers), `names` (`none` | `C` | `all`), `compact`, `caption`.
  - Commands: `point.highlight [pitch | {pitch,label}]`, `point.clear`, `count.run {from,to}` (semitones; settles after the last number).
  - Event: `point.tap {item:'E♭4'}`, spelled as the workflow last wrote that key. State `{hl, count}`.
  - A range ending on a black key takes in the next white key. In a narrow view the row slides with `StageGlass.slide` and rests with a C at its left edge.
- **Practice**: score and keyboard do nothing in a practice except the press sound.
- **Running the music specs**: `PREBUILD="pnpm run components" scripts/run-component-specs.sh 'src/app/shared/lesson/components/music/**/*.spec.ts'`.

## Unit 12 (music II: beat-grid, note-place)

- **teach-paper helpers**: `TeachPaper.shape(tag, attrs)` makes an SVG element; `TeachPaper.offScreen(abc, width, read(box, line))` draws a tune off screen, reads it and removes it; `TeachPaper.keyOf` and `midiOf` give pitches in the key and bar. `teach-paper.css` holds the shared answer tray look `.tl-tray`, `.tl-key`, `.tl-ebony` (fill uses it); a tool's own rules win at equal specificity because teach-paper's stylesheet loads first.
- **abcjs `responsive: 'resize'`** takes over the element it draws into (padding-bottom, absolute svg): never pad that element, wrap it.
- **note-place** (answer control): interfaces answer, point, count, positions; needs teach-paper, stage-glass, piano.
  - Inputs: `clef` (treble, bass, alto, tenor), `key` (ABC form, e.g. `Eb`, `F#m`), `columns` (`[{given:'D#3', id?}]` printed, `[{id, under?}]` answer), `tag`, `name`, `range [low, high]`, `accidentals` (subset of dblflat, flat, natural, sharp, dblsharp).
  - Commands: `answer.focus`, `answer.check`, `answer.demo {item, value}` (written as the paper writes it, e.g. `C3` when the key gives the sharp), `answer.reveal {item, value}` (sounding name, e.g. `C♯3`), `answer.clear`, `answer.lock`, `point.highlight [ids]`, `point.label {id: words}`, `point.clear`, `count.run {id, to, from?}`, `positions.rect`. Item `null` means the first answer column.
  - Events: `answer.given {item, value}` with the sounding name judged against the key signature (after 0.9 s still in a lecture, at once in a practice); `answer.taken {item, value: null}` (practice). Notes sound in lectures only.
  - State `{notes, checks, reveal, labels, highlight, count, focus, locked}`.
- **beat-grid**: interfaces point, count, meter, set, play; needs teach-paper, piano.
  - Inputs: `abc` (one bar), `meter` (`'?'`, `C`, `¢`, or e.g. `6/8`), `group`, `tempo`, `playable`, `caption`, `compact`.
  - Commands: `meter.show '7/8' | {sig, group}`, `meter.subdivide '1/16'`, `count.run '1/16'`, `point.highlight` / `point.label` / `point.spotlight` (`{notes}` or a list; a label is `{notes, label}`), `point.clear`, `set abc` (crossfades through `env.swap`), `play.run`, `play.stop`.
  - Events (lecture only): `point.tap {item:{notes:[i]}}` or `{item:{beat:n}}`. State `{abc, meter, sub, counts, labels, hl, spot}`.
  - abcjs prints a harmless "Debug msg: pitch is undefined" in one spec.

## Design e14153d

- The contents API gives each practice `submitted`: true when the child handed in at least one part, blank ones included.

## Unit 13 — `scale-ladder` and `contour` (`e6d6224`)

### `scale-ladder` (`apps/web/src/app/shared/lesson/components/music/scale-ladder/`)
- **Needs**: `teach-paper`, `stage-glass`, `piano`.
- **Interfaces**: `point`, `count`, `mask`, `set`, `play`, `chord`.
- **Inputs** (`scaleLadderInputsSchema` in `packages/contracts/src/lesson-inputs/music.ts`):
  - `tonic` (required pitch letter + optional ASCII/Unicode accidental, e.g. `'Eb'`, `'F#'`, `'G♯'`, `'B♭'`)
  - `scale` (`'major' | 'natural minor' | 'harmonic minor' | 'melodic minor'`, default `'major'`)
  - `from`, `to` (positive integer degrees, default `1..8`, `from <= to`)
  - `chords` (optional array of positive integer root degrees standing as triad columns in place of technical names)
  - `words` (optional `{ root?, third?, fifth? }` role labels for voiced chords)
  - `mask` (optional `{ name?, numeral?, technical? }`, each `'all'` or array of positive integer degrees)
  - `playable`, `compact`, `caption` (optional)
- **Commands**:
  - `point.highlight` (`number[]`), `point.spotlight` (`number[] | null`), `point.label` (`Record<string, string>`), `point.steps` (`boolean`), `point.clear` (keeps `key`, `masked`, `stood`)
  - `count.run` (`{ from, to }`)
  - `mask.hide` / `mask.reveal` (`{ name?, numeral?, technical? }`)
  - `set.key` (`{ tonic?, scale? }`)
  - `play.run` (`{ direction?: 'up' | 'down' | 'updown' }`), `play.stop`
  - `chord.stand` (`number[]`), `chord.match` (`number[] | { at, chords? } | null`), `chord.bass` (`{ chord, at } | null`), `chord.play` (`number[]`)
- **Events**: `point.tap` with `{ name: 'point.tap', item: degree }` (lectures only; silent and non-interactive in practice).
- **State**: `{ key, masked, hl, spot, labels, steps, count, stood, match, bass }`.
- **CSS prefix & notes**: Prefix `.tl-sl-*` (tokens `--tl-sl-*` derived strictly from `--th-*` / `--tl-*`). Reuses `TeachPaper.write`, `.tl-ripple`, and `StageGlass.slide(win, frame, 'y', false)`.

### `contour` (`apps/web/src/app/shared/lesson/components/music/contour/`)
- **Needs**: `teach-paper`, `piano`.
- **Interfaces**: `point`, `trace`, `play`.
- **Registration**: `fluid: true` (`fit(view)` adjusts row height down to `MIN_ROW_PX = 18`).
- **Inputs** (`contourInputsSchema` in `packages/contracts/src/lesson-inputs/music.ts`):
  - `notes` (required non-empty array of `{ pitch, len }`, `len > 0` in crotchets)
  - `main` (optional reference pitch; defaults to first note)
  - `shapes` (optional `Record<string, { name, steps: [step, len][] }>`)
  - `grid` (optional positive crotchet interval for dotted vertical ticks)
  - `tempo` (optional positive seconds per crotchet, default `0.9`)
- **Commands**: `point.highlight` (`number[]`), `point.label` (`Record<string, string>`, `'line'` names the reference row), `point.clear`, `trace.draw`, `trace.ghost` (`string | null`), `play.run`, `play.stop`.
- **Events**: `point.tap` with `{ name: 'point.tap', item: index }` (lectures only; silent in practice).
- **State**: `{ drawn, ghost, lit, labels }`.
- **CSS prefix**: `.tl-ct-*`.

### Gotcha for `run-component-specs.sh` on Windows
- Avoid brace globs like `{a,b}` when calling `run-component-specs.sh` via Git Bash — MSYS2 expands braces into multiple positional args and shifts `$2` (`update=true`). Pass one component spec glob per invocation.

## Unit 14 — `circle-of-fifths` and `orchestra` (`3cb0a3c`)

All 32 prototype components are now ported and registered in `apps/web/src/app/shared/lesson/components/catalog.json` (35 total entries including `teach-paper`, `runtime`, and `demo-kit`).

### `circle-of-fifths` (`apps/web/src/app/shared/lesson/components/music/circle-of-fifths/`)
- **Needs**: `teach-paper`, `piano`.
- **Interfaces**: `point`, `count`, `mask`, `set`.
- **Inputs** (`circleOfFifthsInputsSchema` in `packages/contracts/src/lesson-inputs/music.ts`):
  - `key` (optional dial key name such as `'C'`, `'Eb'`, `'E♭ major'`, `'c'`, `'g#'`, `'G♯ minor'`, `'Cm'`; validated to fit within `span`)
  - `span` (`6 | 7`, default `6`; `7` adds `C♯`/`C♭` and `a♯`/`a♭` enharmonic pairs)
  - `clef` (`'treble' | 'bass' | 'alto' | 'tenor'`, default `'treble'`)
  - `words` (optional `{ major?, minor?, none?, sharps?, flats? }`)
  - `playable`, `compact`, `caption` (optional)
- **Commands**: `point.highlight` (`string[] | { keys?: string[] } | { pair: string } | null`), `point.spotlight`, `point.label`, `point.clear`, `count.run` (`{ from, to }`), `mask.hide`/`mask.reveal`, `set.clef`.
- **Events**: `point.tap` with `{ name: 'point.tap', item, raw }` (lectures only; silent in practice).
- **State**: `{ hl, spot, labels, walk, masked, clef }`.
- **CSS prefix**: `.tl-cf-*`. `fit(view)` shrinks down to `MIN_DIAL` (`300`/`200`) and switches to clipped arc mode below that.

### `orchestra` (`apps/web/src/app/shared/lesson/components/music/orchestra/`)
- **Needs**: `teach-paper`.
- **Interfaces**: `point`, `seat`, `positions`.
- **Registration**: `fluid: true` (`fit(view)` narrows down to `MIN_WIDTH_PX = 240`; zooms into `.tl-or-close` on screens `< 620px` once flights settle).
- **Inputs** (`orchestraInputsSchema` in `packages/contracts/src/lesson-inputs/music.ts`):
  - `rows` (non-empty array of `{ id, name?, groups: [{ name?, seats: [{ id, name? }] }] }`, completely generic)
  - `words` (optional `{ from?, to?, podium? }`)
- **Commands**: `point.highlight`, `point.spotlight`, `point.label`, `point.clear`, `seat.take` (`string | string[]`, flies from `context.from` via `environment.lift`), `seat.order` (`{ from, to } | null`), `seat.clear`, `positions.rect`.
- **Events**: `point.tap` with `{ name: 'point.tap', item: id }` (lectures only; non-interactive in practice).
- **State**: `{ taken, lit, spot, labels, order }`.
- **CSS prefix**: `.tl-or-*`.

## Unit 15 — Backend content check, content import & content migrations (`e791ed7`)

### Storage, reader & hashing (`apps/api/src/modules/lesson/content-reader.ts`, `storage.service.ts`)
- **`StorageService.listKeys(prefix?)`**: paginates `ListObjectsV2Command` and returns keys in code-point ascending order.
- **Parsers**: `parseAbc(value)` uses `abcjs.parseOnly` (`import abcjs from 'abcjs'`), strips HTML tags from warnings, and rejects empty/non-string/zero-line scores. `CONTENT_PARSERS = { abc: parseAbc }`.
- **Document reading**: `parseContentDocument(path, raw)` parses `.yaml`/`.yml` and `.json`. `readLocalContent(dir)` / `checkLocalContent(dir)` check local folders with `COMPONENT_INDEX` and `CONTENT_PARSERS`. `readBucketContent(storage, bookIds)` lists the bucket, keeps only `workflows/`, `themes/`, and `books/<id>/` for ids in `bookIds`, downloads only structured YAML/JSON documents, and caches raw bytes.
- **Item `sha256` (`hashItemContent` / `itemContentPaths` / `hashContentFiles`)**: deterministic SHA-256 hex over sorted `(path, byteLength, bytes)` covering item folder files, workflow YAML, theme YAML, and referenced `shared/` files (`referencedSharedNames`).

### Content migrations & import (`apps/api/src/content-migrations/`, `apps/api/src/modules/lesson/`, `rebuild.ts`, `check-content.ts`)
- **Shared runner** (`apps/api/src/infrastructure/migrations/code-migrations.ts`): shared by `data_migrations` and `content_migrations`.
- **`ContentMigrationsService`**: runs `registeredContentMigrations` against `content_migrations` and `StorageService`.
- **`ContentImportService` & `ContentImportRepository`**: `prepareImport()`, `commitImport(prepared)`, `importContent()`; exports `findMissingItemRecords`, `formatMissingRecord`, `collectGradeNotices` (reusable in Unit 17 `records`).
- **Note for Unit 16**: keep `RebuildModule` independent of HTTP/auth modules (split a minimal `LessonImportModule` with only `DatabaseModule` + `StorageModule` when `LessonModule` adds HTTP controllers/guards/audit, mirroring `BookModule` / `CoverImportModule`).
- **`task rebuild` (`apps/api/src/rebuild.ts`)**: `ContentMigrationsService.apply()` → `ContentImportService.prepareImport()` → `CoverImportService.importCovers()` → `ContentImportService.commitImport()`.
- **`task content` (`apps/api/src/check-content.ts`)**: checks `<repoRoot>/content` (or CLI arg / `CONTENT_DIR`) with no DB/S3 connection and no `grades` hints.

### Reusable lesson fixtures & test helpers (for Units 16, 17, 21)
- **Fixtures** (`apps/api/test/fixtures/lesson-content/`): original 2-unit content for `abrsm-theory-grade-5` (Unit 1 `基础节拍`: lecture `rhythm-intro`, practices `rhythm-practice-1` [choice, parts `(a)`/`(b)`], `rhythm-practice-2` [fill, parts `(a)`/`(b)`]; Unit 2 `基础音高`: lecture `pitch-intro`, practice `pitch-practice-1` [choice, parts `(a)`/`(b)`]), using real components, theme `warm-paper`, workflows `sample-lecture` / `sample-practice`, shared `glossary.yaml`, and 417-byte silent MP3s + `manifest.json`.
- **Helpers**: `apps/api/test/support/lesson-content.ts` (`lessonContentDirectory`, `uploadLessonContent`), `apps/api/test/support/app.ts` (`importLessonContent`), `apps/api/test/support/containers.ts` (`runBuiltCheckContent`).

## Unit 16 — Backend Lesson APIs & Contracts (`8a105b2`)

### Contracts (`@thinklet/contracts`)
- **`packages/contracts/src/errors.ts`**: added `'item_not_found'` to `ERROR_CODES` (HTTP 404).
- **`packages/contracts/src/books.ts`**: `bookReaderSchema` / `BookReader` gains `hasRecords: boolean`; `childBookSchema` / `ChildBook` is also the response for `GET /api/child/books/:bookId`.
- **`packages/contracts/src/lessons.ts`** (re-exported from `index.ts`):
  - `contentHashSchema`, `practicePartResultSchema` (`'right' | 'wrong' | 'none'`), `practicePartProgressSchema` (`{ tag, result }`)
  - `lectureContentItemSchema` (`{ name, kind: 'lecture', v, watched }`), `practiceContentItemSchema` (`{ name, kind: 'practice', v, submitted, parts }`), `bookContentItemSchema`, `bookContentUnitSchema` (`{ number, title, items }`), `bookContentsResponseSchema` (`{ units, components }`)
  - `lessonItemResponseSchema` (`{ item, workflow, theme, files }` where `files` is `/api/books/{bookId}/items/{name}/files/`)
  - `practiceSubmissionRequestSchema` (`{ answers: Record<string, string | number | boolean> }`), `scoredPointSchema` (`{ id, right, correct }`), `practiceSubmissionResponseSchema` (`{ result, points }`)
  - `studySessionResponseSchema` (`{ id }`), `updateStudySessionRequestSchema` (`{ seconds }`).

### Backend Modules & Endpoints (`apps/api`)
- **Module split**: `LessonImportModule` (`DatabaseModule` + `StorageModule` only, used by `RebuildModule`); `LessonModule` (wired in `AppModule`); `BookAccessService` exported by `BookModule`.
- **Book module**: `readers[].hasRecords` populated on family book list & detail; `PUT .../readers` cascades study records and logs `recordsDeleted: string[]` in `book.readers_changed` audit details.
- **Child books**: `GET /api/child/books/:bookId` (`200 ChildBook`), `PUT /api/child/books/:bookId/opened` (`204`, sets `opened_at` + `book.opened` audit once).
- **Parent lesson endpoints**:
  - `GET /api/families/:familyId/books/:bookId/contents[?child=<childId>]` (`200 BookContentsResponse`; without `child`, `watched: false`, `submitted: false`, all parts `'none'`).
  - `GET /api/families/:familyId/books/:bookId/items/:name?v=<sha256>` (`200 LessonItemResponse`, unredacted, `{ shared: ... }` resolved, `409 book_not_acquired`, never writes study records).
- **Child lesson endpoints**:
  - `GET /api/child/books/:bookId/contents` (`200 BookContentsResponse`).
  - `GET /api/child/books/:bookId/items/:name?v=<sha256>` (`200 LessonItemResponse`, practices redacted via `redactItem`, lectures keep interactive answers).
  - `POST /api/child/books/:bookId/items/:name/parts/:tag/submission` (`200 PracticeSubmissionResponse`, scores via `scorePart`, upserts `practice_results`, audits `practice.submitted`).
  - `PUT /api/child/books/:bookId/items/:name/watched` (`204`, idempotent, audits `lecture.finished` once).
  - `POST /api/child/books/:bookId/items/:name/sessions` (`201 { id }`), `PATCH /api/child/study-sessions/:id` (`204`, monotonic clamped to DB elapsed seconds, no audit).
- **Shared files**: `GET /api/books/:bookId/items/:name/files/*path?v=<sha256>` (parent who acquired OR assigned child; checks `v`, rejects traversal and `item.yaml` with `404`, sets immutable `Cache-Control`).
- **Logging**: `answers` added to Pino `REDACTED_PATHS` at any depth.
- **Test support**: `RunningApp.storage` in `apps/api/test/support/families.ts`; `apps/api/test/support/lessons.ts` (`asChild`, `loadLessonFixtures`, `setupAssignedLessonHousehold`, route builders, `itemHashOf`, `studyRecordCounts`).

## Unit 17 — Content records, publish, delete-records & narration CLIs (`2f24f27`)

### `RECORDS_ITEMS` JSON contract (`@thinklet/contracts` `recordsItemsSchema`)
- Passed as the `items` input to `.github/workflows/content-records.yml` (`RECORDS_ITEMS`):
  `{ workflows: Record<name, { from, to }>, books: [{ id, items: [{ name, kind, workflow, parts? }] }] }`.
- Every item's `workflow` must exist in `workflows`; required for both `check` and `delete`.

### Backend `task records` (`apps/api/src/records.ts`, `RecordsModule`, `LessonRecordsModule`)
- Minimal NestJS context (`DatabaseModule` + `AuditModule` only; reads `MIGRATION_DATABASE_URL` else `DATABASE_URL`).
- `pnpm exec task records -- check`: logs workflow `grades` hints (`formatGradeNotice`), lists removed items/parts with distinct child counts (`findMissingRecordsFromAllowed`), exits `1` if orphaned child records exist.
- `pnpm exec task records -- delete`: deletes only orphaned rows in `practice_results`, `lecture_views`, `study_sessions` in one transaction and writes `lesson.records_deleted` audit events (`actor_kind: 'system'`, `target_kind: 'item'`, `target_id: '<bookId>/<item>'`, `details: { children, parts? }`).

### Content publish & delete-records CLIs (`tools/bin/publish-content.ts`, `tools/bin/delete-records.ts`, `tools/src/publish-content.ts`)
- Credentials file: uncommitted `.env.publish.<target>` at repo root (`S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`; overrideable via `CONTENT_PUBLISH_ENV_FILE`).
- `pnpm exec task publish-content -- <target>`: refuses if `content/` is dirty, runs `task content`, triggers & watches `content-records.yml` (`action=check`), mirrors `content/` to S3 (uploads new/changed first, then deletes extras), then triggers & watches `content-import.yml`.
- `pnpm exec task delete-records -- <target>`: verifies clean `content/`, runs `task content`, prompts user to type `<target>` to confirm, then triggers & watches `content-records.yml` (`action=delete`, `items=<JSON>`).

### Narration recording CLI (`tools/bin/narrate.ts`, `tools/src/narration.ts`)
- `pnpm exec task narrate [-- <book> [<item>] | <book>/<item>]`: resolves `{ shared: ... }`, finds narration folders & lines via `@thinklet/engine`, records only missing/changed lines via `uvx --python 3.12 edge-tts==7.3.1 --voice zh-CN-XiaoxiaoNeural`, reuses moved hashes, cleans stale `.mp3`s, and writes `manifest.json`.

## Unit 18 — Parent book page, shared `unit-progress`, component credits, and library withdrawal confirmation (`4c3852e`)

- **Shared `UnitProgress`** (`apps/web/src/app/shared/ui/unit-progress.ts`, selector `app-unit-progress`, display-only):
  - Inputs: `units: readonly BookContentsUnit[]` (required), `size: 'parent' | 'child'` (default `'parent'`), `locked: boolean` (default `false`), `showProgress: boolean` (default `true`), `note: string | null` (default `null`), `itemLink: ((item: BookContentsItem) => readonly string[] | string | null) | null` (default `null`).
  - Output: `itemPicked: OutputEmitterRef<BookContentsItem>` (renders `<button type="button">` tiles when unlocked and `itemLink` is null or returns null).
  - Lectures fill green when `watched === true`; practices fill proportionally (`right / total * 100%`) with `x/y` counter.
- **Component credits** (`apps/web/src/app/shared/lesson/credits.ts`, `ComponentRegistry.manifestsFor` in `engine/registry.ts`): `readComponentCredits(components, '/lesson/components/')` fetches manifests, follows `needs`, and deduplicates `credit` strings. Wrap in `PendingTasks.add()` when called during initial page load.
- **Dialogs**: `WithdrawReadersDialog` (`shared/ui/withdraw-readers-dialog.ts`) confirms before withdrawing readers with `hasRecords === true`; `ReadersDialog` gains `mode: 'manage' | 'add'`.
- **Book page & API**: `FamilyBooks.contents(familyId, bookId, childId?)` calls `GET /api/families/:familyId/books/:bookId/contents`; `BookPage` switches children via radio pills and links unlocked tiles to `/books/:bookId/items/:itemName`.
- **Test helpers** (`apps/web/src/testing/library.ts`, `apps/web/src/testing/child-books.ts`): `SUBJECTS` has `music`, `FakeLibrary` includes `ABRSM_BOOK_ID = 'abrsm-theory-grade-5'` with 5 compact synthetic units & per-child records (`hasRecords`), serves `GET .../contents`; `XIAOMI_SHELF` starts with `[ABRSM_BOOK_ID, true]`.

## Unit 19 — Child book contents page, child home card links, and `PartCardHost` (`3fd9865`)

- **Route & navigation**:
  - `/child/books/:bookId` (`ChildBook` in `apps/web/src/app/features/child/child-book.ts`, guarded by `requireChild`, document title `<book.title> - 好奇星球`).
  - `MyBooks` links each child home book card to `/child/books/:bookId`.
  - Clicking a lecture or an unsubmitted practice (`submitted: false`) navigates directly to `/child/books/:bookId/items/:name`; clicking a submitted practice (`submitted: true`) opens `PartCardHost` and picking a part navigates to `/child/books/:bookId/items/:name?part=<tag>`.
  - `PUT /api/child/books/:bookId/opened` is called once per book opening. `404 book_not_found` opens bare dialog `这本书不在你的书里了` → `/child/home`.
- **`ChildBooks`** (`apps/web/src/app/features/child/child-books.ts`): exports `childBookPath(bookId, suffix?)`, adds `book(bookId)`, `contents(bookId)`, `markOpened(bookId)`.
- **`PartCardHost`** (`apps/web/src/app/shared/lesson/part-card-host.ts`, selector `app-part-card-host`, display-only): hosts real `part-card` stage component with light styles scoped to `.tl-page-part-card` (leaving dark stage glass untouched for Unit 20); mount outside any transformed ancestor.
- **Shared UI**: `BookObject`, `CoverGlow`, `BOOK_HERO_PILL` moved to `apps/web/src/app/shared/ui/book-hero.ts`; `Dialog` adds `size="bare"`.
- **Test helpers**: `FakeChildShelf` / `stubChildShelf` serve `GET /api/child/books/:bookId`, `PUT .../opened`, and `GET .../contents`; `shownAbovePage()` in `testing/screenshots.ts` detects `.st-layer:not([hidden])`.

## Unit 20 — Lesson Player Host, Child Player & Parent Preview (`849cd1a`)

- **Routes (`apps/web/src/app/app.routes.ts`)**:
  - `/child/books/:bookId/items/:name` (optional `?part=<tag>`, `requireChild`, lazy `ChildPlayer`).
  - `/books/:bookId/items/:name` (`requireParent` + `requireFamily`, lazy `ParentPreview`).
  - Top-level outside `AppShell` so no ancestor has CSS `transform`/`filter`/`perspective`/`will-change: transform`.
- **Player Host (`apps/web/src/app/shared/lesson/player/`)**:
  - `LessonPlayer` (`app-lesson-player`, display/runtime-only, input `viewer: 'child' | 'parent'`), wires `LoadingScreen` (`open` + `cover` + `再试一次`), `ItemPreparations` (`prepare` + 1.5s `ahead`), `createProcess`, `itemComponents`, `scored()`, `setBook()`, `setOffline()`, fullscreen enter/exit. Mute in `feedback-sound` persists across item switches.
  - `lesson-book.ts`: `itemFileAddress` (attaches `?v=<sha256>`), `lessonPageTitle`, `loadVersionedLessonItem` (retries once on stale `404 item_not_found`), `createScopedLessonLoader`.
- **Child Player (`apps/web/src/app/features/child/`)**: `ChildPlayer`, `PracticeSubmissionQueue` (serial offline-aware queue with auto-retry on `online` and `再试一次`), `StudySessionTimer` (foreground-only timer, 60s `PATCH`, `keepalive` `PATCH` on hide/pagehide/switch/destroy), `PUT .../watched` once per lecture.
- **Parent Preview (`apps/web/src/app/features/book/parent-preview.ts`)**: `viewer="parent"` (`预览` pill, locked answers, `看答案`, no `part-card`, zero write requests).
- **`engine/layout.ts`**: rewritten whole (resolving `layout.ts` in `pre-pr-todo.md`); `StageLayout.fit()` re-arranges when viewport crosses `screens` breakpoints.
- **UI labels for E2E (Unit 21)**: `开始`, `换一道题`, `回到书本`, `下一幕`, `上一幕`, `从头再讲一遍`, `关掉提示音`/`打开提示音`, `提交`, `看答案`, `role="radio"` on choice options.

## Unit 21 — E2E lesson journey & deployed asset smoke tests (`5a86c93`)
- **Throwaway E2E environment (`e2e/support/environment.ts`, `e2e/support/web-server.ts`, `apps/api/test/support/lesson-content.ts`)**: uploads `apps/api/test/fixtures/lesson-content/` into SeaweedFS alongside sample covers before `dist/rebuild.js`, and serves `.mp3`/`.wav` static audio with full `WEB_SECURITY_HEADERS` (`media-src 'self' blob:`).
- **Lesson E2E (`e2e/tests/lessons.spec.ts`, `e2e/support/lessons.ts`)**: 3 tests covering AC1, AC4, AC5, AC6, AC7, AC8, AC9, AC10, AC13 — parent acquire/assign/preview (zero writes), child clearing `新` + lecture playback/speed/nav/replay/study-session `POST`+`PATCH`, choice & fill practices (on-screen keypad + physical keyboard + `part-card` + `?part=(b)` redo) and identical parent progress, plus zero third-party requests, no CSS-transformed ancestors on fixed stage layers, zero CSP/console errors, and `axe` on every visited page.
- **Smoke tests (`e2e/tests/library.spec.ts`, `@smoke` `@production-safe`)**:
  1. `GET /lesson/components/catalog.json` & `GET /lesson/components/music/piano/piano.json` serve valid JSON component catalog and FluidR3_GM piano samples (`200`).
  2. Unauthenticated `GET /api/books/abrsm-theory-grade-5/items/nonexistent/files/a.mp3?v=<64-hex>` returns `401 unauthenticated` JSON.
- **Real issues resolved during E2E**: replaced `data:image/svg+xml` grain masks in `score.css` and `teach-paper.css` with same-origin `grain.svg` files (`img-src 'self'` CSP clean); replaced 417-byte dummy fixture `.mp3`s with valid 0.15s silent MP3s; ordered `work` before `bar` in fixture workflow `regions:`.

## Unit 22 — Lesson Authoring Handbook & AGENTS.md Reference (`5bf6888`)

- **Handbook (`apps/web/src/app/shared/lesson/README.md`)**: rewritten whole in Simplified Chinese, verified 100% against actual code, all 35 catalogued components, `packages/contracts`, `packages/engine`, `apps/api`, `tools/`, and `Taskfile.yml`. Covers components, workflows, items, books, themes, reuse/extend/create criteria, `/change` and `/issue next` short templates & checkpoints, and content worktree / narrate / check / publish / delete-records / content-migrations workflows.
- **`AGENTS.md`**: references `apps/web/src/app/shared/lesson/README.md` in the opening paragraph; command table verified against `Taskfile.yml`.
