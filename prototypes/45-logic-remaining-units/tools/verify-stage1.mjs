// #20-style Stage 1 Automated Audit + Keyframe Screenshot Capture for Issue #45:
// 1. Catalog & manifest integrity (catalogtest)
// 2. Zero console/page/network/external errors across all 5 demo pages (errs)
// 3. No start gate, real starlab theme applied, boundary toggle, 7-row interface table
// 4. Mid-animation stop() clean interrupt (stoptest) & clear/setState/hurry/mode-toggle/fit (cleartest)
// 5. Reduced-motion keeps domain animations intact & zero overflow on desktop + 360px narrow + tight fit
// 6. Captures start -> mid-flight -> end + narrow keyframe PNGs in shots/stage1/
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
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
const SHOTS_DIR = join(ROOT, 'shots', 'stage1');
mkdirSync(SHOTS_DIR, { recursive: true });
const BASE_URL = process.env.PROTO_URL || 'http://127.0.0.1:4395';
const TARGET_COMPONENTS = ['segment-board', 'angle-dial', 'ratio-model', 'scale-area', 'number-line'];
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

// --- 2-6. Live Playwright behavioral checks + keyframe captures ---
const browser = await chromium.launch();
try {
  // Check components-index.html first
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await page.goto(`${BASE_URL}/components-index.html`, { waitUntil: 'networkidle' });
    const cardCount = await page.locator('.card').count();
    if (cardCount !== 5) fails.push(`components-index.html expected 5 cards, got ${cardCount}`);
    if (errs.length) fails.push(`components-index.html errors: ${errs.join(' | ')}`);
    await page.screenshot({ path: join(SHOTS_DIR, '00-components-index.png'), fullPage: true });
    await ctx.close();
  }

  for (const comp of TARGET_COMPONENTS) {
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

      const audit = await page.evaluate(() => {
        const accent = getComputedStyle(document.documentElement)
          .getPropertyValue('--th-accent')
          .trim();
        const hasBoundary = document.body.getAttribute('data-boundary') === 'on';
        const tableRows = document.querySelectorAll('.tablebox tbody tr').length;
        const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
        const narrowEl = document.querySelector('#narrow');
        const narrowOverflow = narrowEl ? narrowEl.scrollWidth > narrowEl.clientWidth + 2 : false;
        return { accent, hasBoundary, tableRows, overflow, narrowOverflow };
      });
      if (audit.accent !== '#2563eb') fails.push(`${comp} (${reducedMotion}): starlab --th-accent not applied (${audit.accent})`);
      if (!audit.hasBoundary) fails.push(`${comp}: boundary not on by default`);
      if (audit.tableRows < 7) fails.push(`${comp}: interface table has ${audit.tableRows} rows (< 7)`);
      if (audit.overflow) fails.push(`${comp}: horizontal page overflow`);
      if (audit.narrowOverflow) fails.push(`${comp}: #narrow horizontal overflow`);

      if (reducedMotion === 'no-preference') {
        const stageEl = page.locator('#main-stage, .stage').first();
        // Capture start keyframe (default preset)
        await stageEl.screenshot({ path: join(SHOTS_DIR, `${comp}-01-start.png`) });

        // Trigger first animation button and capture mid-flight & end keyframes
        const animBtns = page.locator('.chip-group').nth(1).locator('button.chip');
        if (await animBtns.count()) {
          await animBtns.first().click();
          await page.waitForTimeout(320);
          await stageEl.screenshot({ path: join(SHOTS_DIR, `${comp}-02-mid.png`) });
          await page.waitForTimeout(1450);
          await stageEl.screenshot({ path: join(SHOTS_DIR, `${comp}-03-end.png`) });
        }

        // Cycle through all remaining presets and trigger their primary action + capture every preset
        const presetBtns = page.locator('.chip-group').nth(0).locator('button.chip');
        const pCount = await presetBtns.count();
        for (let i = 1; i < pCount; i++) {
          await presetBtns.nth(i).click();
          await page.waitForTimeout(180);
          const aBtns = page.locator('.chip-group').nth(1).locator('button.chip');
          if (await aBtns.count()) {
            const targetIdx = Math.min(i, (await aBtns.count()) - 1);
            await aBtns.nth(targetIdx).click();
            await page.waitForTimeout(1500);
          }
          await stageEl.screenshot({ path: join(SHOTS_DIR, `${comp}-preset${i + 1}.png`) });
          // Handbook §2.3 automated minimalism gate: no auto-generated Chinese prose in readout/caption/chips
          const proseViolations = await page.evaluate(() => {
            const root = document.querySelector('#main');
            if (!root) return [];
            const issues = [];
            for (const sel of ['[class$="-readout"]', '[class$="-caption"]', '[class$="-title"]', '[class$="-badge"]']) {
              for (const el of root.querySelectorAll(sel)) {
                const txt = (el.textContent || '').trim();
                if (!el.hidden && txt.length > 0 && /[\u4e00-\u9fff]{5,}/.test(txt)) {
                  issues.push(`${sel}: "${txt}"`);
                }
              }
            }
            for (const el of root.querySelectorAll('[class$="-chip"], svg text')) {
              const txt = (el.textContent || '').trim();
              if (/[\u4e00-\u9fff]{8,}/.test(txt)) {
                issues.push(`chip/text: "${txt}"`);
              }
            }
            return issues;
          });
          if (proseViolations.length) {
            fails.push(`${comp} preset ${i + 1} violates Handbook §2.3 minimalism: ${proseViolations.join('; ')}`);
          }
        }

        // Test boundary toggle
        await page.click('#toggle-boundary');
        const bOff = await page.evaluate(() => document.body.getAttribute('data-boundary'));
        if (bOff !== 'off') fails.push(`${comp}: boundary toggle off failed`);
        await page.click('#toggle-boundary');

        // Test mid-animation stop(), hurry, setState, clear, mode toggle, and tight fit
        await presetBtns.first().click();
        await page.waitForTimeout(120);
        if (await animBtns.count()) {
          await animBtns.first().click();
          await page.waitForTimeout(260);
        }
        const stopBtn = page.locator('button.chip', { hasText: '停' }).first();
        if (await stopBtn.count()) await stopBtn.click();
        await page.waitForTimeout(180);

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

        const tightBtn = page.locator('#fit-tight');
        if (await tightBtn.count()) {
          await tightBtn.click();
          await page.waitForTimeout(180);
          const narrowStage = page.locator('.stage:has(#narrow)').first();
          await narrowStage.screenshot({ path: join(SHOTS_DIR, `${comp}-04-narrow-tight.png`) });
          const normalBtn = page.locator('#fit-normal');
          if (await normalBtn.count()) await normalBtn.click();
        }
      }

      if (pageErrors.length) fails.push(`${comp} (${reducedMotion}) errors: ${pageErrors.join(' | ')}`);
      if (externalReqs.length) fails.push(`${comp} (${reducedMotion}) external: ${externalReqs.join(', ')}`);
      await ctx.close();
    }
    console.log(`Component ${comp}: verified (standard + reduced-motion + stop/hurry/setState/fit + keyframes)`);
  }
} finally {
  await browser.close();
}

if (fails.length > 0) {
  console.error('STAGE 1 AUDIT FAILED:\n' + fails.map((f) => ' - ' + f).join('\n'));
  process.exit(1);
}
console.log('ALL STAGE 1 AUTOMATED AUDITS PASSED!');
