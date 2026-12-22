// The loading screen and the preparing of items. Only the item opened is
// prepared, never the whole book. Before the first item starts the screen
// covers the page, runs what that item needs (its files, its components
// and what they preload, its recordings), then loads the fonts, shows how
// far it is, and ends with 开始. That tap is the gesture that lets phones
// play sound and go full screen, so the start runs inside it. A later item
// is prepared under cover(): the same screen comes back over the stage
// only when the preparing takes longer than a moment, and goes by itself
// with no 开始. A failure offers 再试一次 and waits for a try that succeeds.
//
// The fonts come last because the components' stylesheets, which declare
// their fonts, go on the page while the item is prepared. A browser fetches
// a declared font only when text first uses it, so a component built on
// 开始 would measure its text in a fallback font; every declared face that
// covers basic Latin (or names no range) is loaded before the item opens.
//
// The screen shows before any item's theme is known, so it uses the theme's
// constants where the page has set them and its own values otherwise.

/** Something to prepare: it reports how far it is and settles when done. */
export type PreparationTask = (progress: LessonProgress) => Promise<void>;

/** A later item's screen comes only when its preparing takes longer than this. */
export const COVER_AFTER_MS = 350;
/** How long after an item opens the next one is prepared quietly. */
export const AHEAD_AFTER_MS = 1500;

const STYLE_ID = 'pl-loading-style';

const CSS = [
  '.pl-curtain{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:24px;',
  'background:radial-gradient(70% 60% at 18% 8%,color-mix(in srgb,var(--th-frame-glow-a,#ffc496) 60%,transparent),transparent 70%),radial-gradient(60% 55% at 88% 12%,color-mix(in srgb,var(--th-frame-glow-b,#c4b0ff) 50%,transparent),transparent 70%),radial-gradient(90% 70% at 50% 110%,color-mix(in srgb,var(--th-frame-glow-c,#ffe2be) 75%,transparent),transparent 70%),var(--th-frame,#f6efe4);',
  'transition:opacity .5s,visibility .5s;font-family:"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",system-ui,sans-serif;color:var(--th-caption,#2a2118)}',
  '.pl-curtain.pl-gone{opacity:0;visibility:hidden}',
  '.pl-box{width:min(100%,360px);display:grid;gap:16px;justify-items:center;text-align:center}',
  '.pl-title{font-size:22px;font-weight:800;margin:0}',
  '.pl-bar{width:100%;height:10px;border-radius:5px;background:color-mix(in srgb,var(--th-shade,#46301a) 12%,transparent);overflow:hidden;box-shadow:inset 0 1px 2px color-mix(in srgb,var(--th-shade,#46301a) 20%,transparent)}',
  '.pl-fill{height:100%;width:0;border-radius:5px;background:linear-gradient(90deg,var(--th-glass-accent,#a98bff),var(--th-accent,#7b4dff));box-shadow:0 0 12px color-mix(in srgb,var(--th-accent,#7b4dff) 60%,transparent);transition:width .25s ease-out}',
  '.pl-fill.pl-unknown{width:35%;animation:pl-slide 1.1s ease-in-out infinite alternate}',
  '@keyframes pl-slide{from{transform:translateX(-10%)}to{transform:translateX(200%)}}',
  '.pl-note{font-size:14px;color:var(--th-ink-soft,#6b5238);min-height:1.6em;margin:0}',
  '.pl-start{font:inherit;font-size:18px;font-weight:800;min-width:160px;min-height:56px;padding:0 28px;border:0;border-radius:999px;cursor:pointer;color:var(--th-light,#fff);',
  'background:radial-gradient(circle at 35% 30%,var(--th-glass-accent,#a98bff),var(--th-accent,#7b4dff));box-shadow:0 12px 26px -10px var(--th-accent,#7b4dff),0 0 0 4px color-mix(in srgb,var(--th-frame-glow-c,#ffe2be) 50%,transparent);animation:pl-pop .45s cubic-bezier(.2,1.6,.4,1) both}',
  '.pl-start:active{transform:scale(.96)}',
  '.pl-start:focus{outline:none}.pl-start:focus-visible{outline:3px solid var(--th-accent,#7b4dff);outline-offset:4px}',
  '@keyframes pl-pop{from{transform:scale(.6);opacity:0}to{transform:scale(1);opacity:1}}',
  '@media (prefers-reduced-motion:reduce){.pl-curtain,.pl-fill,.pl-start{transition-duration:.01ms;animation-duration:.01ms}.pl-fill.pl-unknown{animation:none}}',
].join('');

const PREPARING = '正在准备这道题';
const READY = '准备好了';

/** Puts the loading screen's stylesheet on the page, once. */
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
  made.className = className;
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

/** The loading screen, made once and kept for every item after. */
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

  /** `report` hears why a try failed; the screen itself only offers to try again. */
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

  /** Whether the screen is shown. */
  get shown(): boolean {
    return !this.element.classList.contains('pl-gone');
  }

  /**
   * The first item: the screen from the start, the tasks and then the
   * fonts, and 开始 at the end. The tap on 开始 runs `start` inside it and
   * settles the promise.
   */
  async open(tasks: readonly PreparationTask[], start: () => void): Promise<void> {
    const run = this.startRun();
    this.show(true);
    const ready = await this.prepare(tasks, run);
    if (!ready || run !== this.run) return;
    this.title.textContent = READY;
    return new Promise((resolve) => {
      const cancel = () => {
        if (this.cancelWait === cancel) this.cancelWait = null;
        resolve();
      };
      this.cancelWait = cancel;
      this.button('开始', () => {
        if (run !== this.run) {
          resolve();
          return;
        }
        if (this.cancelWait === cancel) this.cancelWait = null;
        this.action.replaceChildren();
        this.show(false);
        start();
        resolve();
      });
    });
  }

  /**
   * A later item: the task runs with the screen over the stage once it
   * takes longer than COVER_AFTER_MS; the screen goes by itself when done.
   */
  async cover(task: PreparationTask): Promise<void> {
    const run = this.startRun();
    this.coverTimer = setTimeout(() => {
      if (run === this.run) this.show(true);
    }, COVER_AFTER_MS);
    const ready = await this.prepare([task], run);
    if (!ready || run !== this.run) return;
    clearTimeout(this.coverTimer);
    this.coverTimer = undefined;
    this.action.replaceChildren();
    this.show(false);
  }

  /** Takes the screen off the page and cancels any active preparation run. */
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
          this.progress(1, READY);
          finish(true);
        },
        (error: unknown) => {
          if (run !== this.run) {
            finish(false);
            return;
          }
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
    const button = element('button', 'pl-start', this.action);
    button.type = 'button';
    button.textContent = word;
    button.addEventListener('click', press, { once: true });
    button.focus({ preventScroll: true });
  }

  private show(on: boolean): void {
    this.element.classList.toggle('pl-gone', !on);
  }
}

/** One item being prepared: its promise, who listens to its progress, and the last progress told. */
interface Preparing {
  promise: Promise<void>;
  listeners: Set<LessonProgress>;
  last: [number | null, string];
}

/**
 * Prepares items by key, each once: what one item prepared stays for the
 * next, and a preparing that fails is forgotten, so it is tried again. A
 * moment after an item opens, the next one is prepared quietly; a failure
 * there is left for when it is opened.
 */
export class ItemPreparations {
  private readonly items = new Map<string, Preparing>();
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly prepareItem: (key: string, progress: LessonProgress) => Promise<void>,
  ) {}

  /** Prepares an item, or joins the preparing already on its way; progress hears how far it is. */
  prepare(key: string, progress?: LessonProgress): Promise<void> {
    const known = this.items.get(key);
    if (known) {
      if (progress) {
        known.listeners.add(progress);
        progress(...known.last);
      }
      return known.promise;
    }
    const preparing: Preparing = {
      promise: Promise.resolve(),
      listeners: new Set(progress ? [progress] : []),
      last: [0, ''],
    };
    preparing.promise = this.prepareItem(key, (fraction, text) => {
      preparing.last = [fraction, text];
      for (const listener of preparing.listeners) listener(fraction, text);
    });
    this.items.set(key, preparing);
    preparing.promise.catch(() => {
      if (this.items.get(key) === preparing) this.items.delete(key);
    });
    return preparing.promise;
  }

  /** Whether an item is prepared or being prepared. */
  has(key: string): boolean {
    return this.items.has(key);
  }

  /** Prepares an item quietly AHEAD_AFTER_MS from now, in place of one asked for before; nothing for none. */
  ahead(key: string | null | undefined): void {
    clearTimeout(this.timer);
    if (key === null || key === undefined || this.items.has(key)) return;
    this.timer = setTimeout(() => {
      this.prepare(key).catch(() => undefined);
    }, AHEAD_AFTER_MS);
  }

  /** Stops an item waiting to be prepared ahead. */
  cancel(): void {
    clearTimeout(this.timer);
  }
}
