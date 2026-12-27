import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { LESSON_INPUTS, lessonInputsSchema } from './index.js';
import {
  caseTreeInputsSchema,
  equationSystemInputsSchema,
  exprCanvasInputsSchema,
  LOGIC_INPUTS,
  logicAnswerInputsSchema,
  placeBlocksInputsSchema,
  shortDivisionInputsSchema,
} from './logic.js';

/** Whether a schema accepts a value. */
function accepts(schema: z.ZodType, value: unknown): boolean {
  return schema.safeParse(value).success;
}

describe('the logic components’ inputs', () => {
  it('registers all six logic components in LESSON_INPUTS', () => {
    expect(Object.keys(LOGIC_INPUTS).sort()).toEqual([
      'case-tree',
      'equation-system',
      'expr-canvas',
      'logic-answer',
      'place-blocks',
      'short-division',
    ]);
    expect(lessonInputsSchema('expr-canvas')).toBe(exprCanvasInputsSchema);
    expect(lessonInputsSchema('short-division')).toBe(shortDivisionInputsSchema);
    expect(lessonInputsSchema('place-blocks')).toBe(placeBlocksInputsSchema);
    expect(lessonInputsSchema('case-tree')).toBe(caseTreeInputsSchema);
    expect(lessonInputsSchema('equation-system')).toBe(equationSystemInputsSchema);
    expect(lessonInputsSchema('logic-answer')).toBe(logicAnswerInputsSchema);
    expect(LESSON_INPUTS['logic-answer']).toBe(logicAnswerInputsSchema);
  });

  it('validates expr-canvas tokens with unique ids, optional roles, tones and history', () => {
    expect(
      accepts(exprCanvasInputsSchema, {
        title: '去括号化简',
        badge: '(a)',
        tokens: [
          { id: 't1', tex: '-2x', tone: 'blue' },
          { id: 'rel', tex: '>', role: 'rel' },
          { id: 't2', tex: '6', tone: 'amber' },
        ],
        history: ['-2x > 6'],
        caption: '两边同除以负数',
      }),
    ).toBe(true);
    expect(accepts(exprCanvasInputsSchema, { tokens: [] })).toBe(true);
    // Duplicate token ids
    expect(
      accepts(exprCanvasInputsSchema, {
        tokens: [
          { id: 'a', tex: 'x' },
          { id: 'a', tex: '1' },
        ],
      }),
    ).toBe(false);
    // Unknown tone or role
    expect(
      accepts(exprCanvasInputsSchema, {
        tokens: [{ id: 'a', tex: 'x', tone: 'purple' }],
      }),
    ).toBe(false);
    expect(
      accepts(exprCanvasInputsSchema, {
        tokens: [{ id: 'a', tex: 'x', role: 'term' }],
      }),
    ).toBe(false);
    // Unknown top-level key
    expect(accepts(exprCanvasInputsSchema, { tokens: [], extra: 1 })).toBe(false);
  });

  it('validates short-division rows, carried indices, bottom quotients and progressive mode', () => {
    expect(
      accepts(shortDivisionInputsSchema, {
        title: '三数短除',
        headers: ['A', 'B', 'C'],
        rows: [
          { id: 'r1', divisor: '2', values: ['12', '18', '25'], carried: [2], note: '25 照抄' },
          { id: 'r2', divisor: '3', values: ['6', '9', '25'], carried: [2] },
        ],
        bottom: ['2', '3', '25'],
        progressive: true,
        revealed: ['r1'],
      }),
    ).toBe(true);
    expect(accepts(shortDivisionInputsSchema, { rows: [] })).toBe(false);
    expect(
      accepts(shortDivisionInputsSchema, {
        rows: [
          { id: 'r1', divisor: '2', values: ['4', '6'] },
          { id: 'r1', divisor: '3', values: ['2', '3'] },
        ],
      }),
    ).toBe(false);
    expect(
      accepts(shortDivisionInputsSchema, {
        rows: [{ id: 'r1', divisor: '2', values: ['4', '6'], carried: [-1] }],
      }),
    ).toBe(false);
  });

  it('validates place-blocks in both blocks mode (with source.chips and compact) and bound mode', () => {
    expect(
      accepts(placeBlocksInputsSchema, {
        mode: 'blocks',
        source: {
          label: '原数对照',
          chips: [
            { tex: '1', tone: 'blue' },
            { tex: '4', tone: 'amber' },
          ],
        },
        blocks: [
          { id: 'b1', tex: '1+8+5=14', tag: '奇数位', tone: 'blue', compact: true },
          { id: 'b2', tex: '4+3+8=15', tag: '偶数位', op: '-', tone: 'amber' },
        ],
        cutAfter: [0],
        cutLabel: '三位切开',
      }),
    ).toBe(true);
    expect(
      accepts(placeBlocksInputsSchema, {
        mode: 'bound',
        source: { label: '算式', tex: '\\overline{abc} + \\overline{ab} + a = 327' },
        bound: {
          low: 'a = 2',
          target: '327',
          high: 'a = 3',
          lowNote: '最大 298',
          highNote: '最小 330',
          verdict: 'a 只能是 2',
          showLow: true,
          showHigh: false,
          showVerdict: false,
        },
      }),
    ).toBe(true);
    // Duplicate block ids
    expect(
      accepts(placeBlocksInputsSchema, {
        blocks: [
          { id: 'd1', tex: '1' },
          { id: 'd1', tex: '2' },
        ],
      }),
    ).toBe(false);
    // Block missing both tex and text
    expect(accepts(placeBlocksInputsSchema, { blocks: [{ id: 'd1' }] })).toBe(false);
    // Source object missing tex, text and chips
    expect(accepts(placeBlocksInputsSchema, { source: { label: '空' } })).toBe(false);
  });

  it('validates case-tree root, branches and unique root chip ids', () => {
    expect(
      accepts(caseTreeInputsSchema, {
        title: '分类讨论',
        badge: '(a)',
        root: '$(a-2)x = b + 3$',
        branches: [
          {
            id: 'c1',
            cond: '$a - 2 \\neq 0$',
            body: '唯一解 $x = \\frac{b+3}{a-2}$',
            keepLabel: '唯一解',
            hidden: true,
          },
          {
            id: 'c2',
            cond: '$a - 2 = 0$',
            dropLabel: '无解',
            roots: [
              { id: 'r1', label: '$b = -3$', hidden: true },
              { id: 'r2', label: '$b \\neq -3$', hidden: true },
            ],
          },
        ],
      }),
    ).toBe(true);
    expect(accepts(caseTreeInputsSchema, { root: 'x', branches: [] })).toBe(false);
    // Duplicate branch ids
    expect(
      accepts(caseTreeInputsSchema, {
        root: 'x',
        branches: [
          { id: 'c1', cond: 'a=0' },
          { id: 'c1', cond: 'a=1' },
        ],
      }),
    ).toBe(false);
    // Duplicate root chip ids across branches
    expect(
      accepts(caseTreeInputsSchema, {
        root: 'x',
        branches: [
          { id: 'c1', cond: 'a=0', roots: [{ id: 'r1', label: '1' }] },
          { id: 'c2', cond: 'a=1', roots: [{ id: 'r1', label: '2' }] },
        ],
      }),
    ).toBe(false);
  });

  it('validates equation-system rows, skeletal slot parts, substitution pairs and verdict', () => {
    expect(
      accepts(equationSystemInputsSchema, {
        title: '整体换元',
        brace: true,
        equations: [
          {
            id: 'e1',
            tag: '①',
            parts: [
              { tex: '2' },
              { tex: '(x+1)', slot: 's1', group: 'a' },
              { tex: '+ 3' },
              { tex: '(y-2)', slot: 's2', group: 'b' },
              { tex: '= 13' },
            ],
          },
          { id: 'e2', tag: '②', tex: 'm + n = 5', derived: true, opBadge: '令换元', tone: 'teal' },
        ],
        substitution: {
          title: '整体替换对应',
          pairs: [
            { id: 'p1', from: 'm', to: 'x + 1', value: '2', result: 'x = 1', group: 'a' },
            { id: 'p2', from: 'n', to: 'y - 2', value: 3, hidden: true, group: 'b' },
          ],
        },
        verdict: { tex: 'x = 1,\\; y = 5' },
      }),
    ).toBe(true);
    expect(accepts(equationSystemInputsSchema, { equations: [] })).toBe(false);
    expect(
      accepts(equationSystemInputsSchema, {
        equations: [{ id: 'e1' }],
      }),
    ).toBe(false);
    expect(
      accepts(equationSystemInputsSchema, {
        equations: [
          { id: 'e1', tex: 'x=1' },
          { id: 'e1', tex: 'y=2' },
        ],
      }),
    ).toBe(false);
  });

  it('validates logic-answer across chips, slots, keypad and multi-entry shapes', () => {
    expect(
      accepts(logicAnswerInputsSchema, {
        shape: 'chips',
        tag: '(a)',
        prompt: '选出所有能被 $11$ 整除的数',
        multi: true,
        options: [
          { id: '121', tex: '121' },
          { id: '132', text: '132' },
        ],
      }),
    ).toBe(true);
    expect(
      accepts(logicAnswerInputsSchema, {
        shape: 'slots',
        parts: [
          { text: '商是' },
          { slot: { id: 'q', placeholder: '选一个' } },
          { text: '，余数是' },
          { slot: { id: 'r' } },
        ],
        pool: [
          { id: '1', label: '1' },
          { id: '2', tex: '2' },
        ],
        setPoint: true,
      }),
    ).toBe(true);
    expect(
      accepts(logicAnswerInputsSchema, {
        shape: 'keypad',
        keypad: 'fraction',
        parts: [{ tex: 'x =' }, { field: { id: 'x' } }],
        keys: ['1', '2', '3', '-', '/'],
        keyboard: true,
      }),
    ).toBe(true);
    expect(
      accepts(logicAnswerInputsSchema, {
        shape: 'multi-entry',
        count: 3,
        prefix: 'a =',
        joiner: ' 或 ',
        keypad: 'int',
      }),
    ).toBe(true);
    // Duplicate option ids
    expect(
      accepts(logicAnswerInputsSchema, {
        shape: 'chips',
        options: [
          { id: 'a', text: '1' },
          { id: 'a', text: '2' },
        ],
      }),
    ).toBe(false);
    // Duplicate field/slot ids
    expect(
      accepts(logicAnswerInputsSchema, {
        shape: 'keypad',
        parts: [{ field: { id: 'x' } }, { field: { id: 'x' } }],
      }),
    ).toBe(false);
    // Invalid keypad preset or shape
    expect(accepts(logicAnswerInputsSchema, { shape: 'keypad', keypad: 'scientific' })).toBe(false);
    expect(accepts(logicAnswerInputsSchema, { shape: 'bogus' })).toBe(false);
  });
});
