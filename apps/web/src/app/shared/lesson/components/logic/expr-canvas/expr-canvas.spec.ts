import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { useLogicTools } from '../../../../../../testing/logic-tools';
import { nextFrames } from '../../../../../../testing/pointer';
import { expectToolAtEverySize, part } from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  removeStages,
} from '../../../engine/testing/stage-controls';
import './expr-canvas';

const EQUATION = {
  title: '解方程',
  badge: '一元一次',
  tokens: [
    { id: 'f2', tex: '2', tone: 'blue' },
    { id: 'lp', tex: '(' },
    { id: 'x1', tex: 'x' },
    { id: 'p3', tex: '+3' },
    { id: 'rp', tex: ')' },
    { id: 'eq', tex: '=', role: 'rel' },
    { id: 'tx', tex: 'x' },
    { id: 't11', tex: '+11' },
  ],
  history: [],
  caption: '先把括号展开',
};

const DISTRIBUTE_STEP = {
  factorId: 'f2',
  targets: ['x1', 'p3'],
  historyTex: '2(x+3)=x+11',
  duration: 30,
  nextTokens: [
    { id: 't2x', tex: '2x', tone: 'blue' },
    { id: 't6', tex: '+6', tone: 'amber' },
    { id: 'eq', tex: '=', role: 'rel' },
    { id: 'tx', tex: 'x' },
    { id: 't11', tex: '+11' },
  ],
  caption: '分配律展开完成',
};

const MOVED_TOKENS = [
  { id: 't2x', tex: '2x', tone: 'blue' },
  { id: 'mx', tex: '-x', tone: 'blue' },
  { id: 'eq', tex: '=', role: 'rel' },
  { id: 't11', tex: '11' },
  { id: 'm6', tex: '-6', tone: 'amber' },
] as const;

function activeTokenIds(host: HTMLElement): string[] {
  return [
    ...host.querySelectorAll<HTMLElement>(
      '.lg-ec-line-active .lg-ec-tok[data-id], .lg-ec-row > .lg-ec-tok[data-id]',
    ),
  ].map((el) => el.dataset['id'] ?? '');
}

function centerX(el: Element): number {
  const box = el.getBoundingClientRect();
  return box.left + box.width / 2;
}

function expectNoNativeScrollbars(root: Element): void {
  for (const el of [root, ...root.querySelectorAll('*')]) {
    const cs = getComputedStyle(el);
    expect(cs.overflowX).not.toBe('scroll');
    expect(cs.overflowX).not.toBe('auto');
    expect(cs.overflowY).not.toBe('scroll');
    expect(cs.overflowY).not.toBe('auto');
  }
}

function dispatchDrag(
  target: Element,
  from: { x: number; y: number },
  to: { x: number; y: number },
): void {
  target.dispatchEvent(
    new PointerEvent('pointerdown', {
      bubbles: true,
      button: 0,
      pointerId: 1,
      clientX: from.x,
      clientY: from.y,
    }),
  );
  target.dispatchEvent(
    new PointerEvent('pointermove', {
      bubbles: true,
      pointerId: 1,
      clientX: to.x,
      clientY: to.y,
    }),
  );
  target.dispatchEvent(
    new PointerEvent('pointerup', {
      bubbles: true,
      pointerId: 1,
      clientX: to.x,
      clientY: to.y,
    }),
  );
}

beforeAll(async () => {
  await useLogicTools('logic/expr-canvas/expr-canvas.css');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await removeStages();
});

describe('expr-canvas', () => {
  it('defaults to stack layout, renders settled lines above the active row, and passes axe', async () => {
    const { host, instance } = drawLectureControl(
      'expr-canvas',
      {
        ...EQUATION,
        history: ['2(x+3)=x+11', '2x+6=x+11'],
        tokens: [...MOVED_TOKENS],
      },
      'top',
    );

    expect(part(host, '.lg-ec').dataset['layout']).toBe('stack');
    expect(host.querySelectorAll('.lg-ec-hchip')).toHaveLength(0);
    expect(host.querySelectorAll('.lg-ec-line-hist')).toHaveLength(2);
    expect(host.querySelectorAll('.lg-ec-line-active')).toHaveLength(1);
    expect(host.querySelectorAll('.lg-ec-line-active .lg-ec-tok .katex')).toHaveLength(5);
    expect(part(host, '.lg-ec-badge').textContent).toBe('一元一次');
    expect(part(host, '.lg-ec-caption').textContent).toBe('先把括号展开');
    expect(part(host, '.lg-ec-tok[data-id="eq"]').dataset['role']).toBe('rel');
    expect((instance.call('positions.rect', 't2x') as TeachRect | null)?.width).toBeGreaterThan(0);
    expect((instance.call('positions.rect') as TeachRect | null)?.width).toBeGreaterThan(0);
    expect(instance.call('positions.rect', 'missing')).toBeNull();
    expect(() => instance.call('answer.check')).toThrow('expr-canvas: answer.check');
    expectNoNativeScrollbars(part(host, '.lg-ec'));
    await expectNoAxeViolations(host);
  });

  it('preserves legacy single layout with history chips when layout: "single" is set', async () => {
    const { host, instance } = drawLectureControl(
      'expr-canvas',
      { ...EQUATION, layout: 'single' },
      'top',
    );

    expect(part(host, '.lg-ec').dataset['layout']).toBe('single');
    expect(host.querySelector('.lg-ec-stack')).toBeNull();
    expect(host.querySelector('.lg-ec-row')).not.toBeNull();

    await instance.call('transform.distribute', DISTRIBUTE_STEP);
    expect(activeTokenIds(host)).toEqual(['t2x', 't6', 'eq', 'tx', 't11']);
    expect(host.querySelectorAll('.lg-ec-hchip')).toHaveLength(1);
    expectNoNativeScrollbars(part(host, '.lg-ec'));
    await expectNoAxeViolations(host);
  });

  it('aligns top-level relation signs (=, >, <) vertically and centers pure or compound chains', async () => {
    const { host, instance } = drawLectureControl(
      'expr-canvas',
      {
        history: ['2(x+3) + 1 = x + 12', '2x + 7 = x + 12'],
        tokens: [
          { id: 'vx', tex: 'x', tone: 'teal' },
          { id: 'eq', tex: '=', role: 'rel' },
          { id: 'n5', tex: '5', tone: 'teal' },
        ],
      },
      'top',
    );
    await nextFrames();

    expect(part(host, '.lg-ec-stack').classList.contains('lg-ec-aligned')).toBe(true);
    const eqRelCells = [...host.querySelectorAll('.lg-ec-line .lg-ec-rel')];
    expect(eqRelCells).toHaveLength(3);
    const baseEqX = centerX(eqRelCells[0]);
    for (const cell of eqRelCells.slice(1)) {
      expect(Math.abs(centerX(cell) - baseEqX)).toBeLessThanOrEqual(2);
    }

    // Inequality signs (> and <) align along the same vertical relation column.
    instance.call('transform.load', {
      history: ['7 - 2x > 13', '-2x > 6'],
      tokens: [
        { id: 'vx', tex: 'x' },
        { id: 'lt', tex: '<', role: 'rel', tone: 'amber' },
        { id: 'n3', tex: '-3', tone: 'teal' },
      ],
    });
    await nextFrames();
    const ineqRelCells = [...host.querySelectorAll('.lg-ec-line .lg-ec-rel')];
    expect(ineqRelCells).toHaveLength(3);
    const baseIneqX = centerX(ineqRelCells[0]);
    for (const cell of ineqRelCells.slice(1)) {
      expect(Math.abs(centerX(cell) - baseIneqX)).toBeLessThanOrEqual(2);
    }

    // Pure expressions and multi-relation compound chains stay centered (no relation column split).
    instance.call('transform.load', {
      history: ['a < b < c'],
      tokens: [
        { id: 't1', tex: '3x' },
        { id: 'op', tex: '+', role: 'op' },
        { id: 't2', tex: '5' },
      ],
    });
    await nextFrames();
    expect(part(host, '.lg-ec-stack').classList.contains('lg-ec-aligned')).toBe(false);
    expect(host.querySelectorAll('.lg-ec-center')).toHaveLength(2);

    // Paired \left|...\right| delimiters do not interfere with top-level relation splitting.
    instance.call('transform.load', {
      history: ['\\left|x - 1\\right| = 3'],
      tokens: [
        { id: 'vx', tex: 'x' },
        { id: 'eq', tex: '=', role: 'rel' },
        { id: 'n4', tex: '4' },
      ],
    });
    await nextFrames();
    const absHist = part(host, '.lg-ec-line-hist');
    expect(absHist.querySelector('.lg-ec-lhs')).not.toBeNull();
    expect(absHist.querySelector('.lg-ec-rel')?.textContent).toContain('=');
    expect(absHist.querySelector('.lg-ec-rhs')?.textContent).toContain('3');
  });

  it('runs distribute, move, merge and cancel in stack mode and keeps settled lines above', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const { host, instance } = drawLectureControl('expr-canvas', EQUATION, 'top');

    await instance.call('transform.distribute', DISTRIBUTE_STEP);
    expect(activeTokenIds(host)).toEqual(['t2x', 't6', 'eq', 'tx', 't11']);
    expect(host.querySelectorAll('.lg-ec-line-hist')).toHaveLength(1);
    expect(host.querySelectorAll('.lg-ec-line-active')).toHaveLength(1);
    expect(cue).toHaveBeenCalledWith('move');

    await instance.call('transform.move', {
      fly: [
        { id: 't6', toId: 'm6', toTex: '-6', tone: 'amber', arc: 'up', badge: '+6 → -6' },
        { id: 'tx', toId: 'mx', toTex: '-x', tone: 'blue', arc: 'down' },
      ],
      historyTex: '2x+6=x+11',
      duration: 30,
      nextTokens: [...MOVED_TOKENS],
    });
    expect(activeTokenIds(host)).toEqual(['t2x', 'mx', 'eq', 't11', 'm6']);
    expect(host.querySelectorAll('.lg-ec-line-hist')).toHaveLength(2);

    await instance.call('transform.merge', {
      groups: [
        { ids: ['t2x', 'mx'], toId: 'xres', tone: 'blue' },
        { ids: ['t11', 'm6'], toId: 'n5', tone: 'teal' },
      ],
      historyTex: '2x-x=11-6',
      duration: 30,
      nextTokens: [
        { id: 'xres', tex: 'x', tone: 'teal' },
        { id: 'eq', tex: '=', role: 'rel' },
        { id: 'n5', tex: '5', tone: 'teal' },
      ],
    });
    expect(activeTokenIds(host)).toEqual(['xres', 'eq', 'n5']);
    expect(host.querySelectorAll('.lg-ec-line-hist')).toHaveLength(3);
    expect(cue).toHaveBeenCalledWith('merge');

    instance.call('transform.load', {
      tokens: [
        { id: 'a', tex: '3x' },
        { id: 'p', tex: '+5' },
        { id: 'm', tex: '-5' },
        { id: 'eq', tex: '=' },
        { id: 'r', tex: '12' },
      ],
      history: [],
    });
    await instance.call('transform.cancel', {
      pairs: [['p', 'm']],
      badge: '0',
      duration: 30,
      nextTokens: [
        { id: 'a', tex: '3x' },
        { id: 'eq', tex: '=' },
        { id: 'r', tex: '12' },
      ],
    });
    expect(activeTokenIds(host)).toEqual(['a', 'eq', 'r']);
    expect(host.querySelectorAll('.lg-ec-line-hist')).toHaveLength(1);
    expect(cue).toHaveBeenCalledWith('cancel');
    await expectNoAxeViolations(host);
  });

  it('runs split, pack and divide (with inequality flipRel) and supports hurry and stop', async () => {
    const { host, instance } = drawLectureControl(
      'expr-canvas',
      {
        tokens: [
          { id: 't100', tex: '100a', tone: 'blue' },
          { id: 'op1', tex: '+', role: 'op' },
          { id: 't10', tex: '10b' },
        ],
      },
      'top',
    );

    await instance.call('transform.split', {
      id: 't100',
      toIds: ['t99', 'sp', 'ta'],
      historyTex: '100a+10b',
      duration: 30,
      nextTokens: [
        { id: 't99', tex: '99a', tone: 'teal' },
        { id: 'sp', tex: '+', role: 'op' },
        { id: 'ta', tex: 'a', tone: 'amber' },
        { id: 'op1', tex: '+', role: 'op' },
        { id: 't10', tex: '10b' },
      ],
    });
    expect(activeTokenIds(host)).toEqual(['t99', 'sp', 'ta', 'op1', 't10']);
    expect(host.querySelectorAll('.lg-ec-line-hist')).toHaveLength(1);

    await instance.call('transform.pack', {
      ids: ['t99', 't10'],
      toId: 'fact',
      duration: 30,
      nextTokens: [
        { id: 'fact', tex: '9(11a+b)', tone: 'teal' },
        { id: 'sp', tex: '+', role: 'op' },
        { id: 'ta', tex: 'a', tone: 'amber' },
      ],
    });
    expect(activeTokenIds(host)).toEqual(['fact', 'sp', 'ta']);
    expect(host.querySelectorAll('.lg-ec-line-hist')).toHaveLength(2);

    instance.call('transform.set', {
      tokens: [
        { id: 'cneg', tex: '-3', tone: 'amber' },
        { id: 'vx', tex: 'x' },
        { id: 'rel', tex: '>', role: 'rel' },
        { id: 'rhs', tex: '6', tone: 'blue' },
      ],
      history: ['5-3x>11'],
    });
    await instance.call('transform.divide', {
      coeffId: 'cneg',
      numId: 'rhs',
      flipRel: { id: 'rel', toTex: '<', badge: '除负数变号' },
      duration: 30,
      nextTokens: [
        { id: 'vx', tex: 'x' },
        { id: 'rel', tex: '<', role: 'rel', tone: 'amber' },
        { id: 'frac', tex: String.raw`\frac{6}{-3}`, tone: 'teal' },
      ],
    });
    expect(activeTokenIds(host)).toEqual(['vx', 'rel', 'frac']);
    expect(host.querySelectorAll('.lg-ec-line-hist')).toHaveLength(2);
    await expectNoAxeViolations(host);

    // Hurry mode commits synchronously without waiting for frames.
    await instance.call(
      'transform.move',
      {
        fly: [{ id: 'vx' }],
        historyTex: 'step',
        nextTokens: [{ id: 'done', tex: 'x < -2', tone: 'teal' }],
      },
      { hurry: true },
    );
    expect(activeTokenIds(host)).toEqual(['done']);

    // Starting an animation and stopping immediately commits tokens atomically with history and caption.
    const pending = instance.call('transform.split', {
      id: 'done',
      duration: 5000,
      historyTex: 'x < -2',
      caption: '中断时保持一致',
      nextTokens: [{ id: 'after', tex: '-2' }],
    }) as Promise<void>;
    instance.stop();
    await pending;
    expect(host.querySelector('.lg-ec-stage')?.classList.contains('lg-ec-animating')).toBe(false);
    expect(activeTokenIds(host)).toEqual(['after']);
    expect(part(host, '.lg-ec-caption').textContent).toBe('中断时保持一致');
  });

  it('supports dual-axis overflow fade masks, pointer drag sliding, and zero native scrollbars', async () => {
    const practice = drawControl(
      'expr-canvas',
      {
        title: '长式与多步推导',
        history: [
          '12x + 34y - 56z + 78 = 90a + 12b - 34c + 56',
          '12x + 34y - 56z = 90a + 12b - 34c - 22',
          '6x + 17y - 28z = 45a + 6b - 17c - 11',
          '6x + 17y = 45a + 6b - 17c + 28z - 11',
          '6x = 45a + 6b - 17c + 28z - 17y - 11',
        ],
        tokens: [
          { id: 'lhs1', tex: '12x' },
          { id: 'lhs2', tex: '+34y' },
          { id: 'lhs3', tex: '-56z' },
          { id: 'lhs4', tex: '+78w' },
          { id: 'eq', tex: '=', role: 'rel' },
          { id: 'rhs1', tex: '90a' },
          { id: 'rhs2', tex: '+12b' },
          { id: 'rhs3', tex: '-34c' },
          { id: 'rhs4', tex: '+56d' },
        ],
      },
      'top',
    );
    const { host, instance } = practice;
    host.style.width = '280px';
    instance.fit({ width: 280, height: 180 });
    await nextFrames();

    const vframe = part(host, '.lg-ec-vframe');
    const vtrack = part(host, '.lg-ec-vtrack');
    const hframe = part(host, '.lg-ec-hframe');
    const htrack = part(host, '.lg-ec-htrack');

    expectNoNativeScrollbars(part(host, '.lg-ec'));
    // Narrow long equation focused on '=' overflows on both horizontal edges.
    expect(
      hframe.classList.contains('lg-ec-cut-left') || hframe.classList.contains('lg-ec-cut-right'),
    ).toBe(true);
    // Tall 6-line stack constrained by fit({ height }) auto-focuses the bottom row, fading the top edge.
    expect(vframe.classList.contains('lg-ec-cut-top')).toBe(true);

    const beforeX = htrack.style.transform;
    dispatchDrag(vframe, { x: 180, y: 80 }, { x: 110, y: 82 });
    expect(htrack.style.transform).not.toBe(beforeX);

    const beforeY = vtrack.style.transform;
    dispatchDrag(vframe, { x: 140, y: 50 }, { x: 142, y: 120 });
    expect(vtrack.style.transform).not.toBe(beforeY);
    expect(vframe.classList.contains('lg-ec-cut-bottom')).toBe(true);
  });

  it('handles point highlight/spotlight/clear, tap events, state roundtrip and fit', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const practice = drawControl(
      'expr-canvas',
      {
        ...EQUATION,
        history: ['2(x+3)=x+11'],
      },
      'top',
    );
    const { host, instance } = practice;

    await userEvent.click(part(host, '.lg-ec-tok[data-id="f2"]'));
    expect(practice.events).toEqual([{ name: 'expr.tap', id: 'f2' }]);
    expect(cue).not.toHaveBeenCalled();

    instance.call('point.highlight', ['f2', 'p3']);
    expect(part(host, '.lg-ec-tok[data-id="f2"]').classList.contains('lg-ec-lit')).toBe(true);
    instance.call('point.spotlight', ['eq']);
    expect(part(host, '.lg-ec-line-active').classList.contains('lg-ec-spot')).toBe(true);
    expect(part(host, '.lg-ec-tok[data-id="eq"]').classList.contains('lg-ec-spot-on')).toBe(true);

    const saved = instance.getState();
    instance.call('point.clear');
    expect(host.querySelectorAll('.lg-ec-lit, .lg-ec-spot-on')).toHaveLength(0);
    instance.setState(saved);
    expect(instance.getState()).toEqual(saved);

    const root = part(host, '.lg-ec');
    instance.fit({ width: 400, height: 60 });
    expect(Number(root.style.getPropertyValue('--lg-ec-k'))).toBeCloseTo(0.62, 2);
    instance.fit(null);
    expect(Number(root.style.getPropertyValue('--lg-ec-k'))).toBe(1);
  });

  it('matches screenshot baselines across viewport sizes', async () => {
    await expectToolAtEverySize('expr-canvas-eq', () => {
      const shown = drawLectureControl('expr-canvas', EQUATION, 'top');
      shown.instance.setState({
        title: '解一元一次方程',
        badge: '移项合并',
        history: ['2(x+3)=x+11', '2x+6=x+11'],
        tokens: [...MOVED_TOKENS],
        caption: '把同类项移到同一边',
        highlighted: ['t2x', 'mx'],
        spotlight: null,
      });
      return shown;
    });
  });
});
