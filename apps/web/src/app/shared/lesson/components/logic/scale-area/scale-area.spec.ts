import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { useLogicTools } from '../../../../../../testing/logic-tools';
import { expectToolAtEverySize, part } from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  removeStages,
} from '../../../engine/testing/stage-controls';
import './scale-area';

const FACTOR_SCENE = {
  kind: 'scale' as const,
  layout: 'factor' as const,
  direction: 'shrink' as const,
  factor: 3,
  gridK: 3,
  ratioLabel: '$1 : 3$',
  unitEdgeLabel: '$1\\text{ cm}$',
  scaledEdgeLabel: '$3\\text{ m}$',
  unitAreaLabel: '$1\\text{ cm}^2$',
  scaledAreaLabel: '$9\\text{ m}^2$',
};

const OVERLAP_SCENE = {
  kind: 'overlap' as const,
  shapeA: {
    id: 'shapeA',
    shape: 'rect' as const,
    w: 224,
    h: 118,
    label: '甲',
    fractionLabel: '$\\frac{2}{7}$',
    nonOverlapLabel: '$\\frac{5}{7}$',
    tone: 'blue' as const,
  },
  shapeB: {
    id: 'shapeB',
    shape: 'circle' as const,
    w: 130,
    h: 130,
    label: '乙',
    fractionLabel: '$\\frac{2}{5}$',
    nonOverlapLabel: '$\\frac{3}{5}$',
    tone: 'teal' as const,
  },
  overlapRatio: 0.36,
  overlapLabel: '$x$',
  labelMode: 'fraction' as const,
};

const SPLIT_REGIONS = {
  kind: 'split' as const,
  layout: 'regions' as const,
  aspect: 1.72,
  regions: [
    {
      id: 'r1',
      points: [
        [0, 0],
        [42, 0],
        [42, 58],
        [0, 58],
      ],
      label: '$12$',
      tone: 'blue' as const,
      revealed: true,
    },
    {
      id: 'r2',
      points: [
        [42, 0],
        [100, 0],
        [100, 58],
        [42, 58],
      ],
      label: '$18$',
      tone: 'teal' as const,
      revealed: true,
    },
    {
      id: 'r3',
      points: [
        [0, 58],
        [42, 58],
        [42, 100],
        [0, 100],
      ],
      label: '$8$',
      tone: 'amber' as const,
      revealed: true,
    },
    {
      id: 'r4',
      points: [
        [42, 58],
        [100, 58],
        [100, 100],
        [42, 100],
      ],
      label: '$12$',
      tone: 'good' as const,
      revealed: false,
    },
  ],
  cutLines: [
    { id: 'cv', x1: 42, y1: 0, x2: 42, y2: 100, tone: 'ink' as const },
    { id: 'ch', x1: 0, y1: 58, x2: 100, y2: 58, tone: 'ink' as const },
  ],
  braces: [
    { id: 'bTop', side: 'top' as const, start: 0, end: 42, label: '$2$', tone: 'blue' as const },
    { id: 'bLeft', side: 'left' as const, start: 0, end: 58, label: '$3$', tone: 'teal' as const },
  ],
};

beforeAll(async () => {
  await useLogicTools('logic/scale-area/scale-area.css');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await removeStages();
});

describe('scale-area', () => {
  it('stretches factor and rectangular grid layouts, emits area.tap, and passes axe', async () => {
    const soundSpy = vi.spyOn(Sound, 'cue');
    const stage = drawLectureControl('scale-area', FACTOR_SCENE, 'top');
    const { host, instance } = stage;

    await userEvent.click(part(host, '.lg-sa-chip[data-id="ratio"]'));
    expect(stage.events).toEqual([{ name: 'area.tap', id: 'ratio' }]);
    expect(soundSpy).toHaveBeenCalledWith('tick');

    await instance.call('area.stretch', { duration: 30, finalReadout: '$1:9$' });
    expect(host.querySelectorAll('.lg-sa-grid-cell')).toHaveLength(9);
    expect(host.querySelector('.lg-sa-chip[data-id="scaled-area"]')?.textContent).toContain('9');
    expect(part(host, '.lg-sa-readout').textContent).toContain('9');

    await instance.call(
      'area.stretch',
      {
        layout: 'grid',
        rows: 3,
        cols: 5,
        widthLabel: '$35\\text{ cm}$',
        heightLabel: '$21\\text{ cm}$',
        tileLabel: '$7\\text{ cm}$',
        gridTotalLabel: '$5 \\times 3 = 15$',
      },
      { hurry: true },
    );
    expect(host.querySelectorAll('.lg-sa-grid-cell')).toHaveLength(15);
    expect(host.querySelector('.lg-sa-chip[data-id="grid-total"]')?.textContent).toContain('15');
    expect(
      (instance.call('positions.rect', 'unit-tile') as TeachRect | null)?.width,
    ).toBeGreaterThan(0);
    expect(instance.call('positions.rect', 'missing-part')).toBeNull();
    expect(() => instance.call('area.invalid')).toThrow('scale-area: area.invalid');
    await expectNoAxeViolations(host);
  });

  it('slides overlapping shapes with complement labels and cuts triangle & polygon regions', async () => {
    const { host, instance } = drawLectureControl('scale-area', OVERLAP_SCENE, 'top');

    await instance.call('area.overlap', { duration: 30 });
    expect(host.querySelector('.lg-sa-chip[data-id="overlap"]')?.textContent).toContain('x');
    expect(host.querySelector('.lg-sa-chip[data-id="shapeA-frac"]')).not.toBeNull();

    instance.call('area.set', { labelMode: 'complement' });
    expect(host.querySelector('.lg-sa-chip[data-id="shapeA-non"]')).not.toBeNull();
    expect(host.querySelector('.lg-sa-chip[data-id="shapeA-frac"]')).toBeNull();
    await expectNoAxeViolations(host);

    await instance.call('area.cut', {
      layout: 'triangle',
      duration: 30,
      apexRatio: 0.42,
      baseSplits: [
        {
          id: 'tri-1',
          weight: 2,
          baseLabel: '$2$',
          areaLabel: '$S_1$',
          divLabel: 'D',
          tone: 'blue',
        },
        { id: 'tri-2', weight: 5, baseLabel: '$5$', areaLabel: '$S_2$', tone: 'teal' },
      ],
    });
    expect(host.querySelector('.lg-sa-altitude')).not.toBeNull();
    expect(host.querySelector('.lg-sa-chip[data-id="tri-2"]')).not.toBeNull();
    await expectNoAxeViolations(host);

    instance.call('area.load', SPLIT_REGIONS);
    await instance.call('area.cut', { duration: 30, revealIds: ['r4'] });
    expect(host.querySelector('.lg-sa-chip[data-id="r4"]')?.textContent).toContain('12');
    await expectNoAxeViolations(host);
  });

  it('respects practice silence, point highlights, stop() mid-flight, state persistence, and fit()', async () => {
    const soundSpy = vi.spyOn(Sound, 'cue');
    const practice = drawControl('scale-area', FACTOR_SCENE, 'top');
    const { host, instance } = practice;
    const box = part(host, '.lg-sa');

    expect(box.dataset['mode']).toBe('practice');
    await userEvent.click(part(host, '.lg-sa-chip[data-id="ratio"]'));
    expect(practice.events).toEqual([]);
    expect(soundSpy).not.toHaveBeenCalled();

    instance.call('point.highlight', ['unit']);
    expect(part(host, '[data-id="unit"]').dataset['highlighted']).toBe('true');
    instance.call('point.spotlight', ['ratio']);
    expect(part(host, '[data-id="unit"]').dataset['dimmed']).toBe('true');

    const captured = instance.getState();
    instance.call('point.clear');
    expect(part(host, '[data-id="unit"]').dataset['dimmed']).toBeUndefined();
    instance.setState(captured);
    expect(instance.getState()).toEqual(captured);

    const inflight = instance.call('area.stretch', { duration: 4000 }) as Promise<void>;
    expect(box.dataset['animating']).toBe('true');
    instance.stop();
    await inflight;
    expect(box.dataset['animating']).toBeUndefined();
    expect(soundSpy).not.toHaveBeenCalled();

    instance.fit({ width: 360, height: 60 });
    expect(Number(box.style.getPropertyValue('--lg-sa-k'))).toBeCloseTo(0.65, 2);
    instance.fit(null);
    expect(Number(box.style.getPropertyValue('--lg-sa-k'))).toBe(1);
  });

  it('preserves previously loaded scene fields on partial stretch/overlap/cut overrides and decodes rich fromLabel/toLabel', async () => {
    const { host, instance } = drawLectureControl(
      'scale-area',
      {
        ...FACTOR_SCENE,
        fromLabel: { text: '平面图' },
        toLabel: { tex: 'S_{\\text{实}}' },
      },
      'top',
    );
    await instance.call('area.stretch', { factor: 4 }, { hurry: true });
    expect(host.textContent).toContain('平面图');
    expect(
      host.querySelectorAll('.lg-sa-chip[data-variant="plain"] .katex').length,
    ).toBeGreaterThan(0);
    expect(host.querySelectorAll('.tl-tex-fallback')).toHaveLength(0);

    // Partial area.overlap preserves loaded shapeA/shapeB.
    instance.call('area.load', OVERLAP_SCENE);
    await instance.call('area.overlap', { overlapRatio: 0.42 }, { hurry: true });
    expect(part(host, '.lg-sa-chip[data-id="shapeA-title"]').textContent).toContain('甲');
    expect(part(host, '.lg-sa-chip[data-id="shapeB-title"]').textContent).toContain('乙');

    // Partial area.cut preserves loaded cutLines, vertices, and braces.
    instance.call('area.load', {
      ...SPLIT_REGIONS,
      vertices: [{ id: 'vA', x: 0, y: 0, label: 'A' }],
    });
    await instance.call('area.cut', { layout: 'regions', revealIds: ['r4'] }, { hurry: true });
    expect(host.querySelectorAll('.lg-sa-cut-line')).toHaveLength(2);
    expect(host.querySelector('.lg-sa-chip[data-id="bTop"]')).not.toBeNull();
    expect(host.textContent).toContain('A');
    expect(host.querySelector('.lg-sa-chip[data-id="r4"]')).not.toBeNull();
  });

  it('matches screenshot baselines across viewport sizes', async () => {
    await expectToolAtEverySize('scale-area-factor', () => {
      const shown = drawLectureControl('scale-area', FACTOR_SCENE, 'top');
      shown.instance.call('area.stretch', {}, { hurry: true });
      return shown;
    });
  });
});
