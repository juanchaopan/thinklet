import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(
  require.resolve('playwright', {
    paths: [process.cwd(), resolve(process.cwd(), 'e2e'), resolve(process.cwd(), 'apps/web')],
  }),
);

const OUT = resolve('prototypes/39-logic-dynamic-units/shots/upgrades');
mkdirSync(OUT, { recursive: true });

const BASE = 'http://127.0.0.1:4390';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });

// 1. Number line: straight horizontal distance segments + 3D paper-flap fold keyframes
await page.goto(`${BASE}/components/logic/number-line/demo.html`, { waitUntil: 'networkidle' });
await page.waitForTimeout(450);

// Symbolic a < 0 < b straight horizontal distance segments
await page.locator('[data-preset="symbolic"]').click();
await page.waitForTimeout(450);
await page.locator('#main').screenshot({ path: resolve(OUT, 'nl-straight-dist.png') });

// 3D paper-flap fold keyframes (mid-air, slap-down, settled)
await page.locator('[data-cmd="fold"]').click();
await page.waitForTimeout(500);
await page.locator('#main').screenshot({ path: resolve(OUT, 'nl-fold-mid.png') });
await page.waitForTimeout(600);
await page.locator('#main').screenshot({ path: resolve(OUT, 'nl-fold-slap.png') });
await page.waitForTimeout(1800);
await page.locator('#main').screenshot({ path: resolve(OUT, 'nl-fold-end.png') });

// Distance-min slide with straight horizontal segments
await page.locator('[data-preset="slide2"]').click();
await page.waitForTimeout(250);
await page.locator('[data-cmd="slide"]').click();
await page.waitForTimeout(1050);
await page.locator('#main').screenshot({ path: resolve(OUT, 'nl-slide-straight.png') });

// 2. Geo motion: capsule mover badges + track freezes
await page.goto(`${BASE}/components/logic/geo-motion/demo.html`, { waitUntil: 'networkidle' });
await page.waitForTimeout(450);
await page.locator('[data-action="runLine"]').click();
await page.waitForTimeout(2600);
await page.locator('#main').screenshot({ path: resolve(OUT, 'gm-track-freezes.png') });

await browser.close();
console.log('Captured upgrade screenshots in', OUT);
