import type { ThemeFile } from '@thinklet/contracts';
import { userEvent } from 'vitest/browser';
import { COMPONENTS_FOLDER, lessonComponents } from '../registry';
import { applyTheme } from '../theme';
import { TEST_THEME } from './test-stage';

// Stage controls and teach tools under test: a registered component drawn
// as the stage draws it, into a host placed on a stage that fills the
// screen, painted in the test theme with glass and paper colours of its
// own, with the published stylesheets of the component and what it needs
// on the page. A component is drawn as a practice draws it, or as a
// lecture does. Nothing here is the product's theme.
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

/** The paper, ivory, ink and printed music the teach tools are made of, in colours written for the tests. */
const PAPER_COLOURS = {
  'paper-back': '#dcc8a6',
  ivory: '#fffdf8',
  'accent-ink': '#4b23c9',
  wrong: '#c8452f',
  'wood-a': '#e9c98f',
  ebony: '#2a211a',
  'sheet-a': '#fbf8f1',
  'sheet-b': '#f1ebdf',
  'ink-strong': '#160f1c',
  staff: '#8d8292',
} as const;

/** The test theme with the glass and paper colours, so a control reads as it does on a lesson's stage. */
export const CONTROL_THEME: ThemeFile = {
  constants: { ...TEST_THEME.constants, ...GLASS_COLOURS, ...PAPER_COLOURS },
};

/** What the stage offers a control in a mode: no flights between regions, changes made at once. */
const environmentOf = (mode: 'practice' | 'lecture'): LessonComponentEnvironment => ({
  mode,
  moveMs: 0,
  swap: (change: () => void) => {
    change();
  },
  lift: () => undefined,
});

const PRACTICE = environmentOf('practice');
const LECTURE = environmentOf('lecture');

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

/** A host at a place on a stage. */
function hostAt(place: ControlPlace, stage: HTMLElement): HTMLElement {
  const host = document.createElement('div');
  host.style.cssText = `position: absolute; ${PLACES[place]}`;
  stage.append(host);
  return host;
}

/** Draws a registered control into a host as the stage of a mode does, recording the events it sends. */
function mount(
  name: string,
  input: unknown,
  host: HTMLElement,
  environment: LessonComponentEnvironment,
): DrawnControl {
  const create = lessonComponents.get(name)?.create;
  if (create === undefined) throw new Error(`${name} is not a registered component that draws`);
  const instance = create(host, structuredClone(input), environment);
  drawn.push(instance);
  const events: LessonComponentEvent[] = [];
  instance.on((event) => {
    events.push(event);
  });
  return { instance, host, events };
}

/** Draws a registered control at a place on a stage (a new one unless given) as a practice does, recording the events it sends. */
export function drawControl(
  name: string,
  input: unknown = {},
  place: ControlPlace = 'center',
  stage: HTMLElement = controlStage(),
): DrawnControl {
  return mount(name, input, hostAt(place, stage), PRACTICE);
}

/** Draws a registered control as drawControl does, but as a lecture does. */
export function drawLectureControl(
  name: string,
  input: unknown = {},
  place: ControlPlace = 'center',
  stage: HTMLElement = controlStage(),
): DrawnControl {
  return mount(name, input, hostAt(place, stage), LECTURE);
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
