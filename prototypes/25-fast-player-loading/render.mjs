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

const STATES = [
  'loading-progress',
  'loading-failed',
  'scene-loading-pill',
  'scene-loading-pill-failed',
];

const SIZES = [
  { name: 'phone', width: 390, height: 844, hasTouch: true },
  { name: 'tablet', width: 820, height: 1180, hasTouch: true },
  { name: 'desktop', width: 1440, height: 900, hasTouch: false },
];

const indexUrl = pathToFileURL(join(HERE, 'index.html')).href;
const browser = await chromium.launch();

try {
  for (const state of STATES) {
    for (const size of SIZES) {
      const context = await browser.newContext({
        viewport: { width: size.width, height: size.height },
        hasTouch: size.hasTouch,
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();
      await page.goto(`${indexUrl}?state=${state}`, { waitUntil: 'load' });
      const file = join(OUT, `${state}--${size.name}.png`);
      await page.screenshot({ path: file });
      await context.close();
      console.log(file);
    }
  }
} finally {
  await browser.close();
}
