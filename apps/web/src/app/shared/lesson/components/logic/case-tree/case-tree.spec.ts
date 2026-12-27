import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { useLogicTools } from '../../../../../../testing/logic-tools';
import { expectToolAtEverySize, part } from '../../../../../../testing/teach-tools';
import { drawLectureControl, removeStages } from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../../teach/teach-paper/teach-paper';
import './case-tree';

const PARAM_TREE = {
  title: '带字母方程分类讨论',
  badge: '三种情况',
  root: '$(a - 2)x = b + 3$',
  branches: [
    {
      id: 'c1',
      cond: '$a \\neq 2$',
      body: '$x = \\dfrac{b+3}{a-2}$',
      keepLabel: '唯一解',
      hidden: true,
    },
    {
      id: 'c2',
      cond: '$a = 2$ 且 $b = -3$',
      body: '$0 \\cdot x = 0$',
      keepLabel: '无数解',
      hidden: true,
    },
    {
      id: 'c3',
      cond: '$a = 2$ 且 $b \\neq -3$',
      body: '$0 \\cdot x = b + 3$',
      dropLabel: '无解',
      hidden: true,
    },
  ],
};

const ROOT_CHECK_TREE = {
  title: '正整数解逐个检查',
  root: '$(a - 2)x = 6$（$a > 4$）',
  branches: [
    {
      id: 'pos',
      cond: '$a-2$ 是 $6$ 的正因数',
      body: '$a - 2 = 1, 2, 3, 6$',
      keepLabel: '留真值',
      roots: [
        { id: 'a3', label: '$a = 3$', hidden: true },
        { id: 'a4', label: '$a = 4$', hidden: true },
        { id: 'a5', label: '$a = 5$', hidden: true },
        { id: 'a8', label: '$a = 8$', hidden: true },
      ],
    },
    {
      id: 'neg',
      cond: '$a-2 \\le 0$',
      body: '左边 $\\le 0$，右边 $= 6$',
      dropLabel: '矛盾',
      hidden: true,
    },
  ],
};

beforeAll(async () => {
  await useLogicTools('logic/case-tree/case-tree.css');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await removeStages();
});

describe('case-tree', () => {
  it('opens branches with SVG connectors, stamps keep/dismiss, shows summary, emits taps and passes axe', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const control = drawLectureControl('case-tree', PARAM_TREE, 'top');
    const { host, instance } = control;

    expect(host.querySelectorAll('.lg-ct-card')).toHaveLength(0);
    await expectNoAxeViolations(host);

    await instance.call('branch.open', { ids: ['c1', 'c2', 'c3'], caption: '分三种情况展开' });
    expect(cue).toHaveBeenCalledWith('branch');
    expect(host.querySelectorAll('.lg-ct-card')).toHaveLength(3);
    expect(host.querySelectorAll('.lg-ct-svg path.lg-ct-edge')).toHaveLength(3);

    await instance.call('branch.keep', { ids: ['c1', 'c2'] });
    expect(cue).toHaveBeenCalledWith('pop');
    expect(part(host, '[data-id="c1"]').classList.contains('lg-ct-keep')).toBe(true);
    expect(part(host, '[data-id="c1"] .lg-ct-stamp').classList.contains('lg-ct-anim-stamp')).toBe(
      true,
    );

    await instance.call('branch.dismiss', { ids: ['c3'], label: '矛盾无解' });
    expect(cue).toHaveBeenCalledWith('cancel');
    expect(part(host, '[data-id="c3"]').classList.contains('lg-ct-drop')).toBe(true);
    expect(part(host, '[data-id="c3"] .lg-ct-stamp-drop').textContent).toContain('矛盾无解');
    expect(host.querySelectorAll('.lg-ct-svg path.lg-ct-edge-drop')).toHaveLength(1);

    await instance.call('branch.summary', {
      text: '$a\\neq 2$ 唯一解；$a=2,b=-3$ 无数解；$a=2,b\\neq -3$ 无解',
    });
    expect(part(host, '[data-id="summary"]').textContent).toContain('唯一解');
    await expectNoAxeViolations(host);

    await userEvent.click(part(host, '[data-id="c1"] .lg-ct-card-hit'));
    expect(control.events).toEqual([{ name: 'branch.tap', id: 'c1' }]);

    expect((instance.call('positions.rect', 'c1') as TeachRect | null)?.width).toBeGreaterThan(0);
    expect((instance.call('positions.rect') as TeachRect | null)?.width).toBeGreaterThan(0);
    expect(instance.call('positions.rect', 'missing')).toBeNull();
    expect(() => instance.call('answer.check')).toThrow('case-tree: answer.check');

    await expectToolAtEverySize('case-tree-branches', () => {
      const shown = drawLectureControl('case-tree', PARAM_TREE, 'top');
      shown.instance.call('branch.open', { ids: ['c1', 'c2', 'c3'] }, { hurry: true });
      shown.instance.call('branch.keep', { ids: ['c1', 'c2'] }, { hurry: true });
      shown.instance.call('branch.dismiss', { ids: ['c3'] }, { hurry: true });
      shown.instance.call(
        'branch.summary',
        { text: '$a\\neq 2$ 唯一解；$a=2,b=-3$ 无数解；$a=2,b\\neq -3$ 无解' },
        { hurry: true },
      );
      return shown;
    });
  });

  it('tests candidate root chips, supports point focus, state roundtrip, stop, fit and screenshots', async () => {
    const control = drawLectureControl('case-tree', ROOT_CHECK_TREE, 'top');
    const { host, instance } = control;

    await instance.call('branch.test', {
      reveal: ['a3', 'a4', 'a5', 'a8'],
      keep: ['a5', 'a8'],
      dismiss: ['a3', 'a4'],
      caption: '按 $a > 4$ 划掉 $3, 4$，留下 $5, 8$',
    });
    await instance.call('branch.dismiss', { ids: ['neg'] }, { hurry: true });
    expect(part(host, '[data-id="neg"] .lg-ct-stamp').classList.contains('lg-ct-anim-stamp')).toBe(
      false,
    );
    expect(part(host, '[data-id="a5"]').classList.contains('lg-ct-rchip-keep')).toBe(true);
    expect(part(host, '[data-id="a3"]').classList.contains('lg-ct-rchip-drop')).toBe(true);
    await expectNoAxeViolations(host);

    await userEvent.click(part(host, '[data-id="a5"]'));
    await userEvent.click(part(host, '[data-id="pos"] .lg-ct-card-hit'));
    expect(control.events).toEqual([
      { name: 'branch.tap', id: 'a5' },
      { name: 'branch.tap', id: 'pos' },
    ]);

    instance.call('point.highlight', ['pos']);
    expect(part(host, '[data-id="pos"]').classList.contains('lg-ct-lit')).toBe(true);
    instance.call('point.spotlight', ['a5']);
    expect(part(host, '.lg-ct').classList.contains('lg-ct-has-spot')).toBe(true);
    expect(part(host, '[data-id="pos"]').classList.contains('lg-ct-has-spot-child')).toBe(true);

    const saved = instance.getState();
    instance.call('point.clear');
    expect(host.querySelectorAll('.lg-ct-lit, .lg-ct-spot')).toHaveLength(0);
    instance.setState(saved);
    expect(instance.getState()).toEqual(saved);

    instance.call('branch.load', PARAM_TREE);
    const pending = instance.call('branch.open', { ids: ['c1'] }) as Promise<void>;
    instance.stop();
    await pending;

    const root = part(host, '.lg-ct');
    const tightView = { width: 360, height: 180 };
    instance.fit(tightView);
    const firstScale = root.style.getPropertyValue('--lg-ct-k');
    instance.fit(tightView);
    expect(root.style.getPropertyValue('--lg-ct-k')).toBe(firstScale);
    instance.fit({ width: 360, height: 40 });
    expect(Number(root.style.getPropertyValue('--lg-ct-k'))).toBeCloseTo(0.68, 2);
    instance.fit(null);
    expect(Number(root.style.getPropertyValue('--lg-ct-k'))).toBe(1);

    await expectToolAtEverySize('case-tree-roots', () => {
      const shown = drawLectureControl('case-tree', ROOT_CHECK_TREE, 'top');
      shown.instance.call(
        'branch.test',
        {
          reveal: ['a3', 'a4', 'a5', 'a8'],
          keep: ['a5', 'a8'],
          dismiss: ['a3', 'a4'],
          caption: '按 $a > 4$ 划掉 $3, 4$，留下 $5, 8$',
        },
        { hurry: true },
      );
      shown.instance.call('branch.keep', { ids: ['pos'] }, { hurry: true });
      shown.instance.call('branch.dismiss', { ids: ['neg'] }, { hurry: true });
      shown.instance.call('branch.summary', { text: '$a = 5$ 或 $a = 8$' }, { hurry: true });
      return shown;
    });
  });
});
