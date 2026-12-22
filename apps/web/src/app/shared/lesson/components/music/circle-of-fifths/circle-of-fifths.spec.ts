import '../../base/sound/sound';
import '../../teach/teach-paper/teach-paper';
import './circle-of-fifths';
import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { spyPiano, usePiano } from '../../../../../../testing/piano';
import { expectToolAtEverySize, part, useTeachTools } from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  removeStages,
} from '../../../engine/testing/stage-controls';

const WORDS = {
  major: '大调',
  minor: '关系小调',
  none: '没有升降号',
  sharps: '{n} 个升号',
  flats: '{n} 个降号',
};

const INPUT = {
  key: 'C',
  clef: 'treble',
  words: WORDS,
  playable: true,
};

function keyButton(host: HTMLElement, ring: 'major' | 'minor', pos: number): HTMLButtonElement {
  return part(
    host,
    `.tl-cf-key[data-ring="${ring}"][data-pos="${String(pos)}"]`,
  ) as HTMLButtonElement;
}

function tapDialCenter(host: HTMLElement): void {
  const dial = part(host, '.tl-cf-dial');
  const box = dial.getBoundingClientRect();
  dial.dispatchEvent(
    new PointerEvent('pointerdown', {
      bubbles: true,
      clientX: box.left + box.width / 2,
      clientY: box.top + box.height / 2,
    }),
  );
}

function drawnIn(
  state: unknown,
  input: Record<string, unknown> = INPUT,
  view: LessonSize | null = null,
) {
  const shown = drawLectureControl('circle-of-fifths', input, 'top');
  if (view !== null) shown.instance.fit(view);
  shown.instance.setState(state);
  return shown;
}

beforeAll(async () => {
  usePiano();
  await useTeachTools('music/circle-of-fifths/circle-of-fifths.css');
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await removeStages();
});

describe('circle-of-fifths', () => {
  it('draws 12 major and 12 minor positions, localized legend, hub stave and play button', async () => {
    const { host } = drawLectureControl('circle-of-fifths', INPUT, 'top');

    expect(host.querySelectorAll('.tl-cf-wedge')).toHaveLength(24);
    expect(host.querySelectorAll('.tl-cf-key')).toHaveLength(24);
    expect(host.querySelectorAll('.tl-cf-count')).toHaveLength(12);
    expect(part(host, '.tl-cf-legend').textContent).toContain('大调');
    expect(part(host, '.tl-cf-legend').textContent).toContain('关系小调');
    expect(part(host, '.tl-cf-hubtext').textContent).toBe('没有升降号');
    expect(part(host, '.tl-cf-stave svg')).not.toBeNull();
    expect(part(host, '.tl-cf-play').getAttribute('aria-label')).toBe('播放');
    expect(keyButton(host, 'major', 0).tabIndex).toBe(0);
    await expectNoAxeViolations(host);
  });

  it('draws seven sharps and flats with three enharmonic pairs when span is 7', () => {
    const { host } = drawLectureControl(
      'circle-of-fifths',
      { key: 'C#', span: 7, clef: 'bass', compact: true, words: WORDS, caption: '七个升降号' },
      'top',
    );

    expect(host.querySelectorAll('.tl-cf-key.tl-cf-pair')).toHaveLength(6);
    expect(part(host, '.tl-cf-hubtext').textContent).toBe('7 个升号');
    expect(part(host, '.tl-cf-caption').textContent).toBe('七个升降号');
    expect(host.querySelector('.tl-cf-play')).toBeNull();
  });

  it('sounds tapped keys and hub, emits point.tap, and navigates with arrow keys', async () => {
    const play = spyPiano();
    const control = drawLectureControl('circle-of-fifths', INPUT, 'top');
    const cBtn = keyButton(control.host, 'major', 0);

    cBtn.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(keyButton(control.host, 'major', 1));
    expect(part(control.host, '.tl-cf-hubtext').textContent).toBe('1 个升号');
    expect(play).toHaveBeenCalledTimes(3);
    expect(control.events.at(-1)?.['item']).toBe('G');

    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(keyButton(control.host, 'minor', 1));
    expect(control.events.at(-1)?.['item']).toBe('e');

    await userEvent.keyboard('{ArrowLeft}');
    expect(document.activeElement).toBe(keyButton(control.host, 'minor', 0));
    expect(control.events.at(-1)?.['item']).toBe('a');

    await userEvent.keyboard('{ArrowUp}');
    await userEvent.keyboard('{Enter}');
    expect(control.events.at(-1)?.['item']).toBe('C');

    // Pointer tap on the hub replays the active key's triad.
    tapDialCenter(control.host);
    expect((control.events.at(-1)?.['raw'] as Record<string, unknown> | undefined)?.['type']).toBe(
      'hubTap',
    );
  });

  it('stays silent and non-interactive in practice mode', () => {
    const play = spyPiano();
    const control = drawControl('circle-of-fifths', INPUT, 'top');

    expect(control.host.querySelector('.tl-cf-play')).toBeNull();
    expect(keyButton(control.host, 'major', 0).tabIndex).toBe(-1);

    tapDialCenter(control.host);
    expect(play).not.toHaveBeenCalled();
    expect(control.events).toEqual([]);
  });

  it('walks step by step on count.run, sounds each triad, lights the newest accidental and settles', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const play = spyPiano();
    const { host, instance } = drawLectureControl('circle-of-fifths', INPUT, 'top');
    let settled = false;

    const walked = instance.call('count.run', { from: 'C', to: 'D' }) as Promise<void>;
    void walked.then(() => {
      settled = true;
    });

    vi.advanceTimersByTime(0);
    expect(part(host, '.tl-cf-hubtext').textContent).toBe('没有升降号');
    expect(play).toHaveBeenCalledTimes(9);

    vi.advanceTimersByTime(1100);
    expect(part(host, '.tl-cf-hubtext').textContent).toBe('1 个升号');
    expect(host.querySelector('.tl-cf-new')).not.toBeNull();
    expect(host.querySelectorAll('.tl-cf-wedge.tl-cf-trail')).toHaveLength(1);

    vi.advanceTimersByTime(1100);
    expect(part(host, '.tl-cf-hubtext').textContent).toBe('2 个升号');
    expect(host.querySelectorAll('.tl-cf-wedge.tl-cf-trail')).toHaveLength(2);
    await Promise.resolve();
    expect(settled).toBe(false);

    vi.advanceTimersByTime(1300);
    await walked;
    expect(settled).toBe(true);
  });

  it('frames relative pairs, spotlights, badges, masks, switches clef, and clears cleanly', async () => {
    const { host, instance } = drawLectureControl('circle-of-fifths', INPUT, 'top');

    expect(instance.call('count.run', { from: 'C', to: 'Ab' }, { hurry: true })).toBeUndefined();
    expect(part(host, '.tl-cf-hubtext').textContent).toBe('4 个降号');

    instance.call('point.highlight', { pair: 'Eb' });
    expect(host.querySelector('.tl-cf-outline')).not.toBeNull();
    expect(part(host, '.tl-cf-hubtext').textContent).toBe('3 个降号');
    expect(host.querySelectorAll('.tl-cf-key.tl-cf-lit')).toHaveLength(2);

    instance.call('point.spotlight', ['Eb', 'c']);
    expect(host.querySelectorAll('.tl-cf-wedge.tl-cf-dim')).toHaveLength(22);

    instance.call('point.label', { G: 'A', e: 'B' });
    expect(host.querySelectorAll('.tl-cf-badge')).toHaveLength(2);

    instance.call('mask.hide', ['minor', 'counts', 'signature']);
    expect(part(host, '.tl-cf-stave').textContent).toBe('?');
    expect(part(host, '.tl-cf-hubtext').textContent).toBe('');
    expect(part(keyButton(host, 'minor', 0), '.tl-cf-sr').textContent).toBe('调名未知');

    expect(
      instance.call('mask.reveal', ['minor', 'counts', 'signature'], { hurry: true }),
    ).toBeUndefined();
    expect(part(host, '.tl-cf-hubtext').textContent).toBe('3 个降号');

    expect(instance.call('set.clef', 'alto', { hurry: true })).toBeUndefined();
    expect((instance.getState() as { clef: string }).clef).toBe('alto');

    instance.call('point.clear');
    expect(host.querySelector('.tl-cf-outline')).toBeNull();
    expect(host.querySelectorAll('.tl-cf-badge')).toHaveLength(0);
    expect((instance.getState() as { clef: string }).clef).toBe('alto');
    await expectNoAxeViolations(host);
  });

  it('enters arc mode when height is tight, rotates to keep the active key on top, and restores state', () => {
    const first = drawLectureControl('circle-of-fifths', INPUT, 'top');
    first.instance.call('count.run', { from: 'C', to: 'B' }, { hurry: true });
    first.instance.call('point.highlight', { pair: 'B' });
    first.instance.call('point.label', { B: 'A' });
    first.instance.call('set.clef', 'bass', { hurry: true });
    const saved = first.instance.getState();

    const again = drawnIn(saved, INPUT, { width: 420, height: 260 });
    expect(again.instance.getState()).toEqual(saved);
    expect(part(again.host, '.tl-cf-case').classList.contains('tl-cf-arc')).toBe(true);
    expect(part(again.host, '.tl-cf-spin').style.transform).toContain('rotate(-150deg)');

    again.instance.fit(null);
    expect(part(again.host, '.tl-cf-case').classList.contains('tl-cf-arc')).toBe(false);
    expect(() => again.instance.call('unknown.cmd')).toThrow('circle-of-fifths: unknown.cmd');
    expect(() => again.instance.call('set.clef', 'soprano')).toThrow(
      'circle-of-fifths: unknown clef',
    );
    expect(() => again.instance.call('count.run', { from: 'H', to: 'C' })).toThrow(
      'circle-of-fifths: unknown key',
    );
  });

  it('stops active playback and silences piano voices cleanly', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const voice = { stop: vi.fn() };
    spyPiano(voice);
    const { host, instance } = drawLectureControl('circle-of-fifths', INPUT, 'top');

    const playButton = part(host, '.tl-cf-play');
    playButton.click();
    expect(playButton.getAttribute('aria-label')).toBe('停止');
    expect(voice.stop).not.toHaveBeenCalled();

    instance.stop();
    expect(playButton.getAttribute('aria-label')).toBe('播放');
    expect(voice.stop).toHaveBeenCalled();
  });

  it('looks right with a relative pair framed and key signature in the hub', async () => {
    await expectToolAtEverySize('circle-of-fifths-pair', () =>
      drawnIn({
        hl: { pair: 'Eb' },
        spot: null,
        labels: { G: 'A', e: 'B' },
        walk: { from: 'C', to: 'Eb' },
        masked: [],
        clef: 'treble',
      }),
    );
  });

  it('looks right in arc mode when height is tight', async () => {
    await expectToolAtEverySize('circle-of-fifths-arc', () =>
      drawnIn(
        {
          hl: { pair: 'A' },
          spot: null,
          labels: {},
          walk: { from: 'C', to: 'A' },
          masked: ['minor'],
          clef: 'alto',
        },
        INPUT,
        { width: 420, height: 270 },
      ),
    );
  });
});
