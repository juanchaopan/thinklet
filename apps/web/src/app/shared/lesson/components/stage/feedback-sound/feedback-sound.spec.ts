import { page, userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { lessonComponents } from '../../../engine/registry';
import {
  drawControl,
  removeStages,
  useComponentStyles,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../stage-glass/stage-glass';
import './feedback-sound';

// The piano is what the feedback sound plays on; the tests put a piano of
// their own in its place, which records the notes it is asked for.

/** The notes the piano was asked to play, as [midi, delay], and how many were stopped. */
function notesPlayed(): { notes: Array<[number, number]>; stops: () => number } {
  const notes: Array<[number, number]> = [];
  let stopped = 0;
  const piano: Pick<LessonPiano, 'play'> = {
    play: (midi, delay = 0) => {
      notes.push([midi, delay]);
      return {
        stop: () => {
          stopped += 1;
        },
      };
    },
  };
  vi.stubGlobal('Piano', piano);
  return { notes, stops: () => stopped };
}

beforeAll(async () => {
  await useComponentStyles('stage/stage-glass/stage-glass.css');
});

afterEach(async () => {
  await removeStages();
  vi.unstubAllGlobals();
});

describe('feedback-sound', () => {
  it('plays two notes up for right, two down for wrong, a rising arpeggio for all, a calm chord for some', () => {
    const played = notesPlayed();
    const control = drawControl('feedback-sound', {}, 'top-end');
    control.instance.setState({ muted: false });

    control.instance.call('feedback.play', { kind: 'right' });
    expect(played.notes).toEqual([
      [72, 0],
      [79, 0.13],
    ]);
    control.instance.call('feedback.play', { kind: 'wrong' });
    expect(played.stops()).toBe(2);
    expect(played.notes.slice(2).map(([midi]) => midi)).toEqual([67, 63]);
    control.instance.call('feedback.play', { kind: 'all' });
    expect(played.notes.slice(4).map(([midi]) => midi)).toEqual([60, 64, 67, 72, 76]);
    control.instance.call('feedback.play', { kind: 'some' });
    expect(played.notes.slice(9).map(([, delay]) => delay)).toEqual([0, 0.03, 0.06, 0.09]);
    control.instance.call('feedback.play', { kind: 'cheer' });
    expect(played.notes).toHaveLength(13);
    expect(lessonComponents.get('feedback-sound')?.interfaces).toEqual(['feedback']);
  });

  it('is turned off and on by its speaker button, for every practice on the page', async () => {
    const played = notesPlayed();
    const control = drawControl('feedback-sound', {}, 'top-end');
    control.instance.setState({ muted: false });
    control.instance.call('feedback.play', { kind: 'all' });

    await userEvent.click(page.getByRole('button', { name: '关掉提示音' }));

    const button = page.getByRole('button', { name: '打开提示音' });
    await expect.element(button).toHaveAttribute('aria-pressed', 'true');
    expect(played.stops()).toBe(5);
    const other = drawControl('feedback-sound', {}, 'top-end');
    expect(other.instance.getState()).toEqual({ muted: true });
    other.instance.call('feedback.play', { kind: 'right' });
    expect(played.notes).toHaveLength(5);
    await expectNoAxeViolations(control.host);

    control.instance.call('feedback.set', { muted: false });
    control.instance.call('feedback.set', {});
    expect(other.instance.getState()).toEqual({ muted: false });
    expect(() => control.instance.call('submit.set')).toThrow('feedback-sound: submit.set');
  });
});
