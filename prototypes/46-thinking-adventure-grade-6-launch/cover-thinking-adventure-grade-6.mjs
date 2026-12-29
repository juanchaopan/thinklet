// Renders the drawn cover of 思维探险六级 at 600×800 from
// cover-thinking-adventure-grade-6.html using Playwright Chromium.
// Usage: node cover-thinking-adventure-grade-6.mjs [output.png]
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const htmlPath = resolve(here, 'cover-thinking-adventure-grade-6.html');

export function logicCoverHtml() {
  return readFileSync(htmlPath, 'utf8');
}

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    const require = createRequire(import.meta.url);
    return require(resolve(here, '../../apps/web/node_modules/playwright'));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { chromium } = await loadPlaywright();
  const output = process.argv[2] ?? 'cover-thinking-adventure-grade-6.png';
  const browser = await chromium.launch();
  const tab = await browser.newPage({ viewport: { width: 600, height: 800 }, deviceScaleFactor: 1 });
  await tab.setContent(logicCoverHtml(), { waitUntil: 'load' });
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({ path: output });
  await browser.close();
  console.log(`cover ${output}`);
}
