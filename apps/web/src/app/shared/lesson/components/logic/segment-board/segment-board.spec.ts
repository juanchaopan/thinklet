import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { useLogicTools } from '../../../../../../testing/logic-tools';
import { expectToolAtEverySize, part } from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  removeStages,
} from '../../../engine/testing/stage-controls';
import './segment-board';

const LINE_SCENE = {
  kind: 'line' as const,
  title: '五点共线',
  badge: '数线段',
  lineStyle: 'line' as const,
  points: [
    { id: 'A', pos: 0, label: '$A$' },
    { id: 'B', pos: 3, label: '$B$' },
    { id: 'C', pos: 6, label: '$C$' },
    { id: 'D', pos: 10, label: '$D$' },
  ],
  braces: [
    { id: 'ad', from: 0, to: 10, label: '$10$', side: 'bottom' as const, tone: 'blue' as const },
  ],
};

const TICKS_SCENE = {
  kind: 'ticks' as const,
  title: '多刻度容斥去重',
  badge: '等分刻度',
  length: 1,
  groups: [
    { id: 'g6', divisions: 6, label: '$6$ 等分', tone: 'blue' as const },
    { id: 'g10', divisions: 10, label: '$10$ 等分', tone: 'teal' as const },
  ],
};

beforeAll(async () => {
  await useLogicTools('logic/segment-board/segment-board.css');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await removeStages();
});

describe('segment-board', () => {
  it('renders line mode with count, divide, and keepGhosts overlays, handles segment.tap and axe', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const control = drawLectureControl('segment-board', LINE_SCENE, 'top');
    const { host, instance } = control;

    await userEvent.click(part(host, '.lg-sb-chip[data-id="B"]'));
    expect(control.events).toEqual([{ name: 'segment.tap', id: 'B' }]);
    expect(cue).toHaveBeenCalledWith('tick');

    await instance.call('segment.count', {
      pointIds: ['A', 'B', 'C', 'D'],
      duration: 30,
      finalReadout: '共 $6$ 条',
    });
    expect(host.querySelectorAll('.lg-sb-count-arc')).toHaveLength(6);
    expect(part(host, '.lg-sb-readout').textContent).toContain('6');

    await instance.call('segment.divide', {
      duration: 30,
      from: 0,
      to: 10,
      unitVar: 'x',
      parts: [
        { id: 'seg1', ratio: 1, label: '$x$', tone: 'amber' },
        { id: 'seg2', ratio: 4, label: '$4x$', tone: 'good' },
      ],
      totalBrace: { id: 'tot', label: '$5x=10$', side: 'bottom', tone: 'ink' },
    });
    expect(host.querySelectorAll('.lg-sb-subbar')).toHaveLength(2);
    expect(host.querySelector('.lg-sb-chip[data-id="tot"]')).not.toBeNull();

    await instance.call('segment.ghost', {
      duration: 30,
      fromPos: 6,
      toPos: 12,
      ghosts: [
        {
          id: 'g1',
          pos: 12,
          label: '$E_1$',
          tone: 'teal',
          spanFrom: 10,
          spanTo: 12,
          braceFrom: 10,
          braceTo: 12,
          braceLabel: '$2$',
          midPos: 11,
          midLabel: '$M$',
        },
      ],
    });
    await instance.call(
      'segment.ghost',
      {
        keepGhosts: true,
        ghosts: [{ id: 'g2', pos: 8, label: '$E_2$', tone: 'amber', side: 'bottom' }],
      },
      { hurry: true },
    );
    expect(host.querySelector('.lg-sb-chip[data-id="g1"]')).not.toBeNull();
    expect(host.querySelector('.lg-sb-chip[data-id="g2"]')).not.toBeNull();
    expect((instance.call('positions.rect', 'g2') as TeachRect | null)?.width).toBeGreaterThan(0);
    expect(instance.call('positions.rect', 'missing')).toBeNull();
    expect(() => instance.call('unknown.cmd')).toThrow('segment-board: unknown.cmd');
    await expectNoAxeViolations(host);
  });

  it('unfolds polyline and ropeFold modes and overlays ticks with deduplication halos passing axe', async () => {
    const { host, instance } = drawLectureControl('segment-board', LINE_SCENE, 'top');

    await instance.call('segment.unfold', {
      kind: 'polyline',
      duration: 30,
      segments: [
        { id: 'arm1', length: 7, angleDeg: -30, label: '$7$', tone: 'blue' },
        { id: 'arm2', length: 5, angleDeg: 20, label: '$5$', tone: 'amber' },
      ],
      vertices: [
        { id: 'vP', label: '$P$' },
        { id: 'vQ', label: '$Q$' },
        { id: 'vR', label: '$R$' },
      ],
      markers: [
        { id: 'mMid', dist: 6, label: '$M$', kind: 'mid', tone: 'good' },
        { id: 'mLamp', dist: 9, label: '灯', kind: 'lamp', tone: 'amber' },
      ],
      straightBraces: [
        { id: 'sb1', fromDist: 0, toDist: 6, label: '$6$', side: 'bottom', tone: 'good' },
      ],
    });
    expect(host.querySelectorAll('.lg-sb-poly-seg')).toHaveLength(2);
    expect(host.querySelector('.lg-sb-chip[data-id="sb1"]')).not.toBeNull();
    await expectNoAxeViolations(host);

    await instance.call(
      'segment.unfold',
      {
        kind: 'ropeFold',
        unit: 'cm',
        upperLen: 12,
        lowerLen: 12,
        foldEnd: 'right',
        cutAt: 5,
      },
      { hurry: true },
    );
    expect(host.querySelector('.lg-sb-chip[data-id="piece-merged"]')).not.toBeNull();
    expect(host.querySelector('.lg-sb-chip[data-id="fold-crease"]')).not.toBeNull();
    await expectNoAxeViolations(host);

    instance.call('segment.set', {
      kind: 'ropeFold',
      upperLen: 10,
      lowerLen: 12,
      foldEnd: 'left',
      cutFromFold: 4,
      unfolded: false,
    });
    expect(host.querySelector('.lg-sb-scissors-blade')).not.toBeNull();

    await instance.call('segment.overlay', { ...TICKS_SCENE, duration: 30 });
    expect(host.querySelector('.lg-sb-overlap-halo')).not.toBeNull();
    expect(host.querySelector('.lg-sb-chip[data-id="overlap-1-2"]')).not.toBeNull();
    await expectNoAxeViolations(host);
  });

  it('handles point.*, stop() mid-animation, state roundtrip, fit() and practice mode silence', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const practice = drawControl('segment-board', LINE_SCENE, 'top');
    const { host, instance } = practice;

    expect(part(host, '.lg-sb').dataset['mode']).toBe('practice');
    await userEvent.click(part(host, '.lg-sb-chip[data-id="B"]'));
    expect(practice.events).toEqual([]);
    expect(cue).not.toHaveBeenCalled();

    instance.call('point.highlight', ['B']);
    expect(part(host, '.lg-sb-chip[data-id="B"]').dataset['highlighted']).toBe('true');
    instance.call('point.spotlight', ['A']);
    expect(part(host, '.lg-sb-chip[data-id="B"]').dataset['dimmed']).toBe('true');

    const saved = instance.getState();
    instance.call('point.clear');
    expect(part(host, '.lg-sb-chip[data-id="B"]').dataset['dimmed']).toBeUndefined();
    instance.setState(saved);
    expect(instance.getState()).toEqual(saved);

    const root = part(host, '.lg-sb');
    const pending = instance.call('segment.count', {
      pointIds: ['A', 'B', 'C', 'D'],
      duration: 5000,
    }) as Promise<void>;
    expect(root.dataset['animating']).toBe('true');
    instance.stop();
    await pending;
    expect(root.dataset['animating']).toBeUndefined();
    expect(cue).not.toHaveBeenCalled();

    instance.fit({ width: 360, height: 60 });
    expect(Number(root.style.getPropertyValue('--lg-sb-k'))).toBeCloseTo(0.65, 2);
    instance.fit(null);
    expect(Number(root.style.getPropertyValue('--lg-sb-k'))).toBe(1);
  });

  it('preserves loaded polyline segments on partial unfold, preserves stagger: false across state roundtrip, and merges nested ticks/rope over top-level fields', async () => {
    const cueSpy = vi.spyOn(Sound, 'cue');
    const { host, instance } = drawLectureControl(
      'segment-board',
      {
        kind: 'polyline',
        stagger: false,
        segments: [
          { id: 'arm1', length: 6, angleDeg: -30, label: '$6$', tone: 'blue' },
          { id: 'arm2', length: 4, angleDeg: 25, label: '$4$', tone: 'amber' },
        ],
        vertices: [
          { id: 'vA', label: '$A$' },
          { id: 'vB', label: '$B$' },
          { id: 'vC', label: '$C$' },
        ],
      },
      'top',
    );
    const snap = instance.getState() as { staggerUnfold: boolean };
    expect(snap.staggerUnfold).toBe(false);
    instance.setState(snap);
    expect((instance.getState() as { staggerUnfold: boolean }).staggerUnfold).toBe(false);

    // Partial unfold override preserves loaded segments and stays silent under hurry: true.
    await instance.call('segment.unfold', { kind: 'polyline', to: 1 }, { hurry: true });
    expect(host.querySelectorAll('.lg-sb-poly-seg')).toHaveLength(2);
    expect(cueSpy).not.toHaveBeenCalled();

    // Mixed top-level and nested ticks fields merge instead of discarding top-level groups.
    instance.call('segment.load', {
      kind: 'ticks',
      groups: [
        { id: 'g4', divisions: 4, label: '$4$等分', tone: 'blue' },
        { id: 'g6', divisions: 6, label: '$6$等分', tone: 'teal' },
      ],
      ticks: { length: 12 },
    });
    expect(host.querySelector('.lg-sb-chip[data-id="g4"]')).not.toBeNull();
    expect(host.querySelector('.lg-sb-chip[data-id="end-1"]')?.textContent).toContain('12');

    // Mixed top-level and nested rope fields merge cleanly.
    instance.call('segment.load', {
      kind: 'ropeFold',
      upperLen: 14,
      lowerLen: 14,
      rope: { cutAt: 6, unfolded: true },
    });
    const ropeState = instance.getState() as {
      rope: { upperLen: number; lowerLen: number; cutAt: number };
    };
    expect(ropeState.rope.upperLen).toBe(14);
    expect(ropeState.rope.cutAt).toBe(6);
  });

  it('matches screenshot baselines across viewport sizes', async () => {
    await expectToolAtEverySize('segment-board-ticks', () => {
      const shown = drawLectureControl('segment-board', TICKS_SCENE, 'top');
      shown.instance.call('segment.overlay', { ...TICKS_SCENE }, { hurry: true });
      return shown;
    });
  });
});
