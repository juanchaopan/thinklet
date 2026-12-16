import { componentCatalogSchema } from '@thinklet/contracts';
import { publishedFile } from '../../../engine/testing/stage-controls';

// Every component's demo page, opened as the site publishes it: its
// stylesheets load, it starts, every button on it is pressed, and it meets
// no error on the way. The runtime and the demo kit are what the pages
// stand on and have no page of their own.

/** The components with no demo page. */
const WITHOUT_PAGE = new Set(['runtime', 'demo-kit']);

/** How long the page is given after a press, and after its last one, for what the press started. */
const PRESS_MS = 20;
const AFTER_MS = 300;

const pause = (milliseconds: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });

/** Every published component, as category/name. */
async function components(): Promise<string[]> {
  const response = await fetch(publishedFile('catalog.json'));
  const catalog = componentCatalogSchema.parse(await response.json());
  return Object.entries(catalog).flatMap(([category, names]) =>
    names.filter((name) => !WITHOUT_PAGE.has(name)).map((name) => `${category}/${name}`),
  );
}

/** Opens a demo page in a frame and resolves with its window once it has loaded. */
async function open(path: string, frames: HTMLIFrameElement[]): Promise<Window> {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'width: 1280px; height: 800px; border: 0';
  const loaded = new Promise<void>((resolve) => {
    frame.addEventListener('load', () => {
      resolve();
    });
  });
  frame.src = publishedFile(`${path}/demo.html`);
  document.body.append(frame);
  frames.push(frame);
  await loaded;
  const view = frame.contentWindow;
  if (view === null) throw new Error(`${path}: the page has no window`);
  return view;
}

/** The page's demo kit, the global its script sets, if that script ran. */
function kitOf(view: Window): ComponentDemoKit | undefined {
  return Reflect.get(view, 'ComponentDemo') as ComponentDemoKit | undefined;
}

/** The stylesheets a demo page links that did not load. */
function stylesMissing(view: Window): string[] {
  const links = [...view.document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')];
  return links.filter((link) => link.sheet === null).map((link) => link.href);
}

/** Presses every button of a demo page after 开始, one after another. */
async function pressAll(view: Window): Promise<void> {
  const buttons = [...view.document.querySelectorAll<HTMLButtonElement>('.dk-commands button')];
  for (const button of buttons) {
    button.click();
    await pause(PRESS_MS);
  }
  await pause(AFTER_MS);
}

const frames: HTMLIFrameElement[] = [];

afterEach(() => {
  for (const frame of frames.splice(0)) frame.remove();
});

describe('the components’ demo pages', () => {
  it('runs every demo page from 开始 through each of its buttons with no error', async () => {
    const paths = await components();
    expect(paths).toContain('stage/narration');

    for (const path of paths) {
      const view = await open(path, frames);
      const kit = kitOf(view);
      expect(kit, `${path}: the page has the demo kit`).toBeDefined();
      expect(stylesMissing(view), path).toEqual([]);
      view.document.querySelector<HTMLButtonElement>('.dk-start')?.click();
      await kit?.ready;
      await pressAll(view);

      expect(kit?.errors, path).toEqual([]);
      expect(view.document.querySelectorAll('.dk-commands button:disabled'), path).toHaveLength(0);
      for (const frame of frames.splice(0)) frame.remove();
    }
  }, 120_000);
});
