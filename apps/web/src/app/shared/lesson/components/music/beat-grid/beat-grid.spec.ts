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
  controlStage,
  drawControl,
  drawLectureControl,
  removeStages,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../../teach/teach-paper/teach-paper';
import './beat-grid';

/** A bar of four crotchet beats: a crotchet, two quavers, a quaver triplet, then a quaver rest and a quaver. */
const BAR = 'X:1\nL:1/16\nK:C\nB4 B2B2 (3B2B2B2 z2B2|';
const INPUT = { abc: BAR, meter: '?', playable: true, caption: '示例小节' };

/** The same length written as two tied crotchets and a minim. */
const TIED = 'X:1\nL:1/4\nK:C\nB- B B2|';

const MARKED = {
  abc: BAR,
  meter: '4/4',
  sub: ['1/16'],
  counts: ['1/8'],
  labels: [
    { notes: [0], label: '1' },
    { notes: [3], label: '3' },
  ],
  hl: [3, 4, 5],
  spot: null,
};

/** Every kind of mark, as the commands that make them. */
const MARKS = [
  ['meter.show', '4/4'],
  ['meter.subdivide', '1/16'],
  ['count.run', '1/8'],
  ['point.label', MARKED.labels],
  ['point.highlight', { notes: [3, 4, 5] }],
  ['point.spotlight', { notes: [3, 5] }],
] as const;

/** A crotchet at the grid's tempo, in seconds. */
const CROTCHET = 60 / 72;

function texts(host: HTMLElement, selector: string): string[] {
  return [...host.querySelectorAll(selector)].map((one) => one.textContent);
}

/** The notes and rests the grid drew, each counted once however many rows it covers. */
function tiles(host: HTMLElement): number {
  const parts = host.querySelectorAll('.tl-bg-part');
  return new Set([...parts].map((one) => one.getAttribute('data-i'))).size;
}

function lit(host: HTMLElement): number[] {
  const parts = host.querySelectorAll<SVGGElement>('.tl-bg-part.tl-bg-lit');
  return [...new Set([...parts].map((one) => Number(one.dataset['i'])))];
}

/** A note's head, to press. */
function head(host: HTMLElement, i: number): Element {
  return part(host, `.tl-bg-part[data-i="${String(i)}"] .tl-bg-glyph`);
}

function cell(host: HTMLElement, beat: number): Element {
  return part(host, `.tl-bg-cell[data-beat="${String(beat)}"]`);
}

/** The grid drawn at once in a state, nothing moving, for a screenshot. */
function drawnIn(state: unknown) {
  const shown = drawLectureControl('beat-grid', INPUT, 'top');
  shown.instance.setState(state);
  return shown;
}

beforeAll(async () => {
  usePiano();
  await useTeachTools('music/beat-grid/beat-grid.css');
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await removeStages();
});

describe('beat grid', () => {
  it('lays a bar out in proportion to time, with a question mark for a meter still to find', async () => {
    const { host } = drawLectureControl('beat-grid', INPUT, 'top');

    expect(host.querySelectorAll('.tl-bg-row')).toHaveLength(1);
    expect(tiles(host)).toBe(8);
    expect(host.querySelectorAll('.tl-bg-rest')).toHaveLength(1);
    expect(part(host, '.tl-bg-sig').hasAttribute('data-unknown')).toBe(true);
    expect(host.querySelectorAll('.tl-bg-cell')).toHaveLength(0);
    expect(part(host, '.tl-bg-tupno').textContent).toBe('3');
    const ribbon = (i: number) =>
      part(host, `.tl-bg-part[data-i="${String(i)}"] .tl-bg-ribbon`).getBoundingClientRect();
    expect(ribbon(1).left - ribbon(0).left).toBeCloseTo(2 * (ribbon(2).left - ribbon(1).left), 0);
    expect(part(host, '.tl-bg-card').getAttribute('aria-label')).toBe('节拍格');
    expect(part(host, '.tl-bg-play').getAttribute('aria-label')).toBe('播放');
    expect(part(host, '.tl-bg-caption').textContent).toBe('示例小节');
    await expectNoAxeViolations(host);
  });

  it('shows a meter in its beats: simple, compound, and odd ones grouped as the workflow says', () => {
    const { host, instance } = drawLectureControl('beat-grid', INPUT, 'top');

    expect(instance.call('meter.show', '4/4', { hurry: true })).toBeUndefined();
    expect(texts(host, '.tl-bg-sig')).toEqual(['4', '4']);
    expect(texts(host, '.tl-bg-beatno')).toEqual(['1', '2', '3', '4']);
    instance.call('meter.show', '12/16', { hurry: true });
    expect(texts(host, '.tl-bg-beatno')).toEqual(['1', '2', '3', '4']);
    instance.call('meter.show', { sig: '7/8', group: [3, 2, 2] }, { hurry: true });
    expect(texts(host, '.tl-bg-beatno')).toEqual(['1', '2', '3']);
    expect(host.querySelector('.tl-bg-missing')).toBeNull();
    expect(host.querySelectorAll('.tl-bg-over').length).toBeGreaterThan(0);
    instance.call('meter.show', 'C', { hurry: true });
    expect(texts(host, '.tl-bg-sig')).toEqual(['C']);
    expect(host.querySelectorAll('.tl-bg-over')).toHaveLength(0);
  });

  it('lines two grids of the same width up beat for beat', () => {
    const stage = controlStage();
    const bar = drawLectureControl('beat-grid', { abc: BAR, meter: '4/4' }, 'top', stage);
    const tied = drawLectureControl('beat-grid', { abc: TIED, meter: '4/4' }, 'bottom', stage);

    for (const beat of [1, 2, 3, 4]) {
      expect(cell(tied.host, beat).getBoundingClientRect().left).toBeCloseTo(
        cell(bar.host, beat).getBoundingClientRect().left,
        1,
      );
    }
    expect(tied.host.querySelectorAll('.tl-bg-row')).toHaveLength(1);
  });

  it('plays a tapped note for its real length and tells which it was; a tapped beat tells its number', () => {
    const play = spyPiano();
    const control = drawLectureControl('beat-grid', { abc: BAR, meter: '4/4' }, 'top');
    const { host } = control;

    press(head(host, 0));
    expect(play.mock.calls).toEqual([[71, 0, expect.closeTo(CROTCHET, 3), 0.75]]);
    expect(lit(host)).toEqual([0]);
    press(cell(host, 3));
    expect(cell(host, 3).classList.contains('tl-bg-lit')).toBe(true);
    expect(lit(host)).toEqual([]);
    expect(control.events).toEqual([
      { name: 'point.tap', item: { notes: [0] } },
      { name: 'point.tap', item: { beat: 3 } },
    ]);
  });

  it('walks the notes with the arrow keys, playing each, and lets go with Esc', async () => {
    const play = spyPiano();
    const control = drawLectureControl('beat-grid', { abc: BAR, meter: '4/4' }, 'top');
    part(control.host, '.tl-bg-card').focus();

    await userEvent.keyboard('{ArrowRight}');
    await userEvent.keyboard('{ArrowRight}');
    await userEvent.keyboard('{Enter}');
    expect(play).toHaveBeenCalledTimes(3);
    expect(control.events.map((event) => event['item'])).toEqual([
      { notes: [0] },
      { notes: [1] },
      { notes: [1] },
    ]);
    await userEvent.keyboard('{Escape}');
    expect(lit(control.host)).toEqual([]);
  });

  it('sounds nothing in a practice: a tap only presses', () => {
    const play = spyPiano();
    const control = drawControl('beat-grid', { ...INPUT, meter: '4/4' }, 'top');

    press(head(control.host, 0));
    press(cell(control.host, 2));
    expect(play).not.toHaveBeenCalled();
    expect(control.events).toEqual([]);
    expect(control.host.querySelector('.tl-bg-play')).toBeNull();
    expect(part(control.host, '.tl-bg-card').tabIndex).toBe(-1);
  });

  it('counts a unit across the bar cell by cell, sounding the notes over each, and settles after the last', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const play = spyPiano();
    const { host, instance } = drawLectureControl('beat-grid', { abc: BAR, meter: '4/4' }, 'top');
    let settled = false;

    const counted = instance.call('count.run', '1/8') as Promise<void>;
    void counted.then(() => {
      settled = true;
    });
    vi.advanceTimersByTime(8 * 520);
    expect(texts(host, '.tl-bg-countno')).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
    expect(play).toHaveBeenCalledTimes(7);
    await Promise.resolve();
    expect(settled).toBe(false);
    vi.advanceTimersByTime(650);
    await counted;
    expect(lit(host)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('counts at once and silently when hurried, and marks a smaller unit on the ruler', () => {
    const play = spyPiano();
    const { host, instance } = drawLectureControl('beat-grid', { abc: BAR, meter: '4/4' }, 'top');

    expect(instance.call('count.run', '1/4', { hurry: true })).toBeUndefined();
    expect(texts(host, '.tl-bg-countno')).toEqual(['1', '2', '3', '4']);
    instance.call('meter.subdivide', '1/16', { hurry: true });
    expect(host.querySelectorAll('.tl-bg-sub')).toHaveLength(17);
    expect(play).not.toHaveBeenCalled();
  });

  it('lights, labels and spotlights notes, and takes every mark away again', () => {
    const { host, instance } = drawLectureControl('beat-grid', { abc: BAR, meter: '4/4' }, 'top');

    instance.call('point.highlight', { notes: [1, 2] });
    expect(lit(host)).toEqual([1, 2]);
    instance.call('point.highlight', [{ notes: [0] }, { notes: [7] }]);
    expect(lit(host)).toEqual([0, 7]);
    instance.call('point.label', [{ notes: [3, 4, 5], label: '3' }], { hurry: true });
    expect(texts(host, '.tl-bg-badge')).toEqual(['3']);
    instance.call('point.spotlight', { notes: [3, 5] });
    const dimmed = [...host.querySelectorAll<SVGGElement>('.tl-bg-part.tl-bg-dim')];
    expect(new Set(dimmed.map((one) => Number(one.dataset['i'])))).toEqual(
      new Set([0, 1, 2, 6, 7]),
    );
    expect(host.querySelectorAll('.tl-bg-spot')).toHaveLength(1);
    instance.call('point.clear');
    expect(lit(host)).toEqual([]);
    expect(host.querySelectorAll('.tl-bg-badge, .tl-bg-spot, .tl-bg-dim')).toHaveLength(0);
    expect(instance.getState()).toEqual({
      abc: BAR,
      meter: '4/4',
      sub: [],
      counts: [],
      labels: [],
      hl: [],
      spot: null,
    });
  });

  it('crossfades to another bar, which starts unmarked', async () => {
    const { host, instance } = drawLectureControl('beat-grid', { abc: BAR, meter: '4/4' }, 'top');
    instance.call('point.highlight', { notes: [0] });

    await instance.call('set', TIED);
    expect(tiles(host)).toBe(3);
    expect(host.querySelectorAll('.tl-bg-tie')).toHaveLength(1);
    expect(instance.getState()).toMatchObject({ abc: TIED, meter: '4/4', hl: [] });
  });

  it('plays the bar with a beat pulse, tied notes as one, and settles when it has played', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const play = spyPiano();
    const { instance } = drawLectureControl('beat-grid', { abc: TIED, meter: '4/4' }, 'top');
    let settled = false;

    const played = instance.call('play.run') as Promise<void>;
    void played.then(() => {
      settled = true;
    });
    const notes = play.mock.calls.filter(([midi]) => midi === 71);
    expect(notes.map(([, at, length]) => [at, length])).toEqual([
      [expect.closeTo(0.15, 3), expect.closeTo(2 * CROTCHET * 0.95, 3)],
      [expect.closeTo(0.15 + 2 * CROTCHET, 3), expect.closeTo(2 * CROTCHET * 0.95, 3)],
    ]);
    expect(play.mock.calls.filter(([midi]) => midi !== 71)).toHaveLength(4);
    vi.advanceTimersByTime(3000);
    await Promise.resolve();
    expect(settled).toBe(false);
    vi.advanceTimersByTime(800);
    await played;
    expect(drawControl('beat-grid', { abc: TIED }).instance.call('play.run')).toBeUndefined();
  });

  it('breaks a bar too long for its width into rows at beats', () => {
    const stage = controlStage();
    stage.style.right = 'auto';
    stage.style.width = '340px';
    const long = 'X:1\nL:1/32\nK:C\n' + 'BBBB'.repeat(8) + '|';
    const { host } = drawLectureControl('beat-grid', { abc: long, meter: '4/4' }, 'top', stage);

    const rows = host.querySelectorAll('.tl-bg-row');
    expect(rows.length).toBeGreaterThan(1);
    for (const row of rows) expect(row.getBoundingClientRect().right).toBeLessThanOrEqual(340);
    expect(texts(host, '.tl-bg-beatno')).toEqual(['1', '2', '3', '4']);
  });

  it('folds its words away in a view lower than it is, and back without one', () => {
    const { host, instance } = drawnIn(MARKED);
    const root = part(host, '.tl-bg');
    const full = root.offsetHeight;

    instance.fit({ width: 800, height: full * 0.7 });
    expect(root.classList.contains('tl-bg-tight')).toBe(true);
    expect(root.offsetHeight).toBeLessThan(full);
    expect(part(host, '.tl-bg-badge').checkVisibility()).toBe(false);
    instance.fit(null);
    expect(root.classList.contains('tl-bg-tight')).toBe(false);
  });

  it('draws the same marks again from its state, and refuses a command it does not know', () => {
    const marked = drawLectureControl('beat-grid', INPUT, 'top');
    for (const [name, value] of MARKS) marked.instance.call(name, value, { hurry: true });

    const redrawn = drawnIn(marked.instance.getState());
    expect(lit(redrawn.host)).toEqual(lit(marked.host));
    expect(redrawn.instance.getState()).toEqual(marked.instance.getState());
    expect(texts(redrawn.host, '.tl-bg-badge')).toEqual(['1', '3']);
    expect(texts(redrawn.host, '.tl-bg-countno')).toHaveLength(8);
    expect(redrawn.host.querySelectorAll('.tl-bg-spot')).toHaveLength(1);
    expect(() => redrawn.instance.call('count.stop')).toThrow('beat-grid: count.stop');
  });

  it('looks right with a meter to find', async () => {
    await expectToolAtEverySize('beat-grid-unknown', () => drawnIn({ abc: BAR, meter: '?' }));
  });

  it('looks right subdivided, counted, labelled and lit', async () => {
    await expectToolAtEverySize('beat-grid-marked', () => drawnIn(MARKED));
  });
});
