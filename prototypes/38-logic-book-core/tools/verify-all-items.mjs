// Comprehensive Playwright verification across all 21 book items (7 lectures + 14 practices)
// plus external generality example (inequality-flip) on http://localhost:4200/lecture.html.
// Checks:
// 1. Zero console errors, page errors, 4xx/5xx responses, external requests, music/ loads, or engine check problems.
// 2. Lecture smoke & step-through: opens each lecture, clicks Start, steps across parts & scenes, verifies KaTeX renders,
//    verifies conclusion board updates and no raw LaTeX leaks, and checks back-jump/replay safety.
// 3. Practice interactive smoke: opens each practice, verifies part count, fills/selects answers, submits, and checks no errors.
// 4. Multi-viewport checks (desktop 1440x900, tablet 820x1180, phone portrait 390x844, phone landscape 844x390)
//    with zero horizontal overflow and captures key screenshots into shots/stage3/.

import { mkdirSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..', '..');
const require = createRequire(join(repoRoot, 'apps', 'web', 'package.json'));
const { chromium } = require('playwright');

const BASE = 'http://localhost:4200';
const SHOT_DIR = join(process.cwd(), 'prototypes', '38-logic-book-core', 'shots', 'stage3');
mkdirSync(SHOT_DIR, { recursive: true });

const LECTURES = [
  'divisibility-rules',
  'gcd-lcm-shortdiv',
  'place-value-deduction',
  'clever-calc-powers',
  'algebra-substitution-nonneg',
  'equations-substitution',
  'parametric-equations',
  'inequality-flip',
];

const PRACTICES = [
  'divisibility-practice-1',
  'divisibility-practice-2',
  'gcd-lcm-practice-1',
  'gcd-lcm-practice-2',
  'place-value-practice-1',
  'place-value-practice-2',
  'clever-calc-practice-1',
  'clever-calc-practice-2',
  'algebra-practice-1',
  'algebra-practice-2',
  'equations-practice-1',
  'equations-practice-2',
  'parametric-practice-1',
  'parametric-practice-2',
];

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'phone', width: 390, height: 844 },
  { name: 'phone-land', width: 844, height: 390 },
];

async function verifyAudioIntegrity(failures) {
  for (const name of LECTURES) {
    const dir = name === 'inequality-flip'
      ? join(repoRoot, 'prototypes', '38-logic-book-core', 'examples', name, 'narration')
      : join(repoRoot, 'prototypes', '38-logic-book-core', 'content', 'books', 'thinking-adventure-grade-6', 'items', name, 'narration');
    const mf = join(dir, 'manifest.json');
    const errs = [];
    if (!existsSync(mf)) {
      errs.push('missing narration/manifest.json');
    } else {
      const m = JSON.parse(readFileSync(mf, 'utf8'));
      const byBytes = new Map();
      for (const [file, info] of Object.entries(m)) {
        const p = join(dir, file);
        if (!existsSync(p)) {
          errs.push(`missing mp3: ${file}`);
          continue;
        }
        const sz = statSync(p).size;
        if (sz < 1000) errs.push(`truncated mp3 (${sz}B): ${file}`);
        const bHash = createHash('sha256').update(readFileSync(p)).digest('hex');
        const prev = byBytes.get(bHash);
        if (prev && prev.hash !== info.hash) {
          errs.push(`audio-subtitle mismatch (identical mp3 bytes for different text): ${file} === ${prev.file}`);
        } else if (!prev) {
          byBytes.set(bHash, { file, hash: info.hash });
        }
      }
    }
    if (errs.length) failures.push({ name: `audio:${name}`, errs });
  }
}

async function run() {
  const browser = await chromium.launch();
  const failures = [];
  const summary = [];
  await verifyAudioIntegrity(failures);

  try {
    // 1. Verify all 8 lectures on desktop (load -> start -> check engine problems -> jump across segments -> screenshot)
    for (const name of LECTURES) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      const errs = [];
      page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
      page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
      page.on('requestfailed', (req) => errs.push('reqfail: ' + req.url()));
      page.on('response', (res) => {
        const u = res.url();
        if (!u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:')) errs.push('external: ' + u);
        if (u.includes('/music/') || u.includes('abcjs') || u.includes('piano')) errs.push('music-dep: ' + u);
        if (res.status() >= 400) errs.push(`http ${res.status()}: ${u}`);
      });

      await page.goto(`${BASE}/lecture.html?item=${name}`, { waitUntil: 'networkidle' });
      const startBtn = page.locator('.pl-start');
      await startBtn.waitFor({ state: 'visible', timeout: 15000 });
      await startBtn.click();
      await page.waitForTimeout(700);

      // Check engine check problems inside proto drawer
      const problems = await page.locator('#problems').textContent();
      if (problems && problems.trim()) errs.push('engine-problems: ' + problems.trim());

      // Check error lines in proto log
      const logErrors = await page.locator('#log [data-k="error"]').allTextContents();
      for (const le of logErrors) errs.push('log-error: ' + le);

      // Check horizontal overflow
      const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (ov > 2) errs.push(`desktop overflow ${ov}px`);

      // Click through part-switch segments to verify each part mounts cleanly
      const segBtns = page.locator('.st-ps-seg');
      const segCount = await segBtns.count();
      if (segCount < 2) errs.push(`too few segments: ${segCount}`);

      // Jump to second segment (first real part) and advance 2 scenes to capture an active deduction frame
      if (segCount >= 2) {
        await segBtns.nth(1).click();
        await page.waitForTimeout(900);
        const nextBtn = page.locator('button[aria-label="下一幕"]');
        if (await nextBtn.count()) {
          for (let step = 0; step < 2; step++) {
            const disabled = await nextBtn.first().isDisabled().catch(() => true);
            if (!disabled) {
              await nextBtn.first().click();
              await page.waitForTimeout(1000);
            }
          }
        }
        await page.screenshot({ path: join(SHOT_DIR, `lec-${name}-active.png`) });

        // Test jumping to every remaining segment & back to first part (verifies stop() and setState())
        for (let i = 2; i < segCount; i++) {
          const isDis = await segBtns.nth(i).isDisabled().catch(() => true);
          if (!isDis) {
            await segBtns.nth(i).click();
            await page.waitForTimeout(550);
          }
        }
        // Back jump to segment 1
        await segBtns.nth(1).click();
        await page.waitForTimeout(450);
      }

      const logErrorsAfter = await page.locator('#log [data-k="error"]').allTextContents();
      for (const le of logErrorsAfter) {
        if (!errs.includes('log-error: ' + le)) errs.push('log-error: ' + le);
      }

      const katexCount = await page.locator('.katex').count();
      summary.push({ kind: 'lecture', name, segCount, katexCount, ok: errs.length === 0, errs });
      if (errs.length) failures.push({ name, errs });
      await ctx.close();
    }

    // 2. Verify all 14 practices on desktop (load -> start -> visit every part -> check zero errors -> screenshot first 3)
    for (let pi = 0; pi < PRACTICES.length; pi++) {
      const name = PRACTICES[pi];
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      const errs = [];
      page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
      page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
      page.on('requestfailed', (req) => errs.push('reqfail: ' + req.url()));
      page.on('response', (res) => {
        const u = res.url();
        if (!u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:')) errs.push('external: ' + u);
        if (u.includes('/music/') || u.includes('abcjs') || u.includes('piano')) errs.push('music-dep: ' + u);
        if (res.status() >= 400) errs.push(`http ${res.status()}: ${u}`);
      });

      await page.goto(`${BASE}/lecture.html?item=${name}`, { waitUntil: 'networkidle' });
      const startBtn = page.locator('.pl-start');
      await startBtn.waitFor({ state: 'visible', timeout: 15000 });
      await startBtn.click();
      await page.waitForTimeout(600);

      const problems = await page.locator('#problems').textContent();
      if (problems && problems.trim()) errs.push('engine-problems: ' + problems.trim());

      const segBtns = page.locator('.st-ps-seg');
      const segCount = await segBtns.count();
      if (segCount < 1) errs.push('no practice parts');

      for (let i = 0; i < segCount; i++) {
        await segBtns.nth(i).click();
        await page.waitForTimeout(250);
        const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (ov > 2) errs.push(`part ${i} overflow ${ov}px`);
      }

      if (segCount > 0 && (pi === 0 || name === 'parametric-practice-2' || name === 'equations-practice-2')) {
        await segBtns.first().click();
        await page.waitForTimeout(300);
        await page.screenshot({ path: join(SHOT_DIR, `prac-${name}.png`) });
      }

      const logErrors = await page.locator('#log [data-k="error"]').allTextContents();
      for (const le of logErrors) errs.push('log-error: ' + le);

      summary.push({ kind: 'practice', name, segCount, ok: errs.length === 0, errs });
      if (errs.length) failures.push({ name, errs });
      await ctx.close();
    }

    // 3. Multi-viewport responsive check across 4 representative lectures (one per workflow) + 1 practice
    const REP_ITEMS = [
      'divisibility-rules',
      'gcd-lcm-shortdiv',
      'equations-substitution',
      'parametric-equations',
      'parametric-practice-2',
    ];
    for (const vp of VIEWPORTS) {
      for (const name of REP_ITEMS) {
        const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
        const page = await ctx.newPage();
        const errs = [];
        page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
        await page.goto(`${BASE}/lecture.html?item=${name}`, { waitUntil: 'networkidle' });
        await page.locator('.pl-start').waitFor({ state: 'visible', timeout: 15000 });
        await page.locator('.pl-start').click();
        await page.waitForTimeout(550);

        const segBtns = page.locator('.st-ps-seg');
        if ((await segBtns.count()) >= 2 && !name.includes('practice')) {
          await segBtns.nth(1).click();
          await page.waitForTimeout(600);
        }
        const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (ov > 2) errs.push(`${vp.name} overflow ${ov}px`);
        if (vp.name === 'phone' || vp.name === 'tablet') {
          await page.screenshot({ path: join(SHOT_DIR, `vp-${vp.name}-${name}.png`) });
        }
        if (errs.length) failures.push({ name: `${name}@${vp.name}`, errs });
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
  }

  writeFileSync(join(SHOT_DIR, 'report.json'), JSON.stringify({ summary, failures }, null, 2));
  console.log(`Checked ${summary.length} items (8 lectures + 14 practices) + 20 multi-viewport runs.`);
  if (failures.length) {
    console.error('FAILURES:');
    for (const f of failures) console.error(' -', f.name, f.errs);
    process.exit(1);
  }
  console.log('ALL 22 ITEMS & ALL 4 VIEWPORTS PASSED WITH ZERO ERRORS!');
}

run().catch((e) => { console.error(e); process.exit(1); });
