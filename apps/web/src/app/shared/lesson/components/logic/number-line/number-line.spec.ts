import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { useLogicTools } from '../../../../../../testing/logic-tools';
import { expectToolAtEverySize, part } from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  removeStages,
} from '../../../engine/testing/stage-controls';
import './number-line';

const SLIDE_INPUT = {
  title: '绝对值距离和',
  badge: '距离滑动',
  min: -4,
  max: 6,
  step: 1,
  caption: '滑动观察距离和的变化',
};

const SLIDE_CMD = {
  targets: [
    { at: -1, label: '-1', tone: 'blue' },
    { at: 3, label: '3', tone: 'teal' },
  ],
  from: -3,
  to: 5,
  pauseAt: 1,
  duration: 30,
  expr: '$|x+1|+|x-3|$',
  caption: '平底谷取得最小值 $4$',
};

beforeAll(async () => {
  await useLogicTools('logic/number-line/number-line.css');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await removeStages();
});

describe('number-line', () => {
  it('renders symbolic axis with straight horizontal distance rulers (zero Q curves) and passes axe', async () => {
    const control = drawLectureControl(
      'number-line',
      {
        title: '符号数轴',
        min: -4,
        max: 4,
        step: 0,
        onlyCustomTicks: true,
        ticks: [
          { at: -3, label: 'a', tone: 'blue', symbolic: true },
          { at: 0, label: '0', major: true },
          { at: 2, label: 'b', tone: 'teal', symbolic: true },
        ],
        distances: [
          { from: -3, to: 0, label: '|a|', tone: 'blue' },
          { from: 0, to: 2, label: '|b|', tone: 'teal' },
        ],
      },
      'top',
    );
    const { host, instance } = control;

    const distLayer = part(host, '.lg-nl-distances-layer');
    expect(distLayer.querySelectorAll('line').length).toBeGreaterThanOrEqual(8);
    for (const p of distLayer.querySelectorAll('path')) {
      expect(p.getAttribute('d') ?? '').not.toContain('Q');
    }
    expect(host.querySelectorAll('.lg-nl-tick-lbl.is-sym')).toHaveLength(2);
    expect((instance.call('positions.rect', '-3') as TeachRect | null)?.width).toBeGreaterThan(0);
    expect(instance.call('positions.rect', 'missing')).toBeNull();
    expect(() => instance.call('scene.run')).toThrow('number-line: scene.run');

    await userEvent.click(part(host, '[data-nl-id="-3"]'));
    expect(control.events).toEqual([{ name: 'axis.tap', at: -3, label: 'a' }]);
    await expectNoAxeViolations(host);
  });

  it('runs axis.slide with straight ruler segments, hidePlot/hideMinBadge, hurry and axe', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const { host, instance } = drawLectureControl('number-line', SLIDE_INPUT, 'top');

    await instance.call('axis.slide', SLIDE_CMD);
    expect(cue).toHaveBeenCalledWith('move');
    const slideLayer = part(host, '.lg-nl-slide-layer');
    expect(slideLayer.querySelectorAll('line').length).toBeGreaterThanOrEqual(6);
    for (const p of slideLayer.querySelectorAll('path')) {
      expect(p.getAttribute('d') ?? '').not.toContain('Q');
    }
    expect(host.querySelector('.lg-nl-mini-plot')).not.toBeNull();
    await expectNoAxeViolations(host);

    await instance.call(
      'axis.slide',
      {
        ...SLIDE_CMD,
        pauseAt: 1,
        hidePlot: true,
        hideMinBadge: true,
      },
      { hurry: true },
    );
    expect(host.querySelector('.lg-nl-mini-plot')).toBeNull();
    expect(part(host, '.lg-nl-telemetry').textContent).not.toContain('平底谷锁定最小值');
    await expectNoAxeViolations(host);
  });

  it('runs axis.zones and axis.interval with boundary slide and open/closed toggle', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const { host, instance } = drawLectureControl('number-line', SLIDE_INPUT, 'top');

    await instance.call('axis.zones', {
      min: -4,
      max: 5,
      step: 1,
      duration: 30,
      cuts: [
        { at: -1, label: 'x = -1', tone: 'amber' },
        { at: 2, label: 'x = 2', tone: 'teal' },
      ],
      regions: [
        {
          from: '-inf',
          to: -1,
          label: '区①',
          tone: 'amber',
          signs: [{ expr: 'x+1', sign: '-' }],
        },
        {
          from: -1,
          to: 2,
          label: '区②',
          tone: 'blue',
          signs: [{ expr: 'x+1', sign: '+' }],
        },
      ],
    });
    expect(cue).toHaveBeenCalledWith('split');
    expect(host.querySelector('.lg-nl-zones-layer')).not.toBeNull();
    await expectNoAxeViolations(host);

    await instance.call('axis.interval', {
      min: -2,
      max: 6,
      step: 1,
      duration: 30,
      intervals: [{ id: 'lo', from: 0, to: '+inf', fromOpen: true, label: 'x > 0', tone: 'blue' }],
      boundary: {
        fromAt: 2.2,
        toAt: 4,
        fixedFrom: 0,
        fixedFromOpen: true,
        open: true,
        openAtEnd: false,
        label: 'a',
        tone: 'amber',
      },
    });
    expect(part(host, '.lg-nl-telemetry').textContent).toContain('实心');
    expect(part(host, '.lg-nl-telemetry').textContent).toContain('整数解 4 个');
    await expectNoAxeViolations(host);
  });

  it('runs axis.motion (keepFreezes), axis.fold (3D flap + keepPairs) and axis.roll (keepStamps + showPeriod)', async () => {
    const { host, instance } = drawLectureControl(
      'number-line',
      { min: -6, max: 8, step: 1 },
      'top',
    );

    await instance.call('axis.motion', {
      duration: 30,
      movers: [
        { id: 'P', label: 'P', start: -4, speed: 2, tone: 'blue' },
        { id: 'Q', label: 'Q', start: 6, speed: -1, tone: 'amber' },
      ],
      tStart: 0,
      tEnd: 2,
      freezes: [{ id: 'f1', t: 2, label: '第 1 次', tag: 't=2s', tone: 'amber' }],
      liveDist: { from: 'P', to: 'Q', label: 'PQ' },
    });
    await instance.call(
      'axis.motion',
      {
        keepFreezes: true,
        tStart: 2,
        tEnd: 4,
        freezes: [{ id: 'f2', t: 4, label: '第 2 次', tag: 't=4s', tone: 'good' }],
      },
      { hurry: true },
    );
    expect(part(host, '.lg-nl-telemetry').textContent).toContain('已定格 2 / 2 解');
    await expectNoAxeViolations(host);

    await instance.call('axis.fold', {
      duration: 30,
      center: 1,
      pairs: [{ id: 'p1', left: -3, right: 5, leftLabel: '-3', rightLabel: '5', tone: 'blue' }],
    });
    await instance.call(
      'axis.fold',
      {
        keepPairs: true,
        center: 1,
        pairs: [{ id: 'p2', left: -1, right: 3, leftLabel: '-1', rightLabel: '3', tone: 'teal' }],
      },
      { hurry: true },
    );
    expect(part(host, '.lg-nl-fold-layer').textContent).toContain('-3 ↔ 5 重合');
    expect(part(host, '.lg-nl-fold-layer').textContent).toContain('-1 ↔ 3 重合');
    await expectNoAxeViolations(host);

    await instance.call('axis.roll', {
      min: -1,
      max: 7,
      step: 1,
      duration: 30,
      shape: 'square',
      vertices: ['A', 'B', 'C', 'D'],
      startAt: 0,
      steps: 2,
      showPeriod: false,
    });
    expect(part(host, '.lg-nl-telemetry').textContent).not.toContain('周期 T');
    await instance.call(
      'axis.roll',
      { keepStamps: true, steps: 2, showPeriod: true },
      { hurry: true },
    );
    expect(part(host, '.lg-nl-telemetry').textContent).toContain('已滚动 4 / 4 步');
    expect(part(host, '.lg-nl-telemetry').textContent).toContain('周期 T = 4');
    await expectNoAxeViolations(host);
  });

  it('supports motion countIntegers/hideCount, analytical speedZones and periodic bounds bounce', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const { host, instance } = drawLectureControl(
      'number-line',
      { min: -5, max: 9, step: 1 },
      'top',
    );

    // 1. countIntegers: non-integer endpoints (3 ints) vs integer endpoints (4 ints) + hideCount.
    const countCmd = {
      min: -2,
      max: 8,
      step: 1,
      segments: [
        { id: 'CD', label: 'C', labelB: 'D', startA: -1, startB: 2, speed: 1, tone: 'blue' },
      ],
      tStart: 0,
      tEnd: 3,
      countIntegers: true,
    };
    await instance.call(
      'axis.motion',
      {
        ...countCmd,
        hideCount: false,
        freezes: [{ id: 'f-half', t: 1.5, label: '非整点', tag: 't = 1.5 s', tone: 'amber' }],
      },
      { hurry: true },
    );
    expect(part(host, '.lg-nl-telemetry').textContent).toContain('整点：4');
    expect(part(host, '.lg-nl-motion-layer').textContent).toContain('4 个');
    expect(part(host, '.lg-nl-freeze-layer').textContent).toContain('3 个');
    await expectNoAxeViolations(host);

    await instance.call('axis.motion', { ...countCmd, hideCount: true }, { hurry: true });
    expect(part(host, '.lg-nl-telemetry').textContent).not.toContain('整点：');
    expect(part(host, '.lg-nl-motion-layer').textContent).not.toContain('4 个');
    expect(
      part(host, '.lg-nl-motion-layer').querySelectorAll('circle').length,
    ).toBeGreaterThanOrEqual(8);

    // 2. Analytical piecewise speedZones across 2x and 0.5x intervals.
    const speedBase = {
      min: -5,
      max: 9,
      step: 1,
      movers: [{ id: 'R', label: 'R', start: -5, speed: 2, tone: 'blue' }],
      speedZones: [
        { id: 'z-fast', from: -1, to: 3, factor: 2, label: '2× 区', tone: 'amber' },
        { id: 'z-slow', from: 3, to: 6, factor: 0.5, label: '0.5× 区', tone: 'purple' },
      ],
      tStart: 0,
    };
    await instance.call('axis.motion', { ...speedBase, tEnd: 2.5 }, { hurry: true });
    expect(host.querySelectorAll('.lg-nl-speed-zones-layer > rect')).toHaveLength(2);
    expect(part(host, '.lg-nl-motion-layer').textContent).toContain('R→ 1 ×2');
    expect(part(host, '.lg-nl-telemetry').textContent).toContain('2× 区 · v = 4');

    await instance.call('axis.motion', { ...speedBase, tEnd: 7 }, { hurry: true });
    expect(part(host, '.lg-nl-motion-layer').textContent).toContain('R→ 8');
    await expectNoAxeViolations(host);

    // 3. Periodic wall bounds bounce for movers and moving segments (accounting for length L = 2).
    await instance.call('axis.motion', {
      min: -4,
      max: 8,
      step: 1,
      duration: 30,
      bounds: [-3, 7],
      movers: [{ id: 'K', label: 'K', start: -3, speed: 3, tone: 'blue' }],
      segments: [
        {
          id: 'EF',
          label: 'E',
          labelB: 'F',
          startA: 0,
          startB: 2,
          speed: 2,
          midpointLabel: 'N',
          tone: 'teal',
        },
      ],
      liveDist: { from: 'K', to: 'EF:mid', label: 'KN' },
      tStart: 0,
      tEnd: 4,
    });
    expect(cue).toHaveBeenCalledWith('pop');
    const motionText = part(host, '.lg-nl-motion-layer').textContent;
    expect(motionText).toContain('K← 5');
    expect(motionText).toContain('E(2)');
    expect(motionText).toContain('F(4)');
    expect(motionText).toContain('N(3)');
    expect(part(host, '.lg-nl-telemetry').textContent).toContain('KN = 2');
    expect(part(host, '.lg-nl-telemetry').textContent).toContain('折返 2');

    // 4. Combined speedZones + bounds bounce: R hits wall at x = 8 (t = 7) and returns to x = 3 (t = 11).
    await instance.call(
      'axis.motion',
      { ...speedBase, bounds: [-5, 8], tEnd: 11 },
      { hurry: true },
    );
    expect(part(host, '.lg-nl-motion-layer').textContent).toContain('R← 3');
    expect(part(host, '.lg-nl-telemetry').textContent).toContain('折返 1');
    await expectNoAxeViolations(host);
  });

  it('supports interactive points & interval answering, check/reveal/lock/clear and practice mute', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const chime = vi.spyOn(Sound, 'chime');
    const practice = drawControl(
      'number-line',
      { min: -3, max: 3, step: 1, answerMode: 'points', multi: true, prompt: '标出 $|x|=2$' },
      'bottom',
    );
    const { host, instance } = practice;

    await userEvent.click(part(host, '.lg-nl-hit-group[data-cand="-2"]'));
    await userEvent.click(part(host, '.lg-nl-hit-group[data-cand="2"]'));
    expect(practice.events.at(-1)).toEqual({ name: 'answer.given', value: ['-2', '2'] });
    expect(cue).not.toHaveBeenCalled();

    instance.call('answer.check', true, {}, true);
    expect(part(host, '.lg-nl-ans-readout').classList.contains('is-right')).toBe(true);
    expect(chime).not.toHaveBeenCalled();

    instance.call('answer.lock', true);
    const lockedHit = part(host, '.lg-nl-hit-group[data-cand="0"]');
    expect(lockedHit.getAttribute('aria-disabled')).toBe('true');
    lockedHit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(practice.events.at(-1)).toEqual({ name: 'answer.given', value: ['-2', '2'] });

    instance.call('answer.lock', false);
    instance.call('answer.reveal', [-2, 2]);
    expect(part(host, '.lg-nl-reveal-bar').textContent).toContain('-2 或 2');
    instance.call('answer.clear');
    expect(part(host, '.lg-nl-ans-readout').textContent).toContain('未选点');
    await expectNoAxeViolations(host);

    // Interval mode answering: select ray direction, click endpoint, toggle solid/open, reveal.
    instance.call('answer.wait', { min: -2, max: 4, step: 1, answerMode: 'interval' });
    await userEvent.click(part(host, '.lg-nl-hit-group[data-cand="1"]'));
    expect(practice.events.at(-1)).toEqual({ name: 'answer.given', value: '(1,+inf)' });
    await userEvent.click(part(host, '.lg-nl-hit-group[data-cand="1"]'));
    expect(practice.events.at(-1)).toEqual({ name: 'answer.given', value: '[1,+inf)' });

    // Keyboard Enter/Space on focused SVG endpoint button toggles open/closed.
    const epBtn = part(host, '.lg-nl-endpoint-btn[data-endpoint="a"]');
    epBtn.focus();
    await userEvent.keyboard('{Enter}');
    expect(practice.events.at(-1)).toEqual({ name: 'answer.given', value: '(1,+inf)' });
    await userEvent.keyboard(' ');
    expect(practice.events.at(-1)).toEqual({ name: 'answer.given', value: '[1,+inf)' });

    instance.call('answer.reveal', '[1,+inf)');
    expect(part(host, '.lg-nl-reveal-bar').textContent).toContain('x ≥ 1');

    // Malformed long whitespace interval string resolves linearly without hanging.
    const t0 = performance.now();
    instance.call('answer.reveal', `[${' '.repeat(2000)}x`);
    expect(performance.now() - t0).toBeLessThan(500);
    await expectNoAxeViolations(host);
  });

  it('waits for confirm click in lecture multi-point and interval modes, and settles promises on unmount', async () => {
    const lecture = drawLectureControl(
      'number-line',
      { min: -3, max: 3, step: 1, answerMode: 'points', multi: true },
      'bottom',
    );
    const { host, instance } = lecture;
    const confirmBtn = (): HTMLButtonElement =>
      part(host, 'button[data-confirm-answer="1"]') as HTMLButtonElement;

    const assertDeferredConfirm = async (cands: readonly string[], expected: unknown) => {
      lecture.events.length = 0;
      expect(confirmBtn().disabled).toBe(true);
      for (const c of cands)
        await userEvent.click(part(host, `.lg-nl-hit-group[data-cand="${c}"]`));
      expect(lecture.events).toEqual([]);
      expect(confirmBtn().disabled).toBe(false);
      await userEvent.click(confirmBtn());
      expect(lecture.events).toEqual([{ name: 'answer.given', value: expected }]);
    };

    await assertDeferredConfirm(['-1', '2'], ['-1', '2']);
    await expectNoAxeViolations(host);

    // Interval mode in lecture waits for 确认区间 before emitting.
    instance.call('answer.wait', { min: -2, max: 4, step: 1, answerMode: 'interval' });
    await assertDeferredConfirm(['1'], '(1,+inf)');

    // Removing host mid-animation resolves the awaiting promise cleanly instead of hanging.
    const pending = instance.call('axis.slide', { ...SLIDE_CMD, duration: 5000 }) as Promise<void>;
    host.remove();
    await pending;
  });

  it('handles point.*, strike.*, axis.set, stop(), getState/setState and fit()', async () => {
    const { host, instance } = drawLectureControl('number-line', SLIDE_INPUT, 'top');

    instance.call('point.highlight', ['-1', '3']);
    expect(part(host, '[data-nl-id="-1"]').classList.contains('is-lit')).toBe(true);
    instance.call('point.spotlight', ['3']);
    expect(part(host, '.lg-nl').classList.contains('is-spotlight')).toBe(true);
    instance.call('strike.set', ['-2']);
    expect(host.querySelectorAll('.lg-nl-tick-lbl.is-struck')).toHaveLength(1);
    instance.call('strike.clear');
    expect(host.querySelectorAll('.lg-nl-tick-lbl.is-struck')).toHaveLength(0);

    const saved = instance.getState();
    instance.call('point.clear');
    expect(part(host, '.lg-nl').classList.contains('is-spotlight')).toBe(false);
    instance.setState(saved);
    expect(instance.getState()).toEqual(saved);

    instance.call('axis.set', { min: -2, max: 2, step: 1, title: '重置数轴' });
    expect(part(host, '.lg-nl-title').textContent).toBe('重置数轴');

    const pending = instance.call('axis.slide', { ...SLIDE_CMD, duration: 5000 }) as Promise<void>;
    instance.stop();
    await pending;

    const root = part(host, '.lg-nl');
    instance.fit({ width: 360, height: 60 });
    expect(Number(root.style.getPropertyValue('--lg-nl-k'))).toBeCloseTo(0.6, 2);
    instance.fit(null);
    expect(Number(root.style.getPropertyValue('--lg-nl-k'))).toBe(1);
  });

  it('matches screenshot baselines across viewport sizes', async () => {
    await expectToolAtEverySize('number-line-slide', () => {
      const shown = drawLectureControl('number-line', SLIDE_INPUT, 'top');
      shown.instance.call('axis.slide', SLIDE_CMD, { hurry: true });
      return shown;
    });
  });
});
