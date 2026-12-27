import type { ItemFile, WorkflowFile } from '@thinklet/contracts';
import { describe, expect, it } from 'vitest';
import type { ComponentIndex } from '../component-index.js';
import { answerPages, answerParams } from '../fixtures/answer-pages.js';
import { testComponents } from '../fixtures/components.js';
import { contentOf, sampleFiles, sampleItems } from '../fixtures/content.js';
import { countGroups, countParams } from '../fixtures/count-groups.js';
import { redactItem } from '../redaction.js';
import { folderOf } from './files.js';
import { checkItem, type ItemCheck } from './item.js';

const lecture: ItemFile = {
  workflow: 'count-groups',
  theme: 'plain',
  components: { narrator: 'voice', board: 'board', answer: 'picker' },
  params: countParams,
};
const practice: ItemFile = {
  workflow: 'answer-pages',
  theme: 'plain',
  components: { picker: 'picker' },
  params: answerParams,
};

/** An item checked, a lecture on the count-groups workflow unless the check says otherwise. */
function reportOf(check: Partial<ItemCheck>) {
  return checkItem({
    file: 'item.yaml',
    kind: 'lecture',
    item: lecture,
    workflow: countGroups,
    components: testComponents,
    ...check,
  });
}

/** The problems of an item, each as one line. */
function problemsOf(check: Partial<ItemCheck>): string[] {
  return reportOf(check).problems.map((problem) => `${problem.file}：${problem.message}`);
}

/** The messages of an item checked without its folder. */
function messagesOf(check: Partial<ItemCheck>): string[] {
  return reportOf(check).problems.map((problem) => problem.message);
}

const asPractice = (item: Partial<ItemFile>, workflow: WorkflowFile = answerPages) =>
  messagesOf({ kind: 'practice', item: { ...practice, ...item }, workflow });

const catalogComponents: ComponentIndex = {
  ...testComponents,
  'question-menu': { category: 'stage', implements: ['questions'], needs: [] },
  'question-title': { category: 'stage', implements: ['title'], needs: [] },
  score: { category: 'music', implements: ['point'], needs: [] },
  choice: { category: 'teach', implements: ['answer', 'point'], needs: [] },
};

const realInputWorkflow: WorkflowFile = {
  summary: '校验组件输入的测试练习流程',
  grades: { from: 'grade-4', to: 'grade-8' },
  params: {
    title: { type: 'text', required: true },
    parts: {
      type: 'list',
      required: true,
      each: {
        tag: { type: 'text', required: true },
        score: { type: 'abc' },
        brackets: {},
        input: { required: true },
        answer: { type: 'answers', required: true },
      },
    },
  },
  controls: {
    menu: {
      needs: ['questions'],
      component: 'question-menu',
      inputs: { units: '$book.units', current: '$item.name' },
    },
    title: {
      needs: ['title'],
      component: 'question-title',
      inputs: { no: '$item.no', title: '$title' },
    },
    submit: { needs: ['submit'], component: 'hand-in' },
    card: { needs: ['card'], component: 'tally' },
    score: {
      needs: ['point'],
      component: 'score',
      inputs: { abc: '$part.score', brackets: '$part.brackets' },
    },
    answer: {
      needs: ['answer'],
      component: 'choice',
      inputs: '$part.input',
    },
  },
  layouts: {
    page: {
      place: {
        menu: 'menu',
        title: 'title',
        top: 'score',
        bottom: 'answer',
        submit: 'submit',
        card: 'card',
      },
      variants: [
        {
          columns: ['1fr'],
          rows: ['auto', 'auto', 'auto', 'auto', 'auto', 'auto'],
          areas: ['menu', 'title', 'top', 'bottom', 'submit', 'card'],
        },
      ],
    },
  },
  scenes: {
    page: {
      layout: 'page',
      answer: { control: 'answer', accept: '$part.answer' },
    },
  },
  sequence: [{ for: '$parts', as: 'part', segment: '$part.tag', sequence: ['page'] }],
};

describe('checkItem', () => {
  it('finds nothing wrong in a lecture and a practice, and lists their components and parts', () => {
    expect(reportOf({ kind: 'practice', item: practice, workflow: answerPages })).toEqual({
      problems: [],
      components: ['beep', 'picker', 'hand-in', 'tally'],
      parts: ['(a)', '(b)'],
    });
    expect(messagesOf({})).toEqual([]);
  });

  it('reports components chosen for placeholders that are not declared, unknown, or short of an interface', () => {
    const components = { picker: 'board', helper: 'board', card: 'scroll' };
    expect(asPractice({ components })).toEqual([
      'components.picker 选的组件 board 没有实现占位要的接口 answer',
      'components.helper 不是流程 answer-pages 声明的占位',
      'components.card 选的组件 scroll 不在组件目录里',
      '练习要有一个上台的占位，它的组件实现 card（小题卡片）',
      '幕 page 作答的占位 picker 的组件 board 没有实现 answer',
    ]);
  });

  it('reports the parameters that do not match the workflow', () => {
    expect(asPractice({ params: { parts: [] } })).toContain('缺少必填的参数 title');
  });

  it('asks for a component on every placeholder that comes on stage', () => {
    expect(asPractice({ components: {} })).toEqual([
      '占位 picker 会上台，要在 components 里给它选一个组件',
    ]);
  });

  it('asks a lecture for a narrator and a practice for its submit and card', () => {
    const components = { narrator: 'slate', board: 'board' };
    expect(messagesOf({ item: { ...lecture, components } })).toEqual([
      'components.narrator 选的组件 slate 没有实现占位要的接口 narrate',
      '讲题要有一个上台的占位，它的组件实现 narrate（字幕）',
    ]);
    const controls = { picker: answerPages.controls['picker'] ?? {} };
    expect(asPractice({}, { ...answerPages, controls })).toEqual([
      '练习要有一个上台的占位，它的组件实现 submit（提交）',
      '练习要有一个上台的占位，它的组件实现 card（小题卡片）',
    ]);
  });

  it('asks a target inside a placeholder for a component that gives positions', () => {
    const scenes = {
      ...countGroups.scenes,
      read: {
        layout: 'stage',
        exit: { board: { kind: 'fly' as const, to: { control: 'board', item: '$title' } } },
      },
    };
    const item = { ...lecture, components: { ...lecture.components, board: 'slate' } };
    expect(messagesOf({ item, workflow: { ...countGroups, scenes } })).toEqual([
      '幕 read 的 exit.board.to.control 指向占位 board 里的一项，它的组件 slate 没有实现 positions',
    ]);
  });

  it('checks a practice’s parts: there are some, with labels of their own, each with answer points', () => {
    const points = [
      { item: 1, answer: ['x'] },
      { item: 1, answer: ['y'] },
    ];
    const parts = [{ tag: '(a)', answer: ['1'] }, { tag: '(a)', points }, { tag: '(c)' }];
    expect(asPractice({ params: { title: 't', parts } })).toEqual([
      '小题的标号 (a) 重复了',
      '小题 (a) 的作答点 1 重复了',
      '小题 (c) 没有作答点：要有一幕写 answer，给出算对的答案',
    ]);
    expect(asPractice({ params: { title: 't', parts: [] } })).toContain(
      '练习没有小题：流程的 sequence 里要用 segment 分出小题',
    );
  });

  it('checks a practice that came without its answers as the browser gets it', () => {
    const redacted = redactItem(answerPages.params, practice);
    const check = { kind: 'practice' as const, item: redacted, workflow: answerPages };
    expect(messagesOf({ ...check, redacted: true })).toEqual([]);
    expect(messagesOf(check)).toEqual([
      '缺少必填的参数 parts.1.points.0.answer',
      '缺少必填的参数 parts.1.points.1.answer',
      '缺少必填的参数 parts.1.points.2.answer',
      '小题 (a) 没有作答点：要有一幕写 answer，给出算对的答案',
    ]);
    const twice = { ...redacted, params: { title: 't', parts: [{ tag: '1' }, { tag: '1' }] } };
    expect(messagesOf({ ...check, item: twice, redacted: true })).toEqual(['小题的标号 1 重复了']);
  });

  it('reads values with the parser of their type', () => {
    const parsers = { sketch: (value: unknown) => [`${String(value)} 读不懂`] };
    const check = { kind: 'practice' as const, item: practice, workflow: answerPages, parsers };
    expect(messagesOf(check)).toEqual(['参数 parts.0.sheet 读不出来：one-two 读不懂']);
  });

  it('validates embedded tex fields and inline $...$ formulas when a tex parser is supplied', () => {
    const parseTex = (value: unknown): string[] => {
      if (typeof value !== 'string') return ['应该是文字'];
      return value.includes('\\bad') ? ['未知命令 \\bad'] : [];
    };
    const itemWithMath: ItemFile = {
      ...practice,
      params: {
        title: '公式检查：$\\frac{1}{2}$ 与 \\$5 价格',
        parts: [
          {
            tag: '(a)',
            sheet: { tex: '\\bad{x}', note: '求解 $\\bad{y}$ 与 $x+1$' },
            answer: ['A'],
          },
          {
            tag: '(b)',
            points: [{ item: 0, answer: ['x'] }],
          },
        ],
      },
    };

    const messages = messagesOf({
      kind: 'practice',
      item: itemWithMath,
      workflow: answerPages,
      parsers: { tex: parseTex },
    });
    expect(messages).toEqual([
      '参数 parts.0.sheet.tex 读不出来：未知命令 \\bad',
      '参数 parts.0.sheet.note 的公式读不出来：未知命令 \\bad',
    ]);

    const cleanItem: ItemFile = {
      ...practice,
      params: {
        title: '合法公式：$\\overline{abc}$ 与 \\$10',
        parts: [
          {
            tag: '(a)',
            sheet: { tex: 'x^2 + 1', historyTex: '2x = 4', note: '当 $x = 2$ 时成立' },
            answer: ['A'],
          },
          {
            tag: '(b)',
            points: [{ item: 0, answer: ['x'] }],
          },
        ],
      },
    };
    expect(
      messagesOf({
        kind: 'practice',
        item: cleanItem,
        workflow: answerPages,
        parsers: { tex: parseTex },
      }),
    ).toEqual([]);
  });

  it('validates resolved component inputs against LESSON_INPUTS, including $book.units and redacted mode', () => {
    const validItem: ItemFile = {
      workflow: 'real-input',
      theme: 'plain',
      params: {
        title: '拍号练习',
        parts: [
          {
            tag: '(a)',
            score: 'X:1\nM:4/4\nK:C\nC D E F |',
            brackets: [{ bar: 1, label: 'a' }],
            input: {
              shape: 'list',
              options: [{ id: '4/4', parts: [{ text: '4/4' }] }],
            },
            answer: ['4/4'],
          },
          {
            tag: '(b)',
            input: {
              shape: 'list',
              options: [{ id: '3/4', parts: [{ text: '3/4' }] }],
            },
            answer: ['3/4'],
          },
        ],
      },
    };
    const context = {
      name: 'p1',
      book: [
        {
          no: '1',
          title: undefined,
          items: [
            { name: 'l1', kind: 'lecture' as const, no: '1', title: '第一讲' },
            { name: 'p1', kind: 'practice' as const, no: '1-1', progress: { got: 1, total: 2 } },
          ],
        },
      ],
    };

    expect(
      messagesOf({
        kind: 'practice',
        item: validItem,
        workflow: realInputWorkflow,
        components: catalogComponents,
        context,
      }),
    ).toEqual([]);
    expect(
      messagesOf({
        kind: 'practice',
        item: redactItem(realInputWorkflow.params, validItem),
        workflow: realInputWorkflow,
        components: catalogComponents,
        context,
        redacted: true,
      }),
    ).toEqual([]);
  });

  it('rejects malformed resolved component inputs in checkItem', () => {
    const malformedItem: ItemFile = {
      workflow: 'real-input',
      theme: 'plain',
      params: {
        title: '拍号练习',
        parts: [
          {
            tag: '(a)',
            score: 'X:1\nM:4/4\nK:C\nC D E F |',
            brackets: [{ bar: 0 }],
            input: { shape: 'bogus' },
            answer: ['4/4'],
          },
        ],
      },
    };

    const messages = messagesOf({
      kind: 'practice',
      item: malformedItem,
      workflow: realInputWorkflow,
      components: catalogComponents,
    });
    expect(messages).toContain('占位 score（组件 score）的输入不对：brackets.0.bar 不能小于 0');
    expect(messages).toContain(
      '占位 answer（组件 choice）的输入不对：shape 应该是 list、marks 之一',
    );
  });
});

describe('checkItem in its folder', () => {
  const folder = folderOf(contentOf(sampleFiles()), sampleItems.lecture);

  it('finds the files and folders the item names, and its narration', () => {
    expect(problemsOf({ folder })).toEqual([]);
  });

  it('reports a file or a folder that is not there, and a narration folder with no manifest', () => {
    const item = { ...lecture, params: { ...countParams, voice: 'sounds', picture: 'box.webp' } };
    expect(problemsOf({ item, folder })).toEqual([
      'item.yaml：参数 picture 写的文件 box.webp 不在题目文件夹里',
      'item.yaml：参数 voice 写的文件夹 sounds 不在题目文件夹里，或者是空的',
      `${sampleItems.lecture}/sounds/manifest.json：录音清单不存在，运行 task narrate 重新录`,
    ]);
  });
});
