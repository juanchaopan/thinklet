import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const YAML = require(
  require.resolve('yaml', {
    paths: [process.cwd(), resolve(process.cwd(), 'packages/engine'), resolve(process.cwd(), 'tools')],
  }),
);
const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const lectures = [
  'content/books/thinking-adventure-grade-6/items/abs-zero-points/item.yaml',
  'content/books/thinking-adventure-grade-6/items/abs-distance-min/item.yaml',
  'content/books/thinking-adventure-grade-6/items/abs-equations/item.yaml',
  'content/books/thinking-adventure-grade-6/items/linear-inequalities/item.yaml',
  'content/books/thinking-adventure-grade-6/items/motion-surplus-splice/item.yaml',
  'content/books/thinking-adventure-grade-6/items/table-change-work/item.yaml',
  'content/books/thinking-adventure-grade-6/items/flowchart-loop-backtrack/item.yaml',
  'content/books/thinking-adventure-grade-6/items/axis-motion-fold-roll/item.yaml',
  'examples/angle-two-positions/item.yaml',
];
for (const rel of lectures) {
  const doc = YAML.parse(readFileSync(join(ROOT, rel), 'utf8'));
  console.log('\n=== ' + basename(dirname(rel)) + ' ===');
  for (const p of doc.params.parts) {
    console.log('  ' + p.tag + ' (kind=' + (p.kind || '-') + ', ' + (p.actions || []).length + ' action scenes):');
    for (const [i, a] of (p.actions || []).entries()) {
      const arg = a.arg || {};
      const detail = [];
      if (arg.tStart !== undefined && arg.tEnd !== undefined) detail.push(`t:${arg.tStart}->${arg.tEnd}`);
      if (arg.freezes) detail.push(`freezes:${arg.freezes.length}`);
      if (arg.steps) detail.push(`flowSteps:${arg.steps.length}`);
      if (arg.paths) detail.push(`backPaths:${arg.paths.length}`);
      if (arg.branches) detail.push(`branches:${arg.branches.length}`);
      if (arg.from !== undefined && arg.to !== undefined) detail.push(`slide:${arg.from}->${arg.to}`);
      if (arg.steps && typeof arg.steps === 'number') detail.push(`rollSteps:${arg.steps}`);
      if (arg.ghosts) detail.push(`ghosts:${arg.ghosts.length}`);
      if (arg.duration) detail.push(`${arg.duration}ms`);
      console.log(`    [${i + 1}] ${a.target}.${a.op}(${detail.join(', ')})  say: ${(a.say?.text || a.say || '').slice(0, 42)}`);
    }
  }
}
