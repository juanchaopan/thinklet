import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listTargetItems, narrateItem, parseNarrationArgs } from '../src/narration.ts';

// Narration recording CLI (`task narrate`, decision 0043): finds every
// `speech` parameter line across `content/` (or the selected book/item) via
// `@thinklet/engine`, records missing or changed lines with `uvx edge-tts==7.3.1`
// (Xiaoxiao, default rate and pitch), reuses moved recordings, removes stale
// MP3 files and writes each folder's `manifest.json`.

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const options = parseNarrationArgs(process.argv.slice(2));
const baseDir = process.env['INIT_CWD'] || process.cwd();
const explicitDir = options.contentDir ?? process.env['CONTENT_DIR'];
const contentDir = explicitDir ? resolve(baseDir, explicitDir) : join(repoRoot, 'content');

const targets = listTargetItems(contentDir, options);
let totalRecorded = 0;
let totalReused = 0;
let totalKept = 0;
let totalRemoved = 0;

for (const target of targets) {
  const summary = narrateItem({
    contentDir,
    bookId: target.bookId,
    itemName: target.itemName,
    log: (message) => console.log(`[${target.bookId}/${target.itemName}] ${message}`),
  });
  totalRecorded += summary.recorded;
  totalReused += summary.reused;
  totalKept += summary.kept;
  totalRemoved += summary.removed;
}

console.log(
  `Narration complete across ${targets.length} item(s): ${totalRecorded} recorded, ${totalReused} reused, ${totalKept} kept, ${totalRemoved} removed.`,
);
