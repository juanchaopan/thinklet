import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { spyPiano, usePiano } from '../../../../../../testing/piano';
import { expectToolAtEverySize, part, useTeachTools } from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  removeStages,
  type DrawnControl,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../../teach/teach-paper/teach-paper';
import './score';

/**
 * Two staves in D major: four crotchets, a trill and an acciaccatura, a bar
 * with a rest, and a last note; the bass under them. Pitches in the right
 * hand: D5 E5 F♯5 G5 | A5 F♯5 | E5 D5 rest C♯5 | D5.
 */
const PIECE = [
  'X:1',
  'M:4/4',
  'L:1/4',
  '%%score {R | L}',
  'V:R clef=treble',
  'V:L clef=bass',
  'K:D',
  '[V:R] d e f g | !trill!a2 {/g}f2 | e d z c | d4 |]',
  '[V:L] D,2 A,,2 | D,4 | A,,4 | D,4 |]',
].join('\n');

/** One voice whose key changes inside its line: B in C major, then B♭ from bar 2. */
const KEY_CHANGE = ['X:1', 'L:1/4', 'K:C', 'B4 | [K:F] B4 | B4 |]'].join('\n');

/** Eight bars of one voice, several lines on any screen. */
const LONG = [
  'X:1',
  'M:4/4',
  'L:1/4',
  'K:D',
  'd e f g | a2 f2 | e d z c | d4 | f g a b | a2 g2 | f e d c | d4 |]',
].join('\n');

/** A whole note lasts this many seconds at the score's 84 crotchets a minute. */
const WHOLE = (4 * 60) / 84;

/** The trill on A5 in D major: A5 and the B5 over it, twelve times, then A5 held. */
const TRILL = [81, 83, 81, 83, 81, 83, 81, 83, 81, 83, 81, 83, 81];

/** Where the notes a value names stand on the screen, as the score says. */
function rectOf(control: DrawnControl, value: unknown): TeachRect {
  const rect = control.instance.call('positions.rect', value) as TeachRect | null;
  if (rect === null) throw new Error('No rect');
  return rect;
}

/** Presses the middle of the notes a value names, as a finger does. */
function tapAt(control: DrawnControl, value: unknown): void {
  const rect = rectOf(control, value);
  const at = {
    bubbles: true,
    clientX: rect.left + rect.width / 2,
    clientY: rect.top + rect.height / 2,
  };
  const target = document.elementFromPoint(at.clientX, at.clientY) ?? part(control.host, 'svg');
  target.dispatchEvent(new PointerEvent('pointerdown', at));
  target.dispatchEvent(new PointerEvent('pointerup', at));
}

/** The middle of the notes a value names across the sheet, as the marks over the sheet are placed. */
function acrossSheet(control: DrawnControl, value: unknown): number {
  const rect = rectOf(control, value);
  const sheet = part(control.host, '.tl-sc-sheet').getBoundingClientRect();
  return rect.left + rect.width / 2 - sheet.left;
}

function texts(host: HTMLElement, selector: string): string[] {
  return [...host.querySelectorAll(selector)].map((one) => one.textContent);
}

function sameRect(a: TeachRect, b: DOMRect | TeachRect): void {
  expect(a.left).toBeCloseTo(b.left, 0);
  expect(a.top).toBeCloseTo(b.top, 0);
  expect(a.width).toBeCloseTo(b.width, 0);
  expect(a.height).toBeCloseTo(b.height, 0);
}

/** The score drawn at once in a state, nothing moving, for a screenshot. */
function drawnIn(input: unknown, state: unknown, view: LessonSize | null = null) {
  const shown = drawLectureControl('score', input, 'top');
  if (view !== null) shown.instance.fit(view);
  shown.instance.setState(state);
  return shown;
}

beforeAll(async () => {
  usePiano();
  await useTeachTools('music/score/score.css');
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await removeStages();
});

describe('score', () => {
  it('draws the music on its paper with its caption, a play button in a lecture and a name for screen readers', async () => {
    const input = { abc: PIECE, playable: true, caption: '示例' };
    const { host } = drawLectureControl('score', input, 'top');

    const svg = part(host, '.tl-sc-box svg');
    expect(svg.querySelectorAll('.abcjs-staff').length).toBeGreaterThanOrEqual(2);
    expect(svg.getAttribute('tabindex')).toBe('0');
    expect(svg.getAttribute('aria-label')).toBe('乐谱：方向键换音符，回车听这个音');
    expect(part(host, '.tl-sc-play').getAttribute('aria-label')).toBe('播放这段谱');
    expect(part(host, '.tl-sc-caption').textContent).toBe('示例');
    await expectNoAxeViolations(host);
  });

  it('plays a tapped note on the piano and tells which note it was', () => {
    const play = spyPiano();
    const control = drawLectureControl('score', { abc: PIECE }, 'top');

    tapAt(control, { bar: 1, voice: 'R', notes: [2] });
    expect(play.mock.calls).toEqual([[78, 0, 0.9, 0.75]]);
    expect(control.host.querySelector('.tl-sc-lit')).not.toBeNull();
    tapAt(control, { bar: 1, voice: 'L', notes: [1] });
    expect(play.mock.calls[1]).toEqual([45, 0, 0.9, 0.75]);
    expect(control.events).toEqual([
      { name: 'point.tap', item: { bar: 1, voice: 'R', notes: [2] } },
      { name: 'point.tap', item: { bar: 1, voice: 'L', notes: [1] } },
    ]);
  });

  it('plays a tapped trill and acciaccatura out as they are played', () => {
    const play = spyPiano();
    const control = drawLectureControl('score', { abc: PIECE }, 'top');

    tapAt(control, { bar: 2, voice: 'R', notes: [0] });
    expect(play.mock.calls.map(([midi]) => midi)).toEqual(TRILL);
    expect(play.mock.calls[1]?.[1]).toBeCloseTo(0.085, 3);
    expect(play.mock.calls[12]?.[1]).toBeCloseTo(12 * 0.085, 3);
    expect(play.mock.calls[12]?.[2]).toBe(0.7);

    play.mockClear();
    tapAt(control, { bar: 2, voice: 'R', notes: [1] });
    expect(play.mock.calls).toEqual([
      [79, 0, 0.06, 0.75],
      [78, 0.06, 0.9, 0.75],
    ]);
  });

  it('keeps a key change from where it is written, also when only the bars after it are drawn', () => {
    const play = spyPiano();
    const control = drawLectureControl('score', { abc: KEY_CHANGE }, 'top');

    tapAt(control, { bar: 1, notes: [0] });
    tapAt(control, { bar: 2, notes: [0] });
    control.instance.call('point.focus', { bars: [3, 3] }, { hurry: true });
    tapAt(control, { bar: 3, notes: [0] });
    expect(play.mock.calls.map(([midi]) => midi)).toEqual([71, 70, 70]);
    expect(control.events.at(-1)).toEqual({
      name: 'point.tap',
      item: { bar: 3, voice: '0', notes: [0] },
    });
  });

  it('walks the notes with the arrow keys and plays the one reached', async () => {
    const play = spyPiano();
    const control = drawLectureControl('score', { abc: PIECE }, 'top');
    part(control.host, '.tl-sc-box svg').focus();

    await userEvent.keyboard('{ArrowRight}');
    await userEvent.keyboard('{ArrowRight}');
    await userEvent.keyboard('{ArrowLeft}');
    await userEvent.keyboard('{Enter}');
    expect(play.mock.calls.map(([midi]) => midi)).toEqual([74, 76, 74, 74]);
    expect(control.events.at(-1)).toEqual({
      name: 'point.tap',
      item: { bar: 1, voice: 'R', notes: [0] },
    });
  });

  it('plays some bars in time, every voice and every rest, the playhead walking with the first voice', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const play = spyPiano();
    const control = drawLectureControl('score', { abc: PIECE }, 'top');
    const playhead = part(control.host, '.tl-sc-playhead');

    const played = control.instance.call('play.run', { bars: [3, 3] }) as Promise<void>;
    expect(play.mock.calls.map(([midi]) => midi)).toEqual([76, 74, 73, 45]);
    const starts = play.mock.calls.map(([, at]) => at ?? NaN);
    expect(starts[0]).toBeCloseTo(0, 5);
    expect(starts[1]).toBeCloseTo(WHOLE / 4, 5);
    expect(starts[2]).toBeCloseTo((3 * WHOLE) / 4, 5);
    expect(starts[3]).toBeCloseTo(0, 5);
    expect(play.mock.calls[3]?.[2]).toBeCloseTo(WHOLE, 5);

    vi.advanceTimersByTime(1);
    expect(playhead.classList.contains('tl-sc-on')).toBe(true);
    const first = acrossSheet(control, { bar: 3, voice: 'R', notes: [0] });
    expect(Math.abs(Number.parseFloat(playhead.style.left) - first)).toBeLessThan(1);
    vi.advanceTimersByTime((WHOLE / 4) * 1000);
    const second = acrossSheet(control, { bar: 3, voice: 'R', notes: [1] });
    expect(Math.abs(Number.parseFloat(playhead.style.left) - second)).toBeLessThan(1);
    expect(second).toBeGreaterThan(first);

    vi.advanceTimersByTime(WHOLE * 1000);
    await played;
    expect(playhead.classList.contains('tl-sc-on')).toBe(false);
  });

  it('plays a trill and an acciaccatura out within their notes when it plays the music', () => {
    const play = spyPiano();
    const control = drawLectureControl('score', { abc: PIECE }, 'top');

    void control.instance.call('play.run', { bars: [2, 2] });
    const calls = play.mock.calls.map(([midi, at = 0, length = 0]) => ({ midi, at, length }));
    expect(calls.map(({ midi }) => midi)).toEqual([...TRILL, 79, 78, 50]);
    const trillEnd = calls[12];
    expect((trillEnd?.at ?? 0) + (trillEnd?.length ?? 0)).toBeCloseTo(WHOLE / 2, 5);
    expect(calls[13]).toEqual({ midi: 79, at: WHOLE / 2, length: 0.06 });
    expect(calls[14]?.at).toBeCloseTo(WHOLE / 2 + 0.06, 5);
    expect(calls[14]?.length).toBeCloseTo(WHOLE / 2 - 0.06, 5);
    control.instance.call('play.stop');
  });

  it('plays all the music from its button, and stops at a second press', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const voice = { stop: vi.fn() };
    const play = spyPiano(voice);
    const control = drawLectureControl('score', { abc: PIECE, playable: true }, 'top');
    const button = part(control.host, '.tl-sc-play');

    button.click();
    expect(play).toHaveBeenCalledTimes(28);
    expect(button.getAttribute('aria-label')).toBe('停止');
    const last = Math.max(...play.mock.calls.map(([, at]) => at ?? 0));
    expect(last).toBeCloseTo(3 * WHOLE, 5);
    button.click();
    expect(voice.stop).toHaveBeenCalledTimes(28);
    expect(button.getAttribute('aria-label')).toBe('播放这段谱');
  });

  it('plays nothing in a practice: no button, a tapped note silent and untold', () => {
    const play = spyPiano();
    const control = drawControl('score', { abc: PIECE, playable: true }, 'top');

    expect(control.host.querySelector('.tl-sc-play')).toBeNull();
    expect(part(control.host, '.tl-sc-box svg').hasAttribute('tabindex')).toBe(false);
    tapAt(control, { bar: 1, voice: 'R', notes: [0] });
    expect(control.instance.call('play.run')).toBeUndefined();
    expect(play).not.toHaveBeenCalled();
    expect(control.events).toEqual([]);
    expect(control.host.querySelector('.tl-sc-lit')).toBeNull();
  });

  it('names notes by bar, voice and place, by chord, and by a chord’s lowest note', () => {
    const control = drawLectureControl('score', { abc: PIECE }, 'top');
    const right = rectOf(control, { bar: 1, voice: 'R', notes: [2] });
    const left = rectOf(control, { bar: 1, voice: 'L', notes: [1] });

    const chord = rectOf(control, { bar: 1, chord: 2 });
    expect(chord.left).toBeCloseTo(Math.min(right.left, left.left), 0);
    expect(chord.top).toBeCloseTo(right.top, 0);
    expect(chord.top + chord.height).toBeCloseTo(left.top + left.height, 0);
    sameRect(rectOf(control, { bar: 1, chord: 2, low: true }), left);
    sameRect(rectOf(control, null), part(control.host, '.tl-sc-paper').getBoundingClientRect());
  });

  it('hangs each bracket on the line of its own notes, under or over it', () => {
    const brackets = [
      { bar: 1, label: 1 },
      { from: { bar: 5, chord: 0 }, to: { bar: 5, chord: 2 }, label: 2, above: true },
    ];
    const control = drawLectureControl('score', { abc: LONG, brackets }, 'top');
    const [under, over] = [...control.host.querySelectorAll('.tl-sc-bracket-line')].map((one) =>
      one.getBoundingClientRect(),
    );
    const first = rectOf(control, { bar: 1, notes: [0, 3] });
    const fifth = rectOf(control, { bar: 5, notes: [0, 2] });

    expect(fifth.top).toBeGreaterThan(first.top + first.height);
    expect(under?.top).toBeGreaterThan(first.top + first.height);
    expect(under?.bottom).toBeLessThan(fifth.top);
    expect(over?.bottom).toBeLessThan(fifth.top);
    expect(over?.top).toBeGreaterThan(first.top + first.height);
    expect(over?.left).toBeLessThan(fifth.left);
    expect(texts(control.host, '.tl-sc-bracket-no')).toEqual(['1', '2']);
  });

  it('draws only the voices and bars of a focus, the bars keeping their numbers', () => {
    const control = drawLectureControl('score', { abc: PIECE }, 'top');
    const { instance, host } = control;
    const paper = part(host, '.tl-sc-paper');

    instance.call('point.focus', { voices: ['R'], bars: [2, 3] }, { hurry: true });
    sameRect(rectOf(control, { bar: 1, voice: 'R', notes: [0] }), paper.getBoundingClientRect());
    sameRect(rectOf(control, { bar: 2, voice: 'L', notes: [0] }), paper.getBoundingClientRect());
    tapAt(control, { bar: 3, voice: 'R', notes: [2] });
    expect(control.events).toEqual([
      { name: 'point.tap', item: { bar: 3, voice: 'R', notes: [2] } },
    ]);
    expect(instance.getState()).toMatchObject({ focus: { voices: ['R'], bars: [2, 3] } });

    instance.call('point.focus', null, { hurry: true });
    expect(rectOf(control, { bar: 1, voice: 'L', notes: [0] }).width).toBeLessThan(40);
  });

  it('counts the lines and spaces between two notes, sounding each, and settles after the last', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const play = spyPiano();
    const control = drawLectureControl('score', { abc: PIECE }, 'top');
    let settled = false;

    const value = { bar: 1, voice: 'R', notes: [0, 3] };
    const counted = control.instance.call('count.run', value) as Promise<void>;
    void counted.then(() => {
      settled = true;
    });
    vi.advanceTimersByTime(4 * 620);
    expect(play.mock.calls.map(([midi]) => midi)).toEqual([74, 76, 78, 79]);
    expect(texts(control.host, '.tl-sc-step')).toEqual(['1', '2', '3', '4']);
    expect(control.host.querySelectorAll('.tl-sc-ghost')).toHaveLength(2);
    await Promise.resolve();
    expect(settled).toBe(false);
    vi.advanceTimersByTime(700);
    await counted;
    expect(control.instance.getState()).toMatchObject({ steps: value });
  });

  it('counts at once and silently when hurried', () => {
    const play = spyPiano();
    const control = drawLectureControl('score', { abc: PIECE }, 'top');

    const value = { bar: 3, voice: 'R', notes: [0, 2] };
    expect(control.instance.call('count.run', value, { hurry: true })).toBeUndefined();
    expect(texts(control.host, '.tl-sc-step')).toEqual(['1', '2', '3']);
    expect(play).not.toHaveBeenCalled();
  });

  it('lights, spotlights and labels notes, and draws the same marks again from its state', () => {
    const input = { abc: PIECE, brackets: [{ bar: 2, label: 1 }] };
    const { instance, host } = drawLectureControl('score', input, 'top');

    instance.call('point.spotlight', { bar: 2 });
    expect(host.querySelectorAll('.tl-sc-dim').length).toBeGreaterThan(0);
    expect(part(host, '.tl-sc-bracket').classList.contains('tl-sc-lit')).toBe(true);
    instance.call('point.highlight', { bar: 1, voice: 'R', notes: [0], key: true });
    expect(host.querySelectorAll('.abcjs-key-signature.tl-sc-lit').length).toBeGreaterThan(0);
    instance.call('point.label', [{ bar: 1, voice: 'R', notes: [3], label: 'A' }]);
    expect(texts(host, '.tl-sc-label')).toEqual(['A']);
    const state = instance.getState();

    const again = drawLectureControl('score', input, 'top');
    again.instance.setState(state);
    expect(again.instance.getState()).toEqual(state);
    expect(texts(again.host, '.tl-sc-label')).toEqual(['A']);
    expect(texts(again.host, '.tl-sc-bracket-no')).toEqual(['1']);

    instance.call('point.clear');
    expect(host.querySelector('.tl-sc-label')).toBeNull();
    expect(host.querySelector('.tl-sc-dim')).toBeNull();
    expect(() => instance.call('point.wave')).toThrow('score: point.wave');
  });

  it('shows whole lines in a view too low for the music, keeping the line in focus in the middle', () => {
    const { instance, host } = drawLectureControl('score', { abc: LONG }, 'top');
    const pane = part(host, '.tl-sc-window');

    instance.fit({ width: 360, height: 170 });
    expect(pane.classList.contains('tl-sc-rolled')).toBe(true);
    expect(pane.classList.contains('tl-sc-more-down')).toBe(true);
    instance.call('point.highlight', { bar: 8, notes: [0] });
    expect(pane.classList.contains('tl-sc-more-up')).toBe(true);
    expect(part(host, '.tl-sc-sheet').style.transform).toMatch(/^translateY\(-\d/);
    instance.fit(null);
    expect(pane.classList.contains('tl-sc-rolled')).toBe(false);
  });

  it('looks right lit and labelled under a spotlight, with brackets and bar numbers', async () => {
    const input = {
      abc: LONG,
      barNumbers: true,
      playable: true,
      brackets: [
        { bar: 3, label: 'A' },
        { bar: 6, chord: 1, label: 'B', above: true },
      ],
    };
    const state = {
      spot: 2,
      labels: [
        { bar: 1, notes: [1], label: '1' },
        { bar: 1, notes: [2], label: '2' },
      ],
    };
    await expectToolAtEverySize('score-marked', () => drawnIn(input, state));
  });

  it('looks right focused on some bars of one voice, a count drawn', async () => {
    const state = {
      focus: { voices: ['R'], bars: [2, 3] },
      steps: { bar: 3, voice: 'R', notes: [0, 2] },
    };
    await expectToolAtEverySize('score-focused', () => drawnIn({ abc: PIECE }, state));
  });

  it('looks right showing whole lines in a low view', async () => {
    const state = { hl: { bar: 6, notes: [0, 1] } };
    await expectToolAtEverySize('score-rolled', () =>
      drawnIn({ abc: LONG }, state, { width: 360, height: 170 }),
    );
  });
});
