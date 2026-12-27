import { lessonComponents } from '../../../engine/registry';
import { publishedFile } from '../../../engine/testing/stage-controls';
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

  it('synthesizes universal feedback chimes (right, wrong, all, some) with overtones and cancels on stop()', () => {
    const oscillators = vi.spyOn(BaseAudioContext.prototype, 'createOscillator');
    const stopSpy = vi.spyOn(AudioScheduledSourceNode.prototype, 'stop');
    const state = contextState('suspended');

    const idle = Sound.chime('right');
    idle.stop();
    expect(oscillators).not.toHaveBeenCalled();

    state.mockReturnValue('running');
    const right = Sound.chime('right');
    // 2 notes * (fundamental + overtone) = 4 oscillators
    expect(oscillators).toHaveBeenCalledTimes(4);
    right.stop();
    // stop() cancels each running oscillator (idempotent on a second call)
    const afterFirstStop = stopSpy.mock.calls.length;
    expect(afterFirstStop).toBeGreaterThanOrEqual(8);
    right.stop();
    expect(stopSpy.mock.calls.length).toBe(afterFirstStop);

    oscillators.mockClear();
    Sound.chime('wrong');
    expect(oscillators).toHaveBeenCalledTimes(4);

    oscillators.mockClear();
    Sound.chime('all');
    // 5-note rising arpeggio * 2 = 10 oscillators
    expect(oscillators).toHaveBeenCalledTimes(10);

    oscillators.mockClear();
    Sound.chime('some');
    // 4-note warm chord * 2 = 8 oscillators
    expect(oscillators).toHaveBeenCalledTimes(8);
  });

  it('synthesizes quiet universal interaction cues when running and stays silent when suspended', () => {
    const oscillators = vi.spyOn(BaseAudioContext.prototype, 'createOscillator');
    const state = contextState('suspended');

    Sound.cue('pop');
    expect(oscillators).not.toHaveBeenCalled();

    state.mockReturnValue('running');
    const kinds: readonly LessonSoundCueKind[] = [
      'move',
      'merge',
      'cancel',
      'split',
      'tick',
      'branch',
      'pop',
    ];
    for (const kind of kinds) {
      oscillators.mockClear();
      Sound.cue(kind);
      expect(oscillators).toHaveBeenCalled();
    }
  });

  /** Reloads the published `sound.js` script cleanly with a fresh `Sound` global, restoring listeners afterward. */
  async function withColdSoundScript(check: () => void): Promise<void> {
    const originalSound = globalThis.Sound;
    const addedListeners: Array<[string, EventListenerOrEventListenerObject]> = [];
    const origAdd = document.addEventListener.bind(document);
    vi.spyOn(document, 'addEventListener').mockImplementation((type, listener, options) => {
      addedListeners.push([type, listener]);
      origAdd(type, listener, options);
    });
    const script = document.createElement('script');
    try {
      Reflect.deleteProperty(globalThis, 'Sound');
      await new Promise<void>((resolve, reject) => {
        script.src = publishedFile('base/sound/sound.js');
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('failed to load sound.js'));
        document.head.append(script);
      });
      check();
    } finally {
      script.remove();
      for (const [type, listener] of addedListeners) {
        document.removeEventListener(type, listener, true);
      }
      globalThis.Sound = originalSound;
    }
  }

  it('adopts a pre-created AudioContext and looping media element from LessonPlaybackBoot on cold load', async () => {
    const bootContext = new AudioContext();
    const bootMedia = new Audio();
    const boot: LessonPlaybackBoot = { context: bootContext, media: bootMedia, spares: [] };
    globalThis.LessonPlaybackBoot = boot;

    try {
      await withColdSoundScript(() => {
        expect(Sound.context()).toBe(bootContext);
        expect(boot.context).toBeNull();
        expect(boot.media).toBeNull();

        const watched: LessonSoundStatus[] = [];
        Sound.watch((status) => watched.push(status));
        bootMedia.dispatchEvent(new Event('playing'));
        expect(watched.length).toBeGreaterThanOrEqual(2);
        expect(bootMedia.loop).toBe(true);
        expect(bootMedia.hasAttribute('playsinline')).toBe(true);
      });
    } finally {
      Reflect.deleteProperty(globalThis, 'LessonPlaybackBoot');
      void bootContext.close();
    }
  });

  it('falls back cleanly when LessonPlaybackBoot is absent on cold load', async () => {
    Reflect.deleteProperty(globalThis, 'LessonPlaybackBoot');
    await withColdSoundScript(() => {
      expect(Sound.status()).toEqual({ engine: '还没创建', media: '还没创建' });
      const created = Sound.context();
      expect(created).toBeInstanceOf(AudioContext);
      void created?.close();
    });
  });
});
