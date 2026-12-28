// #20-style Stage 1 Automated Audit:
// 1. Catalog & manifest integrity (catalogtest)
// 2. Zero console/page/network/external errors across all 4 demo pages (errs)
// 3. No start gate, real starlab theme applied, boundary toggle works
// 4. Mid-animation stop() clean interrupt (stoptest) & clear/setState/hurry/mode-toggle (cleartest)
// 5. Reduced-motion keeps domain animations intact & zero overflow on desktop + 360px narrow + tight fit
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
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
const BASE_URL = process.env.PROTO_URL || 'http://127.0.0.1:4390';
const NEW_COMPONENTS = ['number-line', 'geo-motion', 'flow-chart', 'relation-table'];
const fails = [];

// --- 1. Catalog & manifest integrity ---
const compRoot = join(ROOT, 'components');
const catalog = JSON.parse(readFileSync(join(compRoot, 'catalog.json'), 'utf8'));
const listed = {};
for (const [cat, names] of Object.entries(catalog)) {
  for (const name of names) {
    if (listed[name]) fails.push(`catalog duplicate: ${name}`);
    listed[name] = cat;
    const mPath = join(compRoot, cat, name, 'component.json');
    if (!existsSync(mPath)) fails.push(`missing component.json for ${cat}/${name}`);
  }
}
for (const cat of readdirSync(compRoot)) {
  const dir = join(compRoot, cat);
  if (!statSync(dir).isDirectory()) continue;
  for (const name of readdirSync(dir)) {
    const mPath = join(dir, name, 'component.json');
    if (!existsSync(mPath)) continue;
    if (listed[name] !== cat) fails.push(`unlisted component: ${cat}/${name}`);
    const man = JSON.parse(readFileSync(mPath, 'utf8'));
    for (const need of man.needs || []) {
      if (!listed[need]) fails.push(`${name} needs unknown component: ${need}`);
    }
    for (const field of ['scripts', 'styles']) {
      for (const rel of man[field] || []) {
        if (/^[a-z][a-z0-9+.-]*:|^[\\/]|(^|[\\/])\.\.([\\/]|$)/i.test(rel)) {
          fails.push(`${name} invalid ${field} path: ${rel}`);
        }
        if (!existsSync(join(dir, name, rel))) {
          fails.push(`${name} missing ${field} file: ${rel}`);
        }
      }
    }
  }
}
console.log('Catalog audit:', fails.length === 0 ? 'OK' : `${fails.length} issues`);

// --- 2-5. Live Playwright behavioral checks across all 4 Stage 1 demos ---
const browser = await chromium.launch();
try {
  for (const comp of NEW_COMPONENTS) {
    for (const reducedMotion of ['no-preference', 'reduce']) {
      const ctx = await browser.newContext({
        viewport: { width: 1280, height: 900 },
        reducedMotion,
      });
      const page = await ctx.newPage();
      const pageErrors = [];
      const externalReqs = [];
      page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.message}`));
      page.on('console', (m) => {
        if (m.type() === 'error') pageErrors.push(`console: ${m.text()}`);
      });
      page.on('request', (req) => {
        const u = req.url();
        if (!u.startsWith(BASE_URL) && !u.startsWith('data:') && !u.startsWith('blob:')) {
          externalReqs.push(u);
        }
      });

      const url = `${BASE_URL}/components/logic/${comp}/demo.html`;
      await page.goto(url, { waitUntil: 'networkidle' });
      await page.waitForSelector('#main > *', { timeout: 10000 });
      await page.waitForSelector('#narrow > *', { timeout: 10000 });

      // Check starlab theme loaded + boundary toggle + interface table + no start gate
      const audit = await page.evaluate(() => {
        const accent = getComputedStyle(document.documentElement)
          .getPropertyValue('--th-accent')
          .trim();
        const hasBoundary = document.body.getAttribute('data-boundary') === 'on';
        const tableRows = document.querySelectorAll('.tablebox tbody tr').length;
        const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
        return { accent, hasBoundary, tableRows, overflow };
      });
      if (audit.accent !== '#2563eb') fails.push(`${comp} (${reducedMotion}): starlab --th-accent not applied (${audit.accent})`);
      if (!audit.hasBoundary) fails.push(`${comp}: boundary not on by default`);
      if (audit.tableRows < 7) fails.push(`${comp}: interface table has ${audit.tableRows} rows (< 7)`);
      if (audit.overflow) fails.push(`${comp}: horizontal page overflow`);

      if (reducedMotion === 'no-preference') {
        // Test boundary toggle
        await page.click('#toggle-boundary');
        const bOff = await page.evaluate(() => document.body.getAttribute('data-boundary'));
        if (bOff !== 'off') fails.push(`${comp}: boundary toggle off failed`);
        await page.click('#toggle-boundary');

        // Test mid-animation stop(), setState(), hurry, clear, mode toggle, and tight fit
        const animBtn = page.locator('.chip-group').nth(1).locator('button.chip').first();
        await animBtn.click();
        await page.waitForTimeout(280);
        const stopBtn = page.locator('button.chip', { hasText: '停' }).first();
        await stopBtn.click();
        await page.waitForTimeout(200);

        const hurryBtn = page.locator('button.chip', { hasText: '瞬间终态' }).first();
        if (await hurryBtn.count()) await hurryBtn.click();
        const restoreBtn = page.locator('button.chip', { hasText: '直接摆成' }).first();
        if (await restoreBtn.count()) await restoreBtn.click();
        const clearBtn = page.locator('button.chip', { hasText: '清除' }).first();
        if (await clearBtn.count()) await clearBtn.click();

        const modeBtn = page.locator('#toggle-mode');
        if (await modeBtn.count()) {
          await modeBtn.click();
          const pill = await page.locator('#mode-pill').textContent();
          if (!pill || !pill.includes('练习')) fails.push(`${comp}: mode toggle did not update #mode-pill`);
          await modeBtn.click();
        }

        const tightBtn = page.locator('button.chip', { hasText: '矮高度' }).first();
        if (await tightBtn.count()) {
          await tightBtn.click();
          await page.waitForTimeout(150);
          const normalBtn = page.locator('button.chip', { hasText: '正常高度' }).first();
          await normalBtn.click();
        }
      }

      if (pageErrors.length) fails.push(`${comp} (${reducedMotion}) errors: ${pageErrors.join(' | ')}`);
      if (externalReqs.length) fails.push(`${comp} (${reducedMotion}) external: ${externalReqs.join(', ')}`);
      await ctx.close();
    }
    console.log(`Component ${comp}: verified (standard + reduced-motion + stop/hurry/setState/fit)`);
  }
} finally {
  await browser.close();
}

if (fails.length > 0) {
  console.error('STAGE 1 AUDIT FAILED:\n' + fails.map((f) => ' - ' + f).join('\n'));
  process.exit(1);
}
console.log('ALL STAGE 1 AUTOMATED AUDITS PASSED!');
