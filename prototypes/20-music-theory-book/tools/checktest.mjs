// Opens the check pages of the two components that draw nothing, the way
// they are published, and runs their tests in order: the piano's
// (components/music/piano/demo.html: load the samples, play C–E–G, stop a long
// run of notes) and the sound's (components/base/sound/demo.html: a Web Audio
// beep, a media beep, presses on a pad made pressable, counted by the
// band-pass filters the click starts, two per press, and no oscillator,
// since the click has no pitch). Prints each page's report box and fails
// when a step reports a failure.
// Usage: node checktest.mjs
import { openPage } from './serve.mjs';

let ok = true;

{
  const { page, errors, close } = await openPage('components/music/piano/demo.html', 700);
  await page.click('#t1');
  await page.waitForFunction(() => window.Piano && Piano.status().phase === 'ready', null, { timeout: 20000 });
  await page.waitForTimeout(200);
  await page.click('#t2'); await page.waitForTimeout(900);
  await page.click('#t3'); await page.waitForTimeout(1600);
  const report = await page.$eval('#report', (t) => t.value);
  console.log('--- piano\n' + report);
  const bad = await page.$$eval('.res.bad', (els) => els.map((e) => e.id + ' ' + e.textContent));
  if (bad.length || errors.length || !/r3: .*剩 0 个/.test(report)) { ok = false; console.log('FAIL', bad.join(' | '), errors.join(' | ')); }
  await close();
}

{
  const { page, errors, close } = await openPage('components/base/sound/demo.html', 700);
  await page.waitForFunction(() => !!window.Sound);
  await page.click('#t1'); await page.waitForTimeout(600);
  await page.click('#t2'); await page.waitForTimeout(600);
  await page.evaluate(() => {
    const c = Sound.context(), filter = c.createBiquadFilter.bind(c), osc = c.createOscillator.bind(c);
    window.__filters = 0; window.__osc = 0;
    c.createBiquadFilter = function () { window.__filters++; return filter(); };
    c.createOscillator = function () { window.__osc++; return osc(); };
  });
  const pads = await page.$$('#pad button');
  for (const b of pads) await b.click({ force: true });
  await page.waitForTimeout(200);
  const made = await page.evaluate(() => ({ presses: window.__filters / 2, pitched: window.__osc }));
  const report = await page.$eval('#report', (t) => t.value);
  console.log('--- sound\n' + report + `\npress sounds: ${made.presses} for ${pads.length - 1} pressable pads and 1 disabled; oscillators: ${made.pitched}`);
  const bad = await page.$$eval('.res.bad', (els) => els.map((e) => e.id + ' ' + e.textContent));
  if (made.presses !== pads.length - 1 || made.pitched || bad.length || errors.length) { ok = false; console.log('FAIL', bad.join(' | '), errors.join(' | ')); }
  await close();
}

console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
