import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { spyPiano, usePiano } from '../../../../../../testing/piano';
import {
  expectToolAtEverySize,
  part,
  press,
  useTeachTools,
} from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  removeStages,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../../stage/stage-glass/stage-glass';
import '../../teach/teach-paper/teach-paper';
import './keyboard';

const RANGE = { from: 'C3', to: 'B5', caption: '示例键盘' };

const MARKED = {
  hl: [{ pitch: 'C4', label: 'A' }, { pitch: 'F♯4', label: 'B' }, 'B♭4'],
  count: { from: 'C5', to: 'E5' },
};

function key(host: HTMLElement, midi: number): HTMLElement {
  return part(host, `.tl-kb-key[data-midi="${String(midi)}"]`);
}

function texts(host: HTMLElement, selector: string): string[] {
  return [...host.querySelectorAll(selector)].map((one) => one.textContent);
}

function lit(host: HTMLElement): number[] {
  return [...host.querySelectorAll<HTMLElement>('.tl-kb-key.tl-kb-lit')].map((one) =>
    Number(one.dataset['midi']),
  );
}

/** How far the row has slid, in pixels from its start. */
function slid(host: HTMLElement): number {
  const shift = /translateX\((-?[\d.]+)px\)/.exec(part(host, '.tl-kb-track').style.transform);
  return shift === null ? 0 : -Number(shift[1]);
}

/** Drags the row sideways by a distance, as a finger does. */
function drag(host: HTMLElement, by: number): void {
  const frame = part(host, '.tl-kb-window');
  const box = frame.getBoundingClientRect();
  const at = (x: number) => ({
    bubbles: true,
    pointerId: 1,
    clientX: x,
    clientY: box.top + box.height / 2,
  });
  const start = box.left + box.width / 2;
  frame.dispatchEvent(new PointerEvent('pointerdown', at(start)));
  frame.dispatchEvent(new PointerEvent('pointermove', at(start + by / 2)));
  frame.dispatchEvent(new PointerEvent('pointermove', at(start + by)));
  frame.dispatchEvent(new PointerEvent('pointerup', at(start + by)));
}

/** The keyboard drawn at once in a state, nothing moving, for a screenshot. */
function drawnIn(state: unknown, view: LessonSize | null = null) {
  const shown = drawLectureControl('keyboard', RANGE, 'top');
  if (view !== null) shown.instance.fit(view);
  shown.instance.setState(state);
  return shown;
}

beforeAll(async () => {
  usePiano();
  await useTeachTools('stage/stage-glass/stage-glass.css', 'music/keyboard/keyboard.css');
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await removeStages();
});

describe('keyboard', () => {
  it('draws its keys in one row, each C named with its octave, and each key named for screen readers', async () => {
    const { host } = drawLectureControl('keyboard', RANGE, 'top');

    expect(host.querySelectorAll('.tl-kb-key')).toHaveLength(36);
    expect(host.querySelectorAll('.tl-kb-white')).toHaveLength(21);
    expect(texts(host, '.tl-kb-letter')).toEqual(['C3', 'C4', 'C5']);
    expect(key(host, 61).getAttribute('aria-label')).toBe('C♯4 或 D♭4');
    expect(key(host, 48).tabIndex).toBe(0);
    const tops = [...host.querySelectorAll('.tl-kb-white')].map(
      (one) => one.getBoundingClientRect().top,
    );
    expect(new Set(tops).size).toBe(1);
    expect(part(host, '.tl-kb-caption').textContent).toBe('示例键盘');
    await expectNoAxeViolations(host);
  });

  it('takes in the white key beside a range that starts or ends on a black key', () => {
    const { host } = drawLectureControl(
      'keyboard',
      { from: 'C♯4', to: 'E♭4', names: 'all' },
      'top',
    );

    expect(
      [...host.querySelectorAll<HTMLElement>('.tl-kb-key')].map((one) => one.dataset['midi']),
    ).toEqual(['60', '61', '62', '63', '64']);
    expect(texts(host, '.tl-kb-letter')).toEqual(['C4', 'D', 'E']);
  });

  it('plays a tapped key on the piano and tells which key it was, by its spelling', () => {
    const play = spyPiano();
    const control = drawLectureControl('keyboard', RANGE, 'top');
    const { host, instance } = control;

    press(key(host, 60));
    expect(play.mock.calls).toEqual([[60, 0, 1.1, 0.75]]);
    expect(lit(host)).toEqual([60]);
    press(key(host, 63));
    instance.call('point.highlight', ['E♭4']);
    press(key(host, 63));
    expect(control.events).toEqual([
      { name: 'point.tap', item: 'C4' },
      { name: 'point.tap', item: 'D♯4' },
      { name: 'point.tap', item: 'E♭4' },
    ]);
    expect(key(host, 63).getAttribute('aria-label')).toBe('E♭4 或 D♯4');
  });

  it('walks the keys with the arrow keys and plays the one reached', async () => {
    const play = spyPiano();
    const control = drawLectureControl('keyboard', RANGE, 'top');
    key(control.host, 48).focus();

    await userEvent.keyboard('{ArrowRight}');
    await userEvent.keyboard('{ArrowRight}');
    await userEvent.keyboard('{Enter}');
    expect(play.mock.calls.map(([midi]) => midi)).toEqual([49, 50, 50]);
    expect(control.events.map((event) => event['item'])).toEqual(['C♯3', 'D3', 'D3']);
    expect(document.activeElement).toBe(key(control.host, 50));
  });

  it('plays nothing in a practice: a tapped key silent, unlit and untold', () => {
    const play = spyPiano();
    const control = drawControl('keyboard', RANGE, 'top');

    press(key(control.host, 60));
    expect(play).not.toHaveBeenCalled();
    expect(control.events).toEqual([]);
    expect(lit(control.host)).toEqual([]);
    expect(key(control.host, 48).tabIndex).toBe(-1);
  });

  it('lights keys with their words, and refuses a pitch it cannot read', () => {
    const { host, instance } = drawLectureControl('keyboard', RANGE, 'top');

    instance.call('point.highlight', MARKED.hl);
    expect(lit(host)).toEqual([60, 66, 70]);
    expect(texts(host, '.tl-kb-badge')).toEqual(['A', 'B', 'B♭']);
    expect(key(host, 70).getAttribute('aria-label')).toBe('B♭4 或 A♯4');
    instance.call('point.highlight', [64, 'B𝄫4']);
    expect(lit(host)).toEqual([64, 69]);
    expect(texts(host, '.tl-kb-badge')).toEqual(['B𝄫']);
    expect(() => instance.call('point.highlight', ['H4'])).toThrow('keyboard: 认不出的音 H4');
    instance.call('point.clear');
    expect(lit(host)).toEqual([]);
    expect(instance.getState()).toEqual({ hl: [], count: null });
  });

  it('counts semitones key by key, sounding each, and settles after the last number', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const play = spyPiano();
    const { host, instance } = drawLectureControl('keyboard', RANGE, 'top');
    let settled = false;

    const counted = instance.call('count.run', { from: 'C4', to: 'E4' }) as Promise<void>;
    void counted.then(() => {
      settled = true;
    });
    vi.advanceTimersByTime(4 * 560);
    expect(play.mock.calls.map(([midi]) => midi)).toEqual([60, 61, 62, 63, 64]);
    expect(texts(host, '.tl-kb-count')).toEqual(['1', '2', '3', '4']);
    await Promise.resolve();
    expect(settled).toBe(false);
    vi.advanceTimersByTime(650);
    await counted;
    expect(lit(host)).toEqual([60, 64]);
    expect(instance.getState()).toEqual({ hl: [], count: { from: 'C4', to: 'E4' } });
  });

  it('counts at once and silently when hurried, downwards too', () => {
    const play = spyPiano();
    const { host, instance } = drawLectureControl('keyboard', RANGE, 'top');

    expect(instance.call('count.run', { from: 'A4', to: 'F♯4' }, { hurry: true })).toBeUndefined();
    expect(texts(host, '.tl-kb-count')).toEqual(['1', '2', '3']);
    expect(lit(host)).toEqual([66, 69]);
    expect(play).not.toHaveBeenCalled();
  });

  it('draws the same marks again from its state', () => {
    const first = drawLectureControl('keyboard', RANGE, 'top');
    first.instance.call('point.highlight', MARKED.hl);
    first.instance.call('count.run', MARKED.count, { hurry: true });
    const state = first.instance.getState();

    const again = drawnIn(state);
    expect(again.instance.getState()).toEqual(state);
    expect(lit(again.host)).toEqual(lit(first.host));
    expect(texts(again.host, '.tl-kb-badge')).toEqual(['A', 'B', 'B♭']);
    expect(texts(again.host, '.tl-kb-count')).toEqual(['1', '2', '3', '4']);
    expect(() => again.instance.call('count.stop')).toThrow('keyboard: count.stop');
  });

  it('keeps keys a finger can hit in a narrow view, sliding the row to the keys pointed at and resting a drag on an octave', () => {
    const control = drawLectureControl('keyboard', RANGE, 'top');
    const { host, instance } = control;
    const box = part(host, '.tl-kb-case');

    instance.fit({ width: 360, height: 300 });
    expect(box.classList.contains('tl-kb-sliding')).toBe(true);
    expect(box.offsetWidth).toBeLessThanOrEqual(360);
    expect(key(host, 48).offsetWidth).toBe(39);
    instance.call('point.highlight', ['B5']);
    expect(slid(host)).toBe(504);
    drag(host, 230);
    expect(slid(host)).toBe(280);
    press(key(host, 62));
    expect(control.events).toEqual([{ name: 'point.tap', item: 'D4' }]);
    instance.fit(null);
    expect(box.classList.contains('tl-kb-sliding')).toBe(false);
    expect(slid(host)).toBe(0);
  });

  it('looks right with keys lit and labelled and a count made', async () => {
    await expectToolAtEverySize('keyboard-marked', () => drawnIn(MARKED));
  });

  it('looks right sliding in a narrow view', async () => {
    const state = { hl: [{ pitch: 'A5', label: 'A' }], count: null };
    await expectToolAtEverySize('keyboard-sliding', () =>
      drawnIn(state, { width: 360, height: 300 }),
    );
  });
});
