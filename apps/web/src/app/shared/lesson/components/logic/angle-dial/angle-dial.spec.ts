import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { useLogicTools } from '../../../../../../testing/logic-tools';
import { expectToolAtEverySize, part } from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  removeStages,
} from '../../../engine/testing/stage-controls';
import './angle-dial';

const RAYS_SCENE = {
  kind: 'rays' as const,
  title: '双角平分线旋转',
  badge: '不变角',
  protractor: 'semi' as const,
  rays: [
    { id: 'OA', deg: 0, label: '$OA$', tone: 'ink' as const, fixed: true },
    { id: 'OC', deg: 180, label: '$OC$', tone: 'ink' as const, fixed: true },
    {
      id: 'OB',
      deg: 50,
      startDeg: 50,
      omega: 15,
      bounds: [20, 160] as const,
      label: '$OB$',
      tone: 'blue' as const,
    },
  ],
  bisectors: [
    { id: 'OM', fromRay: 'OA', toRay: 'OB', ratio: 0.5, label: '$OM$', tone: 'teal' as const },
    { id: 'ON', fromRay: 'OB', toRay: 'OC', ratio: 0.5, label: '$ON$', tone: 'amber' as const },
  ],
  angles: [
    {
      id: 'ang-mon',
      fromRay: 'OM',
      toRay: 'ON',
      radius: 62,
      label: '$90^\\circ$',
      tone: 'good' as const,
    },
  ],
};

const CLOCK_SCENE = {
  kind: 'clock' as const,
  title: '时钟追及定格',
  badge: '时钟角',
  timeMin: 240,
  showSpeeds: true,
  freezes: [
    { id: 'f-pre', atMin: 245.45, label: '追前 $90^\\circ$', tone: 'teal' as const },
    { id: 'f-post', atMin: 278.18, label: '追后 $90^\\circ$', tone: 'amber' as const },
  ],
};

beforeAll(async () => {
  await useLogicTools('logic/angle-dial/angle-dial.css');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await removeStages();
});

describe('angle-dial', () => {
  it('renders rays mode with bounds bounce, bisectors, freezes, ghosts, angle highlights and axe', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const control = drawLectureControl('angle-dial', RAYS_SCENE, 'top');
    const { host, instance } = control;

    await userEvent.click(part(host, '.lg-ad-chip[data-id="OB"]'));
    expect(control.events).toEqual([{ name: 'dial.tap', id: 'OB' }]);
    expect(cue).toHaveBeenCalledWith('tick');
    expect(host.querySelectorAll('.lg-ad-bound-wall')).toHaveLength(2);

    await instance.call('dial.rotate', {
      tStart: 0,
      tEnd: 10,
      duration: 30,
      showTimer: true,
      freezes: [{ id: 'fr1', t: 5, rayIds: ['OB'], label: '$t=5\\text{ s}$', tone: 'amber' }],
    });
    expect(host.querySelector('.lg-ad-chip[data-id="fr1"]')).not.toBeNull();
    expect(part(host, '.lg-ad-readout').textContent).toContain('10');

    await instance.call('dial.ghost', {
      duration: 30,
      ghosts: [
        {
          id: 'g1',
          deg: 120,
          label: '$OD$',
          tone: 'teal',
          arcFromDeg: 0,
          arcLabel: '$120^\\circ$',
        },
      ],
    });
    expect(host.querySelector('.lg-ad-chip[data-id="g1"]')).not.toBeNull();

    await instance.call(
      'dial.angle',
      {
        keepAngles: true,
        angles: [
          {
            id: 'ang-extra',
            fromDeg: 0,
            toDeg: 50,
            radius: 44,
            label: '$50^\\circ$',
            tone: 'blue',
          },
        ],
      },
      { hurry: true },
    );
    expect(host.querySelector('.lg-ad-chip[data-id="ang-mon"]')).not.toBeNull();
    expect(host.querySelector('.lg-ad-chip[data-id="ang-extra"]')).not.toBeNull();
    expect((instance.call('positions.rect', 'g1') as TeachRect | null)?.width).toBeGreaterThan(0);
    expect(instance.call('positions.rect', 'missing')).toBeNull();
    expect(() => instance.call('unknown.cmd')).toThrow('angle-dial: unknown.cmd');
    await expectNoAxeViolations(host);
  });

  it('runs dms borrow/carry/convert/compute, compass, clock and setSquare modes passing axe', async () => {
    const { host, instance } = drawLectureControl('angle-dial', RAYS_SCENE, 'top');

    // DMS borrow + compute + decimal conversion
    await instance.call('dial.dmsStep', {
      dmsMode: 'op',
      operator: '-',
      rows: [
        { id: 'top', deg: 75, min: 10, sec: 0, tone: 'blue' },
        { id: 'sub', deg: 28, min: 40, sec: 0, tone: 'amber' },
      ],
      action: 'borrow',
      rowIndex: 0,
      from: 'deg',
      to: 'min',
      duration: 30,
    });
    await instance.call('dial.dmsStep', { action: 'compute', duration: 30 });
    expect(host.querySelector('[data-id="res-deg"]')).not.toBeNull();
    await expectNoAxeViolations(host);

    await instance.call('dial.dmsStep', { action: 'toDms', decimal: 38.45, duration: 30 });
    expect(host.querySelector('.lg-ad-chip[data-id="dms-decimal-chip"]')).not.toBeNull();

    // Compass bearing mode
    await instance.call('dial.rotate', {
      kind: 'compass',
      duration: 30,
      vectors: [
        { id: 'v1', from: 'N', toward: 'W', deg: 40, label: '$OP$', tone: 'blue' },
        { id: 'v2', from: 'S', toward: 'W', deg: 20, label: '$OQ$', tone: 'amber' },
      ],
      angles: [
        {
          id: 'poq',
          fromVector: 'v1',
          toVector: 'v2',
          radius: 54,
          label: '$120^\\circ$',
          tone: 'good',
        },
      ],
    });
    expect(host.querySelector('.lg-ad-chip[data-id="dir-N"]')).not.toBeNull();
    expect(host.querySelector('.lg-ad-chip[data-id="poq"]')).not.toBeNull();
    await expectNoAxeViolations(host);

    // Clock mode
    instance.call('dial.load', CLOCK_SCENE);
    await instance.call('dial.rotate', {
      fromMin: 240,
      toMin: 280,
      showClockReadout: true,
      duration: 30,
    });
    expect(host.querySelector('.lg-ad-chip[data-id="f-pre"]')).not.toBeNull();
    expect(host.querySelector('.lg-ad-chip[data-id="f-post"]')).not.toBeNull();
    await expectNoAxeViolations(host);

    // SetSquare mode
    await instance.call(
      'dial.rotate',
      {
        kind: 'setSquare',
        squares: [
          { id: 'sq1', variant: '45-45-90', corner: 90, deg: 10, label: '板 1', tone: 'blue' },
          { id: 'sq2', variant: '30-60-90', corner: 90, deg: 40, label: '板 2', tone: 'teal' },
        ],
        angles: [
          { id: 'ov', role: 'overlap', radius: 50, label: '${deg}^\\circ$', tone: 'amber' },
          { id: 'tot', role: 'total', radius: 90, label: '${deg}^\\circ$', tone: 'good' },
        ],
        squareId: 'sq2',
        fromDeg: 40,
        toDeg: 70,
      },
      { hurry: true },
    );
    expect(host.querySelectorAll('.lg-ad-setsquare-body')).toHaveLength(2);
    expect(host.querySelector('.lg-ad-chip[data-id="ov"]')).not.toBeNull();
    await expectNoAxeViolations(host);
  });

  it('handles point.*, stop() mid-animation, state roundtrip, fit() and practice mode silence', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const practice = drawControl('angle-dial', RAYS_SCENE, 'top');
    const { host, instance } = practice;

    expect(part(host, '.lg-ad').dataset['mode']).toBe('practice');
    await userEvent.click(part(host, '.lg-ad-chip[data-id="OB"]'));
    expect(practice.events).toEqual([{ name: 'dial.tap', id: 'OB' }]);
    expect(cue).not.toHaveBeenCalled();

    instance.call('point.highlight', ['OB']);
    expect(part(host, '.lg-ad-chip[data-id="OB"]').dataset['highlighted']).toBe('true');
    instance.call('point.spotlight', ['OA']);
    expect(part(host, '.lg-ad-chip[data-id="OB"]').dataset['dimmed']).toBe('true');

    const saved = instance.getState();
    instance.call('point.clear');
    expect(part(host, '.lg-ad-chip[data-id="OB"]').dataset['dimmed']).toBeUndefined();
    instance.setState(saved);
    expect(instance.getState()).toEqual(saved);

    const dialRoot = part(host, '.lg-ad');
    const inFlight = instance.call('dial.rotate', {
      rayId: 'OB',
      fromDeg: 50,
      toDeg: 130,
      duration: 4500,
    }) as Promise<void>;
    expect(dialRoot.dataset['animating']).toBe('true');
    instance.stop();
    await inFlight;
    expect(dialRoot.dataset['animating']).toBeUndefined();
    expect(cue).not.toHaveBeenCalled();

    instance.fit({ width: 320, height: 55 });
    expect(Number(dialRoot.style.getPropertyValue('--lg-ad-k'))).toBeCloseTo(0.65, 2);
    instance.fit(null);
    expect(dialRoot.style.getPropertyValue('--lg-ad-k')).toBe('1');
  });

  it('handles toDec from loaded rows, consistent toDms badges, 350deg-10deg short bisectors, clock rounding edge cases, and clearing dmsActiveAnim on stop()', async () => {
    const { host, instance } = drawLectureControl(
      'angle-dial',
      {
        kind: 'dms',
        dmsMode: 'convert',
        rows: [{ id: 'r0', deg: 38, min: 7, sec: 30, tone: 'blue' }],
      },
      'top',
    );
    await instance.call('dial.dmsStep', { action: 'toDec' }, { hurry: true });
    expect(part(host, '.lg-ad-chip[data-id="dms-decimal-chip"]').textContent).toContain('38.125');

    // Mid-flight toDms from 38.125 displays arithmetically consistent fly pill (0.125 x 60' = 7.5') and clears on stop().
    const running = instance.call('dial.dmsStep', {
      action: 'toDms',
      decimal: 38.125,
      duration: 500,
    }) as Promise<void>;
    await new Promise<void>((resolve) => setTimeout(resolve, 60));
    const fly = host.querySelector('.lg-ad-chip[data-id="dms-fly-pill"]');
    if (fly !== null) {
      expect(fly.textContent).toContain('0.125');
      expect(fly.textContent).toContain('7.5');
      expect(fly.textContent).not.toContain('0.13');
    }
    instance.stop();
    await running;
    expect(host.querySelector('.lg-ad-chip[data-id="dms-fly-pill"]')).toBeNull();

    // Short-mode bisector crossing 0deg/360deg (350deg to 10deg) draws minor arcs and places ticks on the +x side (around 5deg), not 185deg.
    instance.call('dial.load', {
      kind: 'rays',
      protractor: 'full',
      rays: [
        { id: 'rA', deg: 350, label: '$OA$', tone: 'blue', fixed: true },
        { id: 'rB', deg: 10, label: '$OB$', tone: 'teal', fixed: true },
      ],
      bisectors: [
        { id: 'bis', fromRay: 'rA', toRay: 'rB', ratio: 0.5, mode: 'short', label: '$OM$' },
      ],
    });
    const bisGroup = part(host, '.lg-ad-item[data-id="bis"]');
    const arcs = [...bisGroup.querySelectorAll('.lg-ad-arc-dashed')];
    expect(arcs).toHaveLength(2);
    for (const arc of arcs) {
      expect(arc.getAttribute('d')).toContain(' 0 0 ');
    }
    const ticks = [...bisGroup.querySelectorAll('.lg-ad-equal-tick')];
    expect(ticks).toHaveLength(2);
    for (const tick of ticks) {
      const m = /M\s+([\d.]+)/.exec(tick.getAttribute('d') ?? '');
      expect(Number(m?.[1])).toBeGreaterThan(320);
    }

    // Clock time rounding edge cases: 245.96 -> 4:06 and 299.9999999 -> 5:00.
    instance.call('dial.load', CLOCK_SCENE);
    await instance.call(
      'dial.rotate',
      { fromMin: 240, toMin: 245.96, showClockReadout: true },
      { hurry: true },
    );
    expect(part(host, '.lg-ad-readout').textContent).toBe('4:06');
    await instance.call(
      'dial.rotate',
      { fromMin: 240, toMin: 299.9999999, showClockReadout: true },
      { hurry: true },
    );
    expect(part(host, '.lg-ad-readout').textContent).toBe('5:00');
  });

  it('matches screenshot baselines across viewport sizes', async () => {
    await expectToolAtEverySize('angle-dial-clock', () => {
      const shown = drawLectureControl('angle-dial', CLOCK_SCENE, 'top');
      shown.instance.call('dial.rotate', { fromMin: 240, toMin: 280 }, { hurry: true });
      return shown;
    });
  });
});
