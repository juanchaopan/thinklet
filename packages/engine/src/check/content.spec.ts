import { describe, expect, it } from 'vitest';
import { contentOf, sampleFiles, sampleItems } from '../fixtures/content.js';
import { testComponents } from '../fixtures/components.js';
import { checkContent } from './content.js';
import type { ContentFiles } from './files.js';
import { formatProblem } from './problems.js';

/** The problems of a content folder, each as one line. */
function problemsOf(files: Record<string, unknown>, parsers = {}): string[] {
  const report = checkContent({ content: contentOf(files), components: testComponents, parsers });
  return report.problems.map(formatProblem);
}

/** An object without some of its keys. */
function without(value: object, ...keys: string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)));
}

const lectureFile = `${sampleItems.lecture}/item.yaml`;
const practiceFile = `${sampleItems.practice}/item.yaml`;

describe('checkContent', () => {
  it('finds nothing wrong in complete content and gives each book its units', () => {
    const report = checkContent({ content: contentOf(sampleFiles()), components: testComponents });
    expect(report.problems).toEqual([]);
    expect(report.books).toEqual([
      {
        id: 'sample-book',
        units: [
          {
            no: '1',
            title: '数一数',
            free: true,
            lecture: {
              name: 'count-1',
              kind: 'lecture',
              no: '1',
              title: '数一数',
              workflow: 'count-groups',
              theme: 'plain',
              grades: { from: 'grade-1', to: 'grade-2' },
              components: ['board', 'beep', 'voice'],
              parts: [],
            },
            practices: [
              {
                name: 'count-1-practice-1',
                kind: 'practice',
                no: '1-1',
                title: '选一选',
                workflow: 'answer-pages',
                theme: 'plain',
                grades: { from: 'grade-3', to: 'grade-5' },
                components: ['beep', 'picker', 'hand-in', 'tally'],
                parts: ['(a)', '(b)'],
              },
            ],
          },
        ],
      },
    ]);
  });

  it('says which file and where when an item names no workflow (every item has one)', () => {
    const files = sampleFiles();
    files[practiceFile] = without(files[practiceFile] as object, 'workflow');
    expect(problemsOf(files)).toEqual([`${practiceFile}：缺少 workflow`]);
  });

  it('reports a workflow or a theme that does not exist', () => {
    const files = sampleFiles();
    files[practiceFile] = {
      ...(files[practiceFile] as object),
      workflow: 'pick-many',
      theme: 'dark',
    };
    expect(problemsOf(files)).toEqual([
      `${practiceFile}：流程 pick-many 不存在`,
      `${practiceFile}：主题 dark 不存在`,
    ]);
  });

  it('reports a workflow that does not fit its schema once, in its own file', () => {
    const files = sampleFiles();
    files['workflows/answer-pages.yaml'] = {
      ...(files['workflows/answer-pages.yaml'] as object),
      summary: '',
    };
    expect(problemsOf(files)).toEqual(['workflows/answer-pages.yaml：summary 不能是空的']);
  });

  it('runs the workflow checks on every workflow', () => {
    const files = sampleFiles();
    const workflow = files['workflows/answer-pages.yaml'] as Record<
      string,
      Record<string, unknown>
    >;
    workflow['params'] = { ...workflow['params'], title: { type: 'text' } };
    expect(problemsOf(files)).toEqual([
      'workflows/answer-pages.yaml：params 要声明必填的 title（type: text，required: true）：题目的标题，也是讲题所在单元的名称',
    ]);
  });

  it('reports a theme short of a constant', () => {
    const files = sampleFiles();
    const theme = files['themes/plain.yaml'] as { constants: Record<string, string> };
    files['themes/plain.yaml'] = { constants: without(theme.constants, 'ink') };
    expect(problemsOf(files)).toEqual(['themes/plain.yaml：缺少 constants.ink']);
  });

  it('reports a file that is not a named YAML file in the workflows and themes folders', () => {
    const files = { ...sampleFiles(), 'workflows/Notes.yaml': {}, 'themes/readme.md': null };
    expect(problemsOf(files)).toEqual([
      'workflows/Notes.yaml：workflows 里只放 <名字>.yaml，名字用小写字母、数字和连字符',
      'themes/readme.md：themes 里只放 <名字>.yaml，名字用小写字母、数字和连字符',
    ]);
  });

  it('reports a file the caller could not read, or did not read', () => {
    const content = contentOf(sampleFiles());
    const broken = { ...content.documents, 'themes/plain.yaml': { error: '第 3 行缩进不对' } };
    const unread = without(content.documents, 'workflows/answer-pages.yaml');
    const check = (documents: ContentFiles['documents']) =>
      checkContent({ content: { ...content, documents }, components: testComponents })
        .problems.map(formatProblem)
        .filter((problem) => !problem.includes('不存在'));
    expect(check(broken)).toEqual(['themes/plain.yaml：读不出来：第 3 行缩进不对']);
    expect(check(unread as ContentFiles['documents'])).toEqual([
      'workflows/answer-pages.yaml：没有读出这个文件',
    ]);
  });

  it('reports a listed item that is missing, and gives no unit for it', () => {
    const files = without(sampleFiles(), practiceFile);
    const report = checkContent({ content: contentOf(files), components: testComponents });
    expect(report.problems.map(formatProblem)).toEqual([
      'books/sample-book/book.yaml：units.0 的练习 count-1-practice-1 不存在：没有 items/count-1-practice-1/item.yaml',
    ]);
    expect(report.books[0]?.units).toEqual([]);
  });

  it('reports a shared value an item refers to that does not exist', () => {
    const files = sampleFiles();
    files['books/sample-book/shared/facts.yaml'] = { name: '数一数' };
    expect(problemsOf(files)).toContain(
      `${lectureFile}：参数 title 引用的共用资料 facts.title 不存在`,
    );
  });

  it('leaves out a book folder that holds only its cover', () => {
    const files = { ...sampleFiles(), 'books/other-book/cover.png': null };
    const report = checkContent({ content: contentOf(files), components: testComponents });
    expect(report.books.map((book) => book.id)).toEqual(['sample-book']);
  });

  it('reports items in a book folder that has no book.yaml', () => {
    const files = { ...sampleFiles(), 'books/other-book/items/a/item.yaml': {} };
    expect(problemsOf(files)).toEqual(['books/other-book/book.yaml：文件不存在']);
  });

  it('checks values of a type with the parser the caller gives', () => {
    const parsers = {
      sketch: (value: unknown) => (value === 'one-two' ? ['第 1 小节多了一拍'] : []),
    };
    expect(problemsOf(sampleFiles(), parsers)).toEqual([
      `${practiceFile}：参数 parts.0.sheet 读不出来：第 1 小节多了一拍`,
    ]);
  });

  it('preserves explicit unit free flags and defaults omitted free to true', () => {
    const files = sampleFiles();
    const book = files['books/sample-book/book.yaml'] as {
      units: Array<{ lecture: string; practices: string[]; free?: boolean }>;
      shared?: Record<string, string>;
    };
    const [baseUnit] = book.units;
    if (!baseUnit) throw new Error('Expected sample book to have a unit');

    files['books/sample-book/book.yaml'] = {
      ...book,
      units: [{ ...baseUnit, free: false }],
    };
    const locked = checkContent({ content: contentOf(files), components: testComponents });
    expect(locked.problems).toEqual([]);
    expect(locked.books[0]?.units[0]?.free).toBe(false);

    files['books/sample-book/book.yaml'] = {
      ...book,
      units: [{ ...baseUnit, free: true }],
    };
    const explicitFree = checkContent({ content: contentOf(files), components: testComponents });
    expect(explicitFree.problems).toEqual([]);
    expect(explicitFree.books[0]?.units[0]?.free).toBe(true);

    files['books/sample-book/book.yaml'] = {
      ...book,
      units: [{ lecture: baseUnit.lecture, practices: baseUnit.practices }],
    };
    const omittedFree = checkContent({ content: contentOf(files), components: testComponents });
    expect(omittedFree.problems).toEqual([]);
    expect(omittedFree.books[0]?.units[0]?.free).toBe(true);
  });

  it('checks the files an item names and its narration', () => {
    const files = without(
      sampleFiles(),
      `${sampleItems.lecture}/pictures/box.webp`,
      `${sampleItems.lecture}/voice/lines-read-question.mp3`,
    );
    expect(problemsOf(files)).toEqual([
      `${lectureFile}：参数 picture 写的文件 pictures/box.webp 不在题目文件夹里`,
      `${sampleItems.lecture}/voice/manifest.json：台词 lines.read.question 的录音文件 lines-read-question.mp3 不存在，运行 task narrate 重新录`,
    ]);
  });
});
