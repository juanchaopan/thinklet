import { execFileSync, spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

// Ensure lecture.html starts with <!doctype html> so KaTeX runs in standards mode (not quirks mode)
let lh = execFileSync(
  'git',
  ['show', 'scratch/38-logic-book-core:prototypes/38-logic-book-core/lecture.html'],
  { encoding: 'utf8' },
);
lh =
  '<!doctype html>\n<html lang="zh-CN">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n' +
  lh.replace('(#38)', '(#39)').replace("'divisibility-rules'", "'abs-zero-points'");
writeFileSync(resolve(ROOT, 'lecture.html'), lh, 'utf8');

let ni = execFileSync(
  'git',
  ['show', 'scratch/38-logic-book-core:prototypes/38-logic-book-core/tools/narrate-item.mjs'],
  { encoding: 'utf8' },
);
ni = ni
  .replace(
    "const folder = join(root, 'books', book, 'items', name);",
    "const folder = book === '--example' ? join(root, '..', 'examples', name) : join(root, 'books', book, 'items', name);",
  )
  .replace(
    'renameSync(join(stageDir, file), join(dir, file));',
    'copyFileSync(join(stageDir, file), join(dir, file));',
  );
writeFileSync(resolve(ROOT, 'tools', 'narrate-item.mjs'), ni, 'utf8');
console.log('UTF-8 files ready');

const contentRoot = resolve(ROOT, 'content');
const script = resolve(ROOT, 'tools', 'narrate-item.mjs');
const tasks = [
  ['thinking-adventure-grade-6', 'abs-zero-points'],
  ['thinking-adventure-grade-6', 'abs-distance-min'],
  ['thinking-adventure-grade-6', 'abs-equations'],
  ['thinking-adventure-grade-6', 'linear-inequalities'],
  ['thinking-adventure-grade-6', 'motion-surplus-splice'],
  ['thinking-adventure-grade-6', 'table-change-work'],
  ['thinking-adventure-grade-6', 'flowchart-loop-backtrack'],
  ['thinking-adventure-grade-6', 'axis-motion-fold-roll'],
  ['--example', 'angle-two-positions'],
];

function runOne([book, item]) {
  return new Promise((res, rej) => {
    const p = spawn(process.execPath, [script, contentRoot, book, item], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (code) => {
      if (code === 0) {
        console.log('NARRATED:', item, out.trim().split('\n').pop());
        res();
      } else {
        console.error('FAIL:', item, err);
        rej(new Error(`${item} failed with ${code}`));
      }
    });
  });
}

const CONC = 3;
let idx = 0;
async function worker() {
  while (idx < tasks.length) {
    const task = tasks[idx++];
    await runOne(task);
  }
}

await Promise.all(Array.from({ length: CONC }, worker));
console.log('ALL_9_NARRATED');
