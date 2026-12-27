// Comprehensive static + headless Playwright verifier for all 7 units (21 items)
// of the #38 multi-scene prototype. Captures representative PNG screenshots into
// prototypes/38-logic-book-core/shots/.
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const repoRoot = join(root, '..', '..');
const require = createRequire(join(repoRoot, 'apps', 'web', 'package.json'));
const YAML = createRequire(join(repoRoot, 'node_modules', '.pnpm', 'yaml@2.9.1', 'node_modules', 'yaml', 'package.json'))('yaml');
const { chromium } = require('playwright');

const BASE_URL = process.env.PROTO_URL || 'http://localhost:4200';
const SHOTS_DIR = join(root, 'shots');
mkdirSync(SHOTS_DIR, { recursive: true });

const BANNED = ['数学', '语文', '英语', '学而思'];
const contentRoot = join(root, 'content');
const bookDir = join(contentRoot, 'books', 'thinking-adventure-grade-6');
const book = YAML.parse(readFileSync(join(bookDir, 'book.yaml'), 'utf8'));

const items = [];
(book.units || []).forEach((u, idx) => {
  items.push({ unit: idx + 1, kind: 'lecture', name: u.lecture });
  (u.practices || []).forEach((p, k) => {
    items.push({ unit: idx + 1, kind: 'practice', idx: k + 1, name: p });
  });
});

console.log(`Static check: ${items.length} items across ${book.units.length} units`);
const staticErrors = [];

// Check book.yaml banned words
const bookRaw = readFileSync(join(bookDir, 'book.yaml'), 'utf8');
for (const w of BANNED) {
  if (bookRaw.includes(w)) staticErrors.push(`book.yaml contains banned word "${w}"`);
}

for (const it of items) {
  const folder = join(bookDir, 'items', it.name);
  const file = join(folder, 'item.yaml');
  if (!existsSync(file)) {
    staticErrors.push(`Missing ${file}`);
    continue;
  }
  const raw = readFileSync(file, 'utf8');
  for (const w of BANNED) {
    if (raw.includes(w)) staticErrors.push(`${it.name}/item.yaml contains banned word "${w}"`);
  }
  let doc;
  try {
    doc = YAML.parse(raw);
  } catch (e) {
    staticErrors.push(`${it.name}/item.yaml YAML parse error: ${e.message}`);
    continue;
  }
  if (doc.theme !== 'starlab') {
    staticErrors.push(`${it.name}: expected theme=starlab, got ${doc.theme}`);
  }
  if (it.kind === 'lecture') {
    const manifestPath = join(folder, doc.params?.narration || 'narration', 'manifest.json');
    if (!existsSync(manifestPath)) {
      staticErrors.push(`${it.name}: missing narration manifest ${manifestPath}`);
    } else {
      const m = JSON.parse(readFileSync(manifestPath, 'utf8'));
      for (const mp3 of Object.keys(m)) {
        const mp3Path = join(dirname(manifestPath), mp3);
        if (!existsSync(mp3Path)) staticErrors.push(`${it.name}: missing mp3 ${mp3}`);
      }
    }
  }
}

if (staticErrors.length) {
  console.error('STATIC ERRORS:\n' + staticErrors.map((e) => '  - ' + e).join('\n'));
  process.exit(1);
}
console.log('Static check PASSED (all 21 YAML files, zero banned words, all narration MP3s present).');

const browser = await chromium.launch({ headless: true });
const runtimeErrors = [];

async function testViewport(label, viewport, fn) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const externalReqs = [];
  const musicReqs = [];
  page.on('console', (m) => {
    if (m.type() === 'error') runtimeErrors.push(`[${label}] console.error: ${m.text()}`);
  });
  page.on('pageerror', (e) => {
    runtimeErrors.push(`[${label}] pageerror: ${e.message}`);
  });
  page.on('request', (req) => {
    const u = req.url();
    if (!u.startsWith(BASE_URL) && !u.startsWith('data:') && !u.startsWith('blob:')) {
      externalReqs.push(u);
    }
    if (/\/music\/|piano|abcjs/i.test(u)) {
      musicReqs.push(u);
    }
  });
  try {
    await fn(page);
  } finally {
    if (externalReqs.length) runtimeErrors.push(`[${label}] external requests: ${externalReqs.join(', ')}`);
    if (musicReqs.length) runtimeErrors.push(`[${label}] music/piano/abcjs requests: ${musicReqs.join(', ')}`);
    await ctx.close();
  }
}

async function waitReady(page) {
  // Click the loading screen's "开始" button if visible
  const startBtn = page.locator('button:has-text("开始")');
  try {
    await startBtn.waitFor({ state: 'visible', timeout: 8000 });
    await startBtn.click();
  } catch {
    // Already past loading screen
  }
  await page.waitForFunction(() => window.lxEngine && document.querySelector('#stage .lx-stage, #stage [data-region]'), null, { timeout: 12000 });
  await page.waitForTimeout(350);
}

async function checkProblems(page, tag) {
  const problems = await page.evaluate(() => {
    const eng = window.lxEngine;
    return eng ? eng.problems || [] : ['no engine'];
  });
  if (problems.length) runtimeErrors.push(`[${tag}] engine.problems: ${problems.join('; ')}`);

  const overflow = await page.evaluate(() => {
    const d = document.documentElement;
    return { sw: d.scrollWidth, cw: d.clientWidth, sh: d.scrollHeight, ch: d.clientHeight };
  });
  if (overflow.sw > overflow.cw + 2 || overflow.sh > overflow.ch + 2) {
    runtimeErrors.push(`[${tag}] root viewport overflow: ${JSON.stringify(overflow)}`);
  }
}

// 1. Desktop full sweep across ALL 21 items (parent mode for fast step-through, plus child mode check on practices)
await testViewport('desktop-all', { width: 1440, height: 900 }, async (page) => {
  await page.goto(`${BASE_URL}/lecture.html`, { waitUntil: 'domcontentloaded' });
  await waitReady(page);
  // Switch to parent mode for lectures so we can advance cleanly through every beat & tryIt without audio blocking, then test child mode on practices
  for (const it of items) {
    if (it.kind === 'lecture') {
      await page.evaluate(async (name) => {
        window.lxRole('parent');
        await window.lxRun(name);
      }, it.name);
      await page.waitForTimeout(450);
      await checkProblems(page, `lecture:${it.name}:read`);

      // Step through up to 6 scenes in the lecture and capture mid-animation / derivation shot
      const totalScenes = await page.evaluate(() => (window.lxEngine?.plan?.length || 1));
      let capturedMid = false;
      for (let s = 1; s < Math.min(totalScenes, 8); s++) {
        await page.evaluate(() => {
          const btn = document.querySelector('[aria-label="下一幕"], button[data-act="next"], .st-sn');
          if (btn && !btn.disabled) btn.click();
          else if (window.lxEngine && window.lxEngine.go) window.lxEngine.go((window.lxEngine.cursor ?? 0) + 1);
        });
        await page.waitForTimeout(550);
        if (!capturedMid && s === Math.min(3, totalScenes - 1)) {
          await page.screenshot({ path: join(SHOTS_DIR, `unit${it.unit}-${it.name}.png`) });
          capturedMid = true;
        }
      }
      await checkProblems(page, `lecture:${it.name}:mid`);
      const katexCount = await page.locator('.katex').count();
      if (katexCount === 0) runtimeErrors.push(`[lecture:${it.name}] zero .katex elements rendered`);
      console.log(`  OK lecture U${it.unit} ${it.name} (${totalScenes} scenes, ${katexCount} katex nodes)`);
    } else {
      // Child mode: load practice, verify question & logic-answer render, then parent mode reveal
      await page.evaluate(async (name) => {
        window.lxRole('child');
        await window.lxRun(name);
      }, it.name);
      await page.waitForTimeout(350);
      await checkProblems(page, `practice:${it.name}:child`);
      const partCount = await page.evaluate(() => (window.lxEngine?.plan?.length || 0));
      if (partCount === 0) runtimeErrors.push(`[practice:${it.name}] zero parts`);

      // Capture screenshot for representative practice-2 items (includes unordered multi-set / keypad / slots)
      if (it.idx === 2 && [1, 2, 5, 7].includes(it.unit)) {
        await page.screenshot({ path: join(SHOTS_DIR, `unit${it.unit}-${it.name}.png`) });
      }

      // Parent mode reveal check
      await page.evaluate(async (name) => {
        window.lxRole('parent');
        await window.lxRun(name);
      }, it.name);
      await page.waitForTimeout(250);
      await checkProblems(page, `practice:${it.name}:parent`);
      console.log(`  OK practice U${it.unit}-${it.idx} ${it.name} (${partCount} parts)`);
    }
  }
});

// 2. Responsive checks on tablet (820x1180) and phone (390x844) for representative lecture & practice
for (const vp of [
  { label: 'tablet-820x1180', width: 820, height: 1180 },
  { label: 'phone-390x844', width: 390, height: 844 }
]) {
  await testViewport(vp.label, { width: vp.width, height: vp.height }, async (page) => {
    await page.goto(`${BASE_URL}/lecture.html?item=equations-substitution`, { waitUntil: 'domcontentloaded' });
    await waitReady(page);
    await page.evaluate(() => { window.lxRole('parent'); });
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      if (window.lxEngine && window.lxEngine.go) window.lxEngine.go(2);
    });
    await page.waitForTimeout(550);
    await checkProblems(page, `${vp.label}:lecture`);
    await page.screenshot({ path: join(SHOTS_DIR, `${vp.label}-lecture.png`) });

    await page.evaluate(async () => {
      window.lxRole('child');
      await window.lxRun('parametric-practice-2');
    });
    await page.waitForTimeout(350);
    await checkProblems(page, `${vp.label}:practice`);
    await page.screenshot({ path: join(SHOTS_DIR, `${vp.label}-practice.png`) });
    console.log(`  OK responsive ${vp.label}`);
  });
}

await browser.close();

if (runtimeErrors.length) {
  console.error('\nRUNTIME ERRORS:\n' + runtimeErrors.map((e) => '  - ' + e).join('\n'));
  process.exit(1);
}
console.log('\nALL 21 ITEMS + RESPONSIVE VIEWPORTS PASSED WITH ZERO ERRORS!');
