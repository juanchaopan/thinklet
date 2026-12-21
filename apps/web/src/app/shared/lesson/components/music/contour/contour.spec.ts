import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { spyPiano, usePiano } from '../../../../../../testing/piano';
import { expectToolAtEverySize, part, useTeachTools } from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  removeStages,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../../teach/teach-paper/teach-paper';
import './contour';

const SHAPES = {
  upper: {
    name: '上折样子',
    steps: [
      [0, 1],
      [1, 1],
      [0, 6],
    ],
  },
  around: {
    name: '绕一圈样子',
    steps: [
      [1, 1],
      [0, 1],
      [-1, 1],
      [0, 1],
    ],
  },
};

const INPUT = {
  main: 'G4',
  grid: 0.25,
  shapes: SHAPES,
  notes: [
    { pitch: 'A4', len: 0.25 },
    { pitch: 'G4', len: 0.25 },
    { pitch: 'F#4', len: 0.25 },
    { pitch: 'G4', len: 0.25 },
  ],
};

function noteBtn(host: HTMLElement, index: number): HTMLButtonElement {
  return part(host, `.tl-ct-note[data-i="${String(index)}"]`) as HTMLButtonElement;
}

function texts(host: HTMLElement, selector: string): string[] {
  return [...host.querySelectorAll(selector)].map((one) => one.textContent);
}

function drawnIn(state: unknown, view: LessonSize | null = null) {
  const shown = drawLectureControl('contour', INPUT, 'top');
  if (view !== null) shown.instance.fit(view);
  shown.instance.setState(state);
  return shown;
}

beforeAll(async () => {
  usePiano();
  await useTeachTools('music/contour/contour.css');
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await removeStages();
});

describe('contour', () => {
  it('draws rows by letter around the dashed reference row, with nothing traced before draw', async () => {
    const { host } = drawLectureControl('contour', INPUT, 'top');

    expect(texts(host, '.tl-ct-letter')).toEqual(['B', 'A', 'G', 'F', 'E']);
    expect(host.querySelectorAll('.tl-ct-rowline')).toHaveLength(5);
    expect(part(host, '.tl-ct-letter.tl-ct-main').textContent).toBe('G');
    expect(host.querySelectorAll('.tl-ct-tick')).toHaveLength(3);
    expect(host.querySelectorAll('.tl-ct-note')).toHaveLength(4);
    expect(host.querySelector('.tl-ct-in')).toBeNull();
    expect(part(host, '.tl-ct-trace').classList.contains('tl-ct-shown')).toBe(false);
    expect(noteBtn(host, 2).getAttribute('aria-label')).toBe('F♯4');
    expect(noteBtn(host, 0).tabIndex).toBe(0);
    await expectNoAxeViolations(host);
  });

  it('sounds a tapped note, emits point.tap, and walks notes with arrow keys', async () => {
    const play = spyPiano();
    const control = drawLectureControl('contour', INPUT, 'top');
    control.instance.call('trace.draw', true, { hurry: true });

    noteBtn(control.host, 2).click();
    expect(play).toHaveBeenCalledWith(66, 0, 0.5);
    expect(control.events).toEqual([{ name: 'point.tap', item: 2 }]);

    noteBtn(control.host, 0).focus();
    await userEvent.keyboard('{ArrowRight}');
    await userEvent.keyboard('{ArrowRight}');
    await userEvent.keyboard('{ArrowLeft}');
    await userEvent.keyboard('{Enter}');
    expect(control.events.map((ev) => ev['item'])).toEqual([2, 1, 2, 1, 1]);
    expect(document.activeElement).toBe(noteBtn(control.host, 1));
  });

  it('stays silent and unclickable in a practice', () => {
    const play = spyPiano();
    const control = drawControl('contour', INPUT, 'top');

    expect(noteBtn(control.host, 0).tabIndex).toBe(-1);
    noteBtn(control.host, 0).click();
    expect(play).not.toHaveBeenCalled();
    expect(control.events).toEqual([]);
    expect(control.instance.call('play.run')).toBeUndefined();
  });

  it('drops notes one by one, traces the line, plays at tempo and settles when heard', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const play = spyPiano();
    const { host, instance } = drawLectureControl('contour', INPUT, 'top');
    let settled = false;

    const drawn = instance.call('trace.draw', true) as Promise<void>;
    void drawn.then(() => {
      settled = true;
    });
    vi.advanceTimersByTime(0);
    expect(noteBtn(host, 0).classList.contains('tl-ct-in')).toBe(true);
    expect(noteBtn(host, 1).classList.contains('tl-ct-in')).toBe(false);
    expect(part(host, '.tl-ct-trace').classList.contains('tl-ct-shown')).toBe(false);

    vi.advanceTimersByTime(3 * 430);
    expect(host.querySelectorAll('.tl-ct-note.tl-ct-in')).toHaveLength(4);
    expect(play).toHaveBeenCalledTimes(4);

    vi.advanceTimersByTime(430 + 120);
    expect(part(host, '.tl-ct-trace').classList.contains('tl-ct-shown')).toBe(true);

    vi.advanceTimersByTime(720 + 250 + 1);
    expect(play).toHaveBeenCalledTimes(8);
    expect(noteBtn(host, 0).classList.contains('tl-ct-sounding')).toBe(true);
    await Promise.resolve();
    expect(settled).toBe(false);

    vi.advanceTimersByTime(1500);
    await drawn;
    expect(host.querySelector('.tl-ct-sounding')).toBeNull();
  });

  it('draws at once when hurried, lays and removes ghost shapes, and names the reference row and notes', async () => {
    const play = spyPiano();
    const { host, instance } = drawLectureControl('contour', INPUT, 'top');

    expect(instance.call('trace.draw', true, { hurry: true })).toBeUndefined();
    expect(play).not.toHaveBeenCalled();
    expect(host.querySelectorAll('.tl-ct-note.tl-ct-in')).toHaveLength(4);
    expect(part(host, '.tl-ct-trace').classList.contains('tl-ct-shown')).toBe(true);

    instance.call('point.label', { line: '本音 G' }, { hurry: true });
    expect(part(host, '.tl-ct').classList.contains('tl-ct-has-line')).toBe(true);
    expect(part(host, '.tl-ct-key-text').textContent).toBe('本音 G');

    instance.call('point.label', { 0: '上', 2: '下' }, { hurry: true });
    expect(part(host, '.tl-ct-key-text').textContent).toBe('本音 G');
    expect(texts(host, '.tl-ct-word')).toEqual(['上', '', '下', '']);

    instance.call('point.highlight', [0, 2]);
    expect(host.querySelectorAll('.tl-ct-note.tl-ct-lit')).toHaveLength(2);

    instance.call('trace.ghost', 'upper', { hurry: true });
    expect(part(host, '.tl-ct-ghost').classList.contains('tl-ct-shown')).toBe(true);
    expect(part(host, '.tl-ct-shape-name').textContent).toBe('上折样子');

    instance.call('trace.ghost', null, { hurry: true });
    expect(part(host, '.tl-ct-ghost').classList.contains('tl-ct-shown')).toBe(false);
    expect(part(host, '.tl-ct-shape-name').textContent).toBe('');

    instance.call('point.clear');
    expect(host.querySelectorAll('.tl-ct-note.tl-ct-lit')).toHaveLength(0);
    expect(part(host, '.tl-ct').classList.contains('tl-ct-has-line')).toBe(false);
    await expectNoAxeViolations(host);
  });

  it('plays the notes at tempo on play.run and stops cleanly on play.stop', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const voice = { stop: vi.fn() };
    const play = spyPiano(voice);
    const { host, instance } = drawLectureControl('contour', INPUT, 'top');

    const played = instance.call('play.run') as Promise<void>;
    expect(play).toHaveBeenCalledTimes(4);
    vi.advanceTimersByTime(10);
    expect(noteBtn(host, 0).classList.contains('tl-ct-sounding')).toBe(true);

    instance.call('play.stop');
    await played;
    expect(voice.stop).toHaveBeenCalledTimes(4);
    expect(host.querySelector('.tl-ct-sounding')).toBeNull();
  });

  it('lowers row height in a short view down to the floor and restores state cleanly', () => {
    const first = drawLectureControl('contour', INPUT, 'top');
    first.instance.call('trace.draw', true, { hurry: true });
    first.instance.call('point.label', { line: '本音 G', 0: '上', 2: '下' }, { hurry: true });
    first.instance.call('point.highlight', [0, 2]);
    first.instance.call('trace.ghost', 'around', { hurry: true });
    const state = first.instance.getState();

    const again = drawnIn(state);
    expect(again.instance.getState()).toEqual(state);
    expect(part(again.host, '.tl-ct-plot').style.height).toBe('150px');

    again.instance.fit({ width: 360, height: 120 });
    expect(part(again.host, '.tl-ct-plot').style.height).toBe('90px');

    again.instance.fit(null);
    expect(part(again.host, '.tl-ct-plot').style.height).toBe('150px');
    expect(() => again.instance.call('trace.erase')).toThrow('contour: trace.erase');
  });

  it('looks right before draw with only the reference row named', async () => {
    await expectToolAtEverySize('contour-initial', () =>
      drawnIn({ drawn: false, ghost: null, lit: [], labels: { line: '本音 G' } }),
    );
  });

  it('looks right traced, labelled, lit and overlaid with a ghost ribbon', async () => {
    await expectToolAtEverySize('contour-ghost', () =>
      drawnIn({
        drawn: true,
        ghost: 'upper',
        lit: [0, 2],
        labels: { line: '本音 G', 0: '上', 2: '下' },
      }),
    );
  });
});
