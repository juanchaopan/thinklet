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
const OUT = join(HERE, 'shots', 'stage1');
mkdirSync(OUT, { recursive: true });

async function openDemo(browser, comp, viewport = { width: 1280, height: 900 }, opts = {}) {
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    reducedMotion: opts.reducedMotion || 'no-preference',
  });
  const page = await ctx.newPage();
  const externalReqs = [];
  page.on('request', (req) => {
    const u = req.url();
    if (!u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:')) {
      externalReqs.push(u);
    }
  });
  const url = pathToFileURL(join(HERE, 'components', 'logic', comp, 'demo.html')).href;
  await page.goto(url, { waitUntil: 'load' });
  // Wait for ComponentDemo start button or auto-ready
  const startBtn = page.locator('button', { hasText: '开始' }).first();
  if (await startBtn.isVisible().catch(() => false)) {
    await startBtn.click();
  }
  await page.waitForFunction(() => window.ComponentDemo && window.ComponentDemo.ready, null, {
    timeout: 10000,
  });
  await page.evaluate(() => window.ComponentDemo.ready);
  await page.waitForTimeout(250);
  return { ctx, page, externalReqs };
}

async function clickCmd(page, partialText, waitMs = 1800) {
  const btn = page.locator('.dk-controls button, button', { hasText: partialText }).first();
  await btn.waitFor({ state: 'visible', timeout: 5000 });
  await btn.click();
  await page.waitForTimeout(waitMs);
}

async function shotStage(page, file, stageIdx = 0) {
  const stage = page.locator('.dk-stage').nth(stageIdx);
  await stage.scrollIntoViewIfNeeded();
  await page.waitForTimeout(80);
  await stage.screenshot({ path: file });
  console.log('SHOT:', file);
}

const browser = await chromium.launch();
const issues = [];

try {
  // 1. number-line
  {
    const { ctx, page, externalReqs } = await openDemo(browser, 'number-line');
    // Slide double-zero absolute value (capture mid-flight + end)
    const btn1 = page.locator('button', { hasText: '双零点' }).first();
    await btn1.click();
    await page.waitForTimeout(750);
    await shotStage(page, join(OUT, 'number-line--slide-mid--desktop.png'), 2);
    await page.waitForTimeout(1600);
    await shotStage(page, join(OUT, 'number-line--slide-end--desktop.png'), 2);
    await shotStage(page, join(OUT, 'number-line--slide-end--phone.png'), 0);

    // Zones
    await clickCmd(page, '零点分段', 1300);
    await shotStage(page, join(OUT, 'number-line--zones--desktop.png'), 2);

    // Inequality interval + boundary slide
    await clickCmd(page, '不等式区间', 2100);
    await shotStage(page, join(OUT, 'number-line--interval--desktop.png'), 2);

    // Moving segments + 2 freeze frames
    await clickCmd(page, '动点', 2400);
    await shotStage(page, join(OUT, 'number-line--motion-freezes--desktop.png'), 2);
    await shotStage(page, join(OUT, 'number-line--motion-freezes--phone.png'), 0);

    // Fold symmetry
    await clickCmd(page, '对折', 1500);
    await shotStage(page, join(OUT, 'number-line--fold--desktop.png'), 2);

    // Polygon rolling
    const btnRoll = page.locator('button', { hasText: '滚动' }).first();
    await btnRoll.click();
    await page.waitForTimeout(850);
    await shotStage(page, join(OUT, 'number-line--roll-mid--desktop.png'), 2);
    await page.waitForTimeout(2100);
    await shotStage(page, join(OUT, 'number-line--roll-end--desktop.png'), 2);

    // Interactive answer (interval)
    await clickCmd(page, '区间交互', 600);
    await shotStage(page, join(OUT, 'number-line--answer-interval--desktop.png'), 2);

    const errs = await page.evaluate(() => window.ComponentDemo.errors);
    if (errs.length) issues.push(`number-line errors: ${errs.join('; ')}`);
    if (externalReqs.length) issues.push(`number-line external: ${externalReqs.join(', ')}`);
    await ctx.close();
  }

  // 2. geo-motion
  {
    const { ctx, page, externalReqs } = await openDemo(browser, 'geo-motion');
    // Angle sweep (mid + end)
    const btnAng = page.locator('button', { hasText: '角度' }).first();
    await btnAng.click();
    await page.waitForTimeout(550);
    await shotStage(page, join(OUT, 'geo-motion--angle-mid--desktop.png'), 2);
    await page.waitForTimeout(1400);
    await shotStage(page, join(OUT, 'geo-motion--angle-end--desktop.png'), 2);

    // Splice + braces
    await clickCmd(page, '拼接', 1400);
    await clickCmd(page, '对边括号', 1100);
    await shotStage(page, join(OUT, 'geo-motion--splice-brace--desktop.png'), 2);
    await shotStage(page, join(OUT, 'geo-motion--splice-brace--phone.png'), 0);

    // Rope compare
    await clickCmd(page, '盈亏', 1600);
    await shotStage(page, join(OUT, 'geo-motion--compare--desktop.png'), 2);

    // Circular track motion with freezes
    await clickCmd(page, '环形跑道', 2400);
    await shotStage(page, join(OUT, 'geo-motion--track-loop--desktop.png'), 2);
    await shotStage(page, join(OUT, 'geo-motion--track-loop--phone.png'), 0);

    const errs = await page.evaluate(() => window.ComponentDemo.errors);
    if (errs.length) issues.push(`geo-motion errors: ${errs.join('; ')}`);
    if (externalReqs.length) issues.push(`geo-motion external: ${externalReqs.join(', ')}`);
    await ctx.close();
  }

  // 3. flow-chart
  {
    const { ctx, page, externalReqs } = await openDemo(browser, 'flow-chart');
    // Loop iteration
    const btnLoop = page.locator('button', { hasText: '循环迭代' }).first();
    await btnLoop.click();
    await page.waitForTimeout(900);
    await shotStage(page, join(OUT, 'flow-chart--loop-mid--desktop.png'), 2);
    await page.waitForTimeout(2600);
    await shotStage(page, join(OUT, 'flow-chart--loop-end--desktop.png'), 2);

    // Backtrack
    await clickCmd(page, '逆向倒推反亮', 4500);
    await shotStage(page, join(OUT, 'flow-chart--backtrack--desktop.png'), 2);
    await shotStage(page, join(OUT, 'flow-chart--backtrack--phone.png'), 0);

    // Even/odd branch + backtrack
    await clickCmd(page, '奇偶分岔流程图', 500);
    await clickCmd(page, '奇偶分岔逆向', 4200);
    await shotStage(page, join(OUT, 'flow-chart--branch-backtrack--desktop.png'), 2);

    const errs = await page.evaluate(() => window.ComponentDemo.errors);
    if (errs.length) issues.push(`flow-chart errors: ${errs.join('; ')}`);
    if (externalReqs.length) issues.push(`flow-chart external: ${externalReqs.join(', ')}`);
    await ctx.close();
  }

  // 4. relation-table
  {
    const { ctx, page, externalReqs } = await openDemo(browser, 'relation-table');
    // Time shift + links
    const btnShift = page.locator('button', { hasText: '时间推移' }).first();
    await btnShift.click();
    await page.waitForTimeout(550);
    await shotStage(page, join(OUT, 'relation-table--shift-mid--desktop.png'), 2);
    await page.waitForTimeout(1300);
    await clickCmd(page, '等量关系', 1200);
    await shotStage(page, join(OUT, 'relation-table--age-links--desktop.png'), 2);
    await shotStage(page, join(OUT, 'relation-table--age-links--phone.png'), 0);

    // Work-rate piecewise progress
    await clickCmd(page, '分段合做', 500);
    await clickCmd(page, '推进第 1 段', 1200);
    await clickCmd(page, '推进第 2 段', 1300);
    await shotStage(page, join(OUT, 'relation-table--work-progress--desktop.png'), 2);
    await shotStage(page, join(OUT, 'relation-table--work-progress--phone.png'), 0);

    const errs = await page.evaluate(() => window.ComponentDemo.errors);
    if (errs.length) issues.push(`relation-table errors: ${errs.join('; ')}`);
    if (externalReqs.length) issues.push(`relation-table external: ${externalReqs.join(', ')}`);
    await ctx.close();
  }

  // 5. Reduced-motion smoke check across all 4 components
  for (const comp of ['number-line', 'geo-motion', 'flow-chart', 'relation-table']) {
    const { ctx, page } = await openDemo(browser, comp, { width: 1280, height: 900 }, {
      reducedMotion: 'reduce',
    });
    const errs = await page.evaluate(() => window.ComponentDemo.errors);
    if (errs.length) issues.push(`${comp} (reduced-motion) errors: ${errs.join('; ')}`);
    await ctx.close();
  }
} finally {
  await browser.close();
}

if (issues.length > 0) {
  console.error('ISSUES FOUND:\n' + issues.join('\n'));
  process.exit(1);
}
console.log('ALL STAGE 1 SCREENSHOTS & CHECKS PASSED!');
