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
 * Active `logic-thinking` sample book seeded with all-free logic workflows
 * and items in the throwaway E2E environment so full multi-unit playback
 * runs without requiring unlock.
 */
export const LOGIC_BOOK = { id: 'big-numbers', title: '大数有多大' } as const;

/** The launched official logic-thinking book with its formal WebP cover and 2 free units. */
export const THINKING_ADVENTURE_BOOK = {
  id: 'thinking-adventure-grade-6',
  title: '思维探险六级',
  intro:
    '涵盖数论与因数、位值巧算、循环小数、绝对值、字母式与方程不等式、新定义、列表与流程图建模、比例与面积比、数轴动点及线角动态几何等 24 个专题。通过动态图形推演与分层练习，帮孩子一步步建立清晰的逻辑思维。',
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

const THINKING_ADVENTURE_BOOK_YAML = [
  'units:',
  '  - free: true',
  `    lecture: ${LOGIC_ITEMS.exprCalc}`,
  '    practices:',
  `      - ${LOGIC_ITEMS.logicMixPractice}`,
  '  - free: true',
  `    lecture: ${LOGIC_ITEMS.axisDeduce}`,
  '    practices:',
  `      - ${LOGIC_ITEMS.dynamicLogicPractice}`,
  '  - free: false',
  `    lecture: ${LOGIC_ITEMS.segmentKeypadDeduce}`,
  '    practices:',
  `      - ${LOGIC_ITEMS.geometryRatioPractice}`,
  '',
].join('\n');

/**
 * Uploads the `starlab` theme, logic workflows (`expr-transform`,
 * `number-line-deduce`, `segment-deduce`, `angle-dial-deduce`,
 * `ratio-scale-deduce`, `logic-practice`), `LOGIC_BOOK`'s all-free items, and
 * `THINKING_ADVENTURE_BOOK`'s formal WebP cover plus gated 3-unit catalog
 * (units 1–2 free, unit 3 locked) into throwaway storage for `rebuild`.
 */
export async function uploadLogicLessonBook(storage: BucketAccess): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'thinklet-e2e-logic-book-'));
  try {
    cpSync(logicFixturesDirectory, dir, { recursive: true });
    writeLectureNarration(dir, 'expr-transform.yaml', LOGIC_ITEMS.exprCalc);
    writeLectureNarration(dir, 'number-line-deduce.yaml', LOGIC_ITEMS.axisDeduce);
    writeLectureNarration(dir, 'segment-deduce.yaml', LOGIC_ITEMS.segmentKeypadDeduce);
    const launchBookDir = join(dir, 'books', THINKING_ADVENTURE_BOOK.id);
    cpSync(join(dir, 'books', LOGIC_BOOK.id, 'items'), join(launchBookDir, 'items'), {
      recursive: true,
    });
    writeFileSync(join(launchBookDir, 'book.yaml'), THINKING_ADVENTURE_BOOK_YAML, 'utf8');
    await uploadLessonContent(storage, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
