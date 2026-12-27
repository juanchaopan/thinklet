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
import manifest from './component.json';
import './feedback-sound';

/** Spies on Sound.chime, recording played kinds and counting handle stops. */
function spyChimes(): { played: LessonSoundChimeKind[]; stops: () => number } {
  const played: LessonSoundChimeKind[] = [];
  let stopped = 0;
  vi.spyOn(Sound, 'chime').mockImplementation((kind) => {
    played.push(kind);
    return {
      stop: () => {
        stopped += 1;
      },
    };
  });
  return { played, stops: () => stopped };
}

beforeAll(async () => {
  await useComponentStyles('stage/stage-glass/stage-glass.css');
});

afterEach(async () => {
  await removeStages();
  vi.restoreAllMocks();
});

describe('feedback-sound', () => {
  it('depends only on stage-glass and base/sound, with zero piano dependency', () => {
    expect(manifest.needs).toEqual(['stage-glass', 'sound']);
    expect(manifest.needs).not.toContain('piano');
    expect(lessonComponents.get('feedback-sound')?.interfaces).toEqual(['feedback']);
  });

  it('plays universal chimes via Sound.chime for right, wrong, all, and some, cancelling previous chimes', () => {
    const chimes = spyChimes();
    const control = drawControl('feedback-sound', {}, 'top-end');
    control.instance.setState({ muted: false });

    control.instance.call('feedback.play', { kind: 'right' });
    expect(chimes.played).toEqual(['right']);
    expect(chimes.stops()).toBe(0);

    control.instance.call('feedback.play', { kind: 'wrong' });
    expect(chimes.stops()).toBe(1);
    expect(chimes.played).toEqual(['right', 'wrong']);

    control.instance.call('feedback.play', { kind: 'all' });
    control.instance.call('feedback.play', { kind: 'some' });
    control.instance.call('feedback.play', { kind: 'cheer' });
    expect(chimes.played).toEqual(['right', 'wrong', 'all', 'some']);
    expect(chimes.stops()).toBe(3);

    control.instance.stop();
    expect(chimes.stops()).toBe(4);
    control.instance.stop();
    expect(chimes.stops()).toBe(4);
  });

  it('is turned off and on by its speaker button, for every practice on the page', async () => {
    const chimes = spyChimes();
    const control = drawControl('feedback-sound', {}, 'top-end');
    control.instance.setState({ muted: false });
    control.instance.call('feedback.play', { kind: 'all' });

    await userEvent.click(page.getByRole('button', { name: '关掉提示音' }));

    const button = page.getByRole('button', { name: '打开提示音' });
    await expect.element(button).toHaveAttribute('aria-pressed', 'true');
    expect(chimes.stops()).toBe(1);
    const other = drawControl('feedback-sound', {}, 'top-end');
    expect(other.instance.getState()).toEqual({ muted: true });
    other.instance.call('feedback.play', { kind: 'right' });
    expect(chimes.played).toEqual(['all']);
    await expectNoAxeViolations(control.host);

    control.instance.call('feedback.set', { muted: false });
    control.instance.call('feedback.set', {});
    expect(other.instance.getState()).toEqual({ muted: false });
    expect(() => control.instance.call('submit.set')).toThrow('feedback-sound: submit.set');
  });
});
