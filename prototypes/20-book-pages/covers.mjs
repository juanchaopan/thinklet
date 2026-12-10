// Draws the sample books' covers as covers/<id>/cover.png at 600×800, the
// 3:4 shape every cover is shown in. A book with a drawn cover gets its own
// page (cover-<name>.mjs); every other book gets one solid colour, no text.
// Books with no colour have no cover yet and get no file, so the pages show
// the default cover for them.
// Usage: node covers.mjs
import { mkdirSync, rmSync } from 'node:fs';
import { chromium } from 'playwright';
import { abrsmCoverHtml } from './cover-abrsm.mjs';
import { BOOKS } from './src/sample-books.mjs';

const DRAWN = { 'abrsm-theory-grade-5': abrsmCoverHtml };

rmSync('covers', { recursive: true, force: true });
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 600, height: 800 }, deviceScaleFactor: 1 });
for (const { id, cover } of BOOKS) {
  if (!cover) continue;
  mkdirSync(`covers/${id}`, { recursive: true });
  await tab.setContent(DRAWN[id] ? DRAWN[id]() : `<body style="margin:0;width:600px;height:800px;background:${cover}"></body>`);
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({ path: `covers/${id}/cover.png` });
  console.log(`cover ${id}`);
}
await browser.close();
