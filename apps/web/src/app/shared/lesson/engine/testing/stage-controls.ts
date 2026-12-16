import type { ThemeFile } from '@thinklet/contracts';
import { userEvent } from 'vitest/browser';
import { COMPONENTS_FOLDER, lessonComponents } from '../registry';
import { applyTheme } from '../theme';
import { TEST_THEME } from './test-stage';

// Stage controls under test: a registered component drawn as the stage
// draws it, into a host placed on a stage that fills the screen, painted in
// the test theme with glass colours of its own, with the published
// stylesheets of the component and what it needs on the page. Nothing here
// is the product's theme.
//
// The test files share one browser page, and the browser keeps on it
// whether the last focus came from a key or a press, which decides whether
// an element focused by script shows its keyboard focus ring. A test may
// end on a key, so a control test file starts (when it puts its
// stylesheets on the page) and every control test ends (when its stages
// are taken down) by pressing the mouse on something that takes focus:
// each starts as a child who tapped, and leaves the page so for the files
// after it.

/** Where a control stands on the test stage. */
export type ControlPlace =
  'top' | 'top-start' | 'top-end' | 'center' | 'bottom' | 'bottom-start' | 'bottom-end';

/** A control drawn on the test stage, and the events it sent. */
export interface DrawnControl {
  readonly instance: LessonComponentInstance;
  readonly host: HTMLElement;
  readonly events: LessonComponentEvent[];
}

/** The glass the stage controls are made of, in colours written for the tests. */
const GLASS_COLOURS = {
  glass: '#231b33',
  'glass-hi': '#33284a',
  'glass-ink': '#f7f1ff',
  'glass-accent': '#a98bff',
  button: '#6040d0',
  'button-hi': '#8460ee',
  'glass-photo': '#3a2f4f',
  alert: '#ff8a7a',
  'alert-ink': '#ffd9d2',
  'glass-right': '#1d6e4d',
  'glass-right-ink': '#e6fff3',
  'glass-wrong': '#93304b',
  'glass-wrong-ink': '#ffe6ee',
  'wood-b': '#d4a86c',
  'wood-ink': '#3f260c',
} as const;

/** The test theme with the glass colours, so text on the glass reads as it does on a lesson's stage. */
export const CONTROL_THEME: ThemeFile = {
  constants: { ...TEST_THEME.constants, ...GLASS_COLOURS },
};

/** What the stage offers a control: no flights between regions, changes made at once. */
const ENVIRONMENT: LessonComponentEnvironment = {
  mode: 'practice',
  moveMs: 0,
  swap: (change: () => void) => {
    change();
  },
  lift: () => undefined,
};

const PLACES: Readonly<Record<ControlPlace, string>> = {
  top: 'top: 16px; left: 16px; right: 16px; display: flex; justify-content: center',
  'top-start': 'top: 16px; left: 16px; display: flex',
  'top-end': 'top: 16px; right: 16px; display: flex',
  center: 'inset: 16px; display: flex; align-items: center; justify-content: center',
  bottom: 'bottom: 16px; left: 16px; right: 16px',
  'bottom-start': 'bottom: 16px; left: 16px; display: flex',
  'bottom-end': 'bottom: 16px; right: 16px; display: flex',
};

/** The stages on the page and the controls drawn on them, taken down by removeStages. */
const stages: HTMLElement[] = [];
const drawn: LessonComponentInstance[] = [];

/** The address the site serves a published component file at. */
export function publishedFile(path: string): string {
  return `/${COMPONENTS_FOLDER}${path}`;
}

/** Presses the mouse on a spot that takes focus, then takes the spot away, so the page's last focus came from a press. */
async function pressMouse(): Promise<void> {
  const spot = document.createElement('div');
  spot.tabIndex = -1;
  spot.style.cssText = 'position: fixed; top: 0; left: 0; width: 8px; height: 8px';
  document.body.append(spot);
  try {
    await userEvent.click(spot);
  } finally {
    spot.remove();
  }
}

/** Puts published stylesheets on the page, each once, and resolves when they apply, the page in mouse mode. */
export async function useComponentStyles(...paths: string[]): Promise<void> {
  await Promise.all(
    paths.map((path) => {
      const href = publishedFile(path);
      if (document.head.querySelector(`link[href="${href}"]`)) return Promise.resolve();
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      const loaded = new Promise<void>((resolve, reject) => {
        link.onload = () => {
          resolve();
        };
        link.onerror = () => {
          reject(new Error(`${href} did not load`));
        };
      });
      document.head.append(link);
      return loaded;
    }),
  );
  await pressMouse();
}

/** A stage that fills the screen, painted in the control theme. */
export function controlStage(): HTMLElement {
  const stage = document.createElement('div');
  stage.style.cssText =
    'position: fixed; inset: 0; background: linear-gradient(160deg, var(--th-paper-a), var(--th-paper-b))';
  applyTheme(stage, CONTROL_THEME);
  document.body.append(stage);
  stages.push(stage);
  return stage;
}

/** Draws a registered control at a place on a stage (a new one unless given), recording the events it sends. */
export function drawControl(
  name: string,
  input: unknown = {},
  place: ControlPlace = 'center',
  stage: HTMLElement = controlStage(),
): DrawnControl {
  const create = lessonComponents.get(name)?.create;
  if (create === undefined) throw new Error(`${name} is not a registered component that draws`);
  const host = document.createElement('div');
  host.style.cssText = `position: absolute; ${PLACES[place]}`;
  stage.append(host);
  const instance = create(host, structuredClone(input), ENVIRONMENT);
  drawn.push(instance);
  const events: LessonComponentEvent[] = [];
  instance.on((event) => {
    events.push(event);
  });
  return { instance, host, events };
}

/** Stops every control drawn, takes the stages off the page and leaves it in mouse mode, for the tests that run next on it. */
export async function removeStages(): Promise<void> {
  for (const instance of drawn.splice(0)) instance.stop();
  for (const stage of stages.splice(0)) stage.remove();
  await pressMouse();
}

/** The names of the events a control sent, in order. */
export function eventNames(control: DrawnControl): string[] {
  return control.events.map((event) => event.name);
}
