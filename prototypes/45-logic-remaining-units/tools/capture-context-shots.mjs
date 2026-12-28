import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(
  require.resolve('playwright', { paths: [process.cwd(), resolve('e2e'), resolve('apps/web')] }),
);

const BASE = process.env.PROTO_URL || 'http://127.0.0.1:4395';
const OUT = resolve('prototypes/45-logic-remaining-units/shots/context-check');
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();

async function stepUntilMatch(item, wantCtl, vp, fileName, extraClicks = 0) {
  const ctx = await browser.newContext({ viewport: vp });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text());
  });
  await page.goto(`${BASE}/lecture.html?item=${encodeURIComponent(item)}`, {
    waitUntil: 'networkidle',
  });
  const start = page.locator('button', { hasText: '开始' }).first();
  if (await start.isVisible({ timeout: 5000 }).catch(() => false)) await start.click();
  await page.waitForTimeout(350);
  const next = page.locator('button[aria-label="下一幕"]').first();
  for (let i = 0; i < 45; i++) {
    const found = await page.evaluate((ctl) => {
      const m = document.querySelector('[data-region="match"] .lx-slot, [data-region="answer"] .lx-slot');
      return Boolean(m && m.getAttribute('data-ctl') === ctl && m.getBoundingClientRect().width > 20);
    }, wantCtl);
    if (found) break;
    if (await next.isEnabled().catch(() => false)) {
      await next.click();
      await page.waitForTimeout(260);
    } else {
      await page.waitForTimeout(300);
    }
  }
  for (let k = 0; k < extraClicks; k++) {
    if (await next.isEnabled().catch(() => false)) {
      await next.click();
      await page.waitForTimeout(300);
    }
  }
  // Wait for animations/speech step to land cleanly
  await page.waitForTimeout(1600);
  const info = await page.evaluate(() => {
    const r = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return {
        ctl: el.getAttribute('data-ctl'),
        x: Math.round(b.x),
        y: Math.round(b.y),
        w: Math.round(b.width),
        h: Math.round(b.height),
      };
    };
    return {
      scrollX: document.documentElement.scrollWidth > window.innerWidth + 1,
      scrollY: document.documentElement.scrollHeight > window.innerHeight + 1,
      strip: r('[data-region="strip"] .lx-slot'),
      lead: r('[data-region="lead"] .lx-slot'),
      match: r('[data-region="match"] .lx-slot'),
      answer: r('[data-region="answer"] .lx-slot'),
      wheelOn: [...document.querySelectorAll('.lx-fit.wheel-on')].map((x) =>
        x.parentElement?.getAttribute('data-region'),
      ),
    };
  });
  await page.screenshot({ path: join(OUT, fileName) });
  console.log(fileName, JSON.stringify(info), errs.length ? 'ERRS: ' + errs.join(';') : 'OK');
  await ctx.close();
}

await stepUntilMatch('line-angle-dynamics', 'canvas', { width: 1440, height: 900 }, 'u24-a-canvas-desktop.png', 1);
await stepUntilMatch('line-angle-dynamics', 'canvas', { width: 820, height: 1180 }, 'u24-a-canvas-tablet.png', 1);
await stepUntilMatch('line-angle-dynamics', 'canvas', { width: 390, height: 844 }, 'u24-a-canvas-phone.png', 1);
await stepUntilMatch('line-angle-dynamics', 'canvas', { width: 844, height: 390 }, 'u24-a-canvas-landscape.png', 1);
await stepUntilMatch('line-angle-dynamics', 'answer', { width: 1440, height: 900 }, 'u24-a-answer-desktop.png', 0);
await stepUntilMatch('motion-surplus-splice', 'canvas', { width: 1440, height: 900 }, 'u15-existing-canvas-desktop.png', 1);
await stepUntilMatch('table-change-work', 'canvas', { width: 1440, height: 900 }, 'u16-existing-canvas-desktop.png', 1);
await stepUntilMatch('ratio-applications', 'canvas', { width: 1440, height: 900 }, 'u19-new-canvas-desktop.png', 1);
await stepUntilMatch('segments-advanced', 'canvas', { width: 1440, height: 900 }, 'u22-new-canvas-desktop.png', 1);

await browser.close();
