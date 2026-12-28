import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(
  require.resolve('playwright', { paths: [process.cwd(), resolve('e2e'), resolve('apps/web')] }),
);

const BASE = process.env.PROTO_URL || 'http://127.0.0.1:4395';
const EXISTING = [
  'divisibility-rules',
  'gcd-lcm-shortdiv',
  'parametric-equations',
  'motion-surplus-splice',
  'table-change-work',
  'axis-motion-fold-roll',
];

const browser = await chromium.launch();
let fail = 0;

for (const name of EXISTING) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text());
  });
  await page.goto(`${BASE}/lecture.html?item=${encodeURIComponent(name)}`, { waitUntil: 'networkidle' });
  const start = page.locator('button', { hasText: '开始' }).first();
  if (await start.isVisible({ timeout: 5000 }).catch(() => false)) await start.click();
  await page.waitForTimeout(350);
  const next = page.locator('button[aria-label="下一幕"]').first();
  let sawPaired = false;
  let sawOverlap = false;
  let sawScroll = false;
  for (let i = 0; i < 20; i++) {
    const st = await page.evaluate(() => {
      const r = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return b.width > 1 && b.height > 1 ? { x: b.left, y: b.top, r: b.right, b: b.bottom } : null;
      };
      const lead = r('[data-region="lead"] .lx-slot');
      const match = r('[data-region="match"] .lx-slot');
      const ans = r('[data-region="answer"] .lx-slot');
      const right = match || ans;
      const overlap =
        lead && right
          ? !(lead.r <= right.x + 2 || right.r <= lead.x + 2 || lead.b <= right.y + 2 || right.b <= lead.y + 2)
          : false;
      return {
        paired: Boolean(lead && match),
        overlap,
        scroll:
          document.documentElement.scrollWidth > window.innerWidth + 1 ||
          document.documentElement.scrollHeight > window.innerHeight + 1,
      };
    });
    if (st.paired) sawPaired = true;
    if (st.overlap) sawOverlap = true;
    if (st.scroll) sawScroll = true;
    if (await next.isEnabled().catch(() => false)) {
      await next.click();
      await page.waitForTimeout(220);
    } else {
      break;
    }
  }
  const ok = errs.length === 0 && sawPaired && !sawOverlap && !sawScroll;
  console.log(
    `EXISTING ${name.padEnd(24)} paired=${sawPaired} overlap=${sawOverlap} scroll=${sawScroll} errs=${errs.length}`,
    ok ? 'OK' : 'FAIL ' + errs.join('; '),
  );
  if (!ok) fail++;
  await ctx.close();
}

await browser.close();
process.exit(fail > 0 ? 1 : 0);
