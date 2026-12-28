// Batch-records 1.0x Xiaoxiao narration in parallel for all 10 new Stage-3 lectures (9 book units + 1 outside-book example).
// Usage: node tools/narrate-all.mjs [--force] [itemName ...]
import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const protoRoot = resolve(here, '..');
const contentDir = join(protoRoot, 'content');
const narrateScript = join(here, 'narrate-item.mjs');
const BOOK = 'thinking-adventure-grade-6';
const CONC = Number(process.env.NARRATE_CONC || 4);

const TARGETS = [
  { book: BOOK, name: 'factor-count-apps' },
  { book: BOOK, name: 'repeating-decimal-calc' },
  { book: BOOK, name: 'new-ops-functions' },
  { book: BOOK, name: 'ratio-continued-props' },
  { book: BOOK, name: 'ratio-applications' },
  { book: BOOK, name: 'axis-motion-advanced' },
  { book: BOOK, name: 'segments-advanced' },
  { book: BOOK, name: 'angles-advanced' },
  { book: BOOK, name: 'line-angle-dynamics' },
  { book: '--example', name: 'physics-density-mix' },
];

const cliArgs = process.argv.slice(2);
const force = cliArgs.includes('--force');
const filter = new Set(cliArgs.filter((a) => a !== '--force'));
const selected = filter.size > 0 ? TARGETS.filter((t) => filter.has(t.name)) : TARGETS;

if (selected.length === 0) {
  console.error(`No matching lecture items for filter: ${[...filter].join(', ')}`);
  process.exit(1);
}

function runOne(target, idx) {
  return new Promise((res, rej) => {
    const label = `${target.book === '--example' ? 'example/' : ''}${target.name}`;
    console.log(`[${idx + 1}/${selected.length}] Starting ${label} ...`);
    const cmdArgs = [narrateScript, contentDir, target.book, target.name];
    if (force) cmdArgs.push('--force');
    const child = spawn(process.execPath, cmdArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('close', (code) => {
      if (code === 0) {
        const last = out.trim().split('\n').pop() || 'done';
        console.log(`[${idx + 1}/${selected.length}] NARRATED ${label}: ${last}`);
        res();
      } else {
        console.error(`[${idx + 1}/${selected.length}] FAILED ${label} (exit ${code}):\n${err}`);
        rej(new Error(`${label} failed with ${code}`));
      }
    });
  });
}

let cursor = 0;
async function worker() {
  while (cursor < selected.length) {
    const idx = cursor++;
    await runOne(selected[idx], idx);
  }
}

await Promise.all(Array.from({ length: Math.min(CONC, selected.length) }, worker));
console.log(`\nCompleted narration for ${selected.length} lecture item(s).`);
