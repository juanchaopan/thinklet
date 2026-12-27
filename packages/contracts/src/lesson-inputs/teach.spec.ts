import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { LESSON_INPUTS, lessonInputsSchema } from './index.js';
import { noInputsSchema } from './stage.js';
import {
  choiceInputsSchema,
  conclusionStackInputsSchema,
  factCardInputsSchema,
  fillInputsSchema,
  questionTextInputsSchema,
  statementInputsSchema,
  TEACH_INPUTS,
  wordCardInputsSchema,
} from './teach.js';

/** Whether a schema accepts a value. */
function accepts(schema: z.ZodType, value: unknown): boolean {
  return schema.safeParse(value).success;
}

describe('the teach tools’ inputs', () => {
  it('names every teach tool of the catalog', () => {
    expect(Object.keys(TEACH_INPUTS).sort()).toEqual([
      'choice',
      'conclusion-stack',
      'fact-card',
      'fill',
      'question-text',
      'statement',
      'teach-paper',
      'word-card',
    ]);
    expect(lessonInputsSchema('choice')).toBe(choiceInputsSchema);
    expect(lessonInputsSchema('word-card')).toBe(wordCardInputsSchema);
    expect(LESSON_INPUTS['teach-paper']).toBe(noInputsSchema);
  });

  it('takes options of words, terms and staves for a choice, each with an id of its own', () => {
    const options = [
      { id: 'a', parts: [{ text: '大调' }, { term: 'major' }], name: '大调' },
      { id: 'b', parts: [{ abc: 'K:D\nD2 F2' }] },
      { id: 'c', parts: [{ abc: 'K:C\n^F ^C', signs: true }] },
    ];
    expect(
      accepts(choiceInputsSchema, {
        shape: 'list',
        tag: '(a)',
        prompt: [{ text: '哪一个是' }, { term: 'Allegro' }],
        options,
        pick: 1,
        tempo: 80,
      }),
    ).toBe(true);
    expect(accepts(choiceInputsSchema, { options: [options[0], options[0]] })).toBe(false);
    expect(accepts(choiceInputsSchema, { options: [{ id: 'a', parts: [] }] })).toBe(false);
    expect(accepts(choiceInputsSchema, { options: [{ id: 'a', parts: [{ abc: '' }] }] })).toBe(
      false,
    );
    expect(accepts(choiceInputsSchema, { pick: 0 })).toBe(false);
  });

  it('takes a row of boxes with the words printed under them', () => {
    expect(
      accepts(choiceInputsSchema, { shape: 'marks', boxes: 3, labels: { '0': '调号', '1': '1' } }),
    ).toBe(true);
    expect(accepts(choiceInputsSchema, { shape: 'grid', boxes: 3 })).toBe(false);
    expect(accepts(choiceInputsSchema, { boxes: -1 })).toBe(false);
  });

  it('takes boxes in a sentence, two stacked, and the keys that write in them', () => {
    const stack = [
      { id: 'top', size: 2 },
      { id: 'bottom', size: 2 },
    ];
    expect(
      accepts(fillInputsSchema, {
        shape: 'line',
        prompt: [
          { text: '拍号是' },
          { stack },
          { text: '，一共有' },
          { field: { id: 'beats', size: 2, name: '拍数' } },
          { text: '拍。' },
        ],
      }),
    ).toBe(true);
    expect(
      accepts(fillInputsSchema, {
        shape: 'row',
        fields: [
          { id: '1', whole: true },
          { id: '2', whole: true },
        ],
        keys: ['I', 'II', 'IV', 'V'],
      }),
    ).toBe(true);
    expect(accepts(fillInputsSchema, { prompt: [{ stack: [{ id: 'top' }] }] })).toBe(false);
    expect(accepts(fillInputsSchema, { keys: [] })).toBe(false);
    expect(accepts(fillInputsSchema, { fields: [{ id: 'a', size: 0 }] })).toBe(false);
  });

  it('wants every box of a fill-in to have an id of its own', () => {
    expect(
      accepts(fillInputsSchema, {
        prompt: [{ field: { id: 'a' } }],
        fields: [{ id: 'a' }],
      }),
    ).toBe(false);
    expect(
      accepts(fillInputsSchema, {
        prompt: [{ stack: [{ id: 'a' }, { id: 'a' }] }],
      }),
    ).toBe(false);
  });

  it('takes sentences with marked words and KaTeX formulas for a statement, and the one to show alone', () => {
    const lines = [
      {
        tag: 1,
        parts: [{ text: '第一句里的' }, { text: '小提琴', mark: 3, as: 'glow' }],
        gloss: 'The violins…',
      },
      {
        tag: '2',
        parts: [
          { text: '第二句', mark: 'b', as: 'line' },
          { tex: '\\overline{abc}', mark: 'num', as: 'glow' },
        ],
      },
    ];
    expect(accepts(statementInputsSchema, { lines })).toBe(true);
    expect(accepts(statementInputsSchema, { lines, only: 1 })).toBe(true);
    expect(accepts(statementInputsSchema, { lines, only: null })).toBe(true);
    expect(accepts(statementInputsSchema, { lines: [] })).toBe(false);
    expect(accepts(statementInputsSchema, { lines: [{ tag: 1, parts: [{ tex: '' }] }] })).toBe(
      false,
    );
    expect(
      accepts(statementInputsSchema, { lines: [{ tag: 1, parts: [{ text: 'x', as: 'box' }] }] }),
    ).toBe(false);
  });

  it('takes the question’s words and the paper’s own', () => {
    expect(accepts(questionTextInputsSchema, { text: '写出调名。', gloss: 'Name the key.' })).toBe(
      true,
    );
    expect(
      accepts(questionTextInputsSchema, { text: '求 $\\frac{1}{2} + \\frac{1}{3}$ 的值。' }),
    ).toBe(true);
    expect(accepts(questionTextInputsSchema, { gloss: 'Name the key.' })).toBe(false);
  });

  it('takes conclusions by path, of words, formulas, signs, staves and glosses, built on others by key', () => {
    const items = {
      'parts.0.conclusions.unit': { parts: [{ text: '按八分音符数' }] },
      'parts.0.conclusions.sum': {
        parts: [
          { abc: 'M:6/8\nx' },
          { tex: '1001 = 7 \\times 11 \\times 13' },
          { op: '=' },
          { term: 'six-eight' },
          { gloss: 'compound' },
        ],
        from: ['unit'],
      },
      'parts.0.conclusions.answer': { parts: [{ text: '对' }], from: ['sum'], final: true },
    };
    expect(accepts(conclusionStackInputsSchema, { items })).toBe(true);
    expect(accepts(conclusionStackInputsSchema, { items: {} })).toBe(true);
    expect(accepts(conclusionStackInputsSchema, { items: { a: { parts: [] } } })).toBe(false);
    expect(accepts(conclusionStackInputsSchema, { items: { a: { parts: [{ tex: '' }] } } })).toBe(
      false,
    );
    expect(accepts(conclusionStackInputsSchema, { items: { a: { parts: [{ op: '×' }] } } })).toBe(
      false,
    );
    expect(accepts(conclusionStackInputsSchema, {})).toBe(false);
  });

  it('takes a deck of fact cards with words, staves and ranges, and the card and rows shown', () => {
    const entries = {
      horn: {
        head: '圆号',
        tag: '乐器',
        rows: [
          { field: 'family', label: '哪一族', text: '铜管组', note: '用嘴唇振动发声' },
          { field: 'clef', label: '谱号', text: '高音谱号', abc: 'K:C clef=treble\nx' },
          { field: 'range', label: '音域', range: ['B1', 'F5'] },
        ],
      },
      turn: { head: '回音', rows: [{ field: 'sign', abc: 'L:1/4\n!turn!c' }] },
    };
    const words = { part: '这一段', sep: '：', fits: '够得着', low: '太低', high: '太高' };
    expect(
      accepts(factCardInputsSchema, {
        entries,
        entry: 'horn',
        fields: ['family', 'range'],
        tempo: 72,
        playable: true,
        compact: false,
        caption: '一张说明卡',
        words,
      }),
    ).toBe(true);
    expect(accepts(factCardInputsSchema, { entries, entry: null, fields: null })).toBe(true);
    expect(accepts(factCardInputsSchema, { entries, entry: 'tuba' })).toBe(false);
    expect(
      accepts(factCardInputsSchema, {
        entries: { x: { head: 'x', rows: [{ field: 'a', range: ['H2', 'C4'] }] } },
      }),
    ).toBe(false);
    expect(
      accepts(factCardInputsSchema, { entries: { x: { head: 'x', rows: [{ field: 'a' }] } } }),
    ).toBe(false);
    expect(
      accepts(factCardInputsSchema, {
        entries: {
          x: {
            head: 'x',
            rows: [
              { field: 'a', text: '1' },
              { field: 'a', text: '2' },
            ],
          },
        },
      }),
    ).toBe(false);
  });

  it('takes words cut into parts that join to them, and kin words cut as many times', () => {
    const words = [
      {
        id: 'a',
        tag: '(a)',
        text: 'calando',
        parts: [
          { text: 'cal', from: 'calare', gloss: '降下' },
          { text: 'ando', gloss: '渐渐' },
        ],
      },
      { id: 'b', text: 'lent', kin: { parts: ['lento'], note: '少了词尾' } },
    ];
    expect(accepts(wordCardInputsSchema, { words })).toBe(true);
    expect(accepts(wordCardInputsSchema, { words: [] })).toBe(false);
    expect(accepts(wordCardInputsSchema, { words: [words[1], words[1]] })).toBe(false);
    expect(
      accepts(wordCardInputsSchema, {
        words: [{ id: 'a', text: 'calando', parts: [{ text: 'cal' }, { text: 'and' }] }],
      }),
    ).toBe(false);
    expect(
      accepts(wordCardInputsSchema, {
        words: [{ id: 'b', text: 'lent', kin: { parts: ['len', 'to'] } }],
      }),
    ).toBe(false);
  });
});
