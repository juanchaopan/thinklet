import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { useLogicTools } from '../../../../../../testing/logic-tools';
import { expectToolAtEverySize, part } from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  removeStages,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../../teach/teach-paper/teach-paper';
import './place-blocks';

const DIGITS = {
  title: '能被 11 整除',
  badge: '奇偶位分组',
  source: { label: '原数', tex: '247518' },
  blocks: [
    { id: 'd1', tex: '2', tag: '第1位', tone: 'blue', compact: true },
    { id: 'd2', tex: '4', tag: '第2位', tone: 'amber', compact: true },
    { id: 'd3', tex: '7', tag: '第3位', tone: 'blue', compact: true },
    { id: 'd4', tex: '5', tag: '第4位', tone: 'amber', compact: true },
    { id: 'd5', tex: '1', tag: '第5位', tone: 'blue', compact: true },
    { id: 'd6', tex: '8', tag: '第6位', tone: 'amber', compact: true },
  ],
};

const GROUPS_PAYLOAD = {
  duration: 40,
  groups: [
    {
      id: 'odd',
      from: ['d1', 'd3', 'd5'],
      tex: '2 + 7 + 1 = 10',
      tag: '奇数位和',
      tone: 'blue',
    },
    {
      id: 'even',
      from: ['d2', 'd4', 'd6'],
      tex: '4 + 5 + 8 = 17',
      tag: '偶数位和',
      tone: 'amber',
      op: '-',
    },
  ],
  caption: '奇数位向上飞入左组，偶数位向下飞入右组',
};

beforeAll(async () => {
  await useLogicTools('logic/place-blocks/place-blocks.css');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await removeStages();
});

describe('place-blocks', () => {
  it('renders compact digit blocks, runs 60fps curved blocks.group preserving origin chips and passes axe', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const control = drawLectureControl('place-blocks', DIGITS, 'top');
    const { host, instance } = control;

    expect(host.querySelectorAll('.lg-pb-block[data-compact="true"]')).toHaveLength(6);
    await userEvent.click(part(host, '[data-id="d1"]'));
    expect(control.events).toEqual([{ name: 'blocks.tap', id: 'd1' }]);
    await expectNoAxeViolations(host);

    await instance.call('blocks.group', GROUPS_PAYLOAD);
    expect(cue).toHaveBeenCalledWith('move');
    expect(cue).toHaveBeenCalledWith('merge');
    expect(host.querySelectorAll('.lg-pb-source-chips .lg-pb-chip')).toHaveLength(6);
    expect(part(host, '[data-id="odd"]').dataset['tone']).toBe('blue');
    expect(part(host, '[data-id="even"]').dataset['tone']).toBe('amber');
    expect(part(host, '.lg-pb-op').textContent).toContain('−');
    expect((instance.call('positions.rect', 'odd') as TeachRect | null)?.width).toBeGreaterThan(0);
    expect((instance.call('positions.rect') as TeachRect | null)?.width).toBeGreaterThan(0);
    expect(instance.call('positions.rect', 'missing')).toBeNull();
    expect(() => instance.call('answer.check')).toThrow('place-blocks: answer.check');
    await expectNoAxeViolations(host);

    await expectToolAtEverySize('place-blocks-grouped', () => {
      const shown = drawLectureControl('place-blocks', DIGITS, 'top');
      shown.instance.call('blocks.group', GROUPS_PAYLOAD, { hurry: true });
      return shown;
    });
  });

  it('runs blocks.slice with unoccluded cut tag, blocks.bundle and blocks.check passing axe', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const { host, instance } = drawLectureControl(
      'place-blocks',
      {
        source: { label: '原数', tex: '14832' },
        blocks: [
          { id: 'hi', tex: '14000', tag: '千位以上', tone: 'blue' },
          { id: 'lo', tex: '832', tag: '末三位', tone: 'amber', hidden: true },
        ],
      },
      'top',
    );

    await instance.call('blocks.slice', {
      reveal: ['lo'],
      cutAfter: 0,
      cutLabel: '切开',
      caption: '$14000$ 必被 $8$ 整除，只需看末三位 $832$',
    });
    expect(cue).toHaveBeenCalledWith('split');
    const cut = part(host, '.lg-pb-cut');
    expect(cut.firstElementChild?.classList.contains('lg-pb-cut-tag')).toBe(true);
    expect(cut.lastElementChild?.classList.contains('lg-pb-cut-line')).toBe(true);

    instance.call('blocks.check', { keep: ['lo'], dismiss: ['hi'] });
    expect(part(host, '[data-id="lo"]').classList.contains('lg-pb-keep')).toBe(true);
    expect(part(host, '[data-id="hi"]').classList.contains('lg-pb-dismiss')).toBe(true);
    await expectNoAxeViolations(host);

    await instance.call('blocks.bundle', {
      ids: ['hi', 'lo'],
      duration: 40,
      result: { id: 'sum', tex: String.raw`14 \times 1000 + 832`, tag: '合并结构', tone: 'teal' },
    });
    expect(part(host, '[data-id="sum"]')).toBeDefined();
    expect(host.querySelector('[data-id="hi"]')).toBeNull();
    await expectNoAxeViolations(host);
  });

  it('runs blocks.bound, point highlight/spotlight/clear, state roundtrip, stop, fit and screenshots', async () => {
    const { host, instance } = drawLectureControl(
      'place-blocks',
      {
        mode: 'bound',
        title: '放缩夹逼',
        bound: {
          low: '1',
          target: 'Q',
          high: '1.9',
          lowNote: '全放大为 $\\frac{1}{10}$',
          highNote: '全缩小为 $\\frac{1}{19}$',
          verdict: '整数部分 $= 1$',
        },
      },
      'top',
    );

    expect(part(host, '[data-id="low"]').classList.contains('lg-pb-bcard-hidden')).toBe(true);
    await expectNoAxeViolations(host);

    await instance.call('blocks.bound', { showLow: true, showHigh: true, showVerdict: true });
    expect(part(host, '[data-id="low"]').classList.contains('lg-pb-bcard-hidden')).toBe(false);
    expect(part(host, '[data-id="verdict"]').textContent).toContain('整数部分');
    await expectNoAxeViolations(host);

    instance.call('point.highlight', ['target']);
    expect(part(host, '[data-id="target"]').classList.contains('lg-pb-lit')).toBe(true);
    instance.call('point.spotlight', ['verdict']);
    expect(part(host, '.lg-pb').classList.contains('lg-pb-has-spot')).toBe(true);
    expect(part(host, '[data-id="verdict"]').classList.contains('lg-pb-spot')).toBe(true);

    const saved = instance.getState();
    instance.call('point.clear');
    expect(host.querySelectorAll('.lg-pb-lit, .lg-pb-spot')).toHaveLength(0);
    instance.setState(saved);
    expect(instance.getState()).toEqual(saved);

    instance.call('blocks.load', DIGITS);
    const pendingGroup = instance.call('blocks.group', {
      ...GROUPS_PAYLOAD,
      duration: 5000,
    }) as Promise<void>;
    instance.stop();
    await pendingGroup;
    for (const block of host.querySelectorAll<HTMLElement>('.lg-pb-block')) {
      expect(block.style.opacity).toBe('');
      expect(block.style.transform).toBe('');
    }

    const pendingBundle = instance.call('blocks.bundle', {
      ids: ['odd', 'even'],
      duration: 5000,
      result: { id: 'merged', tex: '-7', tone: 'teal' },
    }) as Promise<void>;
    instance.stop();
    await pendingBundle;
    expect(host.querySelector('[data-id="merged"]')).not.toBeNull();
    expect(host.querySelector('[data-id="odd"]')).toBeNull();
    expect(host.querySelectorAll('.lg-pb-bundling')).toHaveLength(0);

    // Practice mode suppresses Sound.cue calls.
    const cue = vi.spyOn(Sound, 'cue');
    const practice = drawControl('place-blocks', DIGITS, 'bottom');
    await practice.instance.call('blocks.group', GROUPS_PAYLOAD);
    expect(cue).not.toHaveBeenCalled();

    const root = part(host, '.lg-pb');
    instance.fit({ width: 360, height: 60 });
    expect(Number(root.style.getPropertyValue('--lg-pb-k'))).toBeCloseTo(0.68, 2);
    instance.fit(null);
    expect(Number(root.style.getPropertyValue('--lg-pb-k'))).toBe(1);

    await expectToolAtEverySize('place-blocks-bound', () => {
      const shown = drawLectureControl(
        'place-blocks',
        {
          mode: 'bound',
          title: '放缩夹逼',
          bound: {
            low: '1',
            target: 'Q',
            high: '1.9',
            lowNote: '全放大为 $\\frac{1}{10}$',
            highNote: '全缩小为 $\\frac{1}{19}$',
            verdict: '整数部分 $= 1$',
            showLow: true,
            showHigh: true,
            showVerdict: true,
          },
          caption: '$1 < Q < 1.9$，整数部分锁在 $1$',
        },
        'top',
      );
      return shown;
    });
  });
});
