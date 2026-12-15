import { THEME_CONSTANT_NAMES } from '@thinklet/contracts';
import type { ContentFiles } from '../check/files.js';
import { narrationHash } from '../narration.js';
import { answerPages, answerParams } from './answer-pages.js';
import { countGroups, countParams } from './count-groups.js';

// A content folder written only for the engine's tests: one book of one
// unit, a lecture on the count-groups workflow and a practice on the
// answer-pages workflow, a shared file, a theme, the lecture's picture
// and its narration. Each file is given by its path; `null` stands for a
// file the checks only look for, such as a recording.

const LECTURE = 'books/sample-book/items/count-1';
const PRACTICE = 'books/sample-book/items/count-1-practice-1';
const LINE = countParams.lines['read.question'];

/** The files of the sample content, by path; a test changes a copy. */
export function sampleFiles(): Record<string, unknown> {
  return {
    'books/sample-book/cover.webp': null,
    'books/sample-book/book.yaml': {
      units: [{ lecture: 'count-1', practices: ['count-1-practice-1'] }],
      shared: { facts: 'shared/facts.yaml' },
    },
    'books/sample-book/shared/facts.yaml': { title: '数一数' },
    [`${LECTURE}/item.yaml`]: {
      workflow: 'count-groups',
      theme: 'plain',
      components: { narrator: 'voice', board: 'board', answer: 'picker' },
      params: { ...structuredClone(countParams), title: { shared: 'facts.title' } },
    },
    [`${LECTURE}/pictures/box.webp`]: null,
    [`${LECTURE}/voice/lines-read-question.mp3`]: null,
    [`${LECTURE}/voice/manifest.json`]: {
      'lines-read-question.mp3': {
        path: 'lines.read.question',
        text: LINE,
        hash: narrationHash(LINE),
      },
    },
    [`${PRACTICE}/item.yaml`]: {
      workflow: 'answer-pages',
      theme: 'plain',
      components: { picker: 'picker' },
      params: structuredClone(answerParams),
    },
    'workflows/count-groups.yaml': structuredClone(countGroups),
    'workflows/answer-pages.yaml': structuredClone(answerPages),
    'themes/plain.yaml': {
      constants: Object.fromEntries(THEME_CONSTANT_NAMES.map((name) => [name, '#000'])),
    },
  };
}

/** A content folder of some files: every path listed, and every file with a value read. */
export function contentOf(files: Readonly<Record<string, unknown>>): ContentFiles {
  const documents = Object.fromEntries(
    Object.entries(files).flatMap(([path, value]) =>
      value === null ? [] : [[path, { value }] as const],
    ),
  );
  return { paths: Object.keys(files), documents };
}

export const sampleItems = { lecture: LECTURE, practice: PRACTICE };
