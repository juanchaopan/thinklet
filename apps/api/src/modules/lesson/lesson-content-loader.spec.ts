import { THEME_CONSTANT_NAMES } from '@thinklet/contracts';
import type { StorageService } from '../../infrastructure/storage/storage.service.js';
import { LessonContentLoader } from './lesson-content-loader.js';

const THEME_YAML = [
  'summary: 暖纸',
  'constants:',
  ...THEME_CONSTANT_NAMES.map((name) => `  ${name}: '#ffffff'`),
].join('\n');

const WORKFLOW_YAML = `
summary: 测试讲题流程
grades:
  from: grade-4
  to: grade-8
params:
  title:
    type: text
    required: true
controls:
  answer:
    needs: [answer]
layouts:
  stage:
    variants:
      - columns: ['1fr']
        rows: ['1fr']
        areas: [work]
scenes:
  read:
    layout: stage
sequence:
  - read
`;

const BOOK_YAML = `
shared:
  glossary: shared/glossary.yaml
units:
  - lecture: rhythm-intro
    practices: []
`;

const GLOSSARY_YAML = `
unitTitle: 基础节拍
`;

const ITEM_YAML = `
workflow: sample-lecture
theme: warm-paper
params:
  title:
    shared: glossary.unitTitle
`;

function storageOf(files: Record<string, string>): StorageService {
  return {
    getObject: vi.fn((key: string) => {
      const content = Object.hasOwn(files, key) ? files[key] : undefined;
      return Promise.resolve(
        content === undefined
          ? undefined
          : { body: Buffer.from(content, 'utf8'), contentType: 'application/yaml', metadata: {} },
      );
    }),
  } as unknown as StorageService;
}

describe('LessonContentLoader', () => {
  it('loads item, workflow and theme and resolves shared references via book.yaml', async () => {
    const loader = new LessonContentLoader(
      storageOf({
        'books/abrsm-theory-grade-5/items/rhythm-intro/item.yaml': ITEM_YAML,
        'workflows/sample-lecture.yaml': WORKFLOW_YAML,
        'themes/warm-paper.yaml': THEME_YAML,
        'books/abrsm-theory-grade-5/book.yaml': BOOK_YAML,
        'books/abrsm-theory-grade-5/shared/glossary.yaml': GLOSSARY_YAML,
      }),
    );

    const loaded = await loader.load('abrsm-theory-grade-5', 'rhythm-intro');

    expect(loaded?.item.params).toEqual({ title: '基础节拍' });
    expect(loaded?.workflow.summary).toBe('测试讲题流程');
    expect(loaded?.theme.summary).toBe('暖纸');
  });

  it('returns undefined when any required file or shared reference is missing', async () => {
    const missingShared = new LessonContentLoader(
      storageOf({
        'books/abrsm-theory-grade-5/items/rhythm-intro/item.yaml': ITEM_YAML,
        'workflows/sample-lecture.yaml': WORKFLOW_YAML,
        'themes/warm-paper.yaml': THEME_YAML,
        'books/abrsm-theory-grade-5/book.yaml': BOOK_YAML,
        'books/abrsm-theory-grade-5/shared/glossary.yaml': 'otherKey: hi\n',
      }),
    );

    expect(await missingShared.load('abrsm-theory-grade-5', 'rhythm-intro')).toBeUndefined();
  });
});
