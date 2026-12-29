import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { useLogicTools } from '../../../../../../testing/logic-tools';
import { expectToolAtEverySize, part } from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  removeStages,
} from '../../../engine/testing/stage-controls';
import './ratio-model';

const PAIRS_INPUT = {
  kind: 'bars' as const,
  pairs: {
    pairALabel: '比 ①',
    pairBLabel: '比 ②',
    sharedId: 'B',
    sharedLabel: '乙',
    pairA: [
      { id: 'A', label: '甲', parts: 3, tone: 'blue' as const },
      { id: 'B', label: '乙', parts: 4, tone: 'amber' as const },
    ],
    pairB: [
      { id: 'B2', label: '乙', parts: 6, tone: 'amber' as const },
      { id: 'C', label: '丙', parts: 5, tone: 'teal' as const },
    ],
  },
};

const BEAKER_SINGLE_INPUT = {
  kind: 'beaker' as const,
  hidePercent: true,
  soluteName: '糖',
  solventName: '水',
  solutionName: '糖水',
  unit: 'g',
  beakers: [
    { id: 'cup', label: '糖水杯', solute: 24, total: 120, capacity: 220, tone: 'blue' as const },
  ],
};

const BEAKER_MIX_INPUT = {
  kind: 'beaker' as const,
  hidePercent: true,
  soluteName: '盐',
  solventName: '水',
  solutionName: '盐水',
  unit: 'g',
  beakers: [
    { id: 'A', label: 'A 杯', solute: 18, total: 120, capacity: 160, tone: 'blue' as const },
    { id: 'B', label: 'B 杯', solute: 32, total: 80, capacity: 160, tone: 'teal' as const },
    { id: 'mix', label: '混合杯', solute: 0, total: 0, capacity: 240, tone: 'amber' as const },
  ],
};

beforeAll(async () => {
  await useLogicTools('logic/ratio-model/ratio-model.css');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await removeStages();
});

describe('ratio-model', () => {
  it('bridges pair ratios, stamps k tags, scales percent and inverse bars, and passes axe', async () => {
    const cueSpy = vi.spyOn(Sound, 'cue');
    const ctrl = drawLectureControl('ratio-model', PAIRS_INPUT, 'top');
    const { host, instance } = ctrl;

    await userEvent.click(part(host, '.lg-rm-chip[data-id="B"]'));
    expect(ctrl.events).toEqual([{ name: 'ratio.tap', id: 'B' }]);
    expect(cueSpy).toHaveBeenCalledWith('tick');

    await instance.call('ratio.bridge', { duration: 30, finalReadout: '$9:12:10$' });
    expect(host.querySelector('.lg-rm-chip[data-id="ratio-summary"]')?.textContent).toContain('12');
    expect(part(host, '.lg-rm-readout').textContent).toContain('9');

    await instance.call('ratio.tagK', { duration: 30, symbol: 'k', sumLabel: '$31k$' });
    expect(host.querySelector('.lg-rm-chip[data-id="sum"]')?.textContent).toContain('31');

    await instance.call('ratio.scaleBar', {
      mode: 'percent',
      duration: 30,
      unitLabel: '$100\\%$',
      deltaPercent: 25,
    });
    expect(host.querySelector('.lg-rm-chip[data-id="delta-chip"]')?.textContent).toContain('+25');

    await instance.call('ratio.scaleBar', { mode: 'percent', deltaPercent: -20 }, { hurry: true });
    expect(host.querySelector('.lg-rm-bar-ghost')).not.toBeNull();
    expect(host.querySelector('.lg-rm-chip[data-id="delta-chip"]')?.textContent).toContain('20');

    await instance.call('ratio.scaleBar', {
      mode: 'inverse',
      duration: 30,
      factor: 1.25,
      inverseProductLabel: '$v \\times t = 20$',
    });
    expect(host.querySelector('.lg-rm-chip[data-id="product-pill"]')?.textContent).toContain('20');
    expect((instance.call('positions.rect', 'speed') as TeachRect | null)?.width).toBeGreaterThan(
      0,
    );
    expect(instance.call('positions.rect', 'no-such-id')).toBeNull();
    expect(() => instance.call('ratio.bogus')).toThrow('ratio-model: ratio.bogus');
    await expectNoAxeViolations(host);
  });

  it('pours solute, solvent, and dual-beaker mixes while honoring hidePercent anti-spoiler and axe', async () => {
    const { host, instance } = drawLectureControl('ratio-model', BEAKER_SINGLE_INPUT, 'top');

    expect(part(host, '.lg-rm-chip[data-id="cup-pct"]').dataset['variant']).toBe('mystery');
    expect(part(host, '.lg-rm-chip[data-id="gauge-conc"]').textContent).toContain('?');

    await instance.call('ratio.pour', {
      action: 'addSolute',
      beakerId: 'cup',
      amount: 30,
      duration: 30,
    });
    expect(part(host, '.lg-rm-chip[data-id="gauge-solute"]').textContent).toContain('54');
    expect(part(host, '.lg-rm-chip[data-id="gauge-total"]').textContent).toContain('150');

    await instance.call(
      'ratio.pour',
      { action: 'addSolvent', beakerId: 'cup', amount: 50 },
      { hurry: true },
    );
    expect(part(host, '.lg-rm-chip[data-id="gauge-solute"]').textContent).toContain('54');
    expect(part(host, '.lg-rm-chip[data-id="gauge-total"]').textContent).toContain('200');

    instance.call('ratio.set', { hidePercent: false });
    expect(part(host, '.lg-rm-chip[data-id="cup-pct"]').textContent).toContain('27%');
    await expectNoAxeViolations(host);

    instance.call('ratio.load', BEAKER_MIX_INPUT);
    await instance.call('ratio.pour', {
      action: 'mix',
      fromIds: ['A', 'B'],
      toId: 'mix',
      duration: 30,
    });
    expect(part(host, '.lg-rm-chip[data-id="mix-pct"]').dataset['variant']).toBe('mystery');
    instance.call('ratio.set', { hidePercent: false });
    expect(part(host, '.lg-rm-chip[data-id="mix-pct"]').textContent).toContain('25%');
    await expectNoAxeViolations(host);
  });

  it('enforces practice silence, point annotations, stop() mid-animation, state roundtrip, and fit()', async () => {
    const cueSpy = vi.spyOn(Sound, 'cue');
    const quiet = drawControl('ratio-model', BEAKER_SINGLE_INPUT, 'top');
    const { host, instance } = quiet;
    const root = part(host, '.lg-rm');

    expect(root.dataset['mode']).toBe('practice');
    await userEvent.click(part(host, '.lg-rm-chip[data-id="cup"]'));
    expect(quiet.events).toEqual([]);
    expect(cueSpy).not.toHaveBeenCalled();

    instance.call('point.highlight', ['cup']);
    expect(part(host, '.lg-rm-chip[data-id="cup"]').dataset['highlighted']).toBe('true');
    instance.call('point.spotlight', { ids: ['gauge-solute'] });
    expect(part(host, '.lg-rm-chip[data-id="cup"]').dataset['dimmed']).toBe('true');

    const snapshot = instance.getState();
    instance.call('point.clear');
    expect(part(host, '.lg-rm-chip[data-id="cup"]').dataset['dimmed']).toBeUndefined();
    instance.setState(snapshot);
    expect(instance.getState()).toEqual(snapshot);

    const running = instance.call('ratio.pour', {
      action: 'addSolute',
      beakerId: 'cup',
      amount: 20,
      duration: 4500,
    }) as Promise<void>;
    expect(root.dataset['animating']).toBe('true');
    instance.stop();
    await running;
    expect(root.dataset['animating']).toBeUndefined();
    expect(cueSpy).not.toHaveBeenCalled();

    instance.fit({ width: 360, height: 60 });
    expect(Number(root.style.getPropertyValue('--lg-rm-k'))).toBeCloseTo(0.65, 2);
    instance.fit(null);
    expect(Number(root.style.getPropertyValue('--lg-rm-k'))).toBe(1);
  });

  it('renders beaker labels with g and % units without KaTeX fallback, preserves mass on interrupted mix replay, and clears pour overlays on stop()', async () => {
    const { host, instance } = drawLectureControl('ratio-model', BEAKER_SINGLE_INPUT, 'top');
    expect(host.querySelectorAll('.tl-tex-fallback')).toHaveLength(0);

    instance.call('ratio.load', { ...BEAKER_SINGLE_INPUT, unit: '%' });
    expect(host.querySelectorAll('.tl-tex-fallback')).toHaveLength(0);

    // Rich unitLabel object and explicit progress fields parse cleanly.
    instance.call('ratio.load', {
      kind: 'bars',
      barMode: 'percent',
      unitLabel: { tex: '100\\%' },
      bars: [
        { id: 'base', label: '原价', parts: 100, percent: 100, role: 'base' },
        { id: 'target', label: '现价', parts: 120, percent: 120, role: 'target' },
      ],
      scaleFromPercent: 100,
      scaleToPercent: 120,
      scaleProgress: 0.5,
      kTagged: true,
      kProgress: 0.5,
    });
    expect(host.querySelectorAll('.tl-tex-fallback')).toHaveLength(0);
    expect(part(host, '.lg-rm-chip[data-id="unit-ref"] .katex')).toBeDefined();

    // Interrupting a mix pour mid-flight clears pourAnim visuals on stop() and conserves total mass on replay.
    instance.call('ratio.load', BEAKER_MIX_INPUT);
    const inFlight = instance.call('ratio.pour', {
      action: 'mix',
      fromIds: ['A', 'B'],
      toId: 'mix',
      duration: 500,
    }) as Promise<void>;
    await new Promise<void>((resolve) => setTimeout(resolve, 60));
    instance.stop();
    await inFlight;
    expect(host.querySelector('.lg-rm-pour-stream')).toBeNull();
    expect(host.querySelector('[transform*="rotate("]')).toBeNull();

    await instance.call(
      'ratio.pour',
      { action: 'mix', fromIds: ['A', 'B'], toId: 'mix', revealPercent: true },
      { hurry: true },
    );
    const state = instance.getState() as {
      beakers: Array<{ id: string; solute: number; total: number }>;
    };
    const mixBeaker = state.beakers.find((b) => b.id === 'mix');
    expect(mixBeaker?.solute).toBe(50);
    expect(mixBeaker?.total).toBe(200);
    expect(part(host, '.lg-rm-chip[data-id="mix-pct"]').textContent).toContain('25%');
  });

  it('matches screenshot baselines across viewport sizes', async () => {
    await expectToolAtEverySize('ratio-model-beaker-mix', () => {
      const shown = drawLectureControl('ratio-model', BEAKER_MIX_INPUT, 'top');
      shown.instance.call(
        'ratio.pour',
        { action: 'mix', fromIds: ['A', 'B'], toId: 'mix', revealPercent: true },
        { hurry: true },
      );
      return shown;
    });
  });
});
