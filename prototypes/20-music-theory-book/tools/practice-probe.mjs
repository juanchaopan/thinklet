// Opens a practice in the prototype at one screen size and saves a
// screenshot of its first page, then prints the engine's problems, the
// page errors and the trace.
// Usage: node practice-probe.mjs <item> <width> <height> <out.png>
import { openLecture } from './lecture-serve.mjs';

const [, , name, width, height, out] = process.argv;
const { page, errors, close } = await openLecture('lecture.html', Number(width), Number(height));
await page.evaluate((n) => window.lxRun(n), name);
await page.waitForTimeout(1500);
await page.screenshot({ path: out });
const info = await page.evaluate(() => ({ problems: window.lxEngine.problems, trace: (window.lxTrace || []).map((t) => t.kind + ' ' + t.text) }));
console.log(JSON.stringify(info, null, 1));
if (errors.length) console.log('errors:', errors.join(' | '));
await close();
