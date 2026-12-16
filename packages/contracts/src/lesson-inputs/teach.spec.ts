import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { LESSON_INPUTS, lessonInputsSchema } from './index.js';
import { noInputsSchema } from './stage.js';
import {
  choiceInputsSchema,
  fillInputsSchema,
  questionTextInputsSchema,
  statementInputsSchema,
  TEACH_INPUTS,
} from './teach.js';

/** Whether a schema accepts a value. */
function accepts(schema: z.ZodType, value: unknown): boolean {
  return schema.safeParse(value).success;
}

describe('the teach tools’ inputs', () => {
  it('names every teach tool of the catalog', () => {
    expect(Object.keys(TEACH_INPUTS).sort()).toEqual([
      'choice',
      'fill',
      'question-text',
      'statement',
      'teach-paper',
    ]);
    expect(lessonInputsSchema('choice')).toBe(choiceInputsSchema);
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

  it('takes sentences with marked words for a statement, and the one to show alone', () => {
    const lines = [
      {
        tag: 1,
        parts: [{ text: '第一句里的' }, { text: '小提琴', mark: 3, as: 'glow' }],
        gloss: 'The violins…',
      },
      { tag: '2', parts: [{ text: '第二句', mark: 'b', as: 'line' }] },
    ];
    expect(accepts(statementInputsSchema, { lines })).toBe(true);
    expect(accepts(statementInputsSchema, { lines, only: 1 })).toBe(true);
    expect(accepts(statementInputsSchema, { lines, only: null })).toBe(true);
    expect(accepts(statementInputsSchema, { lines: [] })).toBe(false);
    expect(
      accepts(statementInputsSchema, { lines: [{ tag: 1, parts: [{ text: 'x', as: 'box' }] }] }),
    ).toBe(false);
  });

  it('takes the question’s words and the paper’s own', () => {
    expect(accepts(questionTextInputsSchema, { text: '写出调名。', gloss: 'Name the key.' })).toBe(
      true,
    );
    expect(accepts(questionTextInputsSchema, { gloss: 'Name the key.' })).toBe(false);
  });
});
