import {
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ParamDeclarations } from '@thinklet/contracts';
import { spokenLines, type NarrationManifest } from '@thinklet/engine';
import { parse } from 'yaml';
import {
  lessonContentDirectory,
  uploadLessonContent,
} from '../../apps/api/test/support/lesson-content.ts';
import type { BucketAccess } from '../../apps/api/test/support/sample-covers.ts';

/**
 * Active `logic-thinking` sample book seeded with logic workflows and items
 * in the throwaway E2E environment. Using an existing active sample book
 * keeps `thinking-adventure-grade-6` inactive and preserves library counts.
 */
export const LOGIC_BOOK = { id: 'big-numbers', title: '大数有多大' } as const;

/** The migrated logic-thinking book that stays inactive until launch. */
export const LOGIC_INACTIVE_BOOK = {
  id: 'thinking-adventure-grade-6',
  title: '思维探险六级',
} as const;

/** Unit headings imported for `LOGIC_BOOK`. */
export const LOGIC_UNITS = {
  unit1: '第 1 单元 · 巧算乘方',
  unit2: '第 2 单元 · 数轴推演',
  unit3: '第 3 单元 · 线段比例推演',
} as const;

/** Item names imported for `LOGIC_BOOK`. */
export const LOGIC_ITEMS = {
  exprCalc: 'expr-calc',
  logicMixPractice: 'logic-mix-practice',
  axisDeduce: 'axis-deduce',
  dynamicLogicPractice: 'dynamic-logic-practice',
  segmentKeypadDeduce: 'segment-keypad-deduce',
  geometryRatioPractice: 'geometry-ratio-practice',
} as const;

const logicFixturesDirectory = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'fixtures',
  'logic-content',
);

const sampleAudioPath = join(
  lessonContentDirectory,
  'books',
  'abrsm-theory-grade-5',
  'items',
  'rhythm-intro',
  'narration',
  'lines-intro.mp3',
);

interface ParsedWorkflow {
  readonly params: ParamDeclarations;
}

interface ParsedItem {
  readonly params: Readonly<Record<string, unknown>>;
}

/** Synthesizes narration manifest + valid audio clips for a logic lecture fixture. */
function writeLectureNarration(root: string, workflowFile: string, itemName: string): void {
  const workflow = parse(
    readFileSync(join(root, 'workflows', workflowFile), 'utf8'),
  ) as ParsedWorkflow;
  const itemDir = join(root, 'books', LOGIC_BOOK.id, 'items', itemName);
  const item = parse(readFileSync(join(itemDir, 'item.yaml'), 'utf8')) as ParsedItem;
  const narrationDir = join(itemDir, 'narration');
  mkdirSync(narrationDir, { recursive: true });

  const manifest: NarrationManifest = {};
  for (const line of spokenLines(workflow.params, item.params)) {
    manifest[line.file] = { path: line.path, text: line.text, hash: line.hash };
    copyFileSync(sampleAudioPath, join(narrationDir, line.file));
  }
  writeFileSync(join(narrationDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
}

/**
 * Uploads the `starlab` theme, logic workflows (`expr-transform`,
 * `number-line-deduce`, `segment-deduce`, `angle-dial-deduce`,
 * `ratio-scale-deduce`, `logic-practice`), and `LOGIC_BOOK`'s lecture and
 * practice items into throwaway storage so `rebuild` imports them alongside
 * the book's sample cover.
 */
export async function uploadLogicLessonBook(storage: BucketAccess): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'thinklet-e2e-logic-book-'));
  try {
    cpSync(logicFixturesDirectory, dir, { recursive: true });
    writeLectureNarration(dir, 'expr-transform.yaml', LOGIC_ITEMS.exprCalc);
    writeLectureNarration(dir, 'number-line-deduce.yaml', LOGIC_ITEMS.axisDeduce);
    writeLectureNarration(dir, 'segment-deduce.yaml', LOGIC_ITEMS.segmentKeypadDeduce);
    await uploadLessonContent(storage, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
