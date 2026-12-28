import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { useLogicTools } from '../../../../../../testing/logic-tools';
import { expectToolAtEverySize, part } from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  removeStages,
} from '../../../engine/testing/stage-controls';
import './relation-table';

const AGE_TABLE = {
  title: '年龄推移表',
  badge: '同增同减',
  cornerLabel: '人物',
  columns: [
    { id: 'now', label: '今年', tone: 'blue' },
    { id: 'later', label: '$x$ 年后', tone: 'teal', hidden: true },
  ],
  rows: [
    {
      id: 'mom',
      label: '妈妈',
      tone: 'blue',
      cells: {
        now: { tex: '36' },
        later: { tex: '36 + x', hidden: true },
      },
    },
    {
      id: 'kid',
      label: '乐乐',
      tone: 'teal',
      cells: {
        now: { tex: '8', hidden: true },
        later: { tex: '8 + x', hidden: true },
      },
    },
  ],
  caption: '找出年龄差不变的等量关系',
};

const WORK_TABLE = {
  title: '分段工程进度表',
  badge: '工程问题',
  cornerLabel: '阶段',
  columns: [
    { id: 'rate', label: '工作效率' },
    { id: 'time', label: '时间' },
    { id: 'work', label: '工作量', tone: 'green' },
  ],
  rows: [
    {
      id: 'p1',
      label: '甲独做',
      tone: 'blue',
      barSegmentId: 'seg1',
      cells: {
        rate: { tex: '\\frac{1}{10}' },
        time: { tex: '2\\text{ 天}' },
        work: { tex: '\\frac{1}{5}' },
      },
    },
    {
      id: 'p2',
      label: '甲乙合作',
      tone: 'teal',
      barSegmentId: 'seg2',
      cells: {
        rate: { tex: '\\frac{1}{10}+\\frac{1}{15}' },
        time: { tex: 'x\\text{ 天}' },
        work: { tex: '\\frac{1}{6}x' },
      },
    },
  ],
  bar: {
    title: '工程总量进度条',
    totalLabel: '总量 $= 1$',
    segments: [
      {
        id: 'seg1',
        rowId: 'p1',
        label: '甲独做',
        formula: '$\\frac{1}{5}$',
        ratio: 0.25,
        tone: 'blue',
      },
      {
        id: 'seg2',
        rowId: 'p2',
        label: '合作',
        formula: '$\\frac{1}{6}x$',
        ratio: 0.75,
        tone: 'teal',
      },
    ],
  },
  caption: '两段工作量相加等于总工程量 $1$',
};

beforeAll(async () => {
  await useLogicTools('logic/relation-table/relation-table.css');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await removeStages();
});

describe('relation-table', () => {
  it('supports table.reveal, table.shift, table.link with append: true, table.tap and passes axe', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const control = drawLectureControl('relation-table', AGE_TABLE, 'top');
    const { host, instance } = control;

    // Hidden cell shows placeholder initially; reveal unveils it.
    expect(part(host, '[data-cell-key="kid:now"]').classList.contains('lg-rt-cell-hidden')).toBe(
      true,
    );
    await instance.call('table.reveal', { cells: ['kid:now'] }, { hurry: true });
    expect(part(host, '[data-cell-key="kid:now"]').classList.contains('lg-rt-cell-hidden')).toBe(
      false,
    );

    // Shift reveals the target column and populates shifted cells.
    await instance.call(
      'table.shift',
      {
        fromCol: 'now',
        toCol: 'later',
        badge: '$+x$',
        updates: { mom: { tex: '36 + x' }, kid: { tex: '8 + x' } },
      },
      { hurry: true },
    );
    expect(host.querySelector('[data-col-id="later"]')).not.toBeNull();
    expect(part(host, '[data-cell-key="mom:later"]').textContent).toContain('36');

    // First link + append second link preserves both link pills and SVG groups.
    await instance.call(
      'table.link',
      {
        links: [
          {
            id: 'ratio-link',
            from: 'mom:later',
            to: 'kid:later',
            label: '$\\times 3$',
            kind: 'ratio',
            tone: 'amber',
          },
        ],
      },
      { hurry: true },
    );
    await instance.call(
      'table.link',
      {
        append: true,
        links: [
          {
            id: 'diff-link',
            from: 'mom:now',
            to: 'kid:now',
            label: '差 $= 28$',
            kind: 'diff',
            tone: 'blue',
          },
        ],
      },
      { hurry: true },
    );
    expect(host.querySelectorAll('.lg-rt-link-pill')).toHaveLength(2);
    expect(host.querySelector('[data-link-id="ratio-link"]')).not.toBeNull();
    expect(host.querySelector('[data-link-id="diff-link"]')).not.toBeNull();

    // Tap emits table.tap with id and kind, playing cue in lecture mode.
    await userEvent.click(part(host, '[data-cell-key="mom:now"]'));
    expect(control.events).toEqual([{ name: 'table.tap', id: 'mom:now', kind: 'cell' }]);
    expect(cue).toHaveBeenCalledWith('tick');

    expect(
      (instance.call('positions.rect', 'mom:later') as TeachRect | null)?.width,
    ).toBeGreaterThan(0);
    expect(
      (instance.call('positions.rect', 'ratio-link') as TeachRect | null)?.width,
    ).toBeGreaterThan(0);
    expect(instance.call('positions.rect', 'missing')).toBeNull();
    expect(() => instance.call('table.unknown')).toThrow('relation-table: table.unknown');

    await expectNoAxeViolations(host);

    // table.clear clears links while preserving table data.
    instance.call('table.clear', {});
    expect(host.querySelectorAll('.lg-rt-link-pill')).toHaveLength(0);
  });

  it('keeps shift FX paths and flying pills mounted during animation and handles overlapping reveal to link', async () => {
    const { host, instance } = drawLectureControl('relation-table', AGE_TABLE, 'top');

    // Non-hurry table.shift mounts FX paths, flying pills, and lg-rt-animating during the animation.
    const shiftDone = instance.call('table.shift', {
      fromCol: 'now',
      toCol: 'later',
      badge: '$+x$',
      duration: 320,
      updates: { mom: { tex: '36 + x' }, kid: { tex: '8 + x' } },
    }) as Promise<void>;
    expect(part(host, '.lg-rt').classList.contains('lg-rt-animating')).toBe(true);
    expect(host.querySelectorAll('.lg-rt-fx-svg path').length).toBeGreaterThanOrEqual(2);
    expect(host.querySelectorAll('.lg-rt-fx .lg-rt-fly-pill')).toHaveLength(2);
    await shiftDone;
    expect(part(host, '.lg-rt').classList.contains('lg-rt-animating')).toBe(false);
    expect(host.querySelectorAll('.lg-rt-fx .lg-rt-fly-pill')).toHaveLength(0);

    // Overlapping table.reveal -> table.link settles reveal first and animates link paths cleanly.
    const revealDone = instance.call('table.reveal', {
      cells: ['kid:now'],
      duration: 2000,
    }) as Promise<void>;
    const linkDone = instance.call('table.link', {
      duration: 240,
      links: [
        {
          id: 'overlap-link',
          from: 'mom:later',
          to: 'kid:later',
          label: '差 $= 28$',
          kind: 'diff',
          tone: 'amber',
        },
      ],
    }) as Promise<void>;
    await revealDone;
    const linkPath = host.querySelector<SVGPathElement>('[data-link-id="overlap-link"] path');
    expect(linkPath).not.toBeNull();
    expect(linkPath?.style.strokeDashoffset).not.toBe('');
    await linkDone;
    expect(linkPath?.style.strokeDashoffset).toBe('');
    expect(host.querySelector('[data-link-id="overlap-link"].lg-rt-link-pill')).not.toBeNull();
  });

  it('fills segmented progress bar with summary brace (no legend strip) and passes axe', async () => {
    const control = drawLectureControl('relation-table', WORK_TABLE, 'top');
    const { host, instance } = control;

    await instance.call('table.progress', { segmentIds: ['seg1'] }, { hurry: true });
    expect(part(host, '[data-seg-id="seg1"]').classList.contains('lg-rt-seg-filled')).toBe(true);
    expect(part(host, '[data-row-id="p1"]').classList.contains('lg-rt-hi')).toBe(true);

    await instance.call(
      'table.progress',
      {
        segmentIds: ['seg2'],
        summary: '$\\frac{1}{5} + \\frac{1}{6}x = 1$',
      },
      { hurry: true },
    );
    expect(part(host, '[data-seg-id="seg2"]').classList.contains('lg-rt-seg-filled')).toBe(true);
    expect(host.querySelector('.lg-rt-summary-pill')).not.toBeNull();
    expect(host.querySelector('.lg-rt-bar-legend')).toBeNull();
    expect((instance.call('positions.rect', 'bar') as TeachRect | null)?.width).toBeGreaterThan(0);
    expect((instance.call('positions.rect', 'seg2') as TeachRect | null)?.width).toBeGreaterThan(0);
    expect((instance.call('positions.rect', 'summary') as TeachRect | null)?.width).toBeGreaterThan(
      0,
    );

    await userEvent.click(part(host, '[data-seg-id="seg1"]'));
    expect(control.events).toEqual([{ name: 'table.tap', id: 'seg1', kind: 'segment' }]);

    await expectNoAxeViolations(host);
  });

  it('handles table.set, point.*, stop(), state roundtrip, fit() and practice-mode mute', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const practice = drawControl('relation-table', AGE_TABLE, 'top');
    const { host, instance } = practice;

    await userEvent.click(part(host, '[data-row-id="mom"]'));
    expect(practice.events).toEqual([{ name: 'table.tap', id: 'mom', kind: 'row' }]);
    expect(cue).not.toHaveBeenCalled();

    instance.call('point.highlight', ['mom']);
    expect(part(host, '[data-row-id="mom"]').classList.contains('lg-rt-hi')).toBe(true);
    instance.call('point.spotlight', { ids: ['kid'] });
    expect(part(host, '[data-row-id="mom"]').classList.contains('lg-rt-dim')).toBe(true);

    const saved = instance.getState();
    instance.call('point.clear');
    expect(part(host, '[data-row-id="mom"]').classList.contains('lg-rt-dim')).toBe(false);
    instance.setState(saved);
    expect(instance.getState()).toEqual(saved);

    instance.call('table.set', WORK_TABLE);
    expect(host.querySelector('[data-seg-id="seg1"]')).not.toBeNull();

    // Active progress animation settles cleanly when stop() is called.
    const pending = instance.call('table.progress', {
      segmentIds: ['seg1'],
      duration: 5000,
    }) as Promise<void>;
    instance.stop();
    await pending;

    const root = part(host, '.lg-rt');
    instance.fit({ width: 360, height: 60 });
    expect(Number(root.style.getPropertyValue('--lg-rt-k'))).toBeCloseTo(0.68, 2);
    instance.fit(null);
    expect(Number(root.style.getPropertyValue('--lg-rt-k'))).toBe(1);
  });

  it('matches screenshot baselines across viewport sizes', async () => {
    await expectToolAtEverySize('relation-table-work', () => {
      const shown = drawLectureControl('relation-table', WORK_TABLE, 'top');
      shown.instance.call(
        'table.progress',
        {
          segmentIds: ['seg1', 'seg2'],
          summary: '$\\frac{1}{5} + \\frac{1}{6}x = 1$',
        },
        { hurry: true },
      );
      return shown;
    });
  });
});
