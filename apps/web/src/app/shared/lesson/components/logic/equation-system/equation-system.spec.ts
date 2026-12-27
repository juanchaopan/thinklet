import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { useLogicTools } from '../../../../../../testing/logic-tools';
import { expectToolAtEverySize, part } from '../../../../../../testing/teach-tools';
import { drawLectureControl, removeStages } from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../../teach/teach-paper/teach-paper';
import './equation-system';

const SUBSTITUTION_SYSTEM = {
  title: '整体换元解方程组',
  badge: '结构对齐',
  equations: [
    {
      id: 'eq1',
      tag: '①',
      parts: [
        { tex: '2' },
        { tex: 'm', slot: 'm1', group: 'a' },
        { tex: '+ 3' },
        { tex: 'n', slot: 'n1', group: 'b' },
        { tex: '= 13' },
      ],
      note: '已知 $m=2, n=3$',
    },
    {
      id: 'eq2',
      tag: '②',
      parts: [
        { tex: '2' },
        { tex: '(x+1)', slot: 'x1', group: 'a' },
        { tex: '+ 3' },
        { tex: '(y-2)', slot: 'y1', group: 'b' },
        { tex: '= 13' },
      ],
    },
  ],
  substitution: {
    title: '整体括号替换对应',
    pairs: [
      {
        id: 'p1',
        from: 'm',
        to: 'x+1',
        value: 2,
        result: 'x = 1',
        note: '两边减 1',
        group: 'a',
        hidden: true,
      },
      {
        id: 'p2',
        from: 'n',
        to: 'y-2',
        value: 3,
        result: 'y = 5',
        note: '两边加 2',
        group: 'b',
        hidden: true,
      },
    ],
  },
};

const ELIMINATION_SYSTEM = {
  title: '加减消元',
  equations: [
    { id: 'e1', tag: '①', tex: 'x + y = 8' },
    { id: 'e2', tag: '②', tex: 'x - y = 2' },
    { id: 'e3', opBadge: '①+②', tex: '2x = 10', tone: 'teal', hidden: true, derived: true },
  ],
};

beforeAll(async () => {
  await useLogicTools('logic/equation-system/equation-system.css');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await removeStages();
});

describe('equation-system', () => {
  it('runs align, substitute, derive and verdict animations, emits taps and passes axe', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const control = drawLectureControl('equation-system', SUBSTITUTION_SYSTEM, 'top');
    const { host, instance } = control;

    expect(host.querySelectorAll('.lg-es-brace-svg')).toHaveLength(1);
    expect(host.querySelectorAll('.lg-es-sub-card')).toHaveLength(0);
    await expectNoAxeViolations(host);

    await instance.call('system.align', {
      duration: 40,
      links: [
        { from: 'm1', to: 'x1', group: 'a', label: '同一位置' },
        { from: 'n1', to: 'y1', group: 'b', label: '同一位置' },
      ],
      caption: '把括号整体看作字母',
    });
    expect(cue).toHaveBeenCalledWith('branch');
    expect(part(host, '[data-slot="m1"]').classList.contains('lg-es-slot-on')).toBe(true);
    expect(part(host, '[data-slot="y1"]').classList.contains('lg-es-slot-on')).toBe(true);

    await instance.call('system.substitute', {
      duration: 40,
      reveal: ['p1', 'p2'],
      fromIds: ['eq1'],
      fromSlot: 'm1',
      caption: '由替换关系解出 $x$ 和 $y$',
    });
    expect(host.querySelectorAll('.lg-es-sub-card')).toHaveLength(2);
    expect(part(host, '[data-id="p1"]').textContent).toContain('x');

    await instance.call('system.verdict', {
      duration: 40,
      tex: 'x = 1,\\quad y = 5',
      keepIds: ['p1', 'p2'],
    });
    expect(cue).toHaveBeenCalledWith('pop');
    expect(part(host, '[data-id="verdict"]').textContent).toContain('解得');
    await expectNoAxeViolations(host);

    await userEvent.click(part(host, '[data-id="eq1"]'));
    await userEvent.click(part(host, '[data-id="p1"]'));
    expect(control.events).toEqual([
      { name: 'system.tap', id: 'eq1' },
      { name: 'system.tap', id: 'p1' },
    ]);

    expect((instance.call('positions.rect', 'eq1') as TeachRect | null)?.width).toBeGreaterThan(0);
    expect((instance.call('positions.rect') as TeachRect | null)?.width).toBeGreaterThan(0);
    expect(instance.call('positions.rect', 'missing')).toBeNull();
    expect(() => instance.call('answer.check')).toThrow('equation-system: answer.check');

    await expectToolAtEverySize('equation-system-substitute', () => {
      const shown = drawLectureControl('equation-system', SUBSTITUTION_SYSTEM, 'top');
      shown.instance.call(
        'system.align',
        {
          links: [
            { from: 'm1', to: 'x1', group: 'a' },
            { from: 'n1', to: 'y1', group: 'b' },
          ],
        },
        { hurry: true },
      );
      shown.instance.call('system.substitute', { reveal: ['p1', 'p2'] }, { hurry: true });
      shown.instance.call(
        'system.verdict',
        { tex: 'x = 1,\\quad y = 5', keepIds: ['p1', 'p2'], caption: '整体换元直接回代出解' },
        { hurry: true },
      );
      return shown;
    });
  });

  it('derives rows, handles point focus, state roundtrip, clear, stop and fit', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const { host, instance } = drawLectureControl('equation-system', ELIMINATION_SYSTEM, 'top');

    await instance.call('system.derive', {
      duration: 40,
      id: 'e3',
      fromIds: ['e1', 'e2'],
      caption: '两式相加消去 $y$',
    });
    expect(cue).toHaveBeenCalledWith('move');
    expect(part(host, '[data-id="e3"]').classList.contains('lg-es-is-derived')).toBe(true);

    await instance.call(
      'system.derive',
      { eq: { id: 'e4', opBadge: '÷2', tex: 'x = 5', tone: 'blue' } },
      { hurry: true },
    );
    expect(part(host, '[data-id="e4"]')).toBeDefined();
    await expectNoAxeViolations(host);

    instance.call('point.highlight', ['e1', 'e2']);
    expect(part(host, '[data-id="e1"]').classList.contains('lg-es-lit')).toBe(true);
    instance.call('point.spotlight', ['e3']);
    expect(part(host, '[data-id="e1"]').classList.contains('lg-es-dim')).toBe(true);

    const saved = instance.getState();
    instance.call('point.clear');
    expect(host.querySelectorAll('.lg-es-lit, .lg-es-dim')).toHaveLength(0);
    instance.setState(saved);
    expect(instance.getState()).toEqual(saved);

    instance.call('system.clear');
    expect(host.querySelector('[data-id="e3"]')).toBeNull();

    const pending = instance.call('system.derive', {
      id: 'e3',
      fromIds: ['e1', 'e2'],
      duration: 5000,
    }) as Promise<void>;
    instance.stop();
    await pending;

    instance.call('system.load', SUBSTITUTION_SYSTEM, { hurry: true });
    expect(part(host, '[data-id="eq1"]')).toBeDefined();

    const root = part(host, '.lg-es');
    instance.fit({ width: 360, height: 40 });
    expect(Number(root.style.getPropertyValue('--lg-esk'))).toBeCloseTo(0.7, 2);
    instance.fit(null);
    expect(Number(root.style.getPropertyValue('--lg-esk'))).toBe(1);
  });
});
