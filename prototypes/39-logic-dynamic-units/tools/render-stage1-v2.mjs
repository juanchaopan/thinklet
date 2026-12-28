// Captures Stage 1 v2 keyframe sequences (start -> mid -> end), all modes,
// 360px narrow-box views, and a full design-review page overview.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(
  require.resolve('playwright', {
    paths: [process.cwd(), resolve(process.cwd(), 'e2e'), resolve(process.cwd(), 'apps/web')],
  }),
);

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT = join(ROOT, 'shots', 'stage1-v2');
mkdirSync(OUT, { recursive: true });
const BASE_URL = process.env.PROTO_URL || 'http://127.0.0.1:4390';

async function openComp(browser, comp) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE_URL}/components/logic/${comp}/demo.html`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#main > *', { timeout: 10000 });
  await page.waitForTimeout(200);
  return { ctx, page };
}

async function clickChip(page, text, waitMs = 300) {
  const btn = page.locator('button.chip', { hasText: text }).first();
  await btn.waitFor({ state: 'visible', timeout: 5000 });
  await btn.click();
  if (waitMs > 0) await page.waitForTimeout(waitMs);
}

async function shotMain(page, name) {
  const el = page.locator('section.stage').first();
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(60);
  const file = join(OUT, name);
  await el.screenshot({ path: file });
  console.log('SHOT:', file);
}

async function shotNarrow(page, name) {
  const el = page.locator('#narrow');
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(60);
  const file = join(OUT, name);
  await el.screenshot({ path: file });
  console.log('SHOT:', file);
}

const browser = await chromium.launch();
try {
  // 1. number-line (including full design-review page shot + symbolic ticks + moving segments + keyframe seq + answers)
  {
    const { ctx, page } = await openComp(browser, 'number-line');
    // Full page overview with boundary on
    await page.screenshot({ path: join(OUT, '00-demo-page-overview--number-line.png'), fullPage: true });
    console.log('SHOT:', join(OUT, '00-demo-page-overview--number-line.png'));

    // Turn off boundary dashed chrome for clean stage shots
    await page.click('#toggle-boundary');

    // Slide double-zero keyframes: start -> mid -> end
    await clickChip(page, '双零点平底谷', 200);
    await shotMain(page, 'nl-01-slide-start.png');
    await clickChip(page, '连续滑动测距离和', 700);
    await shotMain(page, 'nl-02-slide-mid.png');
    await page.waitForTimeout(1600);
    await shotMain(page, 'nl-03-slide-end.png');

    // Three-zero V-valley
    await clickChip(page, '三零点 V 型谷', 200);
    await clickChip(page, '连续滑动测距离和', 2200);
    await shotMain(page, 'nl-04-three-zero-v.png');

    // Symbolic ticks a < 0 < b
    await clickChip(page, '符号刻度', 350);
    await shotMain(page, 'nl-05-symbolic-ab.png');

    // Moving segments AB/CD + midpoints M/N dual freeze frames (desktop + 360px narrow)
    await clickChip(page, '动线段', 200);
    await clickChip(page, '动线段运动', 2400);
    await shotMain(page, 'nl-06-segments-freezes--desktop.png');
    await shotNarrow(page, 'nl-06-segments-freezes--narrow360.png');

    // Polygon rolling mid + end
    await clickChip(page, '对折与正方形滚动', 200);
    await clickChip(page, '滚动 5 步', 950);
    await shotMain(page, 'nl-07-roll-mid.png');
    await page.waitForTimeout(2100);
    await shotMain(page, 'nl-08-roll-end.png');

    // Interactive points answer + check/reveal
    await clickChip(page, '多解标点', 300);
    await clickChip(page, '判分并亮紫正解', 400);
    await shotMain(page, 'nl-09-answer-points-reveal.png');

    await ctx.close();
  }

  // 2. geo-motion
  {
    const { ctx, page } = await openComp(browser, 'geo-motion');
    await page.click('#toggle-boundary');

    // Angle sweep start -> mid -> end
    await clickChip(page, '角度展开', 200);
    await shotMain(page, 'gm-01-angle-start.png');
    await clickChip(page, '射线 0°→90°', 520);
    await shotMain(page, 'gm-02-angle-mid.png');
    await page.waitForTimeout(1400);
    await shotMain(page, 'gm-03-angle-end.png');

    // Ribbon & frame original compare (desktop + 360px narrow)
    await clickChip(page, '彩带量画框', 200);
    await clickChip(page, '彩带折法盈亏', 1600);
    await shotMain(page, 'gm-04-ribbon-compare--desktop.png');
    await shotNarrow(page, 'gm-04-ribbon-compare--narrow360.png');

    // Straight line chase
    await clickChip(page, '直线跑道', 200);
    await clickChip(page, '直线追及运行', 2200);
    await shotMain(page, 'gm-05-line-chase.png');

    // Circular loop 2 meetings
    await clickChip(page, '环形跑道', 200);
    await clickChip(page, '环形跑道运行', 2400);
    await shotMain(page, 'gm-06-loop-meetings.png');

    await ctx.close();
  }

  // 3. flow-chart
  {
    const { ctx, page } = await openComp(browser, 'flow-chart');
    await page.click('#toggle-boundary');

    // Loop iteration mid -> end
    await clickChip(page, '循环运算机', 200);
    await clickChip(page, '循环迭代', 900);
    await shotMain(page, 'fc-01-loop-mid.png');
    await page.waitForTimeout(2600);
    await shotMain(page, 'fc-02-loop-end.png');

    // Loop backtrack end (desktop + 360px narrow)
    await clickChip(page, '循环机逆向倒推', 4400);
    await shotMain(page, 'fc-03-backtrack--desktop.png');
    await shotNarrow(page, 'fc-03-backtrack--narrow360.png');

    // Even/odd branch backtrack end
    await clickChip(page, '奇偶分岔机', 200);
    await clickChip(page, '奇偶分岔双路逆向', 4000);
    await shotMain(page, 'fc-04-branch-backtrack.png');

    await ctx.close();
  }

  // 4. relation-table
  {
    const { ctx, page } = await openComp(browser, 'relation-table');
    await page.click('#toggle-boundary');

    // Age shift mid -> links end
    await clickChip(page, '年龄同增同减', 200);
    await clickChip(page, '时间推移', 480);
    await shotMain(page, 'rt-01-shift-mid.png');
    await page.waitForTimeout(1300);
    await clickChip(page, '亮起等量', 1000);
    await shotMain(page, 'rt-02-age-links.png');

    // Bookshelf transfer (-12 / +12)
    await clickChip(page, '调配表', 200);
    await clickChip(page, '时间推移', 1400);
    await clickChip(page, '亮起等量', 1000);
    await shotMain(page, 'rt-03-transfer-links.png');

    // Work-rate piecewise progress (desktop + 360px narrow)
    await clickChip(page, '分段合做工程表', 200);
    await clickChip(page, '推进第 1 段', 1100);
    await clickChip(page, '推进第 2 段', 1200);
    await shotMain(page, 'rt-04-work-progress--desktop.png');
    await shotNarrow(page, 'rt-04-work-progress--narrow360.png');

    await ctx.close();
  }
} finally {
  await browser.close();
}
console.log('ALL STAGE 1 V2 SHOTS CAPTURED!');
