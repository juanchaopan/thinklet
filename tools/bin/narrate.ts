import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createQwenTtsWorker,
  formatFlaggedReport,
  listTargetItems,
  narrateItem,
  parseNarrationArgs,
  type FlaggedRecording,
} from '../src/narration.ts';

// Narration recording CLI (`task narrate`, decision 0043): finds every
// `speech` parameter line across `content/` (or the selected book/item) via
// `@thinklet/engine`, lazily starts one persistent local GPU Qwen3-TTS worker
// (`Serena`) when lines need recording, reuses moved recordings, removes stale
// MP3 files, writes each folder's `manifest.json` per item for checkpointing,
// and prints any flagged duration outliers at the end.

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const options = parseNarrationArgs(process.argv.slice(2));
const baseDir = process.env['INIT_CWD'] || process.cwd();
const explicitDir = options.contentDir ?? process.env['CONTENT_DIR'];
const contentDir = explicitDir ? resolve(baseDir, explicitDir) : join(repoRoot, 'content');

const targets = listTargetItems(contentDir, options);
const worker = createQwenTtsWorker({
  repoRoot,
  ...(options.batchSize === undefined ? {} : { batchSize: options.batchSize }),
});

let totalRecorded = 0;
let totalReused = 0;
let totalKept = 0;
let totalRemoved = 0;
const allFlagged: FlaggedRecording[] = [];

let completed = false;
try {
  for (const target of targets) {
    const summary = await narrateItem({
      contentDir,
      bookId: target.bookId,
      itemName: target.itemName,
      synthesizeBatch: (requests) => worker.synthesizeBatch(requests),
      log: (message) => console.log(`[${target.bookId}/${target.itemName}] ${message}`),
    });
    totalRecorded += summary.recorded;
    totalReused += summary.reused;
    totalKept += summary.kept;
    totalRemoved += summary.removed;
    allFlagged.push(...summary.flagged);
  }
  completed = true;
} finally {
  try {
    await worker.close();
  } finally {
    if (completed) {
      console.log(
        `Narration complete across ${targets.length} item(s): ${totalRecorded} recorded, ${totalReused} reused, ${totalKept} kept, ${totalRemoved} removed.`,
      );
    }
    if (allFlagged.length > 0) {
      console.warn('');
      console.warn(formatFlaggedReport(allFlagged));
    }
  }
}
