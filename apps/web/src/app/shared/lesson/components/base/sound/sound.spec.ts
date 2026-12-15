import { lessonComponents } from '../../../engine/registry';
import './sound';

/** Lets promises already settled run their handlers. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Makes the page's audio context report a state, whatever it really is. */
function contextState(state: AudioContextState) {
  return vi.spyOn(BaseAudioContext.prototype, 'state', 'get').mockReturnValue(state);
}

/** Records the media elements asked to play; each call answers with the next outcome. */
function mediaPlays(...outcomes: Array<'refused' | 'played'>) {
  const played: HTMLMediaElement[] = [];
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockReturnValue(true);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    played.push(this);
    return outcomes[played.length - 1] === 'refused'
      ? Promise.reject(new DOMException('not allowed', 'NotAllowedError'))
      : Promise.resolve();
  });
  return played;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('sound', () => {
  it('registers as a component that draws nothing and implements no interface', () => {
    expect(lessonComponents.get('sound')).toEqual({});
  });

  it('gives the page one audio context, with the audio session set to playback', () => {
    const session = { type: 'auto' };
    Object.defineProperty(navigator, 'audioSession', { value: session, configurable: true });
    try {
      const context = Sound.context();
      expect(context).toBeInstanceOf(AudioContext);
      expect(Sound.context()).toBe(context);
      expect(session.type).toBe('playback');
    } finally {
      Reflect.deleteProperty(navigator, 'audioSession');
    }
  });

  it.each(['pointerup', 'touchend', 'click', 'keydown'])(
    'resumes the audio context on %s',
    (gesture) => {
      contextState('suspended');
      mediaPlays('played');
      const resume = vi.spyOn(AudioContext.prototype, 'resume').mockResolvedValue();

      document.dispatchEvent(new Event(gesture));

      expect(resume).toHaveBeenCalledTimes(1);
    },
  );

  it('loops a silent clip from a blob: address, trying again after the browser refuses', async () => {
    contextState('running');
    const played = mediaPlays('refused', 'played');

    document.dispatchEvent(new Event('click'));
    await settle();

    expect(played).toHaveLength(1);
    const media = played[0];
    expect(media?.loop).toBe(true);
    expect(media?.src.startsWith('blob:')).toBe(true);
    expect(media?.hasAttribute('playsinline')).toBe(true);
    expect(Sound.status().media).toBe('没有播放');

    document.dispatchEvent(new Event('touchend'));
    await settle();

    expect(played).toEqual([media, media]);
  });

  it('tells a watcher how the output stands at once', () => {
    const told: LessonSoundStatus[] = [];
    Sound.watch((status) => told.push(status));
    expect(told).toEqual([Sound.status()]);
    expect(Sound.status().engine).toBe(Sound.context()?.state);
  });

  it('makes the press sound from two filtered bursts of noise while the output runs', () => {
    const filters = vi.spyOn(BaseAudioContext.prototype, 'createBiquadFilter');
    const state = contextState('suspended');
    Sound.tap();
    expect(filters).not.toHaveBeenCalled();

    state.mockReturnValue('running');
    Sound.tap();
    expect(filters).toHaveBeenCalledTimes(2);
  });

  it('plays the press sound for what shows the pointing hand and is not disabled', () => {
    contextState('running');
    const tap = vi.spyOn(Sound, 'tap');
    const area = document.createElement('div');
    area.innerHTML = `
      <button type="button" style="cursor: pointer">按</button>
      <button type="button" style="cursor: pointer" disabled>禁用</button>
      <span>字</span>`;
    document.body.append(area);
    try {
      Sound.pressable(area);
      for (const target of area.children) {
        target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      }
    } finally {
      area.remove();
    }
    expect(tap).toHaveBeenCalledTimes(1);
  });
});
