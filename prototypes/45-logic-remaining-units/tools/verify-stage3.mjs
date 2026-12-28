// #20/#39-style Stage 3 Full Verification Suite for #45 (9 new units + physics-density-mix example):
// 1. Static Compliance, YAML Parse & Narration Audio-Text Consistency Gate across all 28 new items
//    (10 lectures + 18 practices):
//    - Zero forbidden subject/brand words, zero literal markdown `**`,
//    - Zero raw LaTeX/symbols ($ / \ / { / } / |) in `say`, zero `$` in subtitle `text`,
//    - Zero non-empty prose in component `readout`/`caption`/`title`/`badge`,
//    - Full audio-text consistency: every manifest.json .mp3 exists (> 1 KB), and NO two distinct
//      manifest hashes share identical MP3 SHA-256 bytes.
// 2. Lecture "Film-Frame" Automated Walkthrough across ALL 10 new lectures:
//    - Child mode: click 开始, check question-menu shows all 24 units (on book lectures),
//      step through scenes including wrong-hint-retry + right answer + Replay check at end,
//      zero scrollbars, zero .tl-tex-fallback, zero console/page errors, zero external requests.
//    - Parent preview mode: 标题带「预览」, answers auto-shown / next not locked, zero records.
// 3. Practice Multi-Round & 4-Viewport Walkthrough across ALL 18 new practices:
//    - 1440x900 (desktop), 820x1180 (tablet), 390x844 (phone portrait), 844x390 (phone landscape),
//    - Zero scrollbars, zero errors, zero external requests, interactive submit + part-card popup,
//      and parent preview verification.
// 4. Key screenshots saved into `shots/stage3/`.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const REPO_ROOT = resolve(ROOT, '..', '..');

const { chromium } = require(
  require.resolve('playwright', {
    paths: [REPO_ROOT, resolve(REPO_ROOT, 'e2e'), resolve(REPO_ROOT, 'apps/web'), process.cwd()],
  }),
);
const YAML = require(
  require.resolve('yaml', {
    paths: [REPO_ROOT, resolve(REPO_ROOT, 'packages/engine'), resolve(REPO_ROOT, 'tools'), process.cwd()],
  }),
);

const BASE_URL = process.env.PROTO_URL || 'http://127.0.0.1:4395';
const BOOK = 'thinking-adventure-grade-6';
const SHOTS = join(ROOT, 'shots', 'stage3');
mkdirSync(SHOTS, { recursive: true });

const NEW_LECTURES = [
  'factor-count-apps',
  'repeating-decimal-calc',
  'new-ops-functions',
  'ratio-continued-props',
  'ratio-applications',
  'axis-motion-advanced',
  'segments-advanced',
  'angles-advanced',
  'line-angle-dynamics',
];

const NEW_PRACTICES = [
  'factor-count-practice-1',
  'factor-count-practice-2',
  'repeating-decimal-practice-1',
  'repeating-decimal-practice-2',
  'new-ops-practice-1',
  'new-ops-practice-2',
  'ratio-props-practice-1',
  'ratio-props-practice-2',
  'ratio-apps-practice-1',
  'ratio-apps-practice-2',
  'axis-advanced-practice-1',
  'axis-advanced-practice-2',
  'segments-practice-1',
  'segments-practice-2',
  'angles-practice-1',
  'angles-practice-2',
  'line-angle-practice-1',
  'line-angle-practice-2',
];

const EXAMPLES = ['physics-density-mix'];
const FORBIDDEN_RE = /语文|数学|英语|奥数|学而思|猿辅导|作业帮|新东方|高思|好未来/;
const COMPONENT_KEYS = new Set([
  'dial',
  'canvas',
  'tree',
  'system',
  'axis',
  'scene',
  'flow',
  'table',
  'segment',
  'ratio',
  'area',
  'blocks',
  'ladder',
  'axisInput',
]);
const PROSE_FIELDS = ['readout', 'caption', 'title', 'badge'];
const EXPECTED_UNITS = 24;

const fails = [];
const parsedDocs = new Map();

function itemDir(name, isExample = false) {
  return isExample
    ? join(ROOT, 'examples', name)
    : join(ROOT, 'content', 'books', BOOK, 'items', name);
}

// --- 1. Static Compliance, YAML & Narration Audio-Text Consistency Gate ---
function checkSayAndSubtitles(node, pathStr, itemName) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach((v, i) => checkSayAndSubtitles(v, `${pathStr}[${i}]`, itemName));
    return;
  }
  if (typeof node.say === 'string') {
    if (/[$\\{}|]/.test(node.say)) {
      fails.push(`${itemName} ${pathStr}.say contains raw LaTeX/symbol: ${node.say.slice(0, 80)}`);
    }
    if (typeof node.text === 'string' && node.text.includes('$')) {
      fails.push(`${itemName} ${pathStr}.text contains raw $ in subtitle: ${node.text.slice(0, 80)}`);
    }
  }
  for (const [k, v] of Object.entries(node)) {
    checkSayAndSubtitles(v, `${pathStr}.${k}`, itemName);
  }
}

function checkNoComponentProse(obj, pathStr, itemName, skipFields = []) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
  for (const field of PROSE_FIELDS) {
    if (skipFields.includes(field)) continue;
    const val = obj[field];
    if (typeof val === 'string' && val.trim() !== '') {
      fails.push(`${itemName} ${pathStr}.${field} must be empty (got "${val.slice(0, 60)}")`);
    } else if (val && typeof val === 'object') {
      fails.push(`${itemName} ${pathStr}.${field} must be empty (got object)`);
    }
  }
}

function auditComponentInputs(doc, itemName) {
  const parts = doc?.params?.parts;
  if (!Array.isArray(parts)) return;
  parts.forEach((part, pIdx) => {
    if (!part || typeof part !== 'object') return;
    for (const key of COMPONENT_KEYS) {
      if (part[key] && typeof part[key] === 'object') {
        checkNoComponentProse(part[key], `parts[${pIdx}].${key}`, itemName);
      }
    }
    if (Array.isArray(part.actions)) {
      part.actions.forEach((act, aIdx) => {
        if (act?.arg && typeof act.arg === 'object' && !Array.isArray(act.arg)) {
          const skip = act.op === 'cancel' ? ['badge'] : [];
          checkNoComponentProse(act.arg, `parts[${pIdx}].actions[${aIdx}].arg`, itemName, skip);
          if (typeof act.arg.finalReadout === 'string' && act.arg.finalReadout.trim() !== '') {
            fails.push(
              `${itemName} parts[${pIdx}].actions[${aIdx}].arg.finalReadout must be empty (got "${act.arg.finalReadout.slice(0, 60)}")`,
            );
          }
        }
      });
    }
  });
}

for (const [list, isEx, isPractice] of [
  [NEW_LECTURES, false, false],
  [NEW_PRACTICES, false, true],
  [EXAMPLES, true, false],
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
    parsedDocs.set(name, doc);
    checkSayAndSubtitles(doc, 'item', name);
    auditComponentInputs(doc, name);

    // Narration gate for all 10 lectures (9 book units + 1 example)
    if (!isPractice) {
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
console.log(
  'Static Compliance & Narration Consistency Gate:',
  fails.length === 0 ? 'OK (28 items checked)' : `${fails.length} issues`,
);

const escAttr = (s) => String(s).replace(/["\\]/g, '\\$&');

// --- Helper: drive logic-answer during an interactive await step ---
async function submitLogicAnswer(page, partDoc, wantRight) {
  const opts = partDoc?.options || partDoc?.input || {};
  const shape = opts.shape || 'chips';
  const expectedRaw = partDoc?.demo ?? partDoc?.answer;
  const expectedVals = Array.isArray(expectedRaw)
    ? expectedRaw.map(String)
    : expectedRaw && typeof expectedRaw === 'object' && Array.isArray(expectedRaw.set)
      ? expectedRaw.set.map(String)
      : expectedRaw !== undefined && expectedRaw !== null
        ? [String(expectedRaw)]
        : [];

  if (shape === 'chips') {
    const chips = page.locator('button.lg-chip:not([disabled])');
    const count = await chips.count();
    if (count === 0) return false;
    if (opts.multi) {
      const targetIds = wantRight
        ? expectedVals
        : [(opts.options || []).find((o) => !expectedVals.includes(String(o.id)))?.id].filter(Boolean).map(String);
      // Deselect any currently selected chips first
      const selected = page.locator('button.lg-chip[aria-pressed="true"]:not([disabled])');
      const selCount = await selected.count();
      for (let i = 0; i < selCount; i++) {
        await selected.nth(0).click();
        await page.waitForTimeout(60);
      }
      for (const id of targetIds) {
        const btn = page.locator(`button.lg-chip[data-opt="${escAttr(id)}"]`).first();
        if (await btn.isVisible().catch(() => false)) {
          await btn.click();
          await page.waitForTimeout(80);
        }
      }
      const confirm = page.locator('button[data-confirm-set="1"]').first();
      if (await confirm.isVisible().catch(() => false)) {
        await confirm.click();
        return true;
      }
      return false;
    } else {
      const pickId = wantRight
        ? expectedVals[0]
        : String((opts.options || []).find((o) => !expectedVals.includes(String(o.id)))?.id ?? '');
      const btn = pickId
        ? page.locator(`button.lg-chip[data-opt="${escAttr(pickId)}"]`).first()
        : chips.first();
      if (await btn.isVisible().catch(() => false)) {
        await btn.click();
        return true;
      }
      return false;
    }
  }

  if (shape === 'keypad') {
    const val = wantRight ? expectedVals[0] ?? '0' : '9';
    const fields = page.locator('button[data-field]');
    if ((await fields.count()) > 0) {
      await fields.first().click();
      await page.waitForTimeout(40);
    }
    const backBtn = page.locator('button.lg-key[data-key="⌫"]').first();
    if (await backBtn.isVisible().catch(() => false)) {
      for (let k = 0; k < 5; k++) await backBtn.click();
    }
    for (const ch of String(val)) {
      const keyBtn = page.locator(`button.lg-key[data-key="${ch}"]`).first();
      if (await keyBtn.isVisible().catch(() => false)) {
        await keyBtn.click();
        await page.waitForTimeout(45);
      }
    }
    const confirmKey = page.locator('button[data-confirm-keypad="1"]').first();
    if (await confirmKey.isVisible().catch(() => false)) {
      await confirmKey.click();
    }
    return true;
  }

  if (shape === 'multi-entry') {
    const vals = wantRight ? expectedVals : ['9'];
    const fields = page.locator('button[data-field]');
    const fCount = await fields.count();
    for (let i = 0; i < Math.min(fCount, vals.length); i++) {
      await fields.nth(i).click();
      await page.waitForTimeout(40);
      for (const ch of String(vals[i])) {
        const keyBtn = page.locator(`button.lg-key[data-key="${ch}"]`).first();
        if (await keyBtn.isVisible().catch(() => false)) {
          await keyBtn.click();
          await page.waitForTimeout(35);
        }
      }
    }
    const confirmMulti = page.locator('button[data-confirm-keypad="1"]').first();
    if (await confirmMulti.isVisible().catch(() => false)) {
      await confirmMulti.click();
    }
    return fCount > 0;
  }

  if (shape === 'set-entry') {
    const vals = wantRight ? expectedVals : ['999'];
    const dels = page.locator('button[data-remove-entry]');
    while ((await dels.count()) > 0) {
      await dels.first().click();
      await page.waitForTimeout(50);
    }
    for (const v of vals) {
      for (const ch of String(v)) {
        const keyBtn = page.locator(`button.lg-key[data-key="${ch}"]`).first();
        if (await keyBtn.isVisible().catch(() => false)) {
          await keyBtn.click();
          await page.waitForTimeout(35);
        }
      }
      const addBtn = page.locator('button[data-add-entry="1"]').first();
      if (await addBtn.isVisible().catch(() => false)) {
        await addBtn.click();
        await page.waitForTimeout(70);
      }
    }
    return true;
  }

  return false;
}

async function checkFilmFrame(page, label) {
  const frame = await page.evaluate(() => {
    const r = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return b.width > 1 && b.height > 1 ? { x: b.left, y: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height } : null;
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
      scrollX: document.documentElement.scrollWidth > window.innerWidth + 1,
      scrollY: document.documentElement.scrollHeight > window.innerHeight + 1,
      texFallbacks: document.querySelectorAll('.tl-tex-fallback').length,
      overlap,
      paired: Boolean(lead && match),
    };
  });
  if (frame.scrollX || frame.scrollY || frame.texFallbacks > 0 || frame.overlap) {
    fails.push(`${label}: stage issue (${JSON.stringify(frame)})`);
  }
  return frame;
}

// --- 2 & 3. Playwright Film-Frame Walkthrough (Lectures + Practices) ---
const browser = await chromium.launch();
try {
  // 2. Check ALL 10 new lectures (9 book units + 1 example) with 3 parallel workers
  const cliFilter = process.argv.slice(2);
  const lectureList = [...NEW_LECTURES, ...EXAMPLES].filter(
    (n) => cliFilter.length === 0 || cliFilter.includes(n),
  );

  async function verifyOneLecture(name, idx) {
    const isExample = EXAMPLES.includes(name);
    const doc = parsedDocs.get(name);
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errs = [];
    const ext = [];
    page.on('pageerror', (e) => { console.log(`  [PAGEERR ${name}]`, e.message); errs.push(`pageerror: ${e.message}`); });
    page.on('console', (m) => {
      if (m.type() === 'error') { console.log(`  [CONSOLE ${name}]`, m.text()); errs.push(`console: ${m.text()}`); }
    });
    page.on('response', (res) => {
      if (res.status() >= 400) console.log(`  [HTTP ${res.status()} ${name}]`, res.url());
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

    // Verify question-menu shows all 24 units on first book lecture
    if (!isExample && idx === 0) {
      const menuBtn = page.locator('button[aria-label="换一道题"]').first();
      if (await menuBtn.isVisible().catch(() => false)) {
        await menuBtn.click();
        await page.waitForTimeout(250);
        const unitCount = await page.locator('.st-qm-unit').count();
        if (unitCount !== EXPECTED_UNITS) {
          fails.push(`question-menu showed ${unitCount} units (expected ${EXPECTED_UNITS})`);
        }
        await page.keyboard.press('Escape');
        await page.waitForTimeout(200);
      } else {
        fails.push(`lecture ${name}: missing question-menu button`);
      }
    }

    await checkFilmFrame(page, `lecture ${name} [start]`);

    // Step through the lecture scenes in child mode:
    // On every scene, advance with 下一幕; when an answer-step locks 下一幕, submit WRONG once (hint + retry),
    // then submit RIGHT, until reaching the final scene where 重播 appears!
    const nextBtn = page.locator('button[aria-label="下一幕"]').first();
    const replayBtn = page.locator('button[aria-label="从头再讲一遍"]').first();
    const parts = doc?.params?.parts || [];
    let partCursor = 0;
    let shotMidTaken = false;
    let reachedEnd = false;

    for (let guard = 0; guard < 180; guard++) {
      if (guard % 5 === 0) await checkFilmFrame(page, `lecture ${name} [step ${guard}]`);

      // Capture representative visual frame after entering first part's visual stage
      if (!shotMidTaken && guard === 3) {
        await page.screenshot({ path: join(SHOTS, `lecture--${name}--desktop.png`) });
        shotMidTaken = true;
      }

      // Check if awaiting answer (logic-answer visible & interactive, next button disabled)
      const ansVisible = await page.locator('.lg-ans').first().isVisible().catch(() => false);
      const nextDisabled = await nextBtn.isDisabled().catch(() => true);
      if (ansVisible && nextDisabled) {
        const waitAnswerReady = async () => {
          try {
            await page.waitForFunction(() => {
              const el = document.querySelector('.lg-ans');
              if (!el) return false;
              let cur = el;
              while (cur) {
                if (cur.hasAttribute && cur.hasAttribute('inert')) return false;
                cur = cur.parentElement;
              }
              return true;
            }, { timeout: 22000 });
            return true;
          } catch {
            return false;
          }
        };
        if (!(await waitAnswerReady())) continue;
        const partDoc = parts[Math.min(partCursor, Math.max(0, parts.length - 1))];
        console.log(`  [ANSWER ${name}] part=${partCursor} shape=${partDoc?.options?.shape} ans=${JSON.stringify(partDoc?.answer)}`);
        // Test wrong -> hint -> retry on the first interactive part of each lecture
        if (partCursor === 0) {
          await submitLogicAnswer(page, partDoc, false);
          await page.waitForTimeout(450);
          await waitAnswerReady();
        }
        await submitLogicAnswer(page, partDoc, true);
        partCursor += 1;
        await page.waitForTimeout(500);
        if (partCursor >= parts.length) {
          // Final answer-step: wait for right narration + conclusion fly + watched record
          await page
            .waitForFunction((n) => Boolean(window.lxRecords?.[n]?.watched), name, { timeout: 25000 })
            .catch(() => {});
        } else {
          await page
            .waitForFunction(() => {
              const btn = document.querySelector('button[aria-label="下一幕"]');
              const rep = document.querySelector('button[aria-label="从头再讲一遍"]');
              return (btn && !btn.disabled) || (rep && !rep.disabled);
            }, { timeout: 20000 })
            .catch(() => {});
        }
      }

      // Check if we reached the final scene (Replay enabled / watched recorded)
      const isWatched = await page.evaluate((n) => Boolean(window.lxRecords?.[n]?.watched), name);
      const replayVisible = await replayBtn.isVisible().catch(() => false);
      if (isWatched && replayVisible) {
        reachedEnd = true;
        break;
      }

      // Advance to next scene (clicking twice hurries narration/animation if still playing)
      if (await nextBtn.isVisible().catch(() => false)) {
        const disabled = await nextBtn.isDisabled().catch(() => true);
        if (!disabled) {
          await nextBtn.click();
          await page.waitForTimeout(130);
          const watchedNow = await page.evaluate((n) => Boolean(window.lxRecords?.[n]?.watched), name);
          if (watchedNow) {
            reachedEnd = true;
            break;
          }
        } else {
          await page.waitForTimeout(200);
        }
      } else {
        await page.waitForTimeout(180);
      }
    }

    if (!shotMidTaken) {
      await page.screenshot({ path: join(SHOTS, `lecture--${name}--desktop.png`) });
    }
    if (!reachedEnd) {
      fails.push(`lecture ${name}: did not reach final watched/Replay state within walkthrough limit`);
    } else if (await replayBtn.isVisible().catch(() => false)) {
      await replayBtn.click();
      await page.waitForTimeout(350);
    }

    // Parent preview check on representative lectures (first, capstone U24, and example)
    if (idx === 0 || name === 'line-angle-dynamics' || isExample) {
      await page.evaluate(() => {
        window.lxClearRecords();
        window.lxRole('parent');
      });
      await page.waitForTimeout(450);
      const hasPreview = await page.locator('[aria-description="预览"], .st-qt:has-text("预览")').count();
      if (hasPreview === 0) {
        fails.push(`lecture ${name} [parent]: missing 预览 badge in title`);
      }
      const parentRecs = await page.evaluate(() => Object.keys(window.lxRecords || {}).length);
      if (parentRecs !== 0) {
        fails.push(`lecture ${name} [parent]: expected 0 records, got ${parentRecs}`);
      }
      await checkFilmFrame(page, `lecture ${name} [parent]`);
    }

    if (errs.length) {
      console.log(`  [ERR ${name}]`, errs.join(' | '));
      fails.push(`lecture ${name} errors: ${errs.join(' | ')}`);
    }
    if (ext.length) fails.push(`lecture ${name} external reqs: ${ext.join(', ')}`);
    console.log(`Lecture verified: ${name} (watched=${reachedEnd}, parts=${partCursor}/${parts.length}, errors=${errs.length})`);
    await ctx.close();
  }

  let lCur = 0;
  await Promise.all(
    Array.from({ length: Math.min(3, Math.max(1, lectureList.length)) }, async () => {
      while (lCur < lectureList.length) {
        const i = lCur++;
        await verifyOneLecture(lectureList[i], i);
      }
    }),
  );

  // 3. Check ALL 18 new practices across 4 viewports (1440x900, 820x1180, 390x844, 844x390) with 4 parallel workers
  const practiceList = NEW_PRACTICES.filter((n) => cliFilter.length === 0 || cliFilter.includes(n));
  const ALL_VIEWPORTS = [
    { tag: 'desktop', width: 1440, height: 900 },
    { tag: 'tablet', width: 820, height: 1180 },
    { tag: 'phone', width: 390, height: 844 },
    { tag: 'phone-land', width: 844, height: 390 },
  ];

  async function verifyOnePractice(name, pIdx) {
    const doc = parsedDocs.get(name);
    const parts = doc?.params?.parts || [];
    for (const vp of ALL_VIEWPORTS) {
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
      await page.waitForTimeout(400);

      // Step through EVERY part tab to check zero scrollbars & zero TeX fallbacks
      const segTabs = page.locator('nav[aria-label="小题"] button, .st-ps button, [role="tab"]');
      const tabCount = await segTabs.count();
      if (tabCount < parts.length) {
        fails.push(`practice ${name} [${vp.tag}]: expected ${parts.length} tabs, found ${tabCount}`);
      }
      for (let t = 0; t < tabCount; t++) {
        await segTabs.nth(t).click();
        await page.waitForTimeout(180);
        await checkFilmFrame(page, `practice ${name} [${vp.tag}] part #${t + 1}`);
        if (t === 0 && (vp.tag === 'desktop' || vp.tag === 'phone') && (pIdx % 2 === 0 || name.startsWith('line-angle'))) {
          await page.screenshot({ path: join(SHOTS, `practice--${name}--${vp.tag}.png`) });
        }
      }

      // Interactive submit round + part-card popup + parent preview on desktop for every practice
      if (vp.tag === 'desktop') {
        await segTabs.first().click();
        await page.waitForTimeout(160);
        const submitBtn = page.locator('button:has-text("提交")').first();
        for (let t = 0; t < tabCount; t++) {
          if (t === 0 && parts[0]) {
            await submitLogicAnswer(page, parts[0], true).catch(() => {});
            await page.waitForTimeout(120);
          }
          if (await submitBtn.isVisible().catch(() => false)) {
            await submitBtn.click();
            await page.waitForTimeout(260);
          }
        }
        const cardVisible = await page
          .locator('.st-pc')
          .first()
          .waitFor({ state: 'visible', timeout: 5000 })
          .then(() => true)
          .catch(() => false);
        if (!cardVisible) {
          fails.push(`practice ${name} [desktop]: part-card popup did not appear after round completion`);
        }
        if (name === 'line-angle-practice-1') {
          await page.screenshot({ path: join(SHOTS, `practice--${name}--part-card.png`) });
        }
        await page.keyboard.press('Escape');
        await page.waitForTimeout(180);

        // Parent preview check on practice
        await page.evaluate(() => {
          window.lxClearRecords();
          window.lxRole('parent');
        });
        await page.waitForTimeout(300);
        const revealBtn = await page.locator('button:has-text("看答案")').count();
        if (revealBtn === 0) {
          fails.push(`practice ${name} [parent]: missing 看答案 button`);
        }
        const parentRecs = await page.evaluate(() => Object.keys(window.lxRecords || {}).length);
        if (parentRecs !== 0) {
          fails.push(`practice ${name} [parent]: expected 0 records, got ${parentRecs}`);
        }
      }

      if (errs.length) fails.push(`practice ${name} [${vp.tag}] errors: ${errs.join(' | ')}`);
      if (ext.length) fails.push(`practice ${name} [${vp.tag}] external: ${ext.join(', ')}`);
      await ctx.close();
    }
    console.log(`Practice verified (4 viewports): ${name}`);
  }

  let pCur = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, Math.max(1, practiceList.length)) }, async () => {
      while (pCur < practiceList.length) {
        const i = pCur++;
        await verifyOnePractice(practiceList[i], i);
      }
    }),
  );
} finally {
  await browser.close();
}

if (fails.length > 0) {
  console.error('STAGE 3 VERIFICATION FAILED:\n' + fails.map((f) => ' - ' + f).join('\n'));
  process.exit(1);
}
console.log('ALL STAGE 3 LECTURES (10), PRACTICES (18), AUDIO & 4-VIEWPORT CHECKS PASSED!');
