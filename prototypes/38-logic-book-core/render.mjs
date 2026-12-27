import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(
  require.resolve('playwright', {
    paths: [process.cwd(), resolve(process.cwd(), 'e2e'), resolve(process.cwd(), 'apps/web')],
  }),
);

const HERE = fileURLToPath(new URL('.', import.meta.url));
const OUT = process.argv[2] || join(HERE, 'shots');
mkdirSync(OUT, { recursive: true });

const SIZES = [
  { name: 'phone', width: 390, height: 844, hasTouch: true },
  { name: 'tablet', width: 820, height: 1180, hasTouch: true },
  { name: 'desktop', width: 1440, height: 900, hasTouch: false },
];

// Core screens captured across phone / tablet / desktop
const SCREENS = [
  { name: 'deduce-transpose-flight', query: 'state=transform-transpose&t=350' },
  { name: 'deduce-cancel', query: 'state=transform-cancel&t=400' },
  { name: 'deduce-decompose', query: 'state=decompose-shortdiv' },
  { name: 'deduce-branch-tree', query: 'state=branch-param' },
  { name: 'answer-chips-set', query: 'state=answer-chips-set' },
  { name: 'answer-slots-keypad', query: 'state=answer-slots-keypad' },
];

// Animation key frames (desktop) for transpose flight & sign flip (0ms -> 350ms -> 700ms)
const KEYFRAMES = [
  { name: 'anim-transpose--desktop--0ms', query: 'state=transform-transpose&t=0', size: SIZES[2] },
  {
    name: 'anim-transpose--desktop--350ms',
    query: 'state=transform-transpose&t=350',
    size: SIZES[2],
  },
  {
    name: 'anim-transpose--desktop--700ms',
    query: 'state=transform-transpose&t=700',
    size: SIZES[2],
  },
];

const indexUrl = pathToFileURL(join(HERE, 'index.html')).href;
const browser = await chromium.launch();

try {
  for (const screen of SCREENS) {
    for (const size of SIZES) {
      const context = await browser.newContext({
        viewport: { width: size.width, height: size.height },
        hasTouch: size.hasTouch,
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();
      await page.goto(`${indexUrl}?${screen.query}&shot=1`, { waitUntil: 'load' });
      const file = join(OUT, `${screen.name}--${size.name}.png`);
      await page.screenshot({ path: file });
      await context.close();
      console.log(file);
    }
  }
  for (const kf of KEYFRAMES) {
    const context = await browser.newContext({
      viewport: { width: kf.size.width, height: kf.size.height },
      hasTouch: kf.size.hasTouch,
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    await page.goto(`${indexUrl}?${kf.query}&shot=1`, { waitUntil: 'load' });
    const file = join(OUT, `${kf.name}.png`);
    await page.screenshot({ path: file });
    await context.close();
    console.log(file);
  }
} finally {
  await browser.close();
}
