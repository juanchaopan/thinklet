import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { expectToolAtEverySize, part, useTeachTools } from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  removeStages,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../../teach/teach-paper/teach-paper';
import './orchestra';

const INPUT = {
  words: { from: '高', to: '低', podium: '指挥' },
  rows: [
    {
      id: 'front',
      name: '前排',
      groups: [
        {
          seats: [
            { id: 'f1', name: '高音位' },
            { id: 'f2', name: '中高位' },
            { id: 'f3', name: '中低位' },
            { id: 'f4', name: '低音位' },
          ],
        },
        {
          seats: [{ id: 'f5', name: '旁位' }],
        },
      ],
    },
    {
      id: 'middle',
      name: '中排',
      groups: [
        {
          seats: [
            { id: 'm1', name: '左一' },
            { id: 'm2', name: '左二' },
            { id: 'm3', name: '右一' },
            { id: 'm4', name: '右二' },
          ],
        },
      ],
    },
    {
      id: 'back',
      name: '后排',
      groups: [
        {
          name: '定音组',
          seats: [
            { id: 'b1', name: '甲一' },
            { id: 'b2', name: '甲二' },
          ],
        },
        {
          name: '无定音组',
          seats: [
            { id: 'b3', name: '乙一' },
            { id: 'b4', name: '乙二' },
          ],
        },
      ],
    },
  ],
};

function seatBtn(host: HTMLElement, id: string): HTMLButtonElement {
  return part(host, `.tl-or-seat[data-id="${id}"]`) as HTMLButtonElement;
}

function drawnIn(state: unknown, view: LessonSize | null = null) {
  const shown = drawLectureControl('orchestra', INPUT, 'top');
  if (view !== null) shown.instance.fit(view);
  shown.instance.setState(state);
  return shown;
}

beforeAll(async () => {
  await useTeachTools('music/orchestra/orchestra.css');
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await removeStages();
});

describe('orchestra', () => {
  it('draws rows, group headings, empty dashed seats and the podium from inputs alone', async () => {
    const { host } = drawLectureControl('orchestra', INPUT, 'top');

    expect(host.querySelectorAll('.tl-or-band')).toHaveLength(3);
    expect(host.querySelectorAll('.tl-or-row-name')).toHaveLength(3);
    expect(host.querySelectorAll('.tl-or-group-name')).toHaveLength(2);
    expect(host.querySelectorAll('.tl-or-seat')).toHaveLength(13);
    expect(host.querySelectorAll('.tl-or-seat.tl-or-taken')).toHaveLength(0);
    expect(part(host, '.tl-or-podium-name').textContent).toBe('指挥');
    expect(seatBtn(host, 'f1').tabIndex).toBe(0);
    expect(seatBtn(host, 'f2').tabIndex).toBe(-1);
    await expectNoAxeViolations(host);
  });

  it('emits point.tap on click and walks seats across rows and columns with arrow keys', async () => {
    const control = drawLectureControl('orchestra', INPUT, 'top');

    seatBtn(control.host, 'm2').click();
    expect(control.events).toEqual([{ name: 'point.tap', item: 'm2' }]);

    seatBtn(control.host, 'f1').focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(seatBtn(control.host, 'f2'));
    await userEvent.keyboard('{ArrowUp}');
    expect(document.activeElement?.getAttribute('data-id')).toMatch(/^m/);
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement?.getAttribute('data-id')).toMatch(/^f/);
    await userEvent.keyboard('{Enter}');
    expect(control.events).toHaveLength(2);
  });

  it('stays non-interactive in practice mode', () => {
    const control = drawControl('orchestra', INPUT, 'top');

    expect(seatBtn(control.host, 'f1').tabIndex).toBe(-1);
    seatBtn(control.host, 'f1').click();
    expect(control.events).toEqual([]);
  });

  it('drops and flies seats in staggered order, lights their row, and settles once landed', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const lifted: HTMLElement[] = [];
    const dropSpy = vi.fn();
    const { host } = drawLectureControl('orchestra', INPUT, 'top');
    const customHost = document.createElement('div');
    customHost.style.cssText = 'position:fixed;top:20px;left:20px;width:680px';
    host.parentElement?.append(customHost);

    const create = LessonComponents.get('orchestra')?.create;
    if (create === undefined) throw new Error('orchestra not registered');
    const instance = create(customHost, structuredClone(INPUT), {
      mode: 'lecture',
      lift: (el: HTMLElement) => {
        lifted.push(el);
        customHost.append(el);
        return {
          drop: () => {
            dropSpy();
            el.remove();
          },
        };
      },
    });

    const taken = instance.call('seat.take', ['f2', 'f3'], {
      from: { left: 100, top: 10, width: 80, height: 30 },
    }) as Promise<void>;

    vi.advanceTimersByTime(0);
    expect(lifted).toHaveLength(1);
    expect(seatBtn(customHost, 'f2').classList.contains('tl-or-taken')).toBe(false);

    vi.advanceTimersByTime(160);
    expect(lifted).toHaveLength(2);

    vi.advanceTimersByTime(600);
    expect(seatBtn(customHost, 'f2').classList.contains('tl-or-taken')).toBe(true);
    expect(
      part(customHost, '.tl-or-row-name[data-row="front"]').classList.contains('tl-or-named'),
    ).toBe(true);

    vi.advanceTimersByTime(500);
    await taken;
    expect(seatBtn(customHost, 'f3').classList.contains('tl-or-taken')).toBe(true);

    // Dropping without a source rect plays the drop class and settles cleanly.
    const dropped = instance.call('seat.take', 'm1') as Promise<void>;
    vi.advanceTimersByTime(0);
    expect(seatBtn(customHost, 'm1').classList.contains('tl-or-dropping')).toBe(true);
    vi.advanceTimersByTime(800);
    await dropped;
    expect(seatBtn(customHost, 'm1').classList.contains('tl-or-taken')).toBe(true);

    instance.stop();
    customHost.remove();
  });

  it('draws row arrows, keeps arrow endpoints visible under spotlight, pins labels and reports rects', async () => {
    const { host, instance } = drawLectureControl('orchestra', INPUT, 'top');

    expect(instance.call('seat.take', ['f2', 'f3'], { hurry: true })).toBeUndefined();
    expect(instance.call('seat.order', { from: 'f1', to: 'f4' }, { hurry: true })).toBeUndefined();
    expect(part(host, '.tl-or-arrow').classList.contains('tl-or-shown')).toBe(true);
    expect(part(seatBtn(host, 'f1'), '.tl-or-end').textContent).toBe('高');
    expect(part(seatBtn(host, 'f4'), '.tl-or-end').textContent).toBe('低');

    instance.call('point.highlight', ['f2', 'f3']);
    instance.call('point.spotlight', ['f2', 'f3']);
    expect(seatBtn(host, 'f1').classList.contains('tl-or-ended')).toBe(true);
    expect(seatBtn(host, 'm1').classList.contains('tl-or-dim')).toBe(true);
    expect(part(host, '.tl-or-band[data-row="middle"]').classList.contains('tl-or-dim')).toBe(true);

    expect(instance.call('point.label', { f2: '高', f3: '低' }, { hurry: true })).toBeUndefined();
    expect(part(seatBtn(host, 'f2'), '.tl-or-pin').textContent).toBe('高');

    const rect = instance.call('positions.rect', 'f2') as TeachRect | null;
    expect(rect).not.toBeNull();
    expect(rect?.width).toBeGreaterThan(0);
    expect(instance.call('positions.rect', 'missing')).toBeNull();

    instance.call('point.clear');
    expect(host.querySelectorAll('.tl-or-lit')).toHaveLength(0);
    expect(host.querySelectorAll('.tl-or-dim')).toHaveLength(0);
    expect(host.querySelectorAll('.tl-or-pinned')).toHaveLength(0);

    instance.call('seat.clear', true, { hurry: true });
    expect(host.querySelectorAll('.tl-or-taken')).toHaveLength(0);
    expect(part(host, '.tl-or-arrow').classList.contains('tl-or-shown')).toBe(false);
    await expectNoAxeViolations(host);
  });

  it('zooms the camera on narrow containers, fits short views and restores state cleanly', () => {
    const first = drawLectureControl('orchestra', INPUT, 'top');
    first.instance.call('seat.take', ['f2', 'f3', 'm2'], { hurry: true });
    first.instance.call('seat.order', { from: 'f1', to: 'f4' }, { hurry: true });
    first.instance.call('point.highlight', ['f2', 'f3']);
    first.instance.call('point.label', { f2: '高', f3: '低' }, { hurry: true });
    const saved = first.instance.getState();

    const again = drawnIn(saved);
    expect(again.instance.getState()).toEqual(saved);

    // Short height narrows max-width proportionally and triggers camera close-up.
    again.instance.fit({ width: 320, height: 140 });
    expect(part(again.host, '.tl-or').style.maxWidth).toBe('377px');
    expect(part(again.host, '.tl-or').classList.contains('tl-or-close')).toBe(true);
    expect(part(again.host, '.tl-or-view').style.transform).toContain('scale(');

    // Very short height clamps max-width to the 240px floor.
    again.instance.fit({ width: 320, height: 80 });
    expect(part(again.host, '.tl-or').style.maxWidth).toBe('240px');

    again.instance.fit(null);
    expect(part(again.host, '.tl-or').style.maxWidth).toBe('');
    expect(() => again.instance.call('seat.fly')).toThrow('orchestra: seat.fly');
  });

  it('cancels active flights and settles waiting commands on stop', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { instance } = drawLectureControl('orchestra', INPUT, 'top');

    const pending = instance.call('seat.order', { from: 'f1', to: 'f4' }) as Promise<void>;
    instance.stop();
    await pending;
  });

  it('looks right when empty with all rows and group headings visible', async () => {
    await expectToolAtEverySize('orchestra-empty', () =>
      drawnIn({ taken: [], lit: [], spot: [], labels: {}, order: null }),
    );
  });

  it('looks right with seated cards, row arrow, spotlight and pins', async () => {
    await expectToolAtEverySize('orchestra-compare', () =>
      drawnIn({
        taken: ['f2', 'f3', 'm2'],
        lit: ['f2', 'f3'],
        spot: ['f2', 'f3'],
        labels: { f2: '高', f3: '低' },
        order: { from: 'f1', to: 'f4' },
      }),
    );
  });
});
