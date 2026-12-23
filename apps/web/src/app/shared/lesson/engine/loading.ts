// The loading curtain, mid-scene wait pill, and item preparation scheduler.
// Only the item opened is prepared, never the whole book. Both the first
// opening and switching to another item use the same unified curtain rule:
// if preparation (plus page fonts) finishes within COVER_AFTER_MS (350 ms)
// the curtain never appears; if it takes longer the curtain fades in with
// progress and hides automatically when ready; on failure the curtain shows
// immediately with 再试一次 and waits for a retry that succeeds.
//
// While playing, moving to a scene or page whose on-demand resources are
// not yet ready shows a lightweight dark glass pill below the top bar after
// COVER_AFTER_MS, keeping top bar navigation clickable; on failure the pill
// becomes a retry button immediately.
//
// Fonts are loaded after preparation because component stylesheets (which
// declare their @font-face rules) are attached while the item is prepared;
// every declared face covering basic Latin (or naming no range) is loaded
// before the item starts so components do not measure text in fallback faces.

/** Something to prepare: it reports how far it is and settles when done. */
export type PreparationTask = (progress: LessonProgress) => Promise<void>;

/** Which player wording the mid-scene wait pill uses. */
export type SceneWaitMode = 'lecture' | 'practice';

/** Visual state of the mid-scene wait pill. */
export type SceneWaitStatus = 'hidden' | 'loading' | 'failed';

/** Preparation longer than this shows the loading curtain or wait pill. */
export const COVER_AFTER_MS = 350;
/** How long after an item opens the next one is prepared quietly. */
export const AHEAD_AFTER_MS = 1500;

const STYLE_ID = 'pl-loading-style';

const CSS = [
  '.pl-curtain{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:24px;',
  'background:radial-gradient(70% 60% at 18% 8%,color-mix(in srgb,var(--th-frame-glow-a,#ffc496) 60%,transparent),transparent 70%),radial-gradient(60% 55% at 88% 12%,color-mix(in srgb,var(--th-frame-glow-b,#c4b0ff) 50%,transparent),transparent 70%),radial-gradient(90% 70% at 50% 110%,color-mix(in srgb,var(--th-frame-glow-c,#ffe2be) 75%,transparent),transparent 70%),var(--th-frame,#f6efe4);',
  'transition:opacity .5s,visibility .5s;font-family:"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",system-ui,sans-serif;color:var(--th-caption,#2a2118)}',
  '.pl-curtain.pl-gone{opacity:0;visibility:hidden;pointer-events:none}',
  '.pl-box{width:min(100%,360px);display:grid;gap:16px;justify-items:center;text-align:center}',
  '.pl-title{font-size:22px;font-weight:800;margin:0}',
  '.pl-bar{width:100%;height:10px;border-radius:5px;background:color-mix(in srgb,var(--th-shade,#46301a) 12%,transparent);overflow:hidden;box-shadow:inset 0 1px 2px color-mix(in srgb,var(--th-shade,#46301a) 20%,transparent)}',
  '.pl-fill{height:100%;width:0;border-radius:5px;background:linear-gradient(90deg,var(--th-glass-accent,#a98bff),var(--th-accent,#7b4dff));box-shadow:0 0 12px color-mix(in srgb,var(--th-accent,#7b4dff) 60%,transparent);transition:width .25s ease-out}',
  '.pl-fill.pl-unknown{width:35%;animation:pl-slide 1.1s ease-in-out infinite alternate}',
  '@keyframes pl-slide{from{transform:translateX(-10%)}to{transform:translateX(200%)}}',
  '.pl-note{font-size:14px;color:var(--th-ink-soft,#6b5238);min-height:1.6em;margin:0}',
  '.pl-retry{font:inherit;font-size:18px;font-weight:800;min-width:160px;min-height:56px;padding:0 28px;border:0;border-radius:999px;cursor:pointer;color:var(--th-light,#fff);',
  'background:radial-gradient(circle at 35% 30%,var(--th-glass-accent,#a98bff),var(--th-accent,#7b4dff));box-shadow:0 12px 26px -10px var(--th-accent,#7b4dff),0 0 0 4px color-mix(in srgb,var(--th-frame-glow-c,#ffe2be) 50%,transparent);animation:pl-pop .45s cubic-bezier(.2,1.6,.4,1) both}',
  '.pl-retry:active{transform:scale(.96)}',
  '.pl-retry:focus{outline:none}.pl-retry:focus-visible{outline:3px solid var(--th-accent,#7b4dff);outline-offset:4px}',
  '@keyframes pl-pop{from{transform:scale(.6);opacity:0}to{transform:scale(1);opacity:1}}',
  '.pl-scene-pill-wrap{position:fixed;top:76px;left:0;right:0;z-index:40;display:flex;justify-content:center;padding:0 16px;pointer-events:none;font-family:"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",system-ui,sans-serif}',
  '.pl-scene-pill-wrap.pl-gone{display:none}',
  '@media (max-width:600px){.pl-scene-pill-wrap{top:126px}}',
  '.pl-scene-pill{pointer-events:auto;display:inline-flex;align-items:center;gap:10px;min-height:44px;padding:8px 18px;border-radius:999px;border:0;font:inherit;font-size:14px;font-weight:700;color:var(--th-glass-ink,#fbf8f3);background:var(--th-glass,rgba(24,18,44,.86));',
  'box-shadow:0 14px 32px -12px color-mix(in srgb,var(--th-glass,rgba(24,18,44,.86)) 88%,transparent),inset 0 0 0 1px color-mix(in srgb,var(--th-light,#fff) 14%,transparent)}',
  '.pl-scene-spinner{width:16px;height:16px;border-radius:50%;border:2.5px solid color-mix(in srgb,var(--th-glass-accent,#a98bff) 28%,transparent);border-top-color:var(--th-glass-accent,#a98bff);flex:none;animation:pl-spin .85s linear infinite}',
  '@keyframes pl-spin{to{transform:rotate(360deg)}}',
  '.pl-scene-pill.pl-scene-failed{cursor:pointer;color:var(--th-alert-ink,#ffd9d0);box-shadow:0 14px 32px -12px color-mix(in srgb,var(--th-glass,rgba(24,18,44,.86)) 88%,transparent),inset 0 0 0 1.5px color-mix(in srgb,var(--th-alert,#e86e5a) 72%,transparent)}',
  '.pl-scene-pill.pl-scene-failed:focus{outline:none}.pl-scene-pill.pl-scene-failed:focus-visible{outline:2.5px solid var(--th-glass-accent,#a98bff);outline-offset:3px}',
  '.pl-scene-alert-icon{width:18px;height:18px;border-radius:50%;background:var(--th-alert,#e86e5a);color:var(--th-light,#fff);display:inline-grid;place-items:center;font-size:12px;font-weight:900;flex:none}',
  '@media (prefers-reduced-motion:reduce){.pl-curtain,.pl-fill,.pl-retry,.pl-scene-pill-wrap{transition-duration:.01ms;animation-duration:.01ms}.pl-fill.pl-unknown,.pl-scene-spinner{animation:none}}',
].join('');

const PREPARING = '正在准备这道题';
const SCENE_WAIT_TEXT: Readonly<Record<SceneWaitMode, string>> = {
  lecture: '正在加载这一幕…',
  practice: '正在加载这一页…',
};
const SCENE_FAILED_TEXT = '没加载出来，点此重试';

/** Puts the loading curtain and wait pill stylesheet on the page, once. */
function addLoadingStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.append(style);
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  parent: HTMLElement,
): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  if (className) made.className = className;
  parent.append(made);
  return made;
}

/** Whether a font face covers basic Latin, or names no range. */
function coversLatin(face: FontFace): boolean {
  const range = face.unicodeRange;
  return !range || /U\+0+(-|,|$)/i.test(range) || /U\+0+-0*[0-9a-f]{2,}/i.test(range);
}

/** Loads every declared face that covers basic Latin; a face that fails leaves its text in the next font of its stack. */
export async function loadPageFonts(): Promise<void> {
  const faces = [...document.fonts].filter(
    (face) => face.status === 'unloaded' && coversLatin(face),
  );
  await Promise.all(faces.map((face) => face.load().catch(() => undefined)));
  await document.fonts.ready;
}

/** Runs tasks side by side, sharing the progress equally among them. */
export async function runSharing(
  tasks: readonly PreparationTask[],
  progress: LessonProgress,
): Promise<void> {
  if (tasks.length === 0) return;
  const parts = tasks.map(() => 0);
  await Promise.all(
    tasks.map((task, index) =>
      task((fraction, text) => {
        if (fraction === null) {
          progress(null, text);
          return;
        }
        parts[index] = fraction / tasks.length;
        progress(
          parts.reduce((sum, part) => sum + part, 0),
          text,
        );
      }),
    ),
  );
}

/** The loading curtain, made once and reused for the first opening and every item switch. */
export class LoadingScreen {
  readonly element: HTMLElement;
  private readonly title: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly note: HTMLElement;
  private readonly action: HTMLElement;
  private run = 0;
  private coverTimer: ReturnType<typeof setTimeout> | undefined;
  private cancelWait: (() => void) | null = null;

  /** `report` hears why a try failed; the curtain itself only offers to try again. */
  constructor(
    parent: HTMLElement = document.body,
    private readonly report: (error: unknown) => void = () => undefined,
  ) {
    addLoadingStyles();
    this.element = element('div', 'pl-curtain pl-gone', parent);
    this.element.setAttribute('role', 'dialog');
    this.element.setAttribute('aria-label', '正在准备');
    const box = element('div', 'pl-box', this.element);
    this.title = element('p', 'pl-title', box);
    this.bar = element('div', 'pl-bar', box);
    this.bar.setAttribute('role', 'progressbar');
    this.bar.setAttribute('aria-label', '准备的进度');
    this.bar.setAttribute('aria-valuemin', '0');
    this.bar.setAttribute('aria-valuemax', '100');
    this.fill = element('div', 'pl-fill pl-unknown', this.bar);
    this.note = element('p', 'pl-note', box);
    this.note.setAttribute('aria-live', 'polite');
    this.action = element('div', 'pl-action', box);
    this.title.textContent = PREPARING;
  }

  /** Whether the curtain is shown. */
  get shown(): boolean {
    return !this.element.classList.contains('pl-gone');
  }

  /**
   * Runs one or more preparation tasks and then loads page fonts under the
   * unified COVER_AFTER_MS rule: stays hidden if fast, shows progress if slow,
   * hides automatically on success, and offers 再试一次 immediately on failure.
   * Resolves `true` when ready, or `false` if superseded or destroyed.
   */
  async cover(tasks: PreparationTask | readonly PreparationTask[]): Promise<boolean> {
    const list = typeof tasks === 'function' ? [tasks] : tasks;
    const run = this.startRun();
    this.coverTimer = setTimeout(() => {
      this.coverTimer = undefined;
      if (run === this.run) this.show(true);
    }, COVER_AFTER_MS);
    const ready = await this.prepare(list, run);
    if (!ready || run !== this.run) return false;
    clearTimeout(this.coverTimer);
    this.coverTimer = undefined;
    this.action.replaceChildren();
    this.show(false);
    return true;
  }

  /** Takes the curtain off the page and cancels any active preparation run. */
  destroy(): void {
    this.startRun();
    this.element.remove();
  }

  /** Advances the generation counter, clears any pending cover timer, and cancels any waiting promise. */
  private startRun(): number {
    clearTimeout(this.coverTimer);
    this.coverTimer = undefined;
    this.run += 1;
    const cancel = this.cancelWait;
    this.cancelWait = null;
    cancel?.();
    return this.run;
  }

  /** Runs the tasks, then the fonts; on failure offers to try again and waits for a try that succeeds. */
  private prepare(tasks: readonly PreparationTask[], run: number): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (this.cancelWait === cancel) this.cancelWait = null;
        resolve(ok);
      };
      const cancel = () => {
        finish(false);
      };
      this.cancelWait = cancel;
      this.runAttempt(tasks, run, finish);
    });
  }

  /** Runs one preparation attempt for `run`, ignoring callbacks if a newer run supersedes it. */
  private runAttempt(
    tasks: readonly PreparationTask[],
    run: number,
    finish: (ok: boolean) => void,
  ): void {
    if (run !== this.run) {
      finish(false);
      return;
    }
    this.action.replaceChildren();
    this.title.textContent = PREPARING;
    this.note.textContent = '';
    this.progress(null, '');
    runSharing(tasks, (fraction, text) => {
      if (run === this.run) this.progress(fraction, text);
    })
      .then(() => {
        if (run !== this.run) return;
        this.note.textContent = '准备字体';
        return loadPageFonts();
      })
      .then(
        () => {
          if (run !== this.run) {
            finish(false);
            return;
          }
          this.progress(1, '');
          finish(true);
        },
        (error: unknown) => {
          if (run !== this.run) {
            finish(false);
            return;
          }
          clearTimeout(this.coverTimer);
          this.coverTimer = undefined;
          this.report(error);
          this.show(true);
          this.title.textContent = '没有准备好';
          this.progress(0, '网络可能断了，请再试一次');
          this.button('再试一次', () => {
            this.runAttempt(tasks, run, finish);
          });
        },
      );
  }

  /** Shows how far it is: a fraction from 0 to 1, or a bar that slides while it is unknown, and what it is doing. */
  private progress(fraction: number | null, text: string): void {
    if (fraction === null) {
      this.fill.classList.add('pl-unknown');
      this.fill.style.width = '';
      this.bar.removeAttribute('aria-valuenow');
    } else {
      const percent = String(Math.round(fraction * 100));
      this.fill.classList.remove('pl-unknown');
      this.fill.style.width = `${percent}%`;
      this.bar.setAttribute('aria-valuenow', percent);
    }
    if (text) this.note.textContent = text;
  }

  private button(word: string, press: () => void): void {
    this.action.replaceChildren();
    const button = element('button', 'pl-retry', this.action);
    button.type = 'button';
    button.textContent = word;
    button.addEventListener('click', press, { once: true });
    button.focus({ preventScroll: true });
  }

  private show(on: boolean): void {
    this.element.classList.toggle('pl-gone', !on);
  }
}

/** Races `promise` against `signal` aborting without leaving dangling listeners. */
function raceAbort(promise: Promise<void>, signal?: AbortSignal): Promise<void> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      () => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/**
 * Lightweight dark glass pill shown below the player's top bar when waiting
 * on on-demand scene or page resources. Keeps top bar navigation clickable
 * and turns into a retry button immediately on failure.
 */
export class SceneWaitOverlay {
  readonly element: HTMLElement;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private state: SceneWaitStatus = 'hidden';
  private generation = 0;
  private cancelRetry: (() => void) | null = null;

  constructor(
    private readonly mode: SceneWaitMode,
    parent: HTMLElement = document.body,
  ) {
    addLoadingStyles();
    this.element = element('div', 'pl-scene-pill-wrap pl-gone', parent);
  }

  /** Whether the wait pill is currently shown. */
  get shown(): boolean {
    return !this.element.classList.contains('pl-gone');
  }

  /** Current visual status of the wait pill. */
  get status(): SceneWaitStatus {
    return this.state;
  }

  /**
   * Waits for `work` to succeed under the mid-scene pill UX: stays hidden if
   * finished within COVER_AFTER_MS, shows the loading pill if slower, turns
   * into a retry button on failure, and cancels immediately when `signal`
   * aborts or a newer `waitFor` supersedes it. Returns `true` when ready.
   */
  async waitFor(
    work: (signal: AbortSignal) => Promise<void>,
    signal?: AbortSignal,
  ): Promise<boolean> {
    const token = this.startWait();
    const effectiveSignal = signal ?? new AbortController().signal;
    let delayMs = COVER_AFTER_MS;

    while (!this.isStale(token, signal)) {
      this.scheduleLoading(token, delayMs);
      delayMs = 0;
      const outcome = await this.runOnce(work, effectiveSignal, signal);
      if (outcome === 'ok') {
        this.hideIfCurrent(token);
        return !this.isStale(token, signal);
      }
      if (this.isStale(token, signal) || !(await this.awaitRetry(token, signal))) {
        this.hideIfCurrent(token);
        return false;
      }
    }
    this.hideIfCurrent(token);
    return false;
  }

  private isStale(token: number, signal?: AbortSignal): boolean {
    return token !== this.generation || signal?.aborted === true;
  }

  private hideIfCurrent(token: number): void {
    if (token === this.generation) this.hide();
  }

  private async runOnce(
    work: (signal: AbortSignal) => Promise<void>,
    effectiveSignal: AbortSignal,
    signal?: AbortSignal,
  ): Promise<'ok' | 'failed'> {
    try {
      await raceAbort(
        Promise.resolve().then(() => work(effectiveSignal)),
        signal,
      );
      return 'ok';
    } catch {
      return 'failed';
    }
  }

  /** Cancels any pending delay timer and hides the pill. */
  hide(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.state = 'hidden';
    this.element.classList.add('pl-gone');
    this.element.replaceChildren();
  }

  /** Cancels active waits and removes the overlay from the DOM. */
  destroy(): void {
    this.startWait();
    this.hide();
    this.element.remove();
  }

  /** Advances the generation, clears any pending timer, and settles any waiting retry prompt as false. */
  private startWait(): number {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.generation += 1;
    const cancel = this.cancelRetry;
    this.cancelRetry = null;
    cancel?.();
    return this.generation;
  }

  private scheduleLoading(token: number, delayMs: number): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (delayMs <= 0) {
      if (token === this.generation) this.renderLoading();
      return;
    }
    this.hide();
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (token === this.generation) this.renderLoading();
    }, delayMs);
  }

  private renderLoading(): void {
    this.state = 'loading';
    this.element.replaceChildren();
    const pill = element('div', 'pl-scene-pill', this.element);
    pill.setAttribute('role', 'status');
    pill.setAttribute('aria-live', 'polite');
    const spinner = element('span', 'pl-scene-spinner', pill);
    spinner.setAttribute('aria-hidden', 'true');
    const label = element('span', '', pill);
    label.textContent = SCENE_WAIT_TEXT[this.mode];
    this.element.classList.remove('pl-gone');
  }

  private awaitRetry(token: number, signal?: AbortSignal): Promise<boolean> {
    clearTimeout(this.timer);
    this.timer = undefined;
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (retry: boolean) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', onAbort);
        if (this.cancelRetry === cancel) this.cancelRetry = null;
        resolve(retry);
      };
      const cancel = () => {
        done(false);
      };
      const onAbort = () => {
        if (token === this.generation) this.hide();
        done(false);
      };
      if (signal?.aborted || token !== this.generation) {
        done(false);
        return;
      }
      this.cancelRetry = cancel;
      signal?.addEventListener('abort', onAbort, { once: true });
      this.state = 'failed';
      this.element.replaceChildren();
      const button = element('button', 'pl-scene-pill pl-scene-failed', this.element);
      button.type = 'button';
      const icon = element('span', 'pl-scene-alert-icon', button);
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = '!';
      const label = element('span', '', button);
      label.textContent = SCENE_FAILED_TEXT;
      button.addEventListener(
        'click',
        () => {
          done(token === this.generation);
        },
        { once: true },
      );
      this.element.classList.remove('pl-gone');
    });
  }
}

/** One item being prepared: its promise, listeners, last progress, abort controller and status. */
interface Preparing {
  promise: Promise<void>;
  listeners: Set<LessonProgress>;
  last: [number | null, string];
  controller: AbortController;
  ahead: boolean;
  done: boolean;
}

/**
 * Prepares items by key, each once: what one item prepared stays for the
 * next, and a preparing that fails or is aborted is forgotten so it is tried
 * again. A moment after an item opens, the next one is prepared quietly; a
 * failure there is left for when it is opened.
 */
export class ItemPreparations {
  private readonly items = new Map<string, Preparing>();
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly prepareItem: (
      key: string,
      progress: LessonProgress,
      signal: AbortSignal,
    ) => Promise<void>,
  ) {}

  /** Prepares an item, or joins the preparing already on its way; progress hears how far it is. */
  prepare(key: string, progress?: LessonProgress): Promise<void> {
    return this.start(key, false, progress);
  }

  /** Whether an item is prepared or being prepared. */
  has(key: string): boolean {
    return this.items.has(key);
  }

  /** Prepares an item quietly AHEAD_AFTER_MS from now, replacing any previous pending or in-flight ahead task. */
  ahead(key: string | null | undefined): void {
    this.cancelAhead(key ?? undefined);
    if (key === null || key === undefined || this.items.has(key)) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.start(key, true).catch(() => undefined);
    }, AHEAD_AFTER_MS);
  }

  /** Stops the pending ahead timer without aborting any already in-flight preparations. */
  clearAheadTimer(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  /** Stops the ahead timer and aborts any in-flight ahead preparations (except `exceptKey`). */
  cancelAhead(exceptKey?: string): void {
    this.abortPending(true, exceptKey);
  }

  /** Stops the ahead timer and aborts all in-flight preparations (except `exceptKey`). */
  cancel(exceptKey?: string): void {
    this.abortPending(false, exceptKey);
  }

  private abortPending(aheadOnly: boolean, exceptKey?: string): void {
    this.clearAheadTimer();
    for (const [key, entry] of [...this.items]) {
      if (key === exceptKey || entry.done || (aheadOnly && !entry.ahead)) continue;
      this.items.delete(key);
      entry.controller.abort();
    }
  }

  private start(key: string, ahead: boolean, progress?: LessonProgress): Promise<void> {
    const known = this.items.get(key);
    if (known && !known.controller.signal.aborted) {
      if (!ahead) known.ahead = false;
      if (progress) {
        known.listeners.add(progress);
        progress(...known.last);
      }
      return known.promise;
    }
    const controller = new AbortController();
    const preparing: Preparing = {
      promise: Promise.resolve(),
      listeners: new Set(progress ? [progress] : []),
      last: [0, ''],
      controller,
      ahead,
      done: false,
    };
    preparing.promise = this.prepareItem(
      key,
      (fraction, text) => {
        if (controller.signal.aborted) return;
        preparing.last = [fraction, text];
        for (const listener of preparing.listeners) listener(fraction, text);
      },
      controller.signal,
    );
    this.items.set(key, preparing);
    preparing.promise.then(
      () => {
        if (controller.signal.aborted) {
          if (this.items.get(key) === preparing) this.items.delete(key);
          return;
        }
        preparing.done = true;
      },
      () => {
        if (this.items.get(key) === preparing) this.items.delete(key);
      },
    );
    return preparing.promise;
  }
}
