import { lessonComponents } from '../app/shared/lesson/engine/registry';
import {
  removeStages,
  useComponentStyles,
  type DrawnControl,
} from '../app/shared/lesson/engine/testing/stage-controls';
import { nextFrames } from './pointer';
import { expectScreenshotsAtEverySize } from './screenshots';

// The teach tools under test (the choice, the fill-in, the statement, the
// question text) stand on the score library, loaded as the site publishes
// it, and on the teach paper's look and its two faces. A tool lays itself
// out for the width it is drawn at, so each screenshot size draws it again.

/** What a test drew on a stage of its own: the host it drew into. */
export interface Drawn {
  readonly host: HTMLElement;
}

/** Resolves after a number of milliseconds of real time. */
export function pause(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

/**
 * Presses the middle of an element as a finger does, without the checks a
 * click makes first: a press on what is ruled out or locked must reach the
 * tool, which is what says no.
 */
export function press(target: Element): void {
  const box = target.getBoundingClientRect();
  const at = {
    bubbles: true,
    clientX: box.left + box.width / 2,
    clientY: box.top + box.height / 2,
  };
  target.dispatchEvent(new PointerEvent('pointerdown', at));
  target.dispatchEvent(new PointerEvent('pointerup', at));
}

/** Loads the score library and puts the teach paper's stylesheets and a tool's own on the page. */
export async function useTeachTools(...styles: string[]): Promise<void> {
  await lessonComponents.load(['abcjs']);
  await useComponentStyles(
    'base/font-cormorant-garamond/font-cormorant-garamond.css',
    'base/font-caveat/font-caveat.css',
    'teach/teach-paper/teach-paper.css',
    ...styles,
  );
  await document.fonts.ready;
}

/**
 * Captures a tool at every size, drawn by `draw` (which brings it into its
 * state) alone on the page at each size: every stage drawn before, the
 * test's own included, is taken down first, so nothing it left moving or
 * marked shows through. A test captures last.
 */
export async function expectToolAtEverySize(name: string, draw: () => Drawn): Promise<void> {
  await expectScreenshotsAtEverySize(name, undefined, {
    prepare: async () => {
      await removeStages();
      draw();
      await document.fonts.ready;
      await nextFrames();
    },
  });
}

/** The element a tool drew that matches a selector, or a failure. */
export function part(host: Element, selector: string): HTMLElement {
  const found = host.querySelector<HTMLElement>(selector);
  if (found === null) throw new Error(`Nothing matches ${selector}`);
  return found;
}

/**
 * Checks a tool whose writing grows smaller to fit a view lower than it
 * is: the root `selector` matches scales its writing by the custom property
 * `scale`, to the share of its height the view leaves, never below `floor`,
 * and at full size given room to spare or no view at all.
 */
export function expectWritingToFit(
  control: DrawnControl,
  selector: string,
  scale: string,
  floor: number,
): void {
  const root = part(control.host, selector);
  const full = root.offsetHeight;
  const scaled = (view: LessonSize | null) => {
    control.instance.fit(view);
    return Number(root.style.getPropertyValue(scale));
  };

  expect(scaled({ width: 400, height: full * 0.8 })).toBeCloseTo(0.8, 2);
  expect(scaled({ width: 400, height: 10 })).toBe(floor);
  expect(scaled({ width: 400, height: full * 2 })).toBe(1);
  expect(scaled(null)).toBe(1);
}
