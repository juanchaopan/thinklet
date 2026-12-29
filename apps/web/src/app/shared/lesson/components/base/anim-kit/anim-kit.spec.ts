import { lessonComponents } from '../../../engine/registry';
import { publishedFile } from '../../../engine/testing/stage-controls';
import './anim-kit';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Mounts a positioned container with one child box and removes it after the check. */
function withBoxStage(
  transform: string | null,
  check: (stage: HTMLElement, child: HTMLElement) => void,
): void {
  const stage = document.createElement('div');
  stage.style.position = 'fixed';
  stage.style.left = '40px';
  stage.style.top = '30px';
  stage.style.width = '200px';
  stage.style.height = '100px';
  if (transform !== null) {
    stage.style.transform = transform;
    stage.style.transformOrigin = 'top left';
  }
  const child = document.createElement('div');
  child.style.position = 'absolute';
  child.style.left = '24px';
  child.style.top = '16px';
  child.style.width = '60px';
  child.style.height = '32px';
  stage.append(child);
  document.body.append(stage);
  try {
    check(stage, child);
  } finally {
    stage.remove();
  }
}

/** Asserts the unscaled local bounds of the child box mounted by `withBoxStage`. */
function expectChildBox(box: LessonAnimBox | null): void {
  expect(box).not.toBeNull();
  expect(box?.l).toBeCloseTo(24, 1);
  expect(box?.r).toBeCloseTo(84, 1);
  expect(box?.t).toBeCloseTo(16, 1);
  expect(box?.b).toBeCloseTo(48, 1);
  expect(box?.w).toBeCloseTo(60, 1);
  expect(box?.h).toBeCloseTo(32, 1);
  expect(box?.cx).toBeCloseTo(54, 1);
  expect(box?.cy).toBeCloseTo(32, 1);
}

/** Loads the published `anim-kit.js` script tag and cleans it up afterward. */
async function loadPublishedAnimKit(): Promise<void> {
  const script = document.createElement('script');
  try {
    await new Promise<void>((resolve, reject) => {
      script.src = publishedFile('base/anim-kit/anim-kit.js');
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('failed to load anim-kit.js'));
      document.head.append(script);
    });
  } finally {
    script.remove();
  }
}

describe('anim-kit', () => {
  it('registers as a component that draws nothing and implements no interface', () => {
    expect(lessonComponents.get('anim-kit')).toEqual({});
  });

  it('clamps progress values into [0, 1]', () => {
    expect(AnimKit.clamp01(-10)).toBe(0);
    expect(AnimKit.clamp01(0)).toBe(0);
    expect(AnimKit.clamp01(0.35)).toBe(0.35);
    expect(AnimKit.clamp01(1)).toBe(1);
    expect(AnimKit.clamp01(2.5)).toBe(1);
  });

  it('computes cubic easeOut with input clamping', () => {
    expect(AnimKit.easeOut(-0.5)).toBe(0);
    expect(AnimKit.easeOut(0)).toBe(0);
    expect(AnimKit.easeOut(0.5)).toBeCloseTo(0.875, 6);
    expect(AnimKit.easeOut(1)).toBe(1);
    expect(AnimKit.easeOut(3)).toBe(1);
  });

  it('computes cubic easeInOut symmetrically with input clamping', () => {
    expect(AnimKit.easeInOut(-1)).toBe(0);
    expect(AnimKit.easeInOut(0)).toBe(0);
    expect(AnimKit.easeInOut(0.25)).toBeCloseTo(0.0625, 6);
    expect(AnimKit.easeInOut(0.5)).toBeCloseTo(0.5, 6);
    expect(AnimKit.easeInOut(0.75)).toBeCloseTo(0.9375, 6);
    expect(AnimKit.easeInOut(1)).toBe(1);
    expect(AnimKit.easeInOut(1.5)).toBe(1);
  });

  it('interpolates linearly and along quadratic Bezier curves', () => {
    expect(AnimKit.lerp(10, 50, 0)).toBe(10);
    expect(AnimKit.lerp(10, 50, 0.25)).toBe(20);
    expect(AnimKit.lerp(10, 50, 1)).toBe(50);
    expect(AnimKit.lerp(10, -10, 0.5)).toBe(0);
    expect(AnimKit.lerp(0, 10, 1.5)).toBe(15);

    expect(AnimKit.quad(0, 50, 100, 0)).toBe(0);
    expect(AnimKit.quad(0, 50, 100, 0.5)).toBe(50);
    expect(AnimKit.quad(0, 50, 100, 1)).toBe(100);
    // Asymmetric control point: (1-t)^2 * 10 + 2*(1-t)*t * 90 + t^2 * 30 at t = 0.5 = 55
    expect(AnimKit.quad(10, 90, 30, 0.5)).toBe(55);
  });

  it('formats pixel coordinates to one decimal place', () => {
    expect(AnimKit.px(0)).toBe('0.0px');
    expect(AnimKit.px(12)).toBe('12.0px');
    expect(AnimKit.px(12.34)).toBe('12.3px');
    expect(AnimKit.px(-4.56)).toBe('-4.6px');
  });

  it('measures local coordinates in an unscaled container and handles null elements', () => {
    withBoxStage(null, (stage, child) => {
      const scale = AnimKit.stageScale(stage);
      expect(scale.sx).toBeCloseTo(1, 3);
      expect(scale.sy).toBeCloseTo(1, 3);
      expect(AnimKit.measureIn(null, scale)).toBeNull();

      expectChildBox(AnimKit.measureIn(child, scale));
    });
  });

  it('compensates for uniform and non-uniform CSS transform scales', () => {
    withBoxStage('scale(0.5)', (stage, child) => {
      const scale = AnimKit.stageScale(stage);
      expect(scale.sx).toBeCloseTo(0.5, 2);
      expect(scale.sy).toBeCloseTo(0.5, 2);

      expectChildBox(AnimKit.measureIn(child, scale));
    });

    withBoxStage('scale(0.8, 0.5)', (stage, child) => {
      const scale = AnimKit.stageScale(stage);
      expect(scale.sx).toBeCloseTo(0.8, 2);
      expect(scale.sy).toBeCloseTo(0.5, 2);

      expectChildBox(AnimKit.measureIn(child, scale));
    });
  });

  it('falls back to scale 1 when the container has zero layout size', () => {
    const detached = document.createElement('div');
    const scale = AnimKit.stageScale(detached);
    expect(scale.sx).toBe(1);
    expect(scale.sy).toBe(1);
  });

  it('builds SVG arrow markers with default and custom dimensions', () => {
    const marker = AnimKit.arrowMarker('arr-blue', 'var(--th-accent)');
    expect(marker.namespaceURI).toBe(SVG_NS);
    expect(marker.tagName).toBe('marker');
    expect(marker.getAttribute('id')).toBe('arr-blue');
    expect(marker.getAttribute('viewBox')).toBe('0 0 10 10');
    expect(marker.getAttribute('refX')).toBe('8');
    expect(marker.getAttribute('refY')).toBe('5');
    expect(marker.getAttribute('markerWidth')).toBe('6');
    expect(marker.getAttribute('markerHeight')).toBe('6');
    expect(marker.getAttribute('orient')).toBe('auto');

    const path = marker.querySelector('path');
    expect(path?.namespaceURI).toBe(SVG_NS);
    expect(path?.getAttribute('d')).toBe('M0,1 L9,5 L0,9 z');
    expect(path?.getAttribute('fill')).toBe('var(--th-accent)');

    const custom = AnimKit.arrowMarker('arr-custom', '#d97706', {
      width: 8,
      height: 7,
      refX: 7,
      refY: 4,
    });
    expect(custom.getAttribute('markerWidth')).toBe('8');
    expect(custom.getAttribute('markerHeight')).toBe('7');
    expect(custom.getAttribute('refX')).toBe('7');
    expect(custom.getAttribute('refY')).toBe('4');
  });

  it('builds an SVG <defs> container with one arrow marker per entry', () => {
    const defs = AnimKit.arrowDefs(
      [
        ['arr-a', '#2563eb'],
        ['arr-b', '#dc2626'],
      ],
      { refX: 7, width: 5 },
    );
    expect(defs.namespaceURI).toBe(SVG_NS);
    expect(defs.tagName).toBe('defs');
    const markers = [...defs.children];
    expect(markers).toHaveLength(2);
    expect(markers[0]?.getAttribute('id')).toBe('arr-a');
    expect(markers[0]?.getAttribute('refX')).toBe('7');
    expect(markers[0]?.getAttribute('markerWidth')).toBe('5');
    expect(markers[0]?.getAttribute('markerHeight')).toBe('6');
    expect(markers[0]?.querySelector('path')?.getAttribute('fill')).toBe('#2563eb');
    expect(markers[1]?.getAttribute('id')).toBe('arr-b');
    expect(markers[1]?.querySelector('path')?.getAttribute('fill')).toBe('#dc2626');

    const empty = AnimKit.arrowDefs([]);
    expect(empty.children).toHaveLength(0);
  });

  it('builds smooth curly brace SVG paths and returns empty string for short spans', () => {
    expect(AnimKit.curlyBracePath({ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 0, y: -1 }, 10)).toBe('');

    const horiz = AnimKit.curlyBracePath({ x: 10, y: 50 }, { x: 110, y: 50 }, { x: 0, y: -1 }, 10);
    expect(horiz.startsWith('M 10.0 50.0')).toBe(true);
    expect(horiz).toContain('60.0 40.0');
    expect(horiz.endsWith('110.0 50.0')).toBe(true);

    const vert = AnimKit.curlyBracePath({ x: 20, y: 10 }, { x: 20, y: 90 }, { x: 1, y: 0 }, 12);
    expect(vert.startsWith('M 20.0 10.0')).toBe(true);
    expect(vert).toContain('32.0 50.0');
    expect(vert.endsWith('20.0 90.0')).toBe(true);
  });

  it('runs rAF timelines with single-redraw end/hurry semantics, cancellation, and disconnect safety', async () => {
    const root = document.createElement('div');
    document.body.append(root);
    try {
      let stopped = 0;
      const runner = AnimKit.createRunner(root, () => {
        stopped += 1;
      });

      // Hurry with onDone invokes ONLY onDone (never onFrame(1) + onDone).
      const hurryFrames: number[] = [];
      let hurryDone = 0;
      await runner.run(
        500,
        true,
        (t) => hurryFrames.push(t),
        () => {
          hurryDone += 1;
        },
      );
      expect(hurryFrames).toEqual([]);
      expect(hurryDone).toBe(1);
      expect(root.dataset['animating']).toBeUndefined();

      // Zero duration without onDone invokes onFrame(1).
      const zeroFrames: number[] = [];
      await runner.run(0, false, (t) => zeroFrames.push(t));
      expect(zeroFrames).toEqual([1]);

      // Normal completion invokes onFrame only for frac < 1 and onDone exactly once.
      const normalFrames: number[] = [];
      let normalDone = 0;
      await runner.run(
        25,
        false,
        (t) => normalFrames.push(t),
        () => {
          normalDone += 1;
        },
      );
      expect(normalFrames.every((t) => t < 1)).toBe(true);
      expect(normalDone).toBe(1);
      expect(root.dataset['animating']).toBeUndefined();

      // Explicit stop() cancels in-flight rAF, clears data-animating, and calls onStop.
      let cancelDone = 0;
      const inflight = runner.run(
        5000,
        false,
        () => {},
        () => {
          cancelDone += 1;
        },
      );
      expect(root.dataset['animating']).toBe('true');
      runner.stop();
      await inflight;
      expect(root.dataset['animating']).toBeUndefined();
      expect(cancelDone).toBe(0);
      expect(stopped).toBe(1);

      // Disconnected root stops cleanly on the next tick without running onDone.
      let detachedDone = 0;
      const detachedRun = runner.run(
        5000,
        false,
        () => {},
        () => {
          detachedDone += 1;
        },
      );
      root.remove();
      await detachedRun;
      expect(root.dataset['animating']).toBeUndefined();
      expect(detachedDone).toBe(0);
    } finally {
      root.remove();
    }
  });

  it('syncs highlight, spotlight, and dimmed data attributes across target maps', () => {
    const a = document.createElement('div');
    const b = document.createElement('div');
    const map = new Map<string, Element>([
      ['a', a],
      ['b', b],
    ]);
    AnimKit.syncHighlights([map], ['a'], ['b']);
    expect(a.getAttribute('data-highlighted')).toBe('true');
    expect(a.getAttribute('data-spotlight')).toBeNull();
    expect(a.getAttribute('data-dimmed')).toBe('true');
    expect(b.getAttribute('data-highlighted')).toBeNull();
    expect(b.getAttribute('data-spotlight')).toBe('true');
    expect(b.getAttribute('data-dimmed')).toBeNull();

    AnimKit.syncHighlights([map], [], []);
    expect(a.hasAttribute('data-highlighted')).toBe(false);
    expect(a.hasAttribute('data-dimmed')).toBe(false);
    expect(b.hasAttribute('data-spotlight')).toBe(false);
  });

  it('keeps an existing AnimKit global intact and initializes cleanly on cold script load', async () => {
    const original = globalThis.AnimKit;
    await loadPublishedAnimKit();
    expect(globalThis.AnimKit).toBe(original);

    try {
      Reflect.deleteProperty(globalThis, 'AnimKit');
      await loadPublishedAnimKit();
      expect(globalThis.AnimKit).toBeDefined();
      expect(globalThis.AnimKit.easeOut(0.5)).toBeCloseTo(0.875, 6);
      expect(globalThis.AnimKit.px(10)).toBe('10.0px');
    } finally {
      globalThis.AnimKit = original;
    }
  });
});
