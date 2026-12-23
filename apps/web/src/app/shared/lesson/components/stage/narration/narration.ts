// Narration: the subtitle band along the bottom of a lecture (stage-glass).
// The teacher's portrait (no name), the line being said as a subtitle with
// a progress line the child can drag to hear part of this line again, and
// the child's buttons for this line only: play and pause, and the speed on
// a vertical slider. Which buttons show is set by the workflow. It never
// steps to another line or scene; the stage's scene buttons do.
//
// The play button: while the line is said it pauses; paused, it goes on;
// once the line is over (the child's turn, or waiting for the next scene)
// it says the line again from its start; on a line that could not play it
// tries again. To hear a line again from its start while it is being said,
// the child drags the progress line to its left end.
//
// The subtitle shows at most two rows of text. A longer line scrolls up one
// row at a time as it is said, so the row being heard stays in view; the
// row that leaves fades at the top edge. A row's height is read from the
// line itself, whose size follows the band's width.
//
// The player tells it which line to say (narrate.say settles when the line
// is over), when it is the child's turn (narrate.turn), and waits while the
// child has paused it (narrate.wait). Dragging the progress line moves
// within the current line only: while the line is still being said the
// lecture waits for it to end; after it ended, the line is heard again from
// there and nothing moves on. A line that cannot play (blocked, broken, not
// started in 8 seconds, taken away by the system) stays on screen and waits
// for the child to press play; it is never skipped. Muted, lines still play
// silently so the lecture keeps its pace.
//
// Its recordings: the input folder is the item's narration folder, whose
// manifest.json names, for each recording file, the path of the value it
// says and its words (decision 0043); the folder's address may carry a
// query, which each file's address keeps. Tiered preparation (decision
// 0049) fetches only manifest.json and the opening line before the stage
// appears (`prepareInitial`), prefetches remaining lines in scene order in
// the background (`prepareBackground`), and awaits a target scene's lines
// on demand (`prepareScene`); `say()` also fetches an uncached line on
// demand if needed, while legacy `prepare()` stays available for demos.
// Each line plays through one HTMLAudioElement, so a slower or faster speed
// keeps the pitch and a phone's silent switch does not mute it. Phones let
// such an element play only after it has played inside a touch, so entry
// clicks (`LessonPlaybackBoot.spares`) and every subsequent gesture ready
// spare elements with a silent clip, and a new band adopts one of those.
//
// Its portrait is its own: teacher.webp beside this script, found from
// where this script is served, unless the input gives another.
//
// Inputs: folder, buttons (pause, rate), portrait, rate, muted.
// Interface: narrate. Commands: narrate.say (a path, or a value),
// narrate.wait, narrate.turn (on), narrate.flag (text or null),
// narrate.pause, narrate.resume, narrate.rate (speed), narrate.mute (on),
// narrate.clear.
// Events: narrate.lineStart {id, replay}, narrate.lineEnd {id},
// narrate.lineFail {id, reason}, narrate.lineRetry {id}, narrate.replay
// {id}, narrate.seek {id, at}, narrate.pause, narrate.resume, narrate.rate
// {value}.
// State: {line}.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  /** A recorded line, measured: its id (the value's path), words, playable address, length and loudness. */
  interface Line {
    id: string;
    text: string;
    url: string;
    duration: number;
    env: number[];
  }

  interface NarrationOptions {
    folder: string;
    portrait: string;
    buttons: string[];
    rate: number;
    muted: boolean;
  }

  /** How a said line settled: its end, another line said over it, or a stop. */
  interface Said {
    id: string;
    by: 'end' | 'cut' | 'stop';
  }

  interface Pending {
    id: string;
    resolve: (said: Said) => void;
  }

  type Reason = 'error' | 'blocked' | 'timeout' | 'interrupted' | 'missing';

  const SCRIPT =
    document.currentScript instanceof HTMLScriptElement ? document.currentScript.src : '';
  const PORTRAIT =
    SCRIPT === ''
      ? '/lesson/components/stage/narration/teacher.webp'
      : new URL('teacher.webp', SCRIPT).href;
  const MANIFEST = 'manifest.json';
  const RATE_MIN = 0.6;
  const RATE_MAX = 1.4;
  const RATE_STEP = 0.05;
  /** A speed this near 1 is 1. */
  const RATE_SNAP = 0.03;
  const SEEK_KEY_S = 2;
  const SEEK_KEYS: Readonly<Partial<Record<string, number>>> = {
    ArrowRight: SEEK_KEY_S,
    ArrowUp: SEEK_KEY_S,
    ArrowLeft: -SEEK_KEY_S,
    ArrowDown: -SEEK_KEY_S,
  };
  const START_TIMEOUT_MS = 8000;
  const ENV_STEP_S = 0.04;
  const INTERRUPT_CHECK_MS = 300;
  const FADE_OUT_MS = 340;
  const FLAG_MS = 350;
  const LINE_HEIGHT = 1.55;
  const ROWS = 2;
  const SPARE = 2;
  const ICONS = {
    play: '<path d="M8.5 5.6v12.8l10-6.4z"/>',
    pause:
      '<rect x="6.8" y="5.6" width="3.6" height="12.8" rx="1"/><rect x="13.6" y="5.6" width="3.6" height="12.8" rx="1"/>',
    muted:
      '<path d="M4 9.5h3l4-3.5v12l-4-3.5H4z" fill="currentColor" stroke="none"/><path d="M15 9.2l5 5.6M20 9.2l-5 5.6" fill="none" stroke="currentColor" stroke-width="2"/>',
  };

  const clamp01 = (fraction: number): number => Math.max(0, Math.min(1, fraction));
  const rateText = (rate: number): string => `${Math.round(rate * 100) / 100}×`;
  const clampRate = (rate: number): number => {
    let held = Math.round(Math.min(RATE_MAX, Math.max(RATE_MIN, rate)) / RATE_STEP) * RATE_STEP;
    if (Math.abs(held - 1) < RATE_SNAP) held = 1;
    return Math.round(held * 100) / 100;
  };

  // ---------- recordings ----------

  interface ManifestEntry {
    readonly file: string;
    readonly path: string;
    readonly text: string;
  }

  interface FolderManifest {
    readonly entries: readonly ManifestEntry[];
    readonly byId: ReadonlyMap<string, ManifestEntry>;
  }

  interface Inflight<T> {
    readonly controller: AbortController;
    readonly promise: Promise<T>;
    waiters: number;
  }

  interface FolderStore {
    manifest: Inflight<FolderManifest> | null;
    resolvedManifest: FolderManifest | null;
    readonly lines: Map<string, Line>;
    readonly inflight: Map<string, Inflight<Line>>;
  }

  /** Per-folder incremental cache shared across preparation hooks and Narration instances. */
  const stores = new Map<string, FolderStore>();
  let decoder: OfflineAudioContext | null = null;
  /** Audio elements that have played inside a gesture, for bands made later. */
  const spare: HTMLAudioElement[] = [];
  let silent = '';

  const abortError = (signal?: AbortSignal): Error =>
    signal?.reason instanceof Error ? signal.reason : new DOMException('Aborted', 'AbortError');

  const isAborted = (signal: AbortSignal): boolean => signal.aborted;

  const throwIfAborted = (signal: AbortSignal): void => {
    if (signal.aborted) throw abortError(signal);
  };

  const getDecoder = (): OfflineAudioContext => {
    decoder ??= new OfflineAudioContext(1, 2, 44100);
    return decoder;
  };

  const storeOf = (folder: string): FolderStore => {
    let store = stores.get(folder);
    if (store === undefined) {
      store = {
        manifest: null,
        resolvedManifest: null,
        lines: new Map(),
        inflight: new Map(),
      };
      stores.set(folder, store);
    }
    return store;
  };

  const existingStore = (folder: string): FolderStore | undefined =>
    folder === '' ? undefined : stores.get(folder);

  /** Joins a shared abortable operation; evicts and aborts only if all waiters abort. */
  const joinInflight = <T>(
    inflight: Inflight<T>,
    signal?: AbortSignal,
    onEvict?: () => void,
  ): Promise<T> => {
    if (signal?.aborted) return Promise.reject(abortError(signal));
    inflight.waiters += 1;
    let active = true;
    const leave = (): void => {
      if (!active) return;
      active = false;
      inflight.waiters = Math.max(0, inflight.waiters - 1);
    };
    if (signal === undefined) return inflight.promise.finally(leave);
    const aborted = new Promise<never>((_resolve, reject) => {
      const onAbort = (): void => {
        leave();
        if (inflight.waiters === 0) {
          onEvict?.();
          inflight.controller.abort(abortError(signal));
        }
        reject(abortError(signal));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      const detach = (): void => {
        signal.removeEventListener('abort', onAbort);
        leave();
      };
      inflight.promise.then(detach, detach);
    });
    return Promise.race([inflight.promise, aborted]);
  };

  /** Adopts a pre-warmed audio element from the entry-gesture handoff or local spare pool. */
  const takeAudio = (): HTMLAudioElement =>
    globalThis.LessonPlaybackBoot?.spares.shift() ?? spare.shift() ?? new Audio();

  /** A twentieth of a second of silence, as a WAV clip. */
  const silentUrl = (): string => {
    if (silent !== '') return silent;
    const samples = 400;
    const view = new DataView(new ArrayBuffer(44 + samples * 2));
    const text = (at: number, words: string): void => {
      for (let index = 0; index < words.length; index += 1) {
        view.setUint8(at + index, words.charCodeAt(index));
      }
    };
    text(0, 'RIFF');
    view.setUint32(4, 36 + samples * 2, true);
    text(8, 'WAVEfmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, 8000, true);
    view.setUint32(28, 16000, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    text(36, 'data');
    view.setUint32(40, samples * 2, true);
    silent = URL.createObjectURL(new Blob([view.buffer], { type: 'audio/wav' }));
    return silent;
  };

  /** Keeps SPARE audio elements that have played inside a gesture. */
  const ready = (): void => {
    while (spare.length < SPARE) {
      const audio = new Audio();
      audio.preload = 'auto';
      audio.src = silentUrl();
      spare.push(audio);
      audio.play().then(
        () => {
          if (spare.includes(audio)) audio.pause();
        },
        () => {
          if (spare.includes(audio)) spare.splice(spare.indexOf(audio), 1);
        },
      );
    }
  };

  const NARRATION_LISTENERS = Symbol.for('thinklet.narration.listeners');
  const narrationGlobals = globalThis as Record<symbol, unknown>;
  if (!narrationGlobals[NARRATION_LISTENERS]) {
    narrationGlobals[NARRATION_LISTENERS] = true;
    for (const type of ['pointerup', 'touchend', 'click', 'keydown']) {
      document.addEventListener(type, ready, { capture: true, passive: true });
    }
  }

  /** Loudness every ENV_STEP_S seconds, from 0 to 1, scaled so the loud parts of the line reach about 1. */
  const envelope = (buffer: AudioBuffer): number[] => {
    const data = buffer.getChannelData(0);
    const step = Math.max(1, Math.round(buffer.sampleRate * ENV_STEP_S));
    const levels: number[] = [];
    for (let start = 0; start < data.length; start += step) {
      const end = Math.min(data.length, start + step);
      let sum = 0;
      for (let at = start; at < end; at += 1) sum += (data[at] ?? 0) ** 2;
      levels.push(Math.sqrt(sum / (end - start)));
    }
    const sorted = [...levels].sort((a, b) => a - b);
    const top = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
    return levels.map((level) => (top < 1e-4 ? 0 : Math.min(1, level / top)));
  };

  /** A file's address in a folder, keeping the folder's query. */
  const fileUrl = (folder: string, file: string): string => {
    const url = new URL(folder, document.baseURI);
    url.pathname = `${url.pathname.replace(/\/?$/, '/')}${file}`;
    return url.href;
  };

  const download = async (url: string, signal?: AbortSignal): Promise<Response> => {
    const response = await fetch(url, signal === undefined ? undefined : { signal });
    if (!response.ok) throw new Error(`旁白 ${url} 没有加载出来（${response.status}）`);
    return response;
  };

  /** Fetches and parses a folder's `manifest.json` once; clears on failure or abort so retries work. */
  const ensureManifest = (folder: string, signal?: AbortSignal): Promise<FolderManifest> => {
    if (signal?.aborted) return Promise.reject(abortError(signal));
    const store = storeOf(folder);
    if (store.resolvedManifest !== null) return Promise.resolve(store.resolvedManifest);
    if (store.manifest === null || store.manifest.controller.signal.aborted) {
      const controller = new AbortController();
      const promise = (async (): Promise<FolderManifest> => {
        const response = await download(fileUrl(folder, MANIFEST), controller.signal);
        const raw = (await response.json()) as Record<string, { path: string; text: string }>;
        if (controller.signal.aborted) throw abortError(controller.signal);
        const entries: ManifestEntry[] = Object.entries(raw).map(([file, entry]) => ({
          file,
          path: entry.path,
          text: entry.text,
        }));
        const manifest: FolderManifest = {
          entries,
          byId: new Map(entries.map((entry) => [entry.path, entry])),
        };
        store.resolvedManifest = manifest;
        return manifest;
      })();
      const inflight: Inflight<FolderManifest> = { controller, promise, waiters: 0 };
      store.manifest = inflight;
      const cleanup = (): void => {
        if (store.manifest === inflight) store.manifest = null;
      };
      promise.then(cleanup, cleanup);
    }
    const current = store.manifest;
    return joinInflight(current, signal, () => {
      if (store.manifest === current) store.manifest = null;
    });
  };

  /** Downloads and decodes one recording, aborting before creating a blob URL if cancelled. */
  const measureEntry = async (
    folder: string,
    entry: ManifestEntry,
    signal: AbortSignal,
  ): Promise<Line> => {
    const response = await download(fileUrl(folder, entry.file), signal);
    const bytes = await response.arrayBuffer();
    throwIfAborted(signal);
    const type = response.headers.get('Content-Type') ?? '';
    const buffer = await getDecoder().decodeAudioData(bytes.slice(0));
    throwIfAborted(signal);
    const playable = URL.createObjectURL(new Blob([bytes], { type }));
    return {
      id: entry.path,
      text: entry.text,
      url: playable,
      duration: buffer.duration,
      env: envelope(buffer),
    };
  };

  /** Downloads and caches a single line by id, deduplicating concurrent callers and cleaning up on abort/error. */
  const ensureLine = async (
    folder: string,
    lineId: string,
    signal?: AbortSignal,
  ): Promise<Line> => {
    if (signal?.aborted) throw abortError(signal);
    const store = storeOf(folder);
    const cached = store.lines.get(lineId);
    if (cached !== undefined) return cached;
    const manifest = await ensureManifest(folder, signal);
    if (signal !== undefined) throwIfAborted(signal);
    const cachedAfterManifest = store.lines.get(lineId);
    if (cachedAfterManifest !== undefined) return cachedAfterManifest;
    const entry = manifest.byId.get(lineId);
    if (entry === undefined) throw new Error(`旁白 ${lineId} 不在清单里`);
    let inflight = store.inflight.get(lineId);
    if (inflight === undefined || inflight.controller.signal.aborted) {
      const controller = new AbortController();
      const promise = measureEntry(folder, entry, controller.signal).then((line) => {
        const existing = store.lines.get(lineId);
        if (existing !== undefined) {
          URL.revokeObjectURL(line.url);
          return existing;
        }
        store.lines.set(lineId, line);
        return line;
      });
      inflight = { controller, promise, waiters: 0 };
      store.inflight.set(lineId, inflight);
      const created = inflight;
      const cleanup = (): void => {
        if (store.inflight.get(lineId) === created) store.inflight.delete(lineId);
      };
      promise.then(cleanup, cleanup);
    }
    const current = inflight;
    return joinInflight(current, signal, () => {
      if (store.inflight.get(lineId) === current) store.inflight.delete(lineId);
    });
  };

  /** Extracts distinct manifest line IDs referenced by `scene.calls` in playback order. */
  const lineIdsForScene = (manifest: FolderManifest, scene: LessonScenePlan): string[] => {
    const ids: string[] = [];
    const seen = new Set<string>();
    for (const step of scene.calls) {
      const id =
        typeof step.ref === 'string' && manifest.byId.has(step.ref)
          ? step.ref
          : typeof step.value === 'string' && manifest.byId.has(step.value)
            ? step.value
            : null;
      if (id !== null && !seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }
    return ids;
  };

  /** Finds the first line ID needed at opening: scene 0's first line, else first matching scene or manifest entry. */
  const openingLineId = (
    manifest: FolderManifest,
    scenes: readonly LessonScenePlan[],
  ): string | null => {
    for (const scene of scenes) {
      const first = lineIdsForScene(manifest, scene).at(0);
      if (first !== undefined) return first;
    }
    return manifest.entries.at(0)?.path ?? null;
  };

  /** Orders all manifest line IDs by `scenes` playback order, followed by any remaining manifest entries. */
  const orderedLineIds = (
    manifest: FolderManifest,
    scenes: readonly LessonScenePlan[],
  ): string[] => {
    const ordered: string[] = [];
    const seen = new Set<string>();
    const push = (id: string): void => {
      if (seen.has(id)) return;
      seen.add(id);
      ordered.push(id);
    };
    for (const scene of scenes) {
      for (const id of lineIdsForScene(manifest, scene)) push(id);
    }
    for (const entry of manifest.entries) push(entry.path);
    return ordered;
  };

  const folderOf = (input: unknown): string =>
    StageGlass.text((input as { folder?: unknown } | null | undefined)?.folder);

  /** Legacy full-folder preparation for demos; revokes newly created blob URLs on partial failure. */
  const prepare = async (input: unknown, progress: LessonProgress): Promise<void> => {
    const folder = folderOf(input);
    if (folder === '') return;
    const manifest = await ensureManifest(folder);
    const store = storeOf(folder);
    const entries = manifest.entries;
    if (entries.length === 0 || entries.every((entry) => store.lines.has(entry.path))) return;
    const created: string[] = [];
    let failed = false;
    let done = 0;
    try {
      await Promise.all(
        entries.map(async (entry) => {
          const hadLine = store.lines.has(entry.path);
          const line = await ensureLine(folder, entry.path);
          if (failed) {
            if (!hadLine) {
              store.lines.delete(line.id);
              URL.revokeObjectURL(line.url);
            }
            return;
          }
          if (!hadLine) created.push(line.id);
          done += 1;
          progress(done / entries.length, `旁白 ${done} / ${entries.length}`);
        }),
      );
    } catch (error) {
      failed = true;
      for (const id of created) {
        const line = store.lines.get(id);
        if (line !== undefined) URL.revokeObjectURL(line.url);
        store.lines.delete(id);
      }
      throw error;
    }
  };

  /** Opening hook: loads `manifest.json` and only the opening scene's first line. */
  const prepareInitial = async (
    input: unknown,
    progress: LessonProgress,
    context: LessonPrepareContext,
  ): Promise<void> => {
    const folder = folderOf(input);
    if (folder === '') return;
    const manifest = await ensureManifest(folder, context.signal);
    const firstId = openingLineId(manifest, context.scenes);
    if (firstId === null) {
      progress(1, '');
      return;
    }
    await ensureLine(folder, firstId, context.signal);
    progress(1, '旁白 1 / 1');
  };

  /** Background hook: prefetches remaining lines in scene order, ignoring single-line errors. */
  const prepareBackground = async (
    input: unknown,
    progress: LessonProgress,
    context: LessonPrepareContext,
  ): Promise<void> => {
    const folder = folderOf(input);
    if (folder === '' || context.signal.aborted) return;
    let manifest: FolderManifest;
    try {
      manifest = await ensureManifest(folder, context.signal);
    } catch {
      return;
    }
    const ids = orderedLineIds(manifest, context.scenes);
    let done = 0;
    for (const id of ids) {
      if (isAborted(context.signal)) return;
      try {
        await ensureLine(folder, id, context.signal);
      } catch {
        if (isAborted(context.signal)) return;
      }
      done += 1;
      progress(done / ids.length, `旁白 ${done} / ${ids.length}`);
    }
  };

  /** Scene hook: prioritizes and awaits every line used by `scene`, propagating errors for retry. */
  const prepareScene = async (
    input: unknown,
    scene: LessonScenePlan,
    progress: LessonProgress,
    context: LessonPrepareContext,
  ): Promise<void> => {
    const folder = folderOf(input);
    if (folder === '') return;
    const manifest = await ensureManifest(folder, context.signal);
    const ids = lineIdsForScene(manifest, scene);
    if (ids.length === 0) {
      progress(1, '');
      return;
    }
    let done = 0;
    await Promise.all(
      ids.map(async (id) => {
        await ensureLine(folder, id, context.signal);
        done += 1;
        progress(done / ids.length, `旁白 ${done} / ${ids.length}`);
      }),
    );
  };

  const optionsOf = (input: unknown): NarrationOptions => {
    const given = (input ?? {}) as Record<string, unknown>;
    const buttons = given['buttons'];
    return {
      folder: folderOf(input),
      portrait: StageGlass.text(given['portrait']),
      buttons: Array.isArray(buttons)
        ? buttons.map((button) => StageGlass.text(button))
        : ['pause', 'rate'],
      rate: typeof given['rate'] === 'number' ? given['rate'] : 1,
      muted: given['muted'] === true,
    };
  };

  /** The words of a value said with no recording: a text, or a line's text. */
  const wordsOf = (value: unknown): string =>
    typeof value === 'string'
      ? value
      : StageGlass.text((value as { text?: unknown } | null | undefined)?.text);

  // ---------- the parts of the band ----------

  /** The subtitle: two rows of the line being said, scrolled to the row being heard. */
  class Subtitle {
    readonly box = StageGlass.element('div', 'st-nb-lines st-still');
    private row = -1;
    private shown = 0;

    constructor() {
      this.box.setAttribute('aria-live', 'polite');
    }

    fit(): void {
      this.box.classList.add('st-still');
      this.box.style.height = `${Math.ceil(this.rowHeight() * ROWS)}px`;
      this.row = -1;
      this.roll(this.shown);
    }

    /** Keeps the row being heard, by the share of the line said, in the two rows shown. */
    roll(fraction: number): void {
      this.shown = fraction;
      const line = this.current();
      if (line === null) return;
      const height = this.rowHeight();
      const rows = Math.max(1, Math.round(line.offsetHeight / height));
      const heard = Math.floor(clamp01(fraction) * rows) - (ROWS - 1);
      const row = rows <= ROWS ? 0 : Math.max(0, Math.min(rows - ROWS, heard));
      if (row === this.row) return;
      this.row = row;
      line.style.transform = row === 0 ? '' : `translateY(${(-row * height).toFixed(1)}px)`;
      this.box.classList.toggle('st-nb-rolled', row > 0);
    }

    /** Shows a line's words; animated, the old one rises away and the new one comes up. */
    show(text: string, animated: boolean): void {
      if (this.current()?.textContent === text) return;
      const old = [...this.box.querySelectorAll('.st-nb-line')];
      const line = StageGlass.element('p', 'st-nb-line', text);
      this.box.append(line);
      this.row = -1;
      this.box.classList.remove('st-nb-rolled', 'st-still');
      const moving = animated && !StageGlass.still();
      for (const gone of old) this.leave(gone, moving);
      line.classList.toggle('st-nb-enter', moving);
      this.box.style.height = `${Math.ceil(this.rowHeight() * ROWS)}px`;
      this.roll(0);
    }

    private leave(line: Element, moving: boolean): void {
      if (!moving) {
        line.remove();
        return;
      }
      line.classList.remove('st-nb-enter');
      line.classList.add('st-nb-leave');
      setTimeout(() => {
        line.remove();
      }, FADE_OUT_MS);
    }

    /** The line on screen. */
    private current(): HTMLElement | null {
      const lines = [...this.box.querySelectorAll<HTMLElement>('.st-nb-line:not(.st-nb-leave)')];
      return lines.at(-1) ?? null;
    }

    /** One row, read from the line shown; before any line, from the band's own font size. */
    private rowHeight(): number {
      const line = this.current();
      const height = line === null ? NaN : parseFloat(getComputedStyle(line).lineHeight);
      if (height > 0) return height;
      return parseFloat(getComputedStyle(this.box).fontSize || '17') * LINE_HEIGHT;
    }
  }

  /** The progress line: where the line is, and where the child drags it to. */
  class Seek {
    readonly root = StageGlass.element('div', 'st-nb-seek');
    private readonly track = StageGlass.element('div', 'st-nb-track');
    private readonly bar = StageGlass.element('i', 'st-nb-fill');
    private readonly knob = StageGlass.element('i', 'st-nb-knob');
    dragging = false;

    constructor(
      private readonly shown: (fraction: number) => void,
      private readonly chosen: (fraction: number) => void,
      private readonly stepped: (seconds: number) => void,
    ) {
      this.root.setAttribute('role', 'slider');
      this.root.tabIndex = 0;
      this.root.setAttribute('aria-label', '这一句播到哪里');
      this.root.setAttribute('aria-valuemin', '0');
      this.root.setAttribute('aria-valuemax', '100');
      this.track.append(this.bar);
      this.root.append(this.track, this.knob);
      this.listen();
    }

    fill(fraction: number): void {
      const share = clamp01(fraction);
      this.bar.style.transform = `scaleX(${share.toFixed(4)})`;
      this.knob.style.left = `${(share * 100).toFixed(2)}%`;
      this.root.setAttribute('aria-valuenow', String(Math.round(share * 100)));
      this.shown(share);
    }

    private at(x: number): number {
      const box = this.track.getBoundingClientRect();
      return clamp01((x - box.left) / box.width);
    }

    /** Pressing or dragging shows where the line will play from; letting go plays it from there; arrows move two seconds. */
    private listen(): void {
      this.root.addEventListener('pointerdown', (event) => {
        this.dragging = true;
        this.root.classList.add('st-nb-drag');
        this.root.setPointerCapture(event.pointerId);
        this.fill(this.at(event.clientX));
        event.preventDefault();
      });
      this.root.addEventListener('pointermove', (event) => {
        if (this.dragging) this.fill(this.at(event.clientX));
      });
      this.root.addEventListener('pointerup', (event) => {
        if (!this.dragging) return;
        this.end();
        this.chosen(this.at(event.clientX));
      });
      this.root.addEventListener('pointercancel', () => {
        this.end();
      });
      this.root.addEventListener('keydown', (event) => {
        const seconds = SEEK_KEYS[event.key];
        if (seconds === undefined) return;
        event.preventDefault();
        this.stepped(seconds);
      });
    }

    private end(): void {
      this.dragging = false;
      this.root.classList.remove('st-nb-drag');
    }
  }

  /** The speed: a button with its number and a popup with a vertical slider, top faster. */
  class Speed {
    readonly root = StageGlass.element('div', 'st-nb-ratebox');
    readonly button = StageGlass.element('button', 'st-btn st-nb-rate');
    private readonly number = StageGlass.element('b');
    private readonly pop = StageGlass.element('div', 'st-nb-pop st-glass');
    private readonly slider = StageGlass.element('div', 'st-nb-slider');
    private readonly fill = StageGlass.element('i', 'st-nb-railfill');
    private readonly thumb = StageGlass.element('i', 'st-nb-thumb');
    private readonly value = StageGlass.element('b', 'st-nb-value');
    private shown = false;

    constructor(
      host: HTMLElement,
      private readonly current: () => number,
      private readonly chosen: (rate: number) => void,
    ) {
      this.build();
      this.listen();
      StageGlass.listen(host, document, 'pointerdown', (event) => {
        if (this.shown && !this.root.contains(event.target as Node)) this.open(false);
      });
      StageGlass.listen(host, document, 'keydown', (event) => {
        if (event.key !== 'Escape' || !this.shown) return;
        this.open(false);
        this.button.focus();
      });
    }

    open(on: boolean): void {
      this.shown = on;
      this.pop.hidden = !on;
      this.button.setAttribute('aria-expanded', String(on));
      if (on) this.slider.focus({ preventScroll: true });
    }

    draw(rate: number): void {
      const words = rateText(rate);
      const share = (rate - RATE_MIN) / (RATE_MAX - RATE_MIN);
      this.number.textContent = words;
      this.button.setAttribute('aria-label', `语速 ${words}`);
      this.thumb.style.top = `calc(10px + (100% - 20px) * ${(1 - share).toFixed(4)})`;
      this.fill.style.height = `${(share * 100).toFixed(2)}%`;
      this.value.textContent = words;
      this.slider.setAttribute('aria-valuenow', String(rate));
      this.slider.setAttribute('aria-valuetext', words);
    }

    private build(): void {
      this.button.type = 'button';
      this.button.setAttribute('aria-haspopup', 'true');
      this.button.setAttribute('aria-expanded', 'false');
      this.button.append(this.number);
      this.pop.hidden = true;
      this.slider.setAttribute('role', 'slider');
      this.slider.tabIndex = 0;
      this.slider.setAttribute('aria-orientation', 'vertical');
      this.slider.setAttribute('aria-label', '语速');
      this.slider.setAttribute('aria-valuemin', String(RATE_MIN));
      this.slider.setAttribute('aria-valuemax', String(RATE_MAX));
      const rail = StageGlass.element('i', 'st-nb-rail');
      rail.append(this.fill);
      const normal = StageGlass.element('i', 'st-nb-normal');
      const usual = 1 - (1 - RATE_MIN) / (RATE_MAX - RATE_MIN);
      normal.style.top = `calc(10px + (100% - 20px) * ${usual.toFixed(4)})`;
      this.slider.append(rail, normal, this.thumb);
      this.pop.append(this.slider, this.value);
      this.root.append(this.button, this.pop);
    }

    private at(y: number): number {
      const box = this.slider.getBoundingClientRect();
      const share = 1 - clamp01((y - box.top - 10) / (box.height - 20));
      return RATE_MIN + share * (RATE_MAX - RATE_MIN);
    }

    private keyed(key: string): number | undefined {
      const keys: Readonly<Partial<Record<string, number>>> = {
        ArrowUp: this.current() + RATE_STEP,
        ArrowRight: this.current() + RATE_STEP,
        ArrowDown: this.current() - RATE_STEP,
        ArrowLeft: this.current() - RATE_STEP,
        Home: RATE_MIN,
        End: RATE_MAX,
      };
      return keys[key];
    }

    /** Dragging, tapping the rail and the arrow keys all set the speed at once. */
    private listen(): void {
      let dragging = false;
      this.button.addEventListener('click', () => {
        this.open(!this.shown);
      });
      this.slider.addEventListener('pointerdown', (event) => {
        dragging = true;
        this.slider.setPointerCapture(event.pointerId);
        this.chosen(this.at(event.clientY));
        event.preventDefault();
      });
      this.slider.addEventListener('pointermove', (event) => {
        if (dragging) this.chosen(this.at(event.clientY));
      });
      for (const type of ['pointerup', 'pointercancel'] as const) {
        this.slider.addEventListener(type, () => {
          dragging = false;
        });
      }
      this.slider.addEventListener('keydown', (event) => {
        const rate = this.keyed(event.key);
        if (rate === undefined) return;
        event.preventDefault();
        this.chosen(rate);
      });
    }
  }

  // ---------- the band ----------

  class Narration extends LessonComponents.Base implements LessonComponentInstance {
    private readonly options: NarrationOptions;
    /** The words of values said that have no recording, by what was said. */
    private readonly texts = new Map<string, string>();
    private readonly root = StageGlass.element('div', 'st-nb');
    private readonly face = StageGlass.element('div', 'st-nb-face');
    private readonly flagged = StageGlass.element('span', 'st-nb-flag');
    private readonly muteTag = StageGlass.element('span', 'st-nb-mute');
    private readonly subtitle = new Subtitle();
    private readonly seek: Seek;
    private readonly speed: Speed | null = null;
    private readonly main: HTMLButtonElement | null = null;
    private readonly audio: HTMLAudioElement;
    private current: string | null = null;
    private last: string | null = null;
    private pending: Pending | null = null;
    private failed: { id: string; reason: Reason } | null = null;
    private active = false;
    private started = false;
    private deferred = false;
    private paused = false;
    private turnOn = false;
    private flagText: string | null = null;
    private rateValue: number;
    private muted: boolean;
    private waiters: Array<() => void> = [];
    private token = 0;
    private fetchController: AbortController | null = null;
    private timer: ReturnType<typeof setTimeout> | undefined;
    private frame = 0;
    private level = 0;
    private source = '';

    constructor(host: HTMLElement, input: unknown) {
      super();
      StageGlass.ui(host);
      this.options = optionsOf(input);
      this.rateValue = clampRate(this.options.rate);
      this.muted = this.options.muted;
      this.seek = new Seek(
        (share) => {
          this.subtitle.roll(share);
        },
        (share) => {
          this.seekTo(share, true);
        },
        (seconds) => {
          this.step(seconds);
        },
      );
      if (this.options.buttons.includes('rate')) {
        this.speed = new Speed(
          host,
          () => this.rateValue,
          (rate) => {
            this.chooseRate(rate);
          },
        );
      }
      if (this.options.buttons.includes('pause')) {
        this.main = StageGlass.element('button', 'st-btn st-nb-main');
      }
      this.audio = takeAudio();
      this.audio.pause();
      this.audio.preload = 'auto';
      this.audio.preservesPitch = true;
      this.build(host);
      this.listenAudio();
      this.render(true);
    }

    call(name: string, value?: unknown): unknown {
      switch (name) {
        case 'narrate.say':
          return this.say(value);
        case 'narrate.wait':
          return this.whenRunning();
        case 'narrate.turn':
          this.turnOn = value === true;
          break;
        case 'narrate.flag':
          this.flagText = StageGlass.text(value) || null;
          break;
        default:
          this.command(name, value);
      }
      this.render(false);
      return undefined;
    }

    override getState(): { line: string | null } {
      return { line: this.current };
    }

    /** Shows a line as said, with nothing playing and nothing moving. */
    override setState(state: unknown): void {
      const line = (state as { line?: unknown } | null | undefined)?.line;
      this.halt();
      this.settle('stop');
      this.current = typeof line === 'string' ? line : null;
      this.last = this.current;
      this.turnOn = false;
      this.flagText = null;
      this.subtitle.show(this.textOf(this.current), false);
      const hasLine = this.line() !== null || this.manifestText(this.current) !== null;
      this.seek.fill(hasLine ? 1 : 0);
      this.render(true);
    }

    override stop(): void {
      this.halt();
      this.settle('stop');
      this.render(false);
    }

    private command(name: string, value: unknown): void {
      switch (name) {
        case 'narrate.pause':
          this.pause();
          return;
        case 'narrate.resume':
          this.resume();
          return;
        case 'narrate.rate':
          this.rate(typeof value === 'number' ? value : 1);
          return;
        case 'narrate.mute':
          this.muted = value === true;
          this.audio.muted = this.muted;
          return;
        case 'narrate.clear':
          this.clear();
          return;
      }
      throw new Error(`narration: ${name}`);
    }

    private fire(type: string, detail: Record<string, unknown> = {}): void {
      this.emit({ ...detail, name: `narrate.${type}` });
    }

    private build(host: HTMLElement): void {
      this.root.setAttribute('role', 'region');
      this.root.setAttribute('aria-label', '老师的话');
      const portrait = StageGlass.element('img');
      portrait.alt = '老师';
      portrait.draggable = false;
      portrait.src = this.options.portrait || PORTRAIT;
      this.face.append(portrait);
      const meta = StageGlass.element('div', 'st-nb-meta');
      StageGlass.drawing(this.muteTag, ICONS.muted);
      this.muteTag.append('静音，看字幕');
      meta.append(this.flagged, this.muteTag);
      const buttons = StageGlass.element('div', 'st-nb-ctl');
      if (this.main !== null) {
        this.main.type = 'button';
        this.main.append(StageGlass.element('i', 'st-nb-disc'));
        this.main.addEventListener('click', () => {
          this.press();
        });
        buttons.append(this.main);
      }
      if (this.speed !== null) buttons.append(this.speed.root);
      const body = StageGlass.element('div', 'st-nb-body st-glass');
      body.append(this.face, meta, this.subtitle.box, this.seek.root, buttons);
      this.root.append(body);
      host.append(this.root);
      let width = 0;
      new ResizeObserver(() => {
        const now = this.root.getBoundingClientRect().width;
        if (now === width) return;
        width = now;
        this.subtitle.fit();
      }).observe(this.root);
      this.subtitle.fit();
    }

    private listenAudio(): void {
      const audio = this.audio;
      const mine = (): boolean => this.active && audio.getAttribute('src') === this.source;
      audio.addEventListener('playing', () => {
        if (!mine()) return;
        this.started = true;
        clearTimeout(this.timer);
        this.render(false);
      });
      audio.addEventListener('ended', () => {
        if (mine() && this.failed === null) this.ended();
      });
      audio.addEventListener('error', () => {
        if (mine()) this.fail('error');
      });
      // A pause nobody asked for (a phone call, the system taking the audio
      // away) stops the line where it is, like a failed line.
      audio.addEventListener('pause', () => {
        const token = this.token;
        setTimeout(() => {
          const asked = this.paused || this.failed !== null || !this.started;
          if (token === this.token && this.active && !asked && audio.paused && !audio.ended) {
            this.fail('interrupted');
          }
        }, INTERRUPT_CHECK_MS);
      });
    }

    private cachedLine(id: string | null): Line | null {
      if (id === null) return null;
      return existingStore(this.options.folder)?.lines.get(id) ?? null;
    }

    private manifestText(id: string | null): string | null {
      if (id === null) return null;
      return existingStore(this.options.folder)?.resolvedManifest?.byId.get(id)?.text ?? null;
    }

    /** The line the band is on: the failed one, else the one said now or last. */
    private line(): Line | null {
      const id = this.failed?.id ?? this.current ?? this.last;
      return this.cachedLine(id);
    }

    /** The recorded line playing now, if one is. */
    private playing(): Line | undefined {
      if (!this.active || this.current === null) return undefined;
      return this.cachedLine(this.current) ?? undefined;
    }

    private textOf(id: string | null): string {
      if (id === null) return '';
      return this.cachedLine(id)?.text ?? this.manifestText(id) ?? this.texts.get(id) ?? '';
    }

    private kick(): void {
      const token = this.token;
      this.audio.play().catch((error: unknown) => {
        const name = error instanceof DOMException ? error.name : '';
        if (token !== this.token || !this.active || this.paused || name === 'AbortError') return;
        this.fail(name === 'NotAllowedError' ? 'blocked' : 'error');
      });
      if (!this.started) {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => {
          const going = this.started || this.paused || this.failed !== null;
          if (token === this.token && this.active && !going) this.fail('timeout');
        }, START_TIMEOUT_MS);
      }
      this.loop();
    }

    /** Plays a line from a point in seconds, fetching it on demand if not yet cached. */
    private startLine(id: string, animated: boolean, from = 0): void {
      const line = this.cachedLine(id);
      this.abortFetch();
      clearTimeout(this.timer);
      this.token += 1;
      const token = this.token;
      this.current = id;
      this.failed = null;
      this.started = false;
      this.active = true;
      this.subtitle.show(this.textOf(id), animated);
      if (line !== null) {
        this.playLoadedLine(line, from);
        return;
      }
      this.audio.pause();
      this.seek.fill(0);
      this.source = '';
      if (!this.mayExistInFolder(id)) {
        this.fail('missing');
        return;
      }
      const controller = new AbortController();
      this.fetchController = controller;
      this.render(false);
      void this.loadAndPlay(id, token, from, controller.signal);
    }

    private abortFetch(): void {
      this.fetchController?.abort();
      this.fetchController = null;
    }

    private mayExistInFolder(id: string): boolean {
      if (this.options.folder === '') return false;
      const manifest = existingStore(this.options.folder)?.resolvedManifest;
      return manifest === undefined || manifest === null || manifest.byId.has(id);
    }

    private isActiveLoad(token: number, signal: AbortSignal): boolean {
      return !isAborted(signal) && token === this.token && this.active;
    }

    private async loadAndPlay(
      id: string,
      token: number,
      from: number,
      signal: AbortSignal,
    ): Promise<void> {
      try {
        const manifest = await ensureManifest(this.options.folder, signal);
        if (!this.isActiveLoad(token, signal)) return;
        const entry = manifest.byId.get(id);
        if (entry === undefined) {
          this.fail('missing');
          return;
        }
        this.subtitle.show(entry.text, false);
        const line = await ensureLine(this.options.folder, id, signal);
        if (!this.isActiveLoad(token, signal)) return;
        this.playLoadedLine(line, from);
      } catch {
        if (!this.isActiveLoad(token, signal)) return;
        this.fail('error');
      } finally {
        if (this.fetchController?.signal === signal) this.fetchController = null;
      }
    }

    private playLoadedLine(line: Line, from: number): void {
      this.seek.fill(from / line.duration);
      this.source = line.url;
      if (this.audio.getAttribute('src') !== line.url) this.audio.src = line.url;
      this.audio.currentTime = from;
      if (this.paused) {
        this.deferred = true;
        this.audio.pause();
        this.render(false);
        return;
      }
      this.play();
      this.fire('lineStart', { id: line.id, replay: this.pending?.id !== line.id });
      this.render(false);
    }

    /** Plays the audio at the band's speed and loudness. */
    private play(): void {
      this.deferred = false;
      this.audio.defaultPlaybackRate = this.rateValue;
      this.audio.playbackRate = this.rateValue;
      this.audio.muted = this.muted;
      this.kick();
    }

    private halt(): void {
      this.abortFetch();
      clearTimeout(this.timer);
      this.token += 1;
      this.active = false;
      this.started = false;
      this.deferred = false;
      this.failed = null;
      this.audio.pause();
    }

    private settle(by: Said['by']): void {
      const pending = this.pending;
      if (pending === null) return;
      this.pending = null;
      if (by === 'end') this.fire('lineEnd', { id: pending.id });
      pending.resolve({ id: pending.id, by });
    }

    private ended(): void {
      this.seek.fill(1);
      this.active = false;
      this.started = false;
      if (this.pending?.id === this.current) this.settle('end');
      this.render(false);
    }

    private fail(reason: Reason): void {
      if (this.failed !== null || this.current === null) return;
      clearTimeout(this.timer);
      this.token += 1;
      this.failed = { id: this.current, reason };
      this.audio.pause();
      this.fire('lineFail', { id: this.current, reason });
      this.render(false);
    }

    /** Follows the audio every frame while a line is said. */
    private loop(): void {
      if (this.frame !== 0) return;
      const step = (): void => {
        this.frame = 0;
        this.follow();
        if (this.active) this.frame = requestAnimationFrame(step);
      };
      this.frame = requestAnimationFrame(step);
    }

    /** The progress line where the audio is, and the halo by the line's loudness. */
    private follow(): void {
      const line = this.playing();
      if (line === undefined) {
        this.glow(0);
        return;
      }
      const length = Number.isFinite(this.audio.duration) ? this.audio.duration : line.duration;
      if (length > 0 && this.started && !this.seek.dragging) {
        this.seek.fill(this.audio.currentTime / length);
      }
      const sounding = !this.audio.paused && !this.muted;
      const loud = line.env[Math.floor(this.audio.currentTime / ENV_STEP_S)] ?? 0;
      this.glow(sounding ? loud : 0);
    }

    /** Moves the halo a step toward a loudness; at rest it goes out at once. */
    private glow(target: number): void {
      this.level = this.active ? this.level + (target - this.level) * 0.35 : 0;
      this.face.style.setProperty('--lv', this.level.toFixed(3));
    }

    /** The play button: retry a failed line, go on, pause, or say the line again from its start. */
    private press(): void {
      this.speed?.open(false);
      if (this.failed !== null) {
        const id = this.failed.id;
        this.fire('lineRetry', { id });
        this.paused = false;
        this.startLine(id, false);
        this.wake();
        return;
      }
      if (this.paused) {
        this.resume();
        this.fire('resume');
        return;
      }
      if (this.active) {
        this.pause();
        this.render(false);
        this.fire('pause');
        return;
      }
      const line = this.line();
      if (line !== null) {
        this.seekTo(0, false);
        this.fire('replay', { id: line.id });
        return;
      }
      const id = this.current ?? this.last;
      if (id !== null && this.manifestText(id) !== null) {
        this.startLine(id, false, 0);
        this.fire('replay', { id });
      }
    }

    private chooseRate(rate: number): void {
      const held = clampRate(rate);
      if (held === this.rateValue) return;
      this.rate(held);
      this.fire('rate', { value: held });
    }

    /** Says a line by its path; a value with no recording is shown by its words and waits as failed. */
    private say(value: unknown): Promise<Said> {
      if (this.pending !== null) this.settle('cut');
      const id = wordsOf(value);
      if (this.cachedLine(id) === null && this.manifestText(id) === null) {
        this.texts.set(id, wordsOf(value));
      }
      this.last = id;
      const said = new Promise<Said>((resolve) => {
        this.pending = { id, resolve };
      });
      this.startLine(id, true);
      return said;
    }

    /** Plays the current line from a share of its length: a jump while it plays, else from there afresh. */
    private seekTo(fraction: number, byChild: boolean): void {
      const line = this.line();
      if (line === null) return;
      const seconds = Math.min(
        clamp01(fraction) * line.duration,
        Math.max(0, line.duration - 0.05),
      );
      const playing = this.active && this.failed === null && this.current === line.id;
      if (playing && this.audio.getAttribute('src') === line.url) {
        this.audio.currentTime = seconds;
        this.seek.fill(seconds / line.duration);
      } else {
        this.startLine(line.id, false, seconds);
      }
      if (byChild) this.fire('seek', { id: line.id, at: Math.round(seconds * 100) / 100 });
    }

    private step(seconds: number): void {
      const line = this.line();
      if (line === null) return;
      const now = this.active ? this.audio.currentTime : line.duration;
      this.seekTo((now + seconds) / line.duration, true);
    }

    private pause(): void {
      if (this.paused) return;
      this.paused = true;
      if (this.active && this.failed === null) this.audio.pause();
    }

    private resume(): void {
      if (!this.paused) return;
      this.paused = false;
      if (this.active && this.failed === null) {
        if (this.deferred) this.play();
        else if (this.source !== '') this.kick();
      }
      this.render(false);
      this.wake();
    }

    /** Settles when the band is neither paused nor stuck on a failed line. */
    private whenRunning(): Promise<void> {
      if (!this.paused && this.failed === null) return Promise.resolve();
      return new Promise((resolve) => {
        this.waiters.push(resolve);
      });
    }

    private wake(): void {
      if (this.paused || this.failed !== null) return;
      const waiters = this.waiters;
      this.waiters = [];
      for (const waiter of waiters) waiter();
    }

    private rate(rate: number): void {
      this.rateValue = clampRate(rate);
      this.audio.defaultPlaybackRate = this.rateValue;
      this.audio.playbackRate = this.rateValue;
      this.render(false);
    }

    private clear(): void {
      this.stop();
      this.current = null;
      this.last = null;
      this.turnOn = false;
      this.flagText = null;
      this.paused = false;
      this.speed?.open(false);
      this.subtitle.show('', false);
      this.seek.fill(0);
      this.wake();
    }

    /** What the band is doing, for its look. */
    private mood(): string {
      if (this.failed !== null) return 'failed';
      if (this.paused) return 'paused';
      if (this.active) return 'speaking';
      return this.turnOn ? 'turn' : 'idle';
    }

    /** The state tag: a failed line, a pause, the player's own words, or the child's turn. */
    private flag(): readonly [kind: string, words: string] | null {
      if (this.failed !== null) return ['fail', '没放出来，点 ▶ 再听'];
      if (this.paused) return ['pause', '暂停了'];
      if (this.flagText !== null) return ['note', this.flagText];
      if (this.turnOn && !this.active) return ['turn', '轮到你了'];
      return null;
    }

    /** Shows the state tag; a tag that changes pops in. */
    private drawFlag(still: boolean): void {
      const flag = this.flag();
      if (flag === null) {
        this.flagged.hidden = true;
        return;
      }
      const [kind, words] = flag;
      const tag = this.flagged;
      const changed = tag.hidden || tag.dataset['kind'] !== kind || tag.textContent !== words;
      tag.hidden = false;
      tag.dataset['kind'] = kind;
      tag.textContent = words;
      if (!changed || still || StageGlass.still()) return;
      tag.animate(
        [
          { transform: 'scale(.7)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: FLAG_MS, easing: 'cubic-bezier(.2, 1.5, .4, 1)' },
      );
    }

    /** What the play button does now, as its words. */
    private mainLabel(speaking: boolean): string {
      if (speaking) return '暂停';
      if (this.failed !== null) return '再听这一句';
      return this.paused ? '继续' : '从头再听这一句';
    }

    private hasReplayableLine(): boolean {
      return this.line() !== null || this.manifestText(this.current ?? this.last) !== null;
    }

    private drawMain(): void {
      const main = this.main;
      if (main === null) return;
      const speaking = this.active && !this.paused && this.failed === null;
      const icon = speaking ? 'pause' : 'play';
      if (main.dataset['icon'] !== icon) {
        main.dataset['icon'] = icon;
        const disc = main.querySelector('.st-nb-disc');
        if (disc !== null) StageGlass.drawing(disc, ICONS[icon]);
      }
      main.setAttribute('aria-label', this.mainLabel(speaking));
      const stuck = this.paused || this.failed !== null;
      main.disabled = !speaking && !stuck && !this.hasReplayableLine();
    }

    private render(still: boolean): void {
      this.root.dataset['state'] = this.mood();
      this.drawFlag(still);
      this.muteTag.hidden = !this.muted;
      this.seek.root.setAttribute('aria-disabled', String(this.line() === null));
      this.drawMain();
      this.speed?.draw(this.rateValue);
      if (this.active) this.loop();
    }
  }

  if (LessonComponents.get('narration') === null) {
    LessonComponents.register('narration', {
      interfaces: ['narrate'],
      fluid: true,
      prepare,
      prepareInitial,
      prepareBackground,
      prepareScene,
      create: (host, input) => new Narration(host, input),
    });
  }
}
