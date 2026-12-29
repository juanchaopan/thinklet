import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { LESSON_INPUTS, lessonInputsSchema } from './index.js';
import {
  angleDialInputsSchema,
  caseTreeInputsSchema,
  equationSystemInputsSchema,
  exprCanvasInputsSchema,
  flowChartInputsSchema,
  geoMotionInputsSchema,
  LOGIC_INPUTS,
  logicAnswerInputsSchema,
  numberLineInputsSchema,
  placeBlocksInputsSchema,
  ratioModelInputsSchema,
  relationTableInputsSchema,
  scaleAreaInputsSchema,
  segmentBoardInputsSchema,
  shortDivisionInputsSchema,
} from './logic.js';

/** Whether a schema accepts a value. */
function accepts(schema: z.ZodType, value: unknown): boolean {
  return schema.safeParse(value).success;
}

describe('the logic components’ inputs', () => {
  it('registers all fourteen logic components in LESSON_INPUTS', () => {
    expect(Object.keys(LOGIC_INPUTS).sort()).toEqual([
      'angle-dial',
      'case-tree',
      'equation-system',
      'expr-canvas',
      'flow-chart',
      'geo-motion',
      'logic-answer',
      'number-line',
      'place-blocks',
      'ratio-model',
      'relation-table',
      'scale-area',
      'segment-board',
      'short-division',
    ]);
    expect(lessonInputsSchema('expr-canvas')).toBe(exprCanvasInputsSchema);
    expect(lessonInputsSchema('short-division')).toBe(shortDivisionInputsSchema);
    expect(lessonInputsSchema('place-blocks')).toBe(placeBlocksInputsSchema);
    expect(lessonInputsSchema('case-tree')).toBe(caseTreeInputsSchema);
    expect(lessonInputsSchema('equation-system')).toBe(equationSystemInputsSchema);
    expect(lessonInputsSchema('logic-answer')).toBe(logicAnswerInputsSchema);
    expect(lessonInputsSchema('number-line')).toBe(numberLineInputsSchema);
    expect(lessonInputsSchema('geo-motion')).toBe(geoMotionInputsSchema);
    expect(lessonInputsSchema('flow-chart')).toBe(flowChartInputsSchema);
    expect(lessonInputsSchema('relation-table')).toBe(relationTableInputsSchema);
    expect(lessonInputsSchema('segment-board')).toBe(segmentBoardInputsSchema);
    expect(lessonInputsSchema('angle-dial')).toBe(angleDialInputsSchema);
    expect(lessonInputsSchema('ratio-model')).toBe(ratioModelInputsSchema);
    expect(lessonInputsSchema('scale-area')).toBe(scaleAreaInputsSchema);
    expect(LESSON_INPUTS['logic-answer']).toBe(logicAnswerInputsSchema);
    expect(LESSON_INPUTS['number-line']).toBe(numberLineInputsSchema);
    expect(LESSON_INPUTS['geo-motion']).toBe(geoMotionInputsSchema);
    expect(LESSON_INPUTS['flow-chart']).toBe(flowChartInputsSchema);
    expect(LESSON_INPUTS['relation-table']).toBe(relationTableInputsSchema);
    expect(LESSON_INPUTS['segment-board']).toBe(segmentBoardInputsSchema);
    expect(LESSON_INPUTS['angle-dial']).toBe(angleDialInputsSchema);
    expect(LESSON_INPUTS['ratio-model']).toBe(ratioModelInputsSchema);
    expect(LESSON_INPUTS['scale-area']).toBe(scaleAreaInputsSchema);
  });

  it('validates expr-canvas tokens with unique ids, optional roles, tones, history and layout', () => {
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
        layout: 'stack',
      }),
    ).toBe(true);
    expect(accepts(exprCanvasInputsSchema, { tokens: [], layout: 'single' })).toBe(true);
    expect(accepts(exprCanvasInputsSchema, { tokens: [], layout: 'grid' })).toBe(false);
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
    // Rejects expr-canvas-only layout field
    expect(
      accepts(shortDivisionInputsSchema, {
        rows: [{ id: 'r1', divisor: '2', values: ['4', '6'] }],
        layout: 'single',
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
    // Label-only source banner is valid; completely empty source object is rejected
    expect(accepts(placeBlocksInputsSchema, { source: { label: '12 号被翻的轮次' } })).toBe(true);
    expect(accepts(placeBlocksInputsSchema, { source: {} })).toBe(false);
    expect(accepts(placeBlocksInputsSchema, { source: { label: '' } })).toBe(false);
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

  it('validates number-line across symbolic axes, interactive answer modes and dynamic state configs', () => {
    // Symbolic axis with step: 0, custom ticks and static horizontal distances
    expect(
      accepts(numberLineInputsSchema, {
        title: '数轴判号',
        badge: '(a)',
        min: -4,
        max: 4,
        step: 0,
        onlyCustomTicks: true,
        ticks: [
          { at: -2.2, label: 'a', symbolic: true, tone: 'blue' },
          { at: 0, label: '0', tone: 'good' },
          { at: 1.5, label: 'b', symbolic: true, tone: 'teal' },
        ],
        distances: [{ from: -2.2, to: 0, label: '|a|', tone: 'blue' }],
        highlighted: ['0'],
        caption: '比较 |a| 与 |b|',
      }),
    ).toBe(true);
    // Interactive points and interval answer modes
    expect(
      accepts(numberLineInputsSchema, {
        min: -5,
        max: 5,
        step: 1,
        answerMode: 'points',
        multi: true,
        candidates: [-4, -2, 0, 2, 4],
        prompt: '在数轴上标出所有解',
      }),
    ).toBe(true);
    expect(
      accepts(numberLineInputsSchema, {
        min: -4,
        max: 6,
        step: null,
        arrows: 'both',
        answerMode: 'interval',
        intervals: [
          { id: 'i1', from: -1, to: '+inf', fromOpen: false, toOpen: true, tone: 'blue' },
        ],
        zones: {
          cuts: [{ at: -1, label: 'x = -1', tone: 'amber' }],
          regions: [{ from: '-inf', to: -1, signs: [{ expr: 'x+1', sign: '-' }] }],
        },
        slide: { targets: [-2, { at: 4, label: '4', tone: 'teal' }], hidePlot: true },
        motion: {
          movers: [{ id: 'P', start: -2, speed: 1, tone: 'blue' }],
          segments: [{ id: 'AB', startA: 0, startB: 2, speed: 1, midpointLabel: 'M' }],
          freezes: [{ id: 'f1', t: 2, label: '解 1' }],
          liveDist: { from: 'P', to: 'M', label: 'PM' },
        },
        fold: { center: 1.5, pairs: [{ id: 'p1', left: -2, right: 5 }] },
        roll: { shape: 'square', vertices: ['A', 'B', 'C', 'D'], steps: 4, showPeriod: false },
        answer: { mode: 'interval', locked: false },
      }),
    ).toBe(true);
    // Invalid bounds, negative step, duplicate interval ids, bad enum, unknown extra key
    expect(accepts(numberLineInputsSchema, { min: 5, max: 5 })).toBe(false);
    expect(accepts(numberLineInputsSchema, { min: 6, max: 2 })).toBe(false);
    expect(accepts(numberLineInputsSchema, { step: -1 })).toBe(false);
    expect(accepts(numberLineInputsSchema, { answerMode: 'drag' })).toBe(false);
    expect(accepts(numberLineInputsSchema, { arrows: 'left' })).toBe(false);
    expect(
      accepts(numberLineInputsSchema, {
        intervals: [
          { id: 'dup', from: 0, to: 2 },
          { id: 'dup', from: 1, to: 3 },
        ],
      }),
    ).toBe(false);
    expect(accepts(numberLineInputsSchema, { min: 0, max: 5, bogus: true })).toBe(false);
    // Upgraded motion features: bounds (tuple/object), speedZones, countIntegers, hideCount
    expect(
      accepts(numberLineInputsSchema, {
        min: -6,
        max: 10,
        step: 1,
        motion: {
          bounds: [-5, 7],
          movers: [{ id: 'P', start: -5, speed: 2, bounds: { min: -5, max: 7 }, tone: 'blue' }],
          segments: [
            {
              id: 'AB',
              label: 'A',
              labelB: 'B',
              startA: -3,
              startB: 1,
              speed: 1,
              bounds: { from: -5, to: 7 },
              tone: 'teal',
            },
          ],
          speedZones: [
            { id: 'fast', from: -1, to: 3, factor: 2, label: '2× 加速区', tone: 'amber' },
            { id: 'slow', from: 3, to: 6, factor: 0.5, label: '0.5× 减速区', tone: 'purple' },
          ],
          countIntegers: true,
          hideCount: true,
          tStart: 0,
          tEnd: 10,
          t: 0,
          freezes: [],
        },
      }),
    ).toBe(true);
    // Invalid motion bounds, non-positive speed factor, equal endpoints, duplicate ids
    expect(accepts(numberLineInputsSchema, { motion: { bounds: [2, 2] } })).toBe(false);
    expect(accepts(numberLineInputsSchema, { motion: { bounds: { min: 4, max: 2 } } })).toBe(false);
    expect(
      accepts(numberLineInputsSchema, {
        motion: { speedZones: [{ from: 0, to: 4, factor: 0 }] },
      }),
    ).toBe(false);
    expect(
      accepts(numberLineInputsSchema, {
        motion: { speedZones: [{ from: 2, to: 2, factor: 2 }] },
      }),
    ).toBe(false);
    expect(
      accepts(numberLineInputsSchema, {
        motion: {
          speedZones: [
            { id: 'z1', from: 0, to: 2, factor: 2 },
            { id: 'z1', from: 2, to: 4, factor: 0.5 },
          ],
        },
      }),
    ).toBe(false);
    expect(
      accepts(numberLineInputsSchema, {
        motion: {
          movers: [
            { id: 'P', start: 0, speed: 1 },
            { id: 'P', start: 2, speed: -1 },
          ],
        },
      }),
    ).toBe(false);
  });

  it('validates geo-motion across angle, splice, compare and track scenes', () => {
    expect(
      accepts(geoMotionInputsSchema, {
        kind: 'angle',
        title: '双位置讨论',
        vertex: { x: 250, y: 218, label: 'O' },
        radius: 156,
        rays: [
          { id: 'OA', deg: 0, label: 'A', style: 'ray', tone: 'ink', fixed: true },
          { id: 'OB', deg: 70, label: 'B', style: 'ray', tone: 'blue' },
        ],
        arcs: [{ id: 'a1', fromDeg: 0, toDeg: 70, radius: 52, label: '70°', tone: 'blue' }],
        ghosts: [{ id: 'g1', deg: 40, label: 'C₁', tone: 'teal', arcFromDeg: 0, revealed: true }],
      }),
    ).toBe(true);
    expect(
      accepts(geoMotionInputsSchema, {
        kind: 'splice',
        assembled: false,
        pieces: [
          { id: 'p1', x: 0, y: 0, w: 3, h: 2, startX: -2, startY: 0, label: '①', tone: 'blue' },
          { id: 'p2', x: 3, y: 0, w: 3, h: 2, label: '②', tone: 'teal' },
        ],
        braces: [
          { id: 'b1', side: 'top', from: 0, to: 6, label: '$2y$', tone: 'blue', equalGroup: 'w' },
        ],
      }),
    ).toBe(true);
    expect(
      accepts(geoMotionInputsSchema, {
        kind: 'compare',
        refLen: 12,
        refLabel: '画框宽',
        unit: 'cm',
        cases: [
          { id: 'c1', label: '两折', folds: 2, diff: 30, diffLabel: '余 30 cm', tone: 'blue' },
          { id: 'c2', label: '三折', folds: 3, diff: -10, diffLabel: '差 10 cm', tone: 'teal' },
        ],
        folded: false,
        showBracket: false,
        gapBracket: { label: '相差 40 cm', tone: 'amber' },
      }),
    ).toBe(true);
    expect(
      accepts(geoMotionInputsSchema, {
        kind: 'track',
        shape: 'loop',
        length: 400,
        unit: 'm',
        timeUnit: 's',
        startLabel: '起点',
        current: { dir: 1, label: '顺水' },
        markers: [{ pos: 200, label: '半圈' }],
        movers: [
          { id: 'a', label: '甲', startPos: 0, speed: 6, startAt: 0, lane: 0, tone: 'blue' },
          {
            id: 'b',
            label: '乙',
            startPos: 0,
            speed: 4,
            turnAt: [{ t: 20, speed: -4 }],
            lane: 1,
            tone: 'amber',
          },
        ],
        tStart: 0,
        tEnd: 80,
        tCur: 0,
        liveDist: true,
        freezes: [{ id: 'f1', t: 40, label: '第 1 次', stamped: false, tone: 'good' }],
      }),
    ).toBe(true);
    // Missing or invalid kind
    expect(accepts(geoMotionInputsSchema, { title: '缺 kind' })).toBe(false);
    expect(accepts(geoMotionInputsSchema, { kind: 'circle' })).toBe(false);
    // Cross-kind field rejected by strict discriminated union
    expect(
      accepts(geoMotionInputsSchema, {
        kind: 'angle',
        pieces: [{ id: 'p1', x: 0, y: 0, w: 1, h: 1 }],
      }),
    ).toBe(false);
    // Empty required array or duplicate ids
    expect(accepts(geoMotionInputsSchema, { kind: 'splice', pieces: [] })).toBe(false);
    expect(accepts(geoMotionInputsSchema, { kind: 'compare', cases: [] })).toBe(false);
    expect(
      accepts(geoMotionInputsSchema, {
        kind: 'angle',
        rays: [
          { id: 'r1', deg: 0 },
          { id: 'r1', deg: 30 },
        ],
      }),
    ).toBe(false);
    expect(
      accepts(geoMotionInputsSchema, {
        kind: 'track',
        current: { dir: 0 },
      }),
    ).toBe(false);
    expect(accepts(geoMotionInputsSchema, { kind: 'track', extra: 1 })).toBe(false);
  });

  it('validates flow-chart nodes, edges, traces, backtrack cards and graph invariants', () => {
    expect(
      accepts(flowChartInputsSchema, {
        title: '循环运算机',
        badge: '(a)',
        mode: 'run',
        nodes: [
          { id: 'in', kind: 'start', col: 0, row: 0, label: '输入 x' },
          {
            id: 'op1',
            kind: 'op',
            col: 1,
            row: 0,
            label: '×3 − 4',
            inverse: '(□+4)÷3',
            tone: 'wood',
          },
          { id: 'chk', kind: 'cond', col: 2, row: 0, label: '> 30 ?', tone: 'alert' },
          { id: 'out', kind: 'end', col: 3, row: 0, label: '输出' },
        ],
        edges: [
          { id: 'e1', from: 'in', to: 'op1' },
          { id: 'e2', from: 'op1', to: 'chk' },
          { id: 'e3', from: 'chk', to: 'out', label: '是', branch: 'yes' },
          { id: 'e4', from: 'chk', to: 'op1', label: '否', branch: 'loop', bend: 'bottom' },
        ],
        trace: [{ id: 't1', roundLabel: '第 1 轮', text: '8 → 20', verdict: 'no' }],
        backtrack: [{ id: 'b1', label: '1 轮', result: '20', valid: true, checkNote: '20 ≤ 30' }],
      }),
    ).toBe(true);
    // Empty nodes
    expect(accepts(flowChartInputsSchema, { nodes: [], edges: [] })).toBe(false);
    // Duplicate node ids
    expect(
      accepts(flowChartInputsSchema, {
        nodes: [
          { id: 'n1', kind: 'start', col: 0, row: 0, label: 'A' },
          { id: 'n1', kind: 'end', col: 1, row: 0, label: 'B' },
        ],
        edges: [],
      }),
    ).toBe(false);
    // Duplicate edge ids
    expect(
      accepts(flowChartInputsSchema, {
        nodes: [
          { id: 'n1', kind: 'start', col: 0, row: 0, label: 'A' },
          { id: 'n2', kind: 'end', col: 1, row: 0, label: 'B' },
        ],
        edges: [
          { id: 'e1', from: 'n1', to: 'n2' },
          { id: 'e1', from: 'n1', to: 'n2' },
        ],
      }),
    ).toBe(false);
    // Edge references missing node
    expect(
      accepts(flowChartInputsSchema, {
        nodes: [{ id: 'n1', kind: 'start', col: 0, row: 0, label: 'A' }],
        edges: [{ id: 'e1', from: 'n1', to: 'missing' }],
      }),
    ).toBe(false);
    // Unknown extra key
    expect(
      accepts(flowChartInputsSchema, {
        nodes: [{ id: 'n1', kind: 'start', col: 0, row: 0, label: 'A' }],
        edges: [],
        bogus: 1,
      }),
    ).toBe(false);
  });

  it('validates relation-table columns, rows, cells, links and linked work-rate bar', () => {
    expect(
      accepts(relationTableInputsSchema, {
        title: '分段合做工程',
        badge: '(c)',
        cornerLabel: '阶段',
        columns: [
          { id: 'rate', label: '每天效率', tone: 'blue' },
          { id: 'time', label: '天数', tone: 'teal' },
          { id: 'work', label: '工作量', tone: 'amber', hidden: false },
        ],
        rows: [
          {
            id: 'solo',
            label: '甲独做',
            tone: 'blue',
            barSegmentId: 'seg-solo',
            cells: {
              rate: { tex: '\\frac{1}{12}' },
              time: { text: '3 天' },
              work: { tex: '\\frac{3}{12}', hidden: true },
            },
          },
        ],
        links: [
          {
            id: 'l1',
            from: 'solo:rate',
            to: 'solo:work',
            kind: 'ratio',
            label: '×3',
            tone: 'amber',
          },
        ],
        bar: {
          title: '整项工程 = 1',
          totalLabel: '总量 1',
          segments: [
            {
              id: 'seg-solo',
              rowId: 'solo',
              label: '甲先做',
              formula: { tex: '\\frac{3}{12}' },
              ratio: 0.25,
              tone: 'blue',
              filled: false,
            },
          ],
        },
        mode: 'lecture',
      }),
    ).toBe(true);
    // Alternative corner + top-level cells + visibility lists
    expect(
      accepts(relationTableInputsSchema, {
        corner: '人物',
        columns: [{ id: 'now', label: '今年' }],
        rows: [{ id: 'dad', label: '爸爸' }],
        cells: { 'dad:now': { tex: 'x + 24', tone: 'green' } },
        visibleColumns: ['now'],
        visibleRows: ['dad'],
        filledSegments: [],
      }),
    ).toBe(true);
    // Empty columns or rows
    expect(
      accepts(relationTableInputsSchema, { columns: [], rows: [{ id: 'r1', label: 'A' }] }),
    ).toBe(false);
    expect(
      accepts(relationTableInputsSchema, { columns: [{ id: 'c1', label: 'A' }], rows: [] }),
    ).toBe(false);
    // Duplicate column, row or segment ids
    expect(
      accepts(relationTableInputsSchema, {
        columns: [
          { id: 'c1', label: 'A' },
          { id: 'c1', label: 'B' },
        ],
        rows: [{ id: 'r1', label: 'X' }],
      }),
    ).toBe(false);
    expect(
      accepts(relationTableInputsSchema, {
        columns: [{ id: 'c1', label: 'A' }],
        rows: [
          { id: 'r1', label: 'X' },
          { id: 'r1', label: 'Y' },
        ],
      }),
    ).toBe(false);
    // Cell missing both tex and text
    expect(
      accepts(relationTableInputsSchema, {
        columns: [{ id: 'c1', label: 'A' }],
        rows: [{ id: 'r1', label: 'X', cells: { c1: { tone: 'blue' } } }],
      }),
    ).toBe(false);
    // Non-positive bar segment ratio or unknown extra key
    expect(
      accepts(relationTableInputsSchema, {
        columns: [{ id: 'c1', label: 'A' }],
        rows: [{ id: 'r1', label: 'X' }],
        bar: { segments: [{ id: 's1', label: 'S', ratio: 0 }] },
      }),
    ).toBe(false);
    expect(
      accepts(relationTableInputsSchema, {
        columns: [{ id: 'c1', label: 'A' }],
        rows: [{ id: 'r1', label: 'X' }],
        extra: 1,
      }),
    ).toBe(false);
  });

  it('validates segment-board across line, polyline, ropeFold and ticks modes', () => {
    expect(
      accepts(segmentBoardInputsSchema, {
        kind: 'line',
        lineStyle: 'line',
        min: -4,
        max: 24,
        unit: 'cm',
        points: [
          { id: 'pt-A', pos: 0, label: '$A$', tone: 'ink', style: 'solid' },
          { id: 'pt-M', pos: 7, label: '$M$', tone: 'blue', style: 'mid' },
          { id: 'pt-B', pos: 14, label: '$B$', tone: 'purple', style: 'open', below: false },
        ],
        braces: [
          {
            id: 'br-AB',
            from: 0,
            to: 14,
            label: '$AB = 14\\text{ cm}$',
            side: 'bottom',
            level: 0,
            tone: 'blue',
          },
        ],
        ghosts: [
          {
            id: 'gh-1',
            pos: 20,
            label: '$C$',
            tone: 'teal',
            spanFrom: 14,
            spanTo: 20,
            midPos: 17,
            midLabel: '$N$',
            revealed: true,
          },
        ],
        divide: {
          from: 0,
          to: 14,
          unitVar: 'k',
          parts: [
            { id: 'p1', ratio: 2, tone: 'blue' },
            { id: 'p2', ratio: 5, tone: 'teal' },
          ],
          totalBrace: { id: 'tot', label: '$7k$', side: 'bottom', level: 0 },
        },
        count: { pointIds: ['pt-A', 'pt-M', 'pt-B'] },
      }),
    ).toBe(true);
    expect(
      accepts(segmentBoardInputsSchema, {
        kind: 'polyline',
        unit: 'm',
        showCornerRing: true,
        stagger: true,
        unfoldProgress: 0,
        segments: [
          { id: 's1', length: 36, angleDeg: 0, label: '$36\\text{ m}$', tone: 'blue' },
          { id: 's2', length: 54, angleDeg: -62, label: '$54\\text{ m}$', tone: 'teal' },
        ],
        vertices: [
          { id: 'vA', label: '$A$', tone: 'ink' },
          { id: 'vB', label: '$B$', tone: 'amber' },
          { id: 'vC', label: '$C$', tone: 'ink' },
        ],
        markers: [
          { id: 'lamp-1', dist: 18, kind: 'lamp', tone: 'amber' },
          { id: 'mid-1', dist: 45, label: '$M$', kind: 'mid', side: 'top', tone: 'good' },
        ],
        straightBraces: [
          { id: 'sb-1', fromDist: 0, toDist: 45, label: '$45\\text{ m}$', side: 'bottom' },
        ],
      }),
    ).toBe(true);
    expect(
      accepts(segmentBoardInputsSchema, {
        kind: 'ropeFold',
        unit: '份',
        upperLen: 4,
        lowerLen: 4,
        foldEnd: 'right',
        cutAt: 1,
        showScissors: true,
        unfoldProgress: 0,
        pieceLabels: ['$1k$', '$6k$', '$1k$'],
      }),
    ).toBe(true);
    expect(
      accepts(segmentBoardInputsSchema, {
        kind: 'ropeFold',
        rope: { totalLength: 28, upperLen: 14, lowerLen: 14, foldEnd: 'left', cutFromFold: 5 },
      }),
    ).toBe(true);
    expect(
      accepts(segmentBoardInputsSchema, {
        kind: 'ticks',
        length: 48,
        unit: 'cm',
        showEndpoints: true,
        showSegments: false,
        dedupe: true,
        overlayProgress: 0,
        groups: [
          { id: 'g8', divisions: 8, label: '$8$等分', tone: 'blue', showFractions: true },
          { id: 'g12', divisions: 12, label: '$12$等分', tone: 'teal', showFractions: true },
        ],
      }),
    ).toBe(true);
    expect(
      accepts(segmentBoardInputsSchema, {
        kind: 'ticks',
        ticks: { groups: [{ id: 'g6', divisions: 6 }] },
      }),
    ).toBe(true);
    // Missing/unknown kind, cross-kind fields, invalid bounds/divisions, duplicate ids
    expect(accepts(segmentBoardInputsSchema, { title: '缺 kind' })).toBe(false);
    expect(accepts(segmentBoardInputsSchema, { kind: 'arc' })).toBe(false);
    expect(accepts(segmentBoardInputsSchema, { kind: 'line', min: 10, max: 5 })).toBe(false);
    expect(
      accepts(segmentBoardInputsSchema, {
        kind: 'line',
        segments: [{ id: 's1', length: 10 }],
      }),
    ).toBe(false);
    expect(
      accepts(segmentBoardInputsSchema, {
        kind: 'line',
        points: [
          { id: 'p1', pos: 0 },
          { id: 'p1', pos: 5 },
        ],
      }),
    ).toBe(false);
    expect(accepts(segmentBoardInputsSchema, { kind: 'polyline', segments: [] })).toBe(false);
    expect(
      accepts(segmentBoardInputsSchema, {
        kind: 'polyline',
        segments: [{ id: 's1', length: 0 }],
      }),
    ).toBe(false);
    expect(
      accepts(segmentBoardInputsSchema, {
        kind: 'polyline',
        segments: [{ id: 's1', length: 10 }],
        unfoldProgress: 1.5,
      }),
    ).toBe(false);
    expect(accepts(segmentBoardInputsSchema, { kind: 'ropeFold', foldEnd: 'center' })).toBe(false);
    expect(accepts(segmentBoardInputsSchema, { kind: 'ticks', length: 48 })).toBe(false);
    expect(
      accepts(segmentBoardInputsSchema, {
        kind: 'ticks',
        groups: [{ id: 'g1', divisions: 1 }],
      }),
    ).toBe(false);
    expect(
      accepts(segmentBoardInputsSchema, {
        kind: 'ticks',
        groups: [
          { id: 'g1', divisions: 4 },
          { id: 'g1', divisions: 6 },
        ],
      }),
    ).toBe(false);
    expect(accepts(segmentBoardInputsSchema, { kind: 'ropeFold', extra: 1 })).toBe(false);
  });

  it('validates angle-dial across dms, rays, compass, clock and setSquare modes', () => {
    expect(
      accepts(angleDialInputsSchema, {
        kind: 'dms',
        dmsMode: 'op',
        operator: '-',
        hideReadout: true,
        rows: [
          { id: 'r0', deg: 63, min: 15, sec: 20, tone: 'blue' },
          { id: 'r1', deg: 27, min: 38, sec: 45, tone: 'teal' },
        ],
      }),
    ).toBe(true);
    expect(
      accepts(angleDialInputsSchema, {
        kind: 'dms',
        dmsMode: 'convert',
        decimal: 42.35,
        result: { id: 'conv', deg: 42, min: 21, sec: 0, tone: 'good' },
      }),
    ).toBe(true);
    expect(
      accepts(angleDialInputsSchema, {
        kind: 'rays',
        protractor: 'semi',
        vertex: { x: 320, y: 226, label: 'O' },
        rays: [
          { id: 'OA', deg: 0, startDeg: 0, omega: 0, label: '$OA$', tone: 'ink', fixed: true },
          {
            id: 'OP',
            deg: 0,
            startDeg: 0,
            omega: 15,
            bounds: [0, 180],
            label: '$OP$',
            tone: 'blue',
            fixed: false,
          },
        ],
        bisectors: [
          { id: 'OM', fromRay: 'OA', toRay: 'OP', ratio: 0.5, label: '$OM$', showTicks: true },
        ],
        angles: [{ id: 'a1', fromRay: 'OA', toRay: 'OP', radius: 52, label: '$\\angle AOP$' }],
        ghosts: [{ id: 'g1', deg: 108, label: '$OC_1$', tone: 'teal' }],
        freezes: [{ id: 'f1', t: 4.5, rayIds: ['OP'], label: '$t_1$', stamped: true }],
      }),
    ).toBe(true);
    expect(
      accepts(angleDialInputsSchema, {
        kind: 'compass',
        vectors: [
          { id: 'OA', from: 'N', toward: 'E', deg: 28, label: '$A$', tone: 'blue' },
          { id: 'OB', from: 'S', toward: 'E', deg: 52, label: '$B$', tone: 'teal' },
        ],
      }),
    ).toBe(true);
    expect(
      accepts(angleDialInputsSchema, {
        kind: 'clock',
        hour: 5,
        min: 0,
        hideClock: true,
        showHandGap: true,
        showSpeeds: true,
      }),
    ).toBe(true);
    expect(
      accepts(angleDialInputsSchema, {
        kind: 'setSquare',
        squares: [
          {
            id: 'sq1',
            variant: '30-60-90',
            corner: 90,
            deg: 0,
            size: 136,
            legLabels: ['$A$', '$C$'],
            tone: 'blue',
          },
          {
            id: 'sq2',
            variant: '45-45-90',
            corner: 90,
            deg: 36,
            size: 132,
            legLabels: ['$B$', '$D$'],
            tone: 'teal',
          },
        ],
        angles: [{ id: 'ang-ov', role: 'overlap', radius: 46, tone: 'amber', label: '$x$' }],
      }),
    ).toBe(true);
    // Missing/unknown kind, cross-kind fields, boundary violations, duplicate ids
    expect(accepts(angleDialInputsSchema, { kind: 'protractor' })).toBe(false);
    expect(accepts(angleDialInputsSchema, { kind: 'dms', operator: '*' })).toBe(false);
    expect(accepts(angleDialInputsSchema, { kind: 'rays', rays: [] })).toBe(false);
    expect(accepts(angleDialInputsSchema, { kind: 'rays', rays: [{ id: 'OA' }] })).toBe(false);
    expect(
      accepts(angleDialInputsSchema, {
        kind: 'rays',
        rays: [{ id: 'OP', deg: 0, bounds: [90, 90] }],
      }),
    ).toBe(false);
    expect(
      accepts(angleDialInputsSchema, {
        kind: 'rays',
        rays: [
          { id: 'OA', deg: 0 },
          { id: 'OA', deg: 60 },
        ],
      }),
    ).toBe(false);
    expect(accepts(angleDialInputsSchema, { kind: 'compass' })).toBe(false);
    expect(
      accepts(angleDialInputsSchema, {
        kind: 'compass',
        vectors: [{ id: 'OA', from: 'NE', deg: 30 }],
      }),
    ).toBe(false);
    expect(
      accepts(angleDialInputsSchema, {
        kind: 'clock',
        rays: [{ id: 'OA', deg: 0 }],
      }),
    ).toBe(false);
    expect(accepts(angleDialInputsSchema, { kind: 'setSquare', squares: [] })).toBe(false);
    expect(
      accepts(angleDialInputsSchema, {
        kind: 'setSquare',
        squares: [{ id: 'sq1', deg: 0, corner: 75 }],
      }),
    ).toBe(false);
    expect(
      accepts(angleDialInputsSchema, {
        kind: 'setSquare',
        squares: [{ id: 'sq1', deg: 0, legLabels: ['A', 'B', 'C'] }],
      }),
    ).toBe(false);
    expect(accepts(angleDialInputsSchema, { kind: 'clock', extra: true })).toBe(false);
  });

  it('validates ratio-model across bars (plain, pairs, percent, inverse) and beaker modes', () => {
    expect(
      accepts(ratioModelInputsSchema, {
        kind: 'bars',
        barMode: 'percent',
        unitLabel: '$100\\%$',
        bars: [
          { id: 'base', label: '原价', parts: 100, percent: 100, tone: 'blue', role: 'base' },
          { id: 'target', label: '现价', parts: 80, percent: 80, tone: 'teal', role: 'target' },
        ],
      }),
    ).toBe(true);
    expect(
      accepts(ratioModelInputsSchema, {
        kind: 'bars',
        barMode: 'inverse',
        inverseFactor: 1.25,
        inverseProductLabel: '$v \\times t = 20$',
        bars: [
          { id: 'v', label: '速度', parts: 4, baseParts: 4, role: 'direct', tone: 'blue' },
          { id: 't', label: '时间', parts: 5, baseParts: 5, role: 'inverse', tone: 'amber' },
        ],
      }),
    ).toBe(true);
    expect(
      accepts(ratioModelInputsSchema, {
        kind: 'bars',
        pairs: {
          pairALabel: '比 ①',
          pairBLabel: '比 ②',
          sharedId: 'B',
          sharedLabel: '$b$',
          pairA: [
            { id: 'A', label: '$a$', parts: 2, tone: 'blue' },
            { id: 'B', label: '$b$', parts: 3, tone: 'amber' },
          ],
          pairB: [
            { id: 'B2', label: '$b$', parts: 4, tone: 'amber' },
            { id: 'C', label: '$c$', parts: 5, tone: 'teal' },
          ],
        },
        kTagged: true,
        kSymbol: 'k',
        kLabels: { A: '$8k$', B: '$12k$', C: '$15k$' },
        kSumLabel: '$35k$',
      }),
    ).toBe(true);
    expect(
      accepts(ratioModelInputsSchema, {
        kind: 'beaker',
        hidePercent: true,
        showFraction: false,
        soluteName: '盐',
        solventName: '水',
        solutionName: '盐水',
        unit: 'g',
        beakers: [
          { id: 'A', label: 'A 杯', solute: 15, total: 150, capacity: 180, role: 'source' },
          { id: 'mix', label: '混合杯', solute: 0, total: 0, capacity: 300, role: 'target' },
        ],
      }),
    ).toBe(true);
    // Missing/unknown kind, empty bars/beakers, invalid amounts, duplicate ids, cross-kind fields
    expect(accepts(ratioModelInputsSchema, { kind: 'pie' })).toBe(false);
    expect(accepts(ratioModelInputsSchema, { kind: 'bars' })).toBe(false);
    expect(
      accepts(ratioModelInputsSchema, {
        kind: 'bars',
        bars: [{ id: 'A', label: '甲' }],
      }),
    ).toBe(false);
    expect(
      accepts(ratioModelInputsSchema, {
        kind: 'bars',
        bars: [
          { id: 'A', label: '甲', parts: 2 },
          { id: 'A', label: '乙', parts: 3 },
        ],
      }),
    ).toBe(false);
    expect(
      accepts(ratioModelInputsSchema, {
        kind: 'bars',
        pairs: {
          pairA: [
            { id: 'A', label: '甲', parts: 2 },
            { id: 'B', label: '乙', parts: 3 },
          ],
        },
      }),
    ).toBe(false);
    expect(accepts(ratioModelInputsSchema, { kind: 'beaker', beakers: [] })).toBe(false);
    expect(
      accepts(ratioModelInputsSchema, {
        kind: 'beaker',
        beakers: [{ id: 'A', solute: 50, total: 40 }],
      }),
    ).toBe(false);
    expect(
      accepts(ratioModelInputsSchema, {
        kind: 'beaker',
        beakers: [
          { id: 'A', solute: 10, total: 100 },
          { id: 'A', solute: 20, total: 100 },
        ],
      }),
    ).toBe(false);
    expect(
      accepts(ratioModelInputsSchema, {
        kind: 'beaker',
        beakers: [{ id: 'A', solute: 10, total: 100 }],
        bars: [{ id: 'x', label: 'X', parts: 2 }],
      }),
    ).toBe(false);
  });

  it('validates scale-area across scale (factor/grid), overlap and split (triangle/regions) modes', () => {
    expect(
      accepts(scaleAreaInputsSchema, {
        kind: 'scale',
        layout: 'factor',
        direction: 'shrink',
        factor: 4,
        gridK: 4,
        ratioLabel: '$1 : 400$',
        fromLabel: '图上',
        toLabel: '实际',
        unitEdgeLabel: '$1\\text{ cm}$',
        scaledEdgeLabel: '$4\\text{ m}$',
        unitAreaLabel: '$1\\text{ cm}^2$',
        scaledAreaLabel: '$16\\text{ m}^2$',
        unitTone: 'blue',
        scaledTone: 'teal',
        stretchProgress: 0,
      }),
    ).toBe(true);
    expect(
      accepts(scaleAreaInputsSchema, {
        kind: 'scale',
        layout: 'grid',
        rows: 4,
        cols: 7,
        widthLabel: '$42\\text{ cm}$',
        heightLabel: '$24\\text{ cm}$',
        tileLabel: '$6\\text{ cm}$',
        gridTotalLabel: '$7 \\times 4 = 28$',
        highlightTile: true,
        stretchProgress: 1,
      }),
    ).toBe(true);
    expect(
      accepts(scaleAreaInputsSchema, {
        kind: 'overlap',
        shapeA: {
          id: 'shapeA',
          shape: 'rect',
          w: 218,
          h: 116,
          label: '甲',
          fractionLabel: '$\\frac{2}{5}$',
          nonOverlapLabel: '非重叠 $\\frac{3}{5}$',
          tone: 'blue',
        },
        shapeB: {
          id: 'shapeB',
          shape: 'circle',
          w: 204,
          h: 116,
          label: '乙',
          tone: 'teal',
        },
        overlapId: 'overlap',
        overlapRatio: 0.36,
        overlapLabel: '$x$',
        overlapTone: 'amber',
        labelMode: 'complement',
        overlapProgress: 0,
      }),
    ).toBe(true);
    expect(
      accepts(scaleAreaInputsSchema, {
        kind: 'split',
        layout: 'triangle',
        apexRatio: 0.36,
        apexLabel: 'A',
        baseLeftLabel: 'B',
        baseRightLabel: 'C',
        altitudeLabel: '$h$',
        baseSplits: [
          { id: 'tri-1', weight: 2, baseLabel: '$2$', areaLabel: '$S_1$', divLabel: 'D' },
          { id: 'tri-2', weight: 5, baseLabel: '$5$', areaLabel: '$S_2$', tone: 'teal' },
        ],
        cutProgress: 0,
      }),
    ).toBe(true);
    expect(
      accepts(scaleAreaInputsSchema, {
        kind: 'split',
        layout: 'regions',
        aspect: 1.6,
        regions: [
          {
            id: 'top-left',
            points: [
              [0, 0],
              [40, 0],
              [40, 55],
              [0, 55],
            ],
            label: '$10$',
            tone: 'amber',
          },
          {
            id: 'top-right',
            points: [
              { x: 40, y: 0 },
              { x: 100, y: 0 },
              { x: 100, y: 55 },
              { x: 40, y: 55 },
            ],
            label: '$15$',
            tone: 'teal',
          },
        ],
        cutLines: [{ id: 'c-v', x1: 40, y1: 0, x2: 40, y2: 100, dashed: false, tone: 'ink' }],
        vertices: [{ id: 'v1', x: 0, y: 0, label: 'A', dx: -8, dy: -8 }],
        braces: [{ id: 'b1', side: 'top', start: 0, end: 40, label: '$2$', tone: 'blue' }],
        cutProgress: 1,
      }),
    ).toBe(true);
    // Missing/unknown kind, boundary violations, duplicate ids, cross-kind fields
    expect(accepts(scaleAreaInputsSchema, { kind: 'grid' })).toBe(false);
    expect(accepts(scaleAreaInputsSchema, { kind: 'scale', gridK: 7 })).toBe(false);
    expect(accepts(scaleAreaInputsSchema, { kind: 'scale', rows: 9 })).toBe(false);
    expect(accepts(scaleAreaInputsSchema, { kind: 'scale', factor: 0 })).toBe(false);
    expect(accepts(scaleAreaInputsSchema, { kind: 'overlap', overlapRatio: 1 })).toBe(false);
    expect(
      accepts(scaleAreaInputsSchema, {
        kind: 'overlap',
        shapeA: { id: 'same' },
        shapeB: { id: 'same' },
      }),
    ).toBe(false);
    expect(
      accepts(scaleAreaInputsSchema, {
        kind: 'split',
        baseSplits: [
          { id: 't1', weight: 2 },
          { id: 't1', weight: 3 },
        ],
      }),
    ).toBe(false);
    expect(
      accepts(scaleAreaInputsSchema, {
        kind: 'split',
        regions: [
          {
            id: 'r1',
            points: [
              [0, 0],
              [10, 0],
            ],
          },
        ],
      }),
    ).toBe(false);
    expect(
      accepts(scaleAreaInputsSchema, {
        kind: 'scale',
        baseSplits: [{ id: 't1', weight: 2 }],
      }),
    ).toBe(false);
    expect(accepts(scaleAreaInputsSchema, { kind: 'overlap', extra: 1 })).toBe(false);
  });
});
