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
import './short-division';

const THREE_NUM = {
  title: '三数短除',
  badge: '12、18、20',
  headers: ['第 1 数', '第 2 数', '第 3 数'],
  rows: [
    { id: 'r1', divisor: '2', values: ['12', '18', '20'], note: '三数同除 2' },
    { id: 'r2', divisor: '3', values: ['6', '9', '10'], carried: [2], note: '10 除不动照抄' },
    { id: 'r3', divisor: '2', values: ['2', '3', '10'], carried: [1], note: '3 除不动照抄' },
  ],
  bottom: ['1', '3', '5'],
  progressive: true,
  caption: '先找三个数都能除以的数',
};

beforeAll(async () => {
  await useLogicTools('logic/short-division/short-division.css');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await removeStages();
});

describe('short-division', () => {
  it('renders progressive ladder, steps through rows, draws carried arrows and passes axe', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const { host, instance } = drawLectureControl('short-division', THREE_NUM, 'top');

    expect(part(host, '[data-id="r1"]').classList.contains('lg-sd-hidden')).toBe(false);
    expect(part(host, '[data-id="r2"]').classList.contains('lg-sd-hidden')).toBe(true);
    expect(part(host, '[data-id="bottom"]').classList.contains('lg-sd-hidden')).toBe(true);

    await instance.call('ladder.step', { duration: 20 });
    expect(part(host, '[data-id="r2"]').classList.contains('lg-sd-hidden')).toBe(false);
    expect(cue).toHaveBeenCalledWith('tick');

    // Hurry step to bottom reveals every remaining row synchronously.
    expect(instance.call('ladder.step', { id: 'bottom' }, { hurry: true })).toBeUndefined();
    expect(part(host, '[data-id="r3"]').classList.contains('lg-sd-hidden')).toBe(false);
    expect(part(host, '[data-id="bottom"]').classList.contains('lg-sd-hidden')).toBe(false);
    expect(part(host, '[data-id="r2-2"]').classList.contains('lg-sd-carried')).toBe(true);
    expect(part(host, '[data-id="r3-2"]').classList.contains('lg-sd-carried-land')).toBe(true);

    expect((instance.call('positions.rect', 'r1-div') as TeachRect | null)?.width).toBeGreaterThan(
      0,
    );
    expect((instance.call('positions.rect') as TeachRect | null)?.width).toBeGreaterThan(0);
    expect(instance.call('positions.rect', 'missing')).toBeNull();
    expect(() => instance.call('answer.check')).toThrow('short-division: answer.check');
    await expectNoAxeViolations(host);
  });

  it('marks gcd, lcm and coprime (ok and warn) with high-contrast pills passing axe', async () => {
    const { host, instance } = drawLectureControl('short-division', THREE_NUM, 'top');

    instance.call('ladder.gcd', { formula: String.raw`最大公因数 $= 2$` });
    expect(part(host, '[data-id="r1-div"]').classList.contains('lg-sd-gcd')).toBe(true);
    expect(part(host, '[data-id="gcd"]').textContent).toContain('最大公因数');
    await expectNoAxeViolations(host);

    instance.call('ladder.lcm', {
      formula: String.raw`最小公倍数 $= 2 \times 3 \times 2 \times 1 \times 3 \times 5 = 180$`,
    });
    expect(part(host, '[data-id="bot-0"]').classList.contains('lg-sd-lcm')).toBe(true);
    expect(part(host, '[data-id="lcm"]').textContent).toContain('最小公倍数');
    await expectNoAxeViolations(host);

    instance.call('ladder.coprime', { ok: true, label: '✓ 两两互质' });
    expect(part(host, '[data-id="bot-0"]').classList.contains('lg-sd-cop-ok')).toBe(true);
    expect(part(host, '[data-id="coprime"]').textContent).toBe('✓ 两两互质');
    await expectNoAxeViolations(host);

    instance.call('ladder.coprime', {
      ok: false,
      ids: ['bot-0', 'bot-2'],
      label: '⚠ 还能继续除',
    });
    expect(part(host, '[data-id="bot-0"]').classList.contains('lg-sd-cop-warn')).toBe(true);
    expect(part(host, '[data-id="bot-1"]').classList.contains('lg-sd-cop-warn')).toBe(false);
    await expectNoAxeViolations(host);

    instance.call('ladder.gcd', false);
    instance.call('ladder.lcm', false);
    instance.call('ladder.coprime', null);
    expect(host.querySelectorAll('.lg-sd-pill')).toHaveLength(0);
  });

  it('supports ladder.load, point highlight/spotlight/clear, tap events, state roundtrip, stop, fit and screenshots', async () => {
    const control = drawControl('short-division', THREE_NUM, 'top');
    const { host, instance } = control;

    instance.call('ladder.load', {
      rows: [{ id: 'r1', divisor: 'm', values: ['A', 'B'] }],
      bottom: ['a', 'b'],
      progressive: false,
    });
    await userEvent.click(part(host, '[data-id="r1-div"]'));
    await userEvent.click(part(host, '[data-id="bot-1"]'));
    expect(control.events).toEqual([
      { name: 'ladder.tap', id: 'r1-div' },
      { name: 'ladder.tap', id: 'bot-1' },
    ]);

    instance.call('point.highlight', ['r1-div']);
    expect(part(host, '[data-id="r1-div"]').classList.contains('lg-sd-lit')).toBe(true);
    instance.call('point.spotlight', ['bottom']);
    expect(part(host, '.lg-sd-table').classList.contains('lg-sd-spot')).toBe(true);
    expect(part(host, '[data-id="bot-0"]').classList.contains('lg-sd-spot-on')).toBe(true);

    const saved = instance.getState();
    instance.call('point.clear');
    expect(host.querySelectorAll('.lg-sd-lit, .lg-sd-spot-on')).toHaveLength(0);
    instance.setState(saved);
    expect(instance.getState()).toEqual(saved);

    const pending = instance.call('ladder.step', { id: 'r1', duration: 5000 }) as Promise<void>;
    instance.stop();
    await pending;

    const root = part(host, '.lg-sd');
    instance.fit({ width: 360, height: 80 });
    expect(Number(root.style.getPropertyValue('--lg-sd-k'))).toBeCloseTo(0.6, 2);
    instance.fit(null);
    expect(Number(root.style.getPropertyValue('--lg-sd-k'))).toBe(1);

    await expectToolAtEverySize('short-division-lcm', () => {
      const shown = drawLectureControl(
        'short-division',
        { ...THREE_NUM, progressive: false },
        'top',
      );
      shown.instance.call('ladder.lcm', {
        formula: String.raw`最小公倍数 $= 2 \times 3 \times 2 \times 1 \times 3 \times 5 = 180$`,
      });
      shown.instance.call('ladder.coprime', { ok: true, label: '✓ 两两互质' });
      return shown;
    });
  });
});
