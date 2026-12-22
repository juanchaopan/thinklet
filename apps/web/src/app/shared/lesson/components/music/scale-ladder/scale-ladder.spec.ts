import {
  drawControl,
  drawLectureControl,
  removeStages,
} from '../../../engine/testing/stage-controls';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { spyPiano, usePiano } from '../../../../../../testing/piano';
import {
  expectToolAtEverySize,
  part,
  press,
  useTeachTools,
} from '../../../../../../testing/teach-tools';
import { userEvent } from 'vitest/browser';
import '../../base/sound/sound';
import '../../stage/stage-glass/stage-glass';
import '../../teach/teach-paper/teach-paper';
import './scale-ladder';

const BASIC = { tonic: 'Eb', scale: 'major', playable: true, caption: '示例音级梯' };

const CHORDED = {
  tonic: 'Bb',
  scale: 'major',
  chords: [1, 2, 4, 5],
  words: { root: '根音', third: '三音', fifth: '五音' },
};

function rung(host: HTMLElement, degree: number): HTMLElement {
  return part(host, `.tl-sl-rung[data-degree="${String(degree)}"]`);
}

function texts(host: HTMLElement, selector: string): string[] {
  return [...host.querySelectorAll(selector)].map((one) => one.textContent);
}

function litRungs(host: HTMLElement): number[] {
  return [...host.querySelectorAll<HTMLElement>('.tl-sl-rung.tl-sl-lit')].map((one) =>
    Number(one.dataset['degree']),
  );
}

function slidY(host: HTMLElement): number {
  const shift = /translateY\((-?[\d.]+)px\)/.exec(part(host, '.tl-sl-frame').style.transform);
  return shift === null ? 0 : -Number(shift[1]);
}

function dragVertical(host: HTMLElement, by: number): void {
  const win = part(host, '.tl-sl-window');
  const box = win.getBoundingClientRect();
  const at = (y: number) => ({
    bubbles: true,
    pointerId: 1,
    clientX: box.left + box.width / 2,
    clientY: y,
  });
  const start = box.top + box.height / 2;
  win.dispatchEvent(new PointerEvent('pointerdown', at(start)));
  win.dispatchEvent(new PointerEvent('pointermove', at(start + by / 2)));
  win.dispatchEvent(new PointerEvent('pointermove', at(start + by)));
  win.dispatchEvent(new PointerEvent('pointerup', at(start + by)));
}

function drawnIn(input: unknown, state: unknown, view: LessonSize | null = null) {
  const shown = drawLectureControl('scale-ladder', input, 'top');
  if (view !== null) shown.instance.fit(view);
  shown.instance.setState(state);
  return shown;
}

beforeAll(async () => {
  usePiano();
  await useTeachTools('stage/stage-glass/stage-glass.css', 'music/scale-ladder/scale-ladder.css');
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await removeStages();
});

describe('scale ladder', () => {
  it('draws rungs spaced by semitone with numerals, technical names and accessible labels', async () => {
    const { host } = drawLectureControl('scale-ladder', BASIC, 'top');

    expect(host.querySelectorAll('.tl-sl-rung')).toHaveLength(8);
    const y = (d: number) => rung(host, d).getBoundingClientRect().top;
    const tone = y(1) - y(2);
    const semitone = y(3) - y(4);
    expect(tone).toBeCloseTo(2 * semitone, 0);
    expect(texts(host, '.tl-sl-num')).toEqual(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'I']);
    expect(texts(host, '.tl-sl-tech')).toEqual([
      'Tonic',
      'Supertonic',
      'Mediant',
      'Subdominant',
      'Dominant',
      'Submediant',
      'Leading note',
      'Tonic',
    ]);
    expect(rung(host, 1).textContent.replace(/\s+/g, ' ').trim()).toBe('第 1 级 I E♭ Tonic');
    expect(rung(host, 1).tabIndex).toBe(0);
    expect(part(host, '.tl-sl-play').getAttribute('aria-label')).toBe('播放');
    expect(part(host, '.tl-sl-caption').textContent).toBe('示例音级梯');
    await expectNoAxeViolations(host);
  });

  it('plays a tapped rung and emits point.tap, and walks rungs with arrow keys', async () => {
    const play = spyPiano();
    const control = drawLectureControl('scale-ladder', BASIC, 'top');

    press(rung(control.host, 3));
    expect(play).toHaveBeenCalledWith(67, 0, 1.1, undefined);
    expect(litRungs(control.host)).toEqual([3]);
    expect(control.events).toEqual([{ name: 'point.tap', item: 3 }]);

    rung(control.host, 1).focus();
    await userEvent.keyboard('{ArrowUp}');
    await userEvent.keyboard('{ArrowUp}');
    await userEvent.keyboard('{Enter}');
    expect(control.events.map((ev) => ev['item'])).toEqual([3, 2, 3, 3]);
    expect(document.activeElement).toBe(rung(control.host, 3));
    await userEvent.keyboard('{Escape}');
    expect(litRungs(control.host)).toEqual([]);
  });

  it('stays silent and hides the play button in a practice', () => {
    const play = spyPiano();
    const control = drawControl('scale-ladder', BASIC, 'top');

    expect(control.host.querySelector('.tl-sl-play')).toBeNull();
    expect(rung(control.host, 1).tabIndex).toBe(-1);
    press(rung(control.host, 2));
    expect(play).not.toHaveBeenCalled();
    expect(control.events).toEqual([]);
    expect(control.instance.call('play.run')).toBeUndefined();
    expect(control.instance.call('chord.play', [1, 5])).toBeUndefined();
  });

  it('masks and reveals names, labels rungs, marks T/S steps and changes key/form', () => {
    const { host, instance } = drawLectureControl(
      'scale-ladder',
      { tonic: 'G#', scale: 'natural minor', mask: { name: [6, 7] } },
      'top',
    );

    expect(rung(host, 6).querySelector('.tl-sl-q')).not.toBeNull();
    expect(rung(host, 7).textContent).toContain('音名未知');
    expect(rung(host, 7).querySelector('.tl-sl-tech')?.textContent).toBe('Subtonic');

    instance.call('point.label', { 6: 'X', 7: 'Y' }, { hurry: true });
    expect(texts(host, '.tl-sl-badge')).toEqual(['X', 'Y']);

    instance.call('mask.reveal', { name: [6, 7] }, { hurry: true });
    expect(rung(host, 6).querySelector('.tl-sl-q')).toBeNull();

    instance.call('point.steps', true, { hurry: true });
    expect(texts(host, '.tl-sl-step')).toEqual(['T', 'S', 'T', 'T', 'S', 'T', 'T']);

    instance.call('set.key', { scale: 'harmonic minor' }, { hurry: true });
    instance.call('point.steps', true, { hurry: true });
    expect(texts(host, '.tl-sl-step')).toEqual(['T', 'S', 'T', 'T', 'S', 'T+S', 'S']);
    expect(rung(host, 7).querySelector('.tl-sl-tech')?.textContent).toBe('Leading note');
    expect(rung(host, 7).textContent).toContain('F𝄪');

    instance.call('mask.hide', { technical: 'all' });
    expect(host.querySelectorAll('.tl-sl-tech .tl-sl-q')).toHaveLength(8);
  });

  it('counts degrees step by step, sounding each, and settles after the last', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const play = spyPiano();
    const { host, instance } = drawLectureControl('scale-ladder', BASIC, 'top');
    let settled = false;

    const counted = instance.call('count.run', { from: 1, to: 4 }) as Promise<void>;
    void counted.then(() => {
      settled = true;
    });
    vi.advanceTimersByTime(3 * 520);
    expect(texts(host, '.tl-sl-count')).toEqual(['1', '2', '3', '4']);
    expect(play).toHaveBeenCalledTimes(4);
    await Promise.resolve();
    expect(settled).toBe(false);
    vi.advanceTimersByTime(600);
    await counted;
    expect(litRungs(host)).toEqual([1, 4]);
  });

  it('plays melodic minor up then down, sliding the 6th and 7th rungs for the descent', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const play = spyPiano();
    const { host, instance } = drawLectureControl(
      'scale-ladder',
      { tonic: 'A', scale: 'melodic minor', playable: true },
      'top',
    );

    const played = instance.call('play.run') as Promise<void>;
    expect(part(host, '.tl-sl-play').getAttribute('aria-label')).toBe('停止');
    vi.advanceTimersByTime(10000);
    await played;
    const midis = play.mock.calls.map(([midi]) => midi);
    expect(midis).toEqual([57, 59, 60, 62, 64, 66, 68, 69, 67, 65, 64, 62, 60, 59, 57]);
    expect(part(host, '.tl-sl-play').getAttribute('aria-label')).toBe('播放');
  });

  it('stands chord columns, matches rungs with beams, voices inversions and plays chords', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const play = spyPiano();
    const { host, instance } = drawLectureControl('scale-ladder', CHORDED, 'top');

    const stood = instance.call('chord.stand', [1, 4]) as Promise<void>;
    await vi.advanceTimersByTimeAsync(450 + 3 * 420 + 1300 + 450 + 3 * 420 + 1300);
    await stood;
    expect(host.querySelectorAll('.tl-sl-col:not(.tl-sl-off)')).toHaveLength(2);
    expect(play.mock.calls.length).toBeGreaterThanOrEqual(12);

    instance.call('chord.stand', [2, 5], { hurry: true });
    expect(host.querySelectorAll('.tl-sl-col:not(.tl-sl-off)')).toHaveLength(4);

    instance.call('chord.match', [1, 3], { hurry: true });
    expect(host.querySelectorAll('.tl-sl-beam')).toHaveLength(2);
    expect(host.querySelectorAll('.tl-sl-col.tl-sl-lit')).toHaveLength(1);
    expect(host.querySelectorAll('.tl-sl-col.tl-sl-dim')).toHaveLength(3);

    instance.call('chord.match', { at: [2], chords: [5] }, { hurry: true });
    expect(host.querySelectorAll('.tl-sl-col.tl-sl-lit')).toHaveLength(1);

    instance.call('chord.bass', { chord: 1, at: 5 }, { hurry: true });
    expect(texts(host, '.tl-sl-colhead')).toEqual(['Ic', 'II', 'IV', 'V']);
    expect(host.querySelectorAll('.tl-sl-role:not([hidden])')).toHaveLength(4);
    expect(host.querySelectorAll('.tl-sl-dot.tl-sl-low')).toHaveLength(1);

    play.mockClear();
    const cadence = instance.call('chord.play', [5, 1]) as Promise<void>;
    await vi.advanceTimersByTimeAsync(2 * 1150 + 100);
    await cadence;
    expect(play).toHaveBeenCalledTimes(6);

    instance.call('point.highlight', [4]);
    expect(host.querySelectorAll('.tl-sl-beam')).toHaveLength(0);
    expect(texts(host, '.tl-sl-colhead')).toEqual(['I', 'II', 'IV', 'V']);
  });

  it('spotlights rungs, clears marks while keeping key/masks/stood columns, and restores state', () => {
    const first = drawLectureControl('scale-ladder', CHORDED, 'top');
    first.instance.call('chord.stand', [1, 2, 4, 5], { hurry: true });
    first.instance.call('mask.hide', { name: [7] });
    first.instance.call('point.spotlight', [5, 6, 7, 8]);
    first.instance.call('chord.match', [4, 6], { hurry: true });
    first.instance.call('chord.bass', { chord: 4, at: 6 }, { hurry: true });
    const state = first.instance.getState();

    const again = drawnIn(CHORDED, state);
    expect(again.instance.getState()).toEqual(state);
    expect(texts(again.host, '.tl-sl-colhead')).toEqual(['I', 'II', 'IVb', 'V']);
    expect(again.host.querySelectorAll('.tl-sl-beam')).toHaveLength(2);
    expect(again.host.querySelectorAll('.tl-sl-rung.tl-sl-dim')).toHaveLength(4);

    again.instance.call('point.clear');
    expect(again.instance.getState()).toMatchObject({
      key: { tonic: 'Bb', scale: 'major' },
      stood: [1, 2, 4, 5],
      hl: [],
      spot: null,
      match: null,
      bass: null,
    });
    expect(again.host.querySelectorAll('.tl-sl-col:not(.tl-sl-off)')).toHaveLength(4);
    expect(() => again.instance.call('chord.wave')).toThrow('scale-ladder: chord.wave');
  });

  it('shrinks and slides inside a short view, following lit rungs and snapping a drag', () => {
    const { host, instance } = drawLectureControl('scale-ladder', CHORDED, 'top');
    const box = part(host, '.tl-sl-case');

    instance.fit({ width: 320, height: 220 });
    expect(box.classList.contains('tl-sl-sliding')).toBe(true);
    instance.call('point.highlight', [1]);
    expect(slidY(host)).toBeGreaterThan(0);
    const before = slidY(host);
    dragVertical(host, 90);
    expect(slidY(host)).toBeLessThan(before);
    instance.fit(null);
    expect(box.classList.contains('tl-sl-sliding')).toBe(false);
    expect(slidY(host)).toBe(0);
  });

  it('looks right with steps, masks, labels and a count', async () => {
    const state = {
      key: { tonic: 'G#', scale: 'harmonic minor' },
      masked: { name: [7], numeral: [], technical: [] },
      hl: [6, 7],
      spot: null,
      labels: { 6: 'X', 7: 'Y' },
      steps: true,
      count: { from: 1, to: 6 },
      stood: [],
      match: null,
      bass: null,
    };
    await expectToolAtEverySize('scale-ladder-steps', () =>
      drawnIn({ tonic: 'G#', scale: 'harmonic minor' }, state),
    );
  });

  it('looks right with chord columns stood, matched and voiced', async () => {
    const state = {
      key: { tonic: 'Bb', scale: 'major' },
      masked: { name: [], numeral: [], technical: [] },
      hl: [4, 6, 8],
      spot: null,
      labels: {},
      steps: false,
      count: null,
      stood: [1, 2, 4, 5],
      match: { at: [4, 6], chords: null },
      bass: { chord: 4, at: 6 },
    };
    await expectToolAtEverySize('scale-ladder-chords', () => drawnIn(CHORDED, state));
  });
});
