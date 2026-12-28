import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { useLogicTools } from '../../../../../../testing/logic-tools';
import { expectToolAtEverySize, part } from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  removeStages,
} from '../../../engine/testing/stage-controls';
import './geo-motion';

const ANGLE_SCENE = {
  kind: 'angle' as const,
  title: '双解射线角',
  badge: '射线扫动',
  vertex: { x: 250, y: 218, label: 'O' },
  rays: [
    { id: 'OA', deg: 0, label: '$OA$', tone: 'ink', fixed: true },
    { id: 'OB', deg: 60, label: '$OB$', tone: 'blue' },
  ],
};

const LOOP_TRACK = {
  kind: 'track' as const,
  title: '环形跑道追及',
  badge: '同向追及',
  shape: 'loop' as const,
  length: 400,
  unit: 'm',
  timeUnit: 's',
  movers: [
    { id: 'fast', label: '快艇', startPos: 0, speed: 8, tone: 'blue' },
    { id: 'slow', label: '慢船', startPos: 120, speed: 5, tone: 'amber' },
  ],
  tStart: 0,
  tEnd: 40,
  freezes: [{ id: 'f1', t: 40, label: '追上 · $t=40\\text{ s}$', tone: 'good' }],
};

beforeAll(async () => {
  await useLogicTools('logic/geo-motion/geo-motion.css');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await removeStages();
});

describe('geo-motion', () => {
  it('renders angle mode, sweeps with keepGhosts and fromDeg === toDeg, handles scene.tap and passes axe', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const control = drawLectureControl('geo-motion', ANGLE_SCENE, 'top');
    const { host, instance } = control;

    await userEvent.click(part(host, '.lg-gm-chip[data-id="OB"]'));
    expect(control.events).toEqual([{ name: 'scene.tap', id: 'OB' }]);
    expect(cue).toHaveBeenCalledWith('tick');

    await instance.call('scene.sweep', {
      rayId: 'OB',
      fromDeg: 60,
      toDeg: 110,
      baseDeg: 0,
      duration: 30,
      ghosts: [
        {
          id: 'g1',
          deg: 30,
          label: '$OC_1$',
          tone: 'teal',
          arcFromDeg: 0,
          arcLabel: '$30^\\circ$',
        },
      ],
    });
    expect(host.querySelector('.lg-gm-chip[data-id="g1"]')).not.toBeNull();

    // Second sweep with fromDeg === toDeg and keepGhosts preserves g1 while revealing g2.
    await instance.call('scene.sweep', {
      rayId: 'OB',
      fromDeg: 110,
      toDeg: 110,
      baseDeg: 0,
      duration: 30,
      keepGhosts: true,
      ghosts: [
        {
          id: 'g2',
          deg: 140,
          label: '$OC_2$',
          tone: 'amber',
          arcFromDeg: 110,
          arcLabel: '$30^\\circ$',
        },
      ],
    });
    expect(host.querySelector('.lg-gm-chip[data-id="g1"]')).not.toBeNull();
    expect(host.querySelector('.lg-gm-chip[data-id="g2"]')).not.toBeNull();
    expect((instance.call('positions.rect', 'g2') as TeachRect | null)?.width).toBeGreaterThan(0);
    expect(instance.call('positions.rect', 'missing')).toBeNull();
    expect(() => instance.call('axis.slide')).toThrow('geo-motion: axis.slide');
    await expectNoAxeViolations(host);
  });

  it('runs splice (assemble + equal-edge brace) and compare (accordion foldCompare) passing axe', async () => {
    const { host, instance } = drawLectureControl('geo-motion', ANGLE_SCENE, 'top');

    await instance.call('scene.assemble', {
      title: '拼图等边',
      duration: 30,
      pieces: [
        { id: 'p1', x: 0, y: 0, w: 2, h: 2, label: '$x$', tone: 'blue' },
        { id: 'p2', x: 2, y: 0, w: 3, h: 2, label: '$x+1$', tone: 'teal' },
      ],
    });
    await instance.call('scene.brace', {
      duration: 30,
      braces: [
        { id: 'top', side: 'top', label: '$2x+1$', tone: 'blue', equalGroup: 'h' },
        { id: 'bot', side: 'bottom', label: '$5$', tone: 'amber', equalGroup: 'h' },
      ],
    });
    expect(host.querySelectorAll('.lg-gm-brace-equal')).toHaveLength(2);
    await expectNoAxeViolations(host);

    await instance.call('scene.foldCompare', {
      title: '折绳测井深',
      duration: 30,
      refLen: 6,
      refLabel: '井深',
      unit: '米',
      cases: [
        { id: 'c2', label: '两折', folds: 2, unitExpr: { text: '每折' }, diff: 2, tone: 'blue' },
        {
          id: 'c3',
          label: '三折',
          folds: 3,
          unitExpr: { tex: '\\frac{x}{3}' },
          diff: -1,
          tone: 'teal',
        },
      ],
      showBracket: true,
    });
    expect(host.querySelectorAll('.lg-gm-rope-strand')).toHaveLength(2);
    expect(host.querySelector('.lg-gm-overhang-glow')).not.toBeNull();
    expect(host.querySelector('.lg-gm-deficit-box')).not.toBeNull();
    expect(host.querySelector('.lg-gm-chip[data-id="gap-bracket"]')).not.toBeNull();
    const c3Chip = part(host, '.lg-gm-chip[data-id="c3"]');
    expect(c3Chip.textContent).not.toContain('[object Object]');
    expect(c3Chip.querySelector('.katex')).not.toBeNull();
    expect(part(host, '.lg-gm-chip[data-id="c2"]').textContent).toContain('每折');
    await expectNoAxeViolations(host);
  });

  it('runs straight river track & loop track with capsule mover badges, hideClock and keepFreezes', async () => {
    const { host, instance } = drawLectureControl(
      'geo-motion',
      {
        kind: 'track',
        title: '流水行船',
        shape: 'line',
        length: 200,
        unit: 'km',
        timeUnit: 'h',
        current: { dir: 1, label: '水流' },
        markers: [{ pos: 100, label: '中点' }],
        movers: [
          { id: 'boat', label: '慢船', startPos: 0, speed: 20, tone: 'blue' },
          { id: 'jet', label: '快艇', startPos: 200, speed: -30, tone: 'amber' },
        ],
        tStart: 0,
        tEnd: 4,
      },
      'top',
    );

    // Multi-char labels render rounded capsule <rect class="lg-gm-mover-body"> rather than circles.
    expect(host.querySelectorAll('rect.lg-gm-mover-body')).toHaveLength(2);
    expect(host.querySelector('.lg-gm-river-bed')).not.toBeNull();

    await instance.call('scene.run', {
      duration: 30,
      tStart: 0,
      tEnd: 2,
      hideClock: true,
      readout: '阶段一',
      freezes: [{ id: 'f1', t: 2, label: '第 1 定格', tone: 'amber' }],
    });
    expect(part(host, '.lg-gm-readout').textContent).toBe('阶段一');
    expect(host.querySelector('.lg-gm-chip[data-id="f1"]')).not.toBeNull();

    await instance.call(
      'scene.run',
      {
        keepFreezes: true,
        tStart: 2,
        tEnd: 4,
        freezes: [{ id: 'f2', t: 4, label: '相遇', tone: 'good' }],
      },
      { hurry: true },
    );
    expect(host.querySelector('.lg-gm-chip[data-id="f1"]')).not.toBeNull();
    expect(host.querySelector('.lg-gm-chip[data-id="f2"]')).not.toBeNull();
    await expectNoAxeViolations(host);

    // Oval loop track via scene.set.
    instance.call('scene.set', LOOP_TRACK);
    await instance.call('scene.run', { duration: 30, tStart: 0, tEnd: 40 });
    expect(host.querySelector('.lg-gm-chip[data-id="f1"]')).not.toBeNull();
    await expectNoAxeViolations(host);
  });

  it('handles point.*, stop(), state roundtrip, fit() and practice mute', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const practice = drawControl('geo-motion', ANGLE_SCENE, 'top');
    const { host, instance } = practice;

    await userEvent.click(part(host, '.lg-gm-chip[data-id="OB"]'));
    expect(practice.events).toEqual([{ name: 'scene.tap', id: 'OB' }]);
    expect(cue).not.toHaveBeenCalled();

    instance.call('point.highlight', ['OB']);
    expect(part(host, '.lg-gm-chip[data-id="OB"]').dataset['highlighted']).toBe('true');
    instance.call('point.spotlight', ['OA']);
    expect(part(host, '.lg-gm-chip[data-id="OB"]').dataset['dimmed']).toBe('true');

    const saved = instance.getState();
    instance.call('point.clear');
    expect(part(host, '.lg-gm-chip[data-id="OB"]').dataset['dimmed']).toBeUndefined();
    instance.setState(saved);
    expect(instance.getState()).toEqual(saved);

    const pending = instance.call('scene.sweep', {
      rayId: 'OB',
      fromDeg: 60,
      toDeg: 150,
      duration: 5000,
    }) as Promise<void>;
    instance.stop();
    await pending;

    const root = part(host, '.lg-gm');
    instance.fit({ width: 360, height: 60 });
    expect(Number(root.style.getPropertyValue('--lg-gm-k'))).toBeCloseTo(0.65, 2);
    instance.fit(null);
    expect(Number(root.style.getPropertyValue('--lg-gm-k'))).toBe(1);
  });

  it('matches screenshot baselines across viewport sizes', async () => {
    await expectToolAtEverySize('geo-motion-track', () => {
      const shown = drawLectureControl('geo-motion', LOOP_TRACK, 'top');
      shown.instance.call('scene.run', { tStart: 0, tEnd: 40 }, { hurry: true });
      return shown;
    });
  });
});
