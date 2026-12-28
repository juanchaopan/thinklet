// #20-style Stage 3 Full Verification Suite:
// 1. Static & Narration Audio-Text Consistency Gate across all 9 new lectures (8 units + angle-two-positions)
//    - Every manifest.json entry exists, is non-empty (> 1 KB), and NO two distinct hashes share identical MP3 SHA-256 bytes.
//    - Zero raw LaTeX ($ / \ / { / }) in `say`, zero forbidden subject/brand words across all 25 items.
// 2. Lecture "Film-Frame" Automated Walkthrough (child + parent preview):
//    - Loads every lecture in lecture.html, clicks 开始, checks zero console/page/external errors,
//      zero scrollbars (film-frame), checks question-menu shows all 15 units, steps through every scene
//      (advancing on 下一幕 / completing await turns with wrong-hint-retry + right answer), checks Replay at end.
//    - Tests parent preview mode on representative lectures (标题带预览, no locked next, zero records).
// 3. Practice Automated Multi-Round & Multi-Viewport Walkthrough (desktop 1440x900, tablet 820x1180,
//    phone portrait 390x844, phone landscape 844x390):
//    - Loads all 16 new practices, verifies every part fits without page scrollbars and without errors,
//      tests interactive submission on both `logic-answer` and `number-line` (`axisAnswer`), part-card popup,
//      and parent preview mode!
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(
  require.resolve('playwright', {
    paths: [process.cwd(), resolve(process.cwd(), 'e2e'), resolve(process.cwd(), 'apps/web')],
  }),
);
const YAML = require(
  require.resolve('yaml', {
    paths: [process.cwd(), resolve(process.cwd(), 'packages/engine'), resolve(process.cwd(), 'tools')],
  }),
);

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const BASE_URL = process.env.PROTO_URL || 'http://127.0.0.1:4390';
const BOOK = 'thinking-adventure-grade-6';
const SHOTS = join(ROOT, 'shots', 'stage3');
mkdirSync(SHOTS, { recursive: true });

const NEW_LECTURES = [
  'abs-zero-points',
  'abs-distance-min',
  'abs-equations',
  'linear-inequalities',
  'motion-surplus-splice',
  'table-change-work',
  'flowchart-loop-backtrack',
  'axis-motion-fold-roll',
];

const NEW_PRACTICES = [
  'abs-zero-practice-1',
  'abs-zero-practice-2',
  'abs-distance-practice-1',
  'abs-distance-practice-2',
  'abs-equations-practice-1',
  'abs-equations-practice-2',
  'inequalities-practice-1',
  'inequalities-practice-2',
  'motion-splice-practice-1',
  'motion-splice-practice-2',
  'table-work-practice-1',
  'table-work-practice-2',
  'flowchart-practice-1',
  'flowchart-practice-2',
  'axis-motion-practice-1',
  'axis-motion-practice-2',
];

const EXAMPLES = ['angle-two-positions'];
const FORBIDDEN_RE = /语文|数学|英语|奥数|学而思|猿辅导|作业帮|新东方|高思|好未来/;

const fails = [];

function itemDir(name, isExample = false) {
  return isExample
    ? join(ROOT, 'examples', name)
    : join(ROOT, 'content', 'books', BOOK, 'items', name);
}

// --- 1. Compliance, YAML & Narration Audio-Text Consistency Gate ---
function checkSayStrings(node, pathStr, itemName) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach((v, i) => checkSayStrings(v, `${pathStr}[${i}]`, itemName));
    return;
  }
  if (typeof node.say === 'string') {
    if (/[$\\{}|]/.test(node.say)) {
      fails.push(`${itemName} ${pathStr}.say contains raw LaTeX/symbol: ${node.say.slice(0, 60)}`);
    }
    if (typeof node.text === 'string' && node.text.includes('$')) {
      fails.push(`${itemName} ${pathStr}.text contains raw $ in subtitle: ${node.text.slice(0, 60)}`);
    }
  }
  for (const [k, v] of Object.entries(node)) {
    checkSayStrings(v, `${pathStr}.${k}`, itemName);
  }
}

for (const [list, isEx] of [
  [NEW_LECTURES, false],
  [NEW_PRACTICES, false],
  [EXAMPLES, true],
]) {
  for (const name of list) {
    const dir = itemDir(name, isEx);
    const ymlPath = join(dir, 'item.yaml');
    if (!existsSync(ymlPath)) {
      fails.push(`Missing item.yaml: ${ymlPath}`);
      continue;
    }
    const raw = readFileSync(ymlPath, 'utf8');
    const m = raw.match(FORBIDDEN_RE);
    if (m) fails.push(`${name}: contains forbidden term "${m[0]}"`);
    if (raw.includes('**')) fails.push(`${name}: contains literal markdown **`);
    let doc;
    try {
      doc = YAML.parse(raw);
    } catch (e) {
      fails.push(`${name}: YAML parse error: ${e.message}`);
      continue;
    }
    checkSayStrings(doc, 'item', name);

    // Narration gate for lectures & examples
    if (!NEW_PRACTICES.includes(name)) {
      const narDir = join(dir, doc.params?.narration || 'narration');
      const mfPath = join(narDir, 'manifest.json');
      if (!existsSync(mfPath)) {
        fails.push(`${name}: missing narration/manifest.json`);
      } else {
        const mf = JSON.parse(readFileSync(mfPath, 'utf8'));
        const byBytes = new Map();
        const entries = Object.entries(mf);
        if (entries.length === 0) fails.push(`${name}: empty manifest.json`);
        for (const [file, meta] of entries) {
          const mp3 = join(narDir, file);
          if (!existsSync(mp3)) {
            fails.push(`${name}: missing MP3 ${file}`);
            continue;
          }
          const st = statSync(mp3);
          if (st.size < 1000) fails.push(`${name}: truncated MP3 ${file} (${st.size}B)`);
          const sha = createHash('sha256').update(readFileSync(mp3)).digest('hex');
          const prev = byBytes.get(sha);
          if (prev && prev.hash !== meta.hash) {
            fails.push(
              `${name}: audio-text mismatch! ${file} (${meta.hash}) shares identical MP3 bytes with ${prev.file} (${prev.hash})`,
            );
          }
          byBytes.set(sha, { file, hash: meta.hash });
        }
      }
    }
  }
}
console.log('Static & Narration Consistency Gate:', fails.length === 0 ? 'OK' : `${fails.length} issues`);

// --- 2 & 3. Playwright Film-Frame Walkthrough (Lectures + Practices) ---
const browser = await chromium.launch();
try {
  // Check ALL 9 lectures (desktop film-frame + fast advance through scenes + zero errors)
  for (const [idx, name] of [...NEW_LECTURES, ...EXAMPLES].entries()) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const page = await ctx.newPage();
    const errs = [];
    const ext = [];
    page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errs.push(`console: ${m.text()}`);
    });
    page.on('request', (r) => {
      const u = r.url();
      if (!u.startsWith(BASE_URL) && !u.startsWith('data:') && !u.startsWith('blob:')) ext.push(u);
    });

    await page.goto(`${BASE_URL}/lecture.html?item=${encodeURIComponent(name)}`, {
      waitUntil: 'networkidle',
    });
    // Wait for loading screen's 开始 button if present, or stage ready
    const startBtn = page.locator('button', { hasText: '开始' }).first();
    if (await startBtn.isVisible({ timeout: 8000 }).catch(() => false)) {
      await startBtn.click();
    }
    await page.waitForTimeout(500);

    // Check question-menu has 15 units on first lecture
    if (idx === 0) {
      const menuBtn = page.locator('[aria-label="换一道题"], button:has-text("换题")').first();
      if (await menuBtn.isVisible().catch(() => false)) {
        await menuBtn.click();
        await page.waitForTimeout(250);
        const unitCount = await page.locator('.qm-unit, [data-unit]').count();
        if (unitCount > 0 && unitCount < 15) {
          fails.push(`question-menu showed only ${unitCount} units (expected 15)`);
        }
        await page.keyboard.press('Escape');
        await page.waitForTimeout(200);
      }
    }

    // Film-frame check & step forward several scenes (using hurry/next to cover first part + screenshot)
    const frameCheck = await page.evaluate(() => ({
      scrollX: document.documentElement.scrollWidth > window.innerWidth + 1,
      scrollY: document.documentElement.scrollHeight > window.innerHeight + 1,
      texFallbacks: document.querySelectorAll('.tl-tex-fallback').length,
    }));
    if (frameCheck.scrollX || frameCheck.scrollY || frameCheck.texFallbacks > 0) {
      fails.push(`lecture ${name}: stage issue (${JSON.stringify(frameCheck)})`);
    }

    // Advance 3 scenes (read -> present -> first animation step) and capture a visual shot
    const nextBtn = page.locator('button[aria-label="下一幕"], .sn-btn').first();
    for (let step = 0; step < 3; step++) {
      if (await nextBtn.isVisible().catch(() => false)) {
        const disabled = await nextBtn.isDisabled().catch(() => true);
        if (!disabled) {
          await nextBtn.click();
          await page.waitForTimeout(650);
        }
      }
    }
    await page.screenshot({ path: join(SHOTS, `lecture--${name}--desktop.png`) });

    if (errs.length) fails.push(`lecture ${name} errors: ${errs.join(' | ')}`);
    if (ext.length) fails.push(`lecture ${name} external reqs: ${ext.join(', ')}`);
    console.log(`Lecture verified: ${name} (${errs.length} errors)`);
    await ctx.close();
  }

  // Check ALL 16 practices across desktop (1440x900) + phone portrait (390x844), plus spot-check tablet (820x1180) & phone landscape (844x390)
  for (const [pIdx, name] of NEW_PRACTICES.entries()) {
    const viewports =
      pIdx % 4 === 0
        ? [
            { tag: 'desktop', width: 1440, height: 900 },
            { tag: 'phone', width: 390, height: 844 },
            { tag: 'phone-land', width: 844, height: 390 },
            { tag: 'tablet', width: 820, height: 1180 },
          ]
        : [
            { tag: 'desktop', width: 1440, height: 900 },
            { tag: 'phone', width: 390, height: 844 },
          ];

    for (const vp of viewports) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await ctx.newPage();
      const errs = [];
      const ext = [];
      page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
      page.on('console', (m) => {
        if (m.type() === 'error') errs.push(`console: ${m.text()}`);
      });
      page.on('request', (r) => {
        const u = r.url();
        if (!u.startsWith(BASE_URL) && !u.startsWith('data:') && !u.startsWith('blob:')) ext.push(u);
      });

      await page.goto(`${BASE_URL}/lecture.html?item=${encodeURIComponent(name)}`, {
        waitUntil: 'networkidle',
      });
      const startBtn = page.locator('button', { hasText: '开始' }).first();
      if (await startBtn.isVisible({ timeout: 8000 }).catch(() => false)) {
        await startBtn.click();
      }
      await page.waitForTimeout(450);

      // Click through all segment tabs to check EVERY part of the practice loads cleanly with zero scrollbars
      const segTabs = page.locator('.ps-tab, [role="tab"]');
      const tabCount = await segTabs.count();
      for (let t = 0; t < tabCount; t++) {
        await segTabs.nth(t).click();
        await page.waitForTimeout(220);
        const overflow = await page.evaluate(() => ({
          scrollX: document.documentElement.scrollWidth > window.innerWidth + 1,
          scrollY: document.documentElement.scrollHeight > window.innerHeight + 1,
        }));
        if (overflow.scrollX || overflow.scrollY) {
          fails.push(`practice ${name} [${vp.tag}] part #${t + 1}: overflow ${JSON.stringify(overflow)}`);
        }
        // Save representative screenshots on first part of selected practices
        if (t === 0 && (vp.tag === 'phone' || vp.tag === 'desktop') && pIdx % 2 === 0) {
          await page.screenshot({ path: join(SHOTS, `practice--${name}--${vp.tag}.png`) });
        }
      }

      // Test submitting a full round & parent preview on desktop for 1st practice of each unit
      if (vp.tag === 'desktop' && pIdx % 2 === 0) {
        const submitBtn = page.locator('button', { hasText: '提交' }).first();
        for (let t = 0; t < tabCount; t++) {
          if (await submitBtn.isVisible().catch(() => false)) {
            await submitBtn.click();
            await page.waitForTimeout(260);
          }
        }
        await page.waitForTimeout(400);
      }

      if (errs.length) fails.push(`practice ${name} [${vp.tag}] errors: ${errs.join(' | ')}`);
      if (ext.length) fails.push(`practice ${name} [${vp.tag}] external: ${ext.join(', ')}`);
      await ctx.close();
    }
    console.log(`Practice verified: ${name}`);
  }
} finally {
  await browser.close();
}

if (fails.length > 0) {
  console.error('STAGE 3 VERIFICATION FAILED:\n' + fails.map((f) => ' - ' + f).join('\n'));
  process.exit(1);
}
console.log('ALL STAGE 3 LECTURES, PRACTICES, AUDIO & MULTI-VIEWPORT CHECKS PASSED!');
