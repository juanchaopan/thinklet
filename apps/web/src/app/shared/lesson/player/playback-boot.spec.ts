import { preparePlaybackFromGesture } from './playback-boot';

interface TestGlobals {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
  Sound?: { unlock: () => void };
  LessonComponents?: { get: (name: string) => unknown };
  LessonPlaybackBoot?: LessonPlaybackBoot;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const globals = globalThis as TestGlobals;

let savedBoot: LessonPlaybackBoot | undefined;
let savedSound: { unlock: () => void } | undefined;
let savedComponents: { get: (name: string) => unknown } | undefined;

beforeEach(() => {
  savedBoot = globals.LessonPlaybackBoot;
  savedSound = globals.Sound;
  savedComponents = globals.LessonComponents;
  delete globals.LessonPlaybackBoot;
  delete globals.Sound;
  delete globals.LessonComponents;
});

afterEach(() => {
  vi.restoreAllMocks();
  if (savedBoot === undefined) delete globals.LessonPlaybackBoot;
  else globals.LessonPlaybackBoot = savedBoot;
  if (savedSound === undefined) delete globals.Sound;
  else globals.Sound = savedSound;
  if (savedComponents === undefined) delete globals.LessonComponents;
  else globals.LessonComponents = savedComponents;
});

describe('preparePlaybackFromGesture', () => {
  it('requests fullscreen on the given target (or documentElement) and degrades silently when blocked or unsupported', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    vi.spyOn(AudioContext.prototype, 'resume').mockResolvedValue();

    const target = document.createElement('div');
    const request = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(target, 'requestFullscreen', { value: request, configurable: true });

    preparePlaybackFromGesture(target);
    expect(request).toHaveBeenCalledTimes(1);

    // Rejected fullscreen promise is ignored without throwing.
    request.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'));
    expect(() => preparePlaybackFromGesture(target)).not.toThrow();
    await settle();

    // Missing requestFullscreen (e.g. iOS Safari) degrades silently.
    const unsupported = document.createElement('div');
    Object.defineProperty(unsupported, 'requestFullscreen', {
      value: undefined,
      configurable: true,
    });
    expect(() => preparePlaybackFromGesture(unsupported)).not.toThrow();
  });

  it('sets audioSession to playback, resumes a shared AudioContext with a wake buffer, and starts one looping blob: media element', async () => {
    const session = { type: 'auto' };
    Object.defineProperty(navigator, 'audioSession', { value: session, configurable: true });
    vi.spyOn(BaseAudioContext.prototype, 'state', 'get').mockReturnValue('suspended');
    const resume = vi.spyOn(AudioContext.prototype, 'resume').mockResolvedValue();
    const wakeStart = vi.spyOn(AudioBufferSourceNode.prototype, 'start');
    const played: HTMLMediaElement[] = [];
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (
      this: HTMLMediaElement,
    ) {
      played.push(this);
      return Promise.resolve();
    });
    const paused = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    const target = document.createElement('div');
    Object.defineProperty(target, 'requestFullscreen', { value: undefined, configurable: true });

    try {
      preparePlaybackFromGesture(target);
      await settle();

      const boot = globals.LessonPlaybackBoot;
      expect(boot).toBeDefined();
      if (boot === undefined) return;
      expect(session.type).toBe('playback');
      expect(boot.context).toBeInstanceOf(AudioContext);
      expect(resume).toHaveBeenCalledTimes(1);
      expect(wakeStart).toHaveBeenCalledTimes(1);

      expect(boot.media).toBeInstanceOf(HTMLAudioElement);
      expect(boot.media?.loop).toBe(true);
      expect(boot.media?.hasAttribute('playsinline')).toBe(true);
      expect(boot.media?.src.startsWith('blob:')).toBe(true);
      expect(boot.media?.src.startsWith('data:')).toBe(false);

      expect(boot.spares).toHaveLength(2);
      for (const spare of boot.spares) {
        expect(spare.src.startsWith('blob:')).toBe(true);
        expect(spare.hasAttribute('playsinline')).toBe(true);
      }
      expect(played).toHaveLength(3);
      expect(paused).toHaveBeenCalledTimes(2);
    } finally {
      Reflect.deleteProperty(navigator, 'audioSession');
    }
  });

  it('is idempotent across repeated calls without creating duplicate contexts, media, or spares', async () => {
    vi.spyOn(BaseAudioContext.prototype, 'state', 'get').mockReturnValue('running');
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    const target = document.createElement('div');
    Object.defineProperty(target, 'requestFullscreen', { value: undefined, configurable: true });

    preparePlaybackFromGesture(target);
    const firstContext = globals.LessonPlaybackBoot?.context;
    const firstMedia = globals.LessonPlaybackBoot?.media;
    const firstSpares = [...(globals.LessonPlaybackBoot?.spares ?? [])];

    preparePlaybackFromGesture(target);
    await settle();

    expect(globals.LessonPlaybackBoot?.context).toBe(firstContext);
    expect(globals.LessonPlaybackBoot?.media).toBe(firstMedia);
    expect(globals.LessonPlaybackBoot?.spares).toEqual(firstSpares);
  });

  it('removes rejected or synchronously-throwing spare audio elements without throwing or looping', async () => {
    const target = document.createElement('div');
    Object.defineProperty(target, 'requestFullscreen', { value: undefined, configurable: true });
    vi.spyOn(AudioContext.prototype, 'resume').mockResolvedValue();

    // First rejection case: play() rejects asynchronously.
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(
      new DOMException('blocked', 'NotAllowedError'),
    );
    expect(() => preparePlaybackFromGesture(target)).not.toThrow();
    await settle();
    expect(globals.LessonPlaybackBoot?.spares).toEqual([]);

    // Second failure case: play() throws synchronously.
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => {
      throw new Error('sync failure');
    });
    expect(() => preparePlaybackFromGesture(target)).not.toThrow();
    expect(globals.LessonPlaybackBoot?.spares).toEqual([]);
  });

  it('delegates directly to Sound.unlock() when Sound is already loaded and skips spares when narration is loaded', () => {
    const unlock = vi.fn();
    globals.Sound = { unlock };
    globals.LessonComponents = { get: (name) => (name === 'narration' ? {} : null) };
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    const target = document.createElement('div');
    Object.defineProperty(target, 'requestFullscreen', { value: undefined, configurable: true });

    preparePlaybackFromGesture(target);

    expect(unlock).toHaveBeenCalledTimes(1);
    expect(globals.LessonPlaybackBoot?.context).toBeNull();
    expect(globals.LessonPlaybackBoot?.media).toBeNull();
    expect(globals.LessonPlaybackBoot?.spares).toEqual([]);
    expect(playSpy).not.toHaveBeenCalled();
  });

  it('degrades silently when AudioContext is unavailable', async () => {
    const origAudioContext = globals.AudioContext;
    const origWebkit = globals.webkitAudioContext;
    const target = document.createElement('div');
    Object.defineProperty(target, 'requestFullscreen', { value: undefined, configurable: true });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});

    try {
      Object.defineProperty(globalThis, 'AudioContext', { value: undefined, configurable: true });
      Object.defineProperty(globalThis, 'webkitAudioContext', {
        value: undefined,
        configurable: true,
      });

      expect(() => preparePlaybackFromGesture(target)).not.toThrow();
      await settle();

      expect(globals.LessonPlaybackBoot?.context).toBeNull();
      expect(globals.LessonPlaybackBoot?.media).toBeInstanceOf(HTMLAudioElement);
      expect(globals.LessonPlaybackBoot?.spares).toHaveLength(2);
    } finally {
      Object.defineProperty(globalThis, 'AudioContext', {
        value: origAudioContext,
        configurable: true,
      });
      Object.defineProperty(globalThis, 'webkitAudioContext', {
        value: origWebkit,
        configurable: true,
      });
    }
  });
});
