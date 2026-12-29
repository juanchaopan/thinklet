// AnimKit (draws nothing): shared easing and quadratic Bezier math,
// zoom-compensated stage coordinate measurement, and SVG arrowhead marker
// builders used by animated lesson components. A component that uses it
// lists "anim-kit" in its manifest's needs and calls the global AnimKit
// (anim-kit-api.d.ts).
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block. A page that already has AnimKit keeps
// it so reloading the script is idempotent.
{
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ARROW_VIEW_BOX = '0 0 10 10';
  const ARROW_PATH_D = 'M0,1 L9,5 L0,9 z';
  const DEFAULT_ARROW_WIDTH = 6;
  const DEFAULT_ARROW_HEIGHT = 6;
  const DEFAULT_ARROW_REF_X = 8;
  const DEFAULT_ARROW_REF_Y = 5;

  const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));

  const easeOut = (t: number): number => 1 - Math.pow(1 - clamp01(t), 3);

  const easeInOut = (t: number): number => {
    const x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  };

  const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

  const quad = (p0: number, p1: number, p2: number, t: number): number => {
    const u = 1 - t;
    return u * u * p0 + 2 * u * t * p1 + t * t * p2;
  };

  const px = (value: number): string => `${value.toFixed(1)}px`;

  const stageScale = (container: HTMLElement): LessonAnimScale => {
    const rect = container.getBoundingClientRect();
    const sx = container.offsetWidth > 0 && rect.width > 0 ? rect.width / container.offsetWidth : 1;
    const sy =
      container.offsetHeight > 0 && rect.height > 0 ? rect.height / container.offsetHeight : 1;
    return { rect, sx, sy };
  };

  function measureIn(el: Element, scale: LessonAnimScale): LessonAnimBox;
  function measureIn(el: Element | null, scale: LessonAnimScale): LessonAnimBox | null;
  function measureIn(el: Element | null, scale: LessonAnimScale): LessonAnimBox | null {
    if (el === null) return null;
    const r = el.getBoundingClientRect();
    const l = (r.left - scale.rect.left) / scale.sx;
    const right = (r.right - scale.rect.left) / scale.sx;
    const t = (r.top - scale.rect.top) / scale.sy;
    const b = (r.bottom - scale.rect.top) / scale.sy;
    const w = r.width / scale.sx;
    const h = r.height / scale.sy;
    return {
      l,
      r: right,
      t,
      b,
      w,
      h,
      cx: (r.left - scale.rect.left + r.width / 2) / scale.sx,
      cy: (r.top - scale.rect.top + r.height / 2) / scale.sy,
    };
  }

  const arrowMarker = (
    id: string,
    fill: string,
    options?: LessonAnimArrowOptions,
  ): SVGMarkerElement => {
    const marker = document.createElementNS(SVG_NS, 'marker');
    marker.setAttribute('id', id);
    marker.setAttribute('viewBox', ARROW_VIEW_BOX);
    marker.setAttribute('refX', String(options?.refX ?? DEFAULT_ARROW_REF_X));
    marker.setAttribute('refY', String(options?.refY ?? DEFAULT_ARROW_REF_Y));
    marker.setAttribute('markerWidth', String(options?.width ?? DEFAULT_ARROW_WIDTH));
    marker.setAttribute('markerHeight', String(options?.height ?? DEFAULT_ARROW_HEIGHT));
    marker.setAttribute('orient', 'auto');

    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', ARROW_PATH_D);
    path.setAttribute('fill', fill);
    marker.append(path);
    return marker;
  };

  const arrowDefs = (
    entries: readonly LessonAnimArrowEntry[],
    options?: LessonAnimArrowOptions,
  ): SVGDefsElement => {
    const defs = document.createElementNS(SVG_NS, 'defs');
    for (const [id, fill] of entries) {
      defs.append(arrowMarker(id, fill, options));
    }
    return defs;
  };

  const f1 = (value: number): string => value.toFixed(1);

  const curlyBracePath = (
    p1: LessonAnimPoint,
    p2: LessonAnimPoint,
    normal: LessonAnimPoint,
    depth = 11,
  ): string => {
    if (Math.hypot(p2.x - p1.x, p2.y - p1.y) < 8) return '';
    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2;
    const half = depth * 0.52;
    const nx = normal.x;
    const ny = normal.y;
    const shoulderX = mx + nx * half * 0.9;
    const shoulderY = my + ny * half * 0.9;
    return [
      `M ${f1(p1.x)} ${f1(p1.y)}`,
      `Q ${f1(lerp(p1.x, mx, 0.25) + nx * half)} ${f1(lerp(p1.y, my, 0.25) + ny * half)} ${f1(lerp(p1.x, mx, 0.72) + nx * half)} ${f1(lerp(p1.y, my, 0.72) + ny * half)}`,
      `Q ${f1(shoulderX)} ${f1(shoulderY)} ${f1(mx + nx * depth)} ${f1(my + ny * depth)}`,
      `Q ${f1(shoulderX)} ${f1(shoulderY)} ${f1(lerp(mx, p2.x, 0.28) + nx * half)} ${f1(lerp(my, p2.y, 0.28) + ny * half)}`,
      `Q ${f1(lerp(mx, p2.x, 0.75) + nx * half)} ${f1(lerp(my, p2.y, 0.75) + ny * half)} ${f1(p2.x)} ${f1(p2.y)}`,
    ].join(' ');
  };

  interface RunnerState {
    readonly root: HTMLElement;
    raf: number | null;
    seq: number;
    resolve: (() => void) | null;
  }

  const cancelRunner = (state: RunnerState): void => {
    state.seq += 1;
    if (state.raf !== null) {
      cancelAnimationFrame(state.raf);
      state.raf = null;
    }
    state.root.removeAttribute('data-animating');
    const done = state.resolve;
    state.resolve = null;
    done?.();
  };

  const completeRunnerEnd = (onFrame: (rawT: number) => void, onDone?: () => void): void => {
    if (onDone !== undefined) onDone();
    else onFrame(1);
  };

  const driveRunnerLoop = (
    state: RunnerState,
    durationMs: number,
    onFrame: (rawT: number) => void,
    onDone?: () => void,
  ): Promise<void> => {
    const mySeq = state.seq;
    state.root.dataset['animating'] = 'true';
    return new Promise<void>((resolve) => {
      state.resolve = resolve;
      const origin = performance.now();
      const finish = (completed: boolean): void => {
        state.raf = null;
        state.root.removeAttribute('data-animating');
        if (state.resolve === resolve) state.resolve = null;
        if (completed) completeRunnerEnd(onFrame, onDone);
        resolve();
      };
      const tick = (now: number): void => {
        if (mySeq !== state.seq || !state.root.isConnected) {
          finish(false);
          return;
        }
        const frac = clamp01((now - origin) / durationMs);
        if (frac < 1) {
          onFrame(frac);
          state.raf = requestAnimationFrame(tick);
          return;
        }
        finish(true);
      };
      state.raf = requestAnimationFrame(tick);
    });
  };

  const createRunner = (root: HTMLElement, onStop?: () => void): LessonAnimRunner => {
    const state: RunnerState = { root, raf: null, seq: 0, resolve: null };
    // Domain animations never skip for prefers-reduced-motion; only hurry or durationMs <= 0 snaps.
    return {
      stop: () => {
        cancelRunner(state);
        onStop?.();
      },
      run: (durationMs, hurry, onFrame, onDone) => {
        cancelRunner(state);
        if (hurry || durationMs <= 0) {
          completeRunnerEnd(onFrame, onDone);
          return Promise.resolve();
        }
        return driveRunnerLoop(state, durationMs, onFrame, onDone);
      },
    };
  };

  const setBoolAttr = (el: Element, attr: string, on: boolean): void => {
    if (on) el.setAttribute(attr, 'true');
    else el.removeAttribute(attr);
  };

  const syncHighlights = (
    maps: ReadonlyArray<ReadonlyMap<string, Element>>,
    highlighted: readonly string[],
    spotlighted: readonly string[],
  ): void => {
    const hi = new Set(highlighted);
    const sp = new Set(spotlighted);
    for (const map of maps) {
      for (const [id, el] of map) {
        setBoolAttr(el, 'data-highlighted', hi.has(id));
        setBoolAttr(el, 'data-spotlight', sp.has(id));
        setBoolAttr(el, 'data-dimmed', sp.size > 0 && !sp.has(id));
      }
    }
  };

  if (!('AnimKit' in globalThis)) {
    globalThis.AnimKit = {
      clamp01,
      easeOut,
      easeInOut,
      lerp,
      quad,
      px,
      stageScale,
      measureIn,
      arrowMarker,
      arrowDefs,
      curlyBracePath,
      createRunner,
      syncHighlights,
    };
  }
  if (LessonComponents.get('anim-kit') === null) {
    LessonComponents.register('anim-kit', {});
  }
}
