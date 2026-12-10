// The drawn cover of 英皇乐理五级精讲: cover-abrsm.html with the treble clef
// filled in. The clef is abcjs's own outline, read from the copy of abcjs
// (MIT licence) in the lessons prototype, so it matches the clef the
// lessons draw. covers.mjs captures the page as the book's cover.png; run
// alone, this script writes it to the path given, for a look at the cover.
// Usage: node cover-abrsm.mjs [output.png]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ABCJS = new URL('../20-music-theory-book/components/base/abcjs/abcjs-basic-min.js', import.meta.url);

// The clef's outline has its G line at y = 0 and fits a staff of about 7.4
// units per space; the cover's staff spaces are 22 units, and the clef stands
// 16 units in from the staff's start.
const PLACING = { CLEF_SCALE: 22 / 7.4, CLEF_X: 16 };

/** The clef's outline as SVG path data, from abcjs's glyph table. */
const clefPath = () => {
  const source = readFileSync(ABCJS, 'utf8');
  const start = source.indexOf('"clefs.G":{d:') + '"clefs.G":{d:'.length;
  const end = source.indexOf(']]', start) + 2;
  const commands = Function(`return ${source.slice(start, end)}`)();
  return commands.map(([op, ...args]) => `${op}${args.map((n) => +n.toFixed(2)).join(' ')}`).join('');
};

/** The finished cover page: every %NAME% in the template filled in. */
export const abrsmCoverHtml = () => {
  const values = { ...PLACING, CLEF_PATH: clefPath() };
  return readFileSync(new URL('cover-abrsm.html', import.meta.url), 'utf8').replace(/%([A-Z_]+)%/g, (all, name) =>
    name in values ? String(values[name]) : all,
  );
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { chromium } = await import('playwright');
  const output = process.argv[2] ?? 'cover-abrsm-preview.png';
  const browser = await chromium.launch();
  const tab = await browser.newPage({ viewport: { width: 600, height: 800 }, deviceScaleFactor: 1 });
  await tab.setContent(abrsmCoverHtml());
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({ path: output });
  await browser.close();
  console.log(`cover ${output}`);
}
