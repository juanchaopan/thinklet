// Automated Playwright verification, behavioral stress tests (stop, getState/setState,
// mid-flight animation keyframe, reduced-motion, events), and screenshot capture for
// all 6 independent logic/ component demo.html pages + components-index.html.
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const repoRoot = join(root, '..', '..');
const require = createRequire(join(repoRoot, 'apps', 'web', 'package.json'));
const { chromium } = require('playwright');

const BASE_URL = process.env.PROTO_URL || 'http://localhost:4200';
const SHOTS_DIR = join(root, 'shots', 'components');
mkdirSync(SHOTS_DIR, { recursive: true });

const DEMOS = [
  { name: 'expr-canvas', url: '/components/logic/expr-canvas/demo.html', iface: 'transform' },
  { name: 'short-division', url: '/components/logic/short-division/demo.html', iface: 'ladder' },
  { name: 'place-blocks', url: '/components/logic/place-blocks/demo.html', iface: 'blocks' },
  { name: 'case-tree', url: '/components/logic/case-tree/demo.html', iface: 'branch' },
  { name: 'equation-system', url: '/components/logic/equation-system/demo.html', iface: 'system' },
  { name: 'logic-answer', url: '/components/logic/logic-answer/demo.html', iface: 'answer' },
];

const browser = await chromium.launch({ headless: true });
const errors = [];

// 1. Check components-index.html
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errors.push(`[index] console.error: ${m.text()}`); });
  p.on('pageerror', (e) => errors.push(`[index] pageerror: ${e.message}`));
  await p.goto(`${BASE_URL}/components-index.html`, { waitUntil: 'networkidle' });
  const cards = await p.locator('.card').count();
  if (cards !== 6) errors.push(`[index] expected 6 component cards, got ${cards}`);
  await p.screenshot({ path: join(SHOTS_DIR, 'components-index.png'), fullPage: true });
  await ctx.close();
}

// 2. Test every demo.html across desktop (with full behavioral stress test), tablet, and phone
for (const demo of DEMOS) {
  for (const vp of [
    { label: 'desktop', width: 1440, height: 900 },
    { label: 'tablet', width: 820, height: 1180 },
    { label: 'phone', width: 390, height: 844 },
  ]) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const p = await ctx.newPage();
    const external = [];
    const music = [];
    p.on('console', (m) => { if (m.type() === 'error') errors.push(`[${demo.name}:${vp.label}] console.error: ${m.text()}`); });
    p.on('pageerror', (e) => errors.push(`[${demo.name}:${vp.label}] pageerror: ${e.message}`));
    p.on('request', (req) => {
      const u = req.url();
      if (!u.startsWith(BASE_URL) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u);
      if (/\/music\/|piano|abcjs/i.test(u)) music.push(u);
    });

    await p.goto(`${BASE_URL}${demo.url}`, { waitUntil: 'networkidle' });
    await p.waitForTimeout(350);

    // Contract checks: registry registration, interfaces, fluid, KaTeX, boundary toggle, no overflow
    const contract = await p.evaluate((name) => {
      const def = window.LessonComponents?.get?.(name);
      const sw = document.documentElement.scrollWidth;
      const cw = document.documentElement.clientWidth;
      const katexCount = document.querySelectorAll('.katex').length;
      const hasBoundary = !!document.getElementById('toggle-boundary');
      const hasLog = !!document.getElementById('log');
      return {
        registered: !!def,
        fluid: !!def?.fluid,
        interfaces: def?.interfaces || [],
        overflow: sw > cw + 2,
        sw, cw, katexCount, hasBoundary, hasLog
      };
    }, demo.name);

    if (!contract.registered) errors.push(`[${demo.name}:${vp.label}] not registered in LessonComponents`);
    if (!contract.fluid) errors.push(`[${demo.name}:${vp.label}] missing fluid: true`);
    if (!contract.interfaces.includes(demo.iface)) errors.push(`[${demo.name}:${vp.label}] missing interface ${demo.iface}`);
    if (!contract.interfaces.includes('point') || !contract.interfaces.includes('positions')) {
      errors.push(`[${demo.name}:${vp.label}] missing point/positions interfaces`);
    }
    if (contract.katexCount === 0) errors.push(`[${demo.name}:${vp.label}] zero .katex rendered`);
    if (!contract.hasBoundary) errors.push(`[${demo.name}:${vp.label}] missing #toggle-boundary`);
    if (!contract.hasLog) errors.push(`[${demo.name}:${vp.label}] missing #log`);
    if (contract.overflow) errors.push(`[${demo.name}:${vp.label}] horizontal overflow: ${contract.sw} > ${contract.cw}`);

    if (vp.label === 'desktop') {
      // Programmatic contract stress test: create an isolated instance, test getState/setState, stop(), fit(view), positions.rect
      const stress = await p.evaluate(async (name) => {
        const def = window.LessonComponents.get(name);
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;left:0;top:0;width:520px;z-index:-1;opacity:0.01;pointer-events:none;';
        document.body.appendChild(host);
        try {
          const inst = def.create(host, {}, { mode: 'lecture' });
          const st1 = inst.getState();
          inst.fit({ width: 340, height: 150 });
          inst.fit(null);
          inst.stop();
          inst.setState(st1);
          const st2 = inst.getState();
          const rect = inst.call('positions.rect', null);
          const sameState = JSON.stringify(st1) === JSON.stringify(st2);
          host.remove();
          return { ok: true, sameState, hasRect: !!(rect && typeof rect.width === 'number') };
        } catch (err) {
          host.remove();
          return { ok: false, err: String(err && err.stack || err) };
        }
      }, demo.name);
      if (!stress.ok) errors.push(`[${demo.name}:stress] ${stress.err}`);
      else if (!stress.sameState) errors.push(`[${demo.name}:stress] getState/setState round-trip mismatch`);
      else if (!stress.hasRect) errors.push(`[${demo.name}:stress] positions.rect returned invalid rect`);

      // Click through simulator buttons to verify every command runs cleanly without throwing
      const btns = p.locator('button.chip[data-cmd], button.chip[data-preset], button.chip[data-room]');
      const count = await btns.count();
      if (count < 4) errors.push(`[${demo.name}:desktop] expected simulator buttons, found ${count}`);
      for (let i = 0; i < Math.min(count, 20); i++) {
        const b = btns.nth(i);
        if (await b.isVisible() && await b.isEnabled()) {
          await b.click();
          await p.waitForTimeout(100);
        }
      }
      // Put the demo into a rich finished visual state before capturing desktop screenshot
      const finishBtn = p.locator('button.chip[data-cmd="finish"], button.chip[data-cmd="restore"], button.chip[data-cmd="restoreDone"]').first();
      if (await finishBtn.count()) {
        await finishBtn.click();
        await p.waitForTimeout(250);
      }
      await p.evaluate(() => {
        const stage = document.querySelector('.stage');
        if (stage) stage.scrollIntoView({ behavior: 'instant', block: 'start' });
        else window.scrollTo(0, 0);
      });
      await p.waitForTimeout(150);
      await p.screenshot({ path: join(SHOTS_DIR, `${demo.name}-desktop.png`) });

      // For expr-canvas, also capture a mid-flight motion keyframe of a move animation
      // AND verify teaching animation still flies when OS reports prefers-reduced-motion: reduce
      if (demo.name === 'expr-canvas') {
        await p.emulateMedia({ reducedMotion: 'reduce' });
        const moveBtn = p.locator('button.chip[data-cmd*="move"]').first();
        if (await moveBtn.count()) {
          await moveBtn.click();
          await p.evaluate(() => {
            const stage = document.querySelector('.stage');
            if (stage) stage.scrollIntoView({ behavior: 'instant', block: 'start' });
          });
          await p.waitForTimeout(550);
          const flyingCount = await p.locator('.lg-ec-fly').count();
          if (flyingCount < 1) errors.push('[expr-canvas:reduced-motion] expected mid-flight .lg-ec-fly tokens, got 0');
          await p.screenshot({ path: join(SHOTS_DIR, 'expr-canvas-midflight.png') });
        }
        await p.emulateMedia({ reducedMotion: 'no-preference' });
      }
    } else if (vp.label === 'phone') {
      await p.screenshot({ path: join(SHOTS_DIR, `${demo.name}-phone.png`) });
    }

    if (external.length) errors.push(`[${demo.name}:${vp.label}] external requests: ${external.join(', ')}`);
    if (music.length) errors.push(`[${demo.name}:${vp.label}] music/piano/abcjs requests: ${music.join(', ')}`);
    await ctx.close();
  }
  console.log(`  OK ${demo.name} (desktop + stress + tablet + phone)`);
}

await browser.close();
if (errors.length) {
  console.error('\nDEMO VERIFICATION ERRORS:\n' + errors.map((e) => '  - ' + e).join('\n'));
  process.exit(1);
}
console.log('\nALL 6 INDEPENDENT COMPONENT DEMOS PASSED BEHAVIORAL STRESS & MULTI-VIEWPORT TESTS WITH ZERO ERRORS!');
