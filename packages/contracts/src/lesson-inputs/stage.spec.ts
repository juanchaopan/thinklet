import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { LESSON_INPUTS, lessonInputsSchema } from './index.js';
import {
  narrationInputsSchema,
  noInputsSchema,
  partCardInputsSchema,
  partSwitchInputsSchema,
  questionMenuInputsSchema,
  questionTitleInputsSchema,
  STAGE_INPUTS,
} from './stage.js';

/** Whether a schema accepts a value. */
function accepts(schema: z.ZodType, value: unknown): boolean {
  return schema.safeParse(value).success;
}

describe('the stage components’ inputs', () => {
  it('names every stage component of the catalog', () => {
    expect(Object.keys(STAGE_INPUTS).sort()).toEqual([
      'close',
      'feedback-sound',
      'narration',
      'part-card',
      'part-switch',
      'question-menu',
      'question-title',
      'replay',
      'scene-next',
      'scene-prev',
      'stage-glass',
      'submit-button',
    ]);
    expect(lessonInputsSchema('narration')).toBe(narrationInputsSchema);
    expect(lessonInputsSchema('piano')).toBeNull();
    expect(lessonInputsSchema('toString')).toBeNull();
    expect(LESSON_INPUTS['close']).toBe(noInputsSchema);
  });

  it('takes nothing for a button', () => {
    expect(accepts(noInputsSchema, {})).toBe(true);
    expect(accepts(noInputsSchema, { label: '下一幕' })).toBe(false);
  });

  it('takes the book’s units for the menu, with optional titles, numbers and progress', () => {
    const units = [
      {
        no: 1,
        title: '音符和休止符',
        items: [
          {
            id: 'u1-lecture',
            kind: 'lecture',
            no: '1',
            title: '音符和休止符',
            progress: { done: true },
          },
          { id: 'u1-practice-1', kind: 'practice', no: '1-1', progress: { got: 2, total: 5 } },
          { id: 'u1-practice-2', kind: 'practice', progress: null },
        ],
      },
      {
        no: '2',
        title: undefined,
        locked: true,
        items: [{ id: 'u2-lecture', kind: 'lecture', title: undefined }],
      },
    ];
    expect(accepts(questionMenuInputsSchema, { units, current: 'u1-lecture' })).toBe(true);
    expect(
      accepts(questionMenuInputsSchema, {
        units: [{ no: '2', locked: 'yes', items: [{ id: 'x', kind: 'lecture' }] }],
      }),
    ).toBe(false);
    expect(
      accepts(questionMenuInputsSchema, {
        units: [{ no: '2', title: '拍号', items: [{ id: 'x', kind: 'quiz' }] }],
      }),
    ).toBe(false);
    expect(
      accepts(questionMenuInputsSchema, {
        units: [{ no: '2', items: [{ id: 'x', kind: 'lecture', extra: true }] }],
      }),
    ).toBe(false);
    expect(accepts(questionMenuInputsSchema, { current: 'u1-lecture' })).toBe(false);
  });

  it('takes a title with its text and gloss, all but the title optional', () => {
    expect(accepts(questionTitleInputsSchema, { title: '读题' })).toBe(true);
    expect(
      accepts(questionTitleInputsSchema, {
        no: '1.2',
        title: '三个术语',
        text: '写出下面三个术语的意思。',
        gloss: 'Give the meaning of each of the following terms.',
        preview: true,
      }),
    ).toBe(true);
    expect(accepts(questionTitleInputsSchema, { no: 3 })).toBe(false);
  });

  it('takes the parts of the switch and a card’s heading', () => {
    expect(
      accepts(partSwitchInputsSchema, {
        items: [
          { label: '读题' },
          { label: '(a)', done: true, mark: 'right' },
          { label: '(b)', tick: true },
        ],
        current: 1,
      }),
    ).toBe(true);
    expect(accepts(partSwitchInputsSchema, { items: [{ label: '(a)', mark: 'maybe' }] })).toBe(
      false,
    );
    expect(accepts(partSwitchInputsSchema, { current: -1 })).toBe(false);
    expect(accepts(partCardInputsSchema, { no: 4, title: '练习 1' })).toBe(true);
    expect(accepts(partCardInputsSchema, { items: [] })).toBe(false);
  });

  it('takes a narration folder, its buttons and a speed within its range', () => {
    expect(accepts(narrationInputsSchema, { folder: 'narration/' })).toBe(true);
    expect(
      accepts(narrationInputsSchema, {
        folder: 'https://example.com/books/1/items/a/narration/?v=1a2b',
        buttons: ['pause', 'rate'],
        rate: 1.4,
        muted: false,
      }),
    ).toBe(true);
    expect(accepts(narrationInputsSchema, {})).toBe(false);
    expect(accepts(narrationInputsSchema, { folder: 'n/', buttons: ['skip'] })).toBe(false);
    expect(accepts(narrationInputsSchema, { folder: 'n/', rate: 2 })).toBe(false);
  });
});
