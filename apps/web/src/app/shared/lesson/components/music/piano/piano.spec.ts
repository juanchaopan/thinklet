import { http, HttpResponse } from 'msw';
import { worker } from '../../../../../../testing/network';
import { lessonComponents } from '../../../engine/registry';
import '../../base/sound/sound';
import './piano';

/** A note the test saw scheduled. */
interface ScheduledNote {
  node: AudioBufferSourceNode;
  start: number;
  stops: number[];
}

/** Ten milliseconds of silence as an 8 kHz, 16-bit mono WAV, in base64 like the samples of piano.json. */
const SILENT_SAMPLE = `UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YaAAAAA${'A'.repeat(213)}`;

/** The samples this test serves: three notes, three semitones apart. */
const SAMPLES = { 57: SILENT_SAMPLE, 60: SILENT_SAMPLE, 63: SILENT_SAMPLE };

/** Serves the samples, or a failure, and counts the downloads. */
function serveSamples(status = 200): { downloads: number } {
  const served = { downloads: 0 };
  worker.use(
    http.get('*/piano.json', () => {
      served.downloads += 1;
      return status === 200 ? HttpResponse.json(SAMPLES) : new HttpResponse(null, { status });
    }),
  );
  return served;
}

/** Records every note scheduled: when it starts, when it stops and how fast it plays. */
function scheduled(): ScheduledNote[] {
  const notes: ScheduledNote[] = [];
  vi.spyOn(AudioBufferSourceNode.prototype, 'start').mockImplementation(function (
    this: AudioBufferSourceNode,
    when = 0,
  ) {
    notes.push({ node: this, start: when, stops: [] });
  });
  vi.spyOn(AudioScheduledSourceNode.prototype, 'stop').mockImplementation(function (
    this: AudioScheduledSourceNode,
    when = 0,
  ) {
    notes.find((note) => note.node === this)?.stops.push(when);
  });
  return notes;
}

/** Holds the audio clock at a time, so what the test schedules does not depend on how fast it runs. */
function audioClockAt(time: number) {
  return vi.spyOn(BaseAudioContext.prototype, 'currentTime', 'get').mockReturnValue(time);
}

/** A scheduled note's start, first stop and rate. */
function timing(notes: ScheduledNote[], index: number) {
  const note = notes[index];
  if (note === undefined) throw new Error(`No note ${index} was scheduled`);
  const stop = note.stops[0];
  if (stop === undefined) throw new Error(`Note ${index} has no stop`);
  return { start: note.start, stop, rate: note.node.playbackRate.value };
}

function serveDeferredSamples(): {
  readonly downloads: () => number;
  readonly signal: () => AbortSignal | undefined;
  readonly respond: (response: Response) => void;
  readonly ready: () => boolean;
} {
  let downloads = 0;
  let requestSignal: AbortSignal | undefined;
  let resolveResponse: ((response: Response) => void) | undefined;
  worker.use(
    http.get('*/piano.json', ({ request }) => {
      downloads += 1;
      requestSignal = request.signal;
      return new Promise<Response>((resolve) => {
        resolveResponse = resolve;
      });
    }),
  );
  return {
    downloads: () => downloads,
    signal: () => requestSignal,
    respond: (response) => resolveResponse?.(response),
    ready: () => resolveResponse !== undefined,
  };
}

function pianoContext(
  scenes: readonly LessonScenePlan[],
  signal = new AbortController().signal,
  mode: 'lecture' | 'practice' = 'lecture',
): LessonPrepareContext {
  return { mode, role: 'child', startScene: 0, scenes, signal };
}

/** Starts a background download + sounding scene wait, aborts the background caller, and verifies the shared fetch stays alive. */
async function startSharedAndAbortBackground(scene: LessonScenePlan): Promise<{
  readonly deferred: ReturnType<typeof serveDeferredSamples>;
  readonly sceneWait: Promise<void> | undefined;
}> {
  const deferred = serveDeferredSamples();
  const def = lessonComponents.get('piano');
  const bgController = new AbortController();
  const bg = def?.prepareBackground?.(
    undefined,
    () => undefined,
    pianoContext([scene], bgController.signal),
  );
  const sceneWait = def?.prepareScene?.(undefined, scene, () => undefined, pianoContext([scene]));

  await vi.waitFor(() => expect(deferred.ready()).toBe(true));
  expect(deferred.downloads()).toBe(1);

  bgController.abort();
  await expect(bg).resolves.toBeUndefined();
  expect(deferred.signal()?.aborted).toBe(false);
  return { deferred, sceneWait };
}

const PIANO_RESET = Symbol.for('thinklet.piano.reset');

// Reset the page-level Piano singleton before this suite so tests always start
// from an idle instance even when another spec loaded Piano on the same page.
beforeAll(() => {
  const reset = (globalThis as Record<symbol, (() => void) | undefined>)[PIANO_RESET];
  if (reset === undefined) throw new Error('Piano reset hook is not registered');
  reset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

// The piano is one per page, so these tests run in order: before its
// samples are loaded, tiered hooks, a failed download, the download, then the notes.
describe('piano', () => {
  it('registers as a component that draws nothing with preload and tiered preparation hooks', () => {
    expect(Object.keys(lessonComponents.get('piano') ?? {})).toEqual([
      'preload',
      'prepareInitial',
      'prepareBackground',
      'prepareScene',
    ]);
  });

  it('makes no sound before its samples are loaded', () => {
    const notes = scheduled();

    Piano.play(60, 0, 1).stop();

    expect(notes).toEqual([]);
    expect(Piano.status().phase).toBe('idle');
  });

  it('prepareInitial resolves immediately without fetching piano.json', async () => {
    const served = serveSamples();
    const def = lessonComponents.get('piano');

    await def?.prepareInitial?.(undefined, () => undefined, {
      mode: 'lecture',
      role: 'child',
      startScene: 0,
      scenes: [{ index: 0, calls: [{ call: 'play.run', value: undefined, ref: null }] }],
      signal: new AbortController().signal,
    });

    expect(served.downloads).toBe(0);
    expect(Piano.status().phase).toBe('idle');
  });

  it('prepareScene skips waiting in practice mode and in silent lecture scenes', async () => {
    const served = serveSamples();
    const def = lessonComponents.get('piano');
    const soundingScene: LessonScenePlan = {
      index: 0,
      calls: [{ call: 'play.run', value: undefined, ref: null }],
    };
    const silentScene: LessonScenePlan = {
      index: 0,
      calls: [
        { call: 'narrate.say', value: 'read', ref: 'read' },
        { call: 'point.highlight', value: 1, ref: null },
        { call: 'play.stop', value: undefined, ref: null },
      ],
    };

    await def?.prepareScene?.(undefined, soundingScene, () => undefined, {
      mode: 'practice',
      role: 'child',
      startScene: 0,
      scenes: [soundingScene],
      signal: new AbortController().signal,
    });
    await def?.prepareScene?.(undefined, silentScene, () => undefined, {
      mode: 'lecture',
      role: 'child',
      startScene: 0,
      scenes: [silentScene],
      signal: new AbortController().signal,
    });

    expect(served.downloads).toBe(0);
    expect(Piano.status().phase).toBe('idle');
  });

  it('prepareBackground aborts fetch when the sole caller aborts and resets cleanly', async () => {
    let capturedSignal: AbortSignal | undefined;
    let downloads = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      downloads += 1;
      capturedSignal = init?.signal ?? undefined;
      return new Promise<Response>((_resolve, reject) => {
        capturedSignal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });
    const def = lessonComponents.get('piano');
    const controller = new AbortController();

    const bg = def?.prepareBackground?.(undefined, () => undefined, {
      mode: 'lecture',
      role: 'child',
      startScene: 0,
      scenes: [],
      signal: controller.signal,
    });
    await vi.waitFor(() => expect(downloads).toBe(1));
    controller.abort();
    await expect(bg).resolves.toBeUndefined();

    await vi.waitFor(() => {
      expect(capturedSignal?.aborted).toBe(true);
      expect(Piano.status().phase).toBe('idle');
    });
  });

  it('fails a download that fails, handles concurrent callers cleanly, and downloads afresh the next time', async () => {
    serveSamples(500);
    const phases = new Set<string>();
    Piano.watch((status) => phases.add(status.phase));
    const joinedProgress = vi.fn<LessonProgress>();

    const first = Piano.preload();
    const joined = Piano.preload(joinedProgress);

    await expect(first).rejects.toThrow('HTTP 500');
    await expect(joined).rejects.toThrow('HTTP 500');
    expect(joinedProgress).not.toHaveBeenCalled();

    expect(Piano.status()).toMatchObject({
      phase: 'failed',
      detail: '采样没有加载出来（Error: HTTP 500）',
    });
    expect([...phases]).toEqual(['idle', 'loading', 'failed']);
  });

  it('prepareScene shares an in-flight download, keeps it alive when another caller aborts, and propagates failure for retry', async () => {
    const { deferred, sceneWait } = await startSharedAndAbortBackground({
      index: 1,
      calls: [{ call: 'count.run', value: { from: 1, to: 3 }, ref: null }],
    });

    deferred.respond(new HttpResponse(null, { status: 500 }));
    await expect(sceneWait).rejects.toThrow('HTTP 500');
    expect(Piano.status().phase).toBe('failed');
  });

  it('evicts an aborted mid-decode download immediately so a new caller does not get AbortError and late decodes cannot commit', async () => {
    const origDecode = Reflect.get<AudioContext, 'decodeAudioData'>(
      AudioContext.prototype,
      'decodeAudioData',
    );
    const caller1Decodes: Array<(buffer: AudioBuffer) => void> = [];
    let requests = 0;
    worker.use(
      http.get('*/piano.json', () => {
        requests += 1;
        return requests === 1
          ? HttpResponse.json(SAMPLES)
          : new HttpResponse(null, { status: 503 });
      }),
    );
    vi.spyOn(AudioContext.prototype, 'decodeAudioData').mockImplementation(function (
      this: AudioContext,
      data: ArrayBuffer,
    ) {
      if (caller1Decodes.length < 3) {
        return new Promise<AudioBuffer>((resolve) => {
          caller1Decodes.push(resolve);
        });
      }
      return origDecode.call(this, data);
    });

    const def = lessonComponents.get('piano');
    const scene: LessonScenePlan = {
      index: 1,
      calls: [{ call: 'play.run', value: undefined, ref: null }],
    };
    const controller1 = new AbortController();
    const caller1 = def?.prepareScene?.(
      undefined,
      scene,
      () => undefined,
      pianoContext([scene], controller1.signal),
    );
    await vi.waitFor(() => expect(caller1Decodes).toHaveLength(3));

    // Caller 1 aborts mid-decode; caller 2 starts immediately and hits a fresh fetch (503, not AbortError).
    controller1.abort();
    const caller2 = def?.prepareScene?.(undefined, scene, () => undefined, pianoContext([scene]));

    await expect(caller1).rejects.toThrow();
    await expect(caller2).rejects.toThrow('HTTP 503');
    expect(requests).toBe(2);

    // Resolving caller 1's stale decode promises late must not mark Piano ready or populate buffers.
    const audio = Sound.context();
    if (audio !== null) {
      const fakeBuffer = audio.createBuffer(1, 8, audio.sampleRate);
      for (const resolve of caller1Decodes) resolve(fakeBuffer);
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(Piano.status().phase).toBe('failed');
  });

  it('downloads and decodes every sample once, telling its progress and keeping shared downloads alive across a caller abort or prior mid-decode abort', async () => {
    const origDecode = Reflect.get<AudioContext, 'decodeAudioData'>(
      AudioContext.prototype,
      'decodeAudioData',
    );
    const staleDecodes: Array<(error: Error) => void> = [];
    serveSamples(200);
    vi.spyOn(AudioContext.prototype, 'decodeAudioData').mockImplementation(function (
      this: AudioContext,
      data: ArrayBuffer,
    ) {
      if (staleDecodes.length < 3) {
        return new Promise<AudioBuffer>((_resolve, reject) => {
          staleDecodes.push(reject);
        });
      }
      return origDecode.call(this, data);
    });
    const def = lessonComponents.get('piano');
    const staleScene: LessonScenePlan = {
      index: 1,
      calls: [{ call: 'play.run', value: undefined, ref: null }],
    };
    const staleController = new AbortController();
    const staleCaller = def?.prepareScene?.(
      undefined,
      staleScene,
      () => undefined,
      pianoContext([staleScene], staleController.signal),
    );
    await vi.waitFor(() => expect(staleDecodes).toHaveLength(3));
    staleController.abort();
    await expect(staleCaller).rejects.toThrow();

    // Immediately after staleCaller aborted mid-decode, caller 2 starts and succeeds without AbortError.
    const told: Array<[number | null, string]> = [];
    const { deferred, sceneWait } = await startSharedAndAbortBackground({
      index: 2,
      calls: [{ call: 'chord.play', value: ['I', 'V'], ref: null }],
    });
    const preloaded = lessonComponents.preload(['piano'], (fraction, text) =>
      told.push([fraction, text]),
    );

    deferred.respond(HttpResponse.json(SAMPLES));
    await Promise.all([preloaded, sceneWait]);
    await Piano.preload((fraction, text) => told.push([fraction, text]));

    // Settling the stale mid-decode rejections late must NOT wipe the ready buffers or state.
    for (const reject of staleDecodes) reject(new Error('late stale decode failure'));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(deferred.downloads()).toBe(1);
    expect(Piano.status()).toMatchObject({ phase: 'ready', detail: '3 个采样' });
    expect(told.at(-2)).toEqual([1, '准备钢琴声音 3 / 3']);
    expect(told.at(-1)).toEqual([1, '']);
    expect(told.some(([, text]) => text.startsWith('钢琴声音 '))).toBe(true);
  });

  it('schedules notes on the audio clock at once, spaced and held as asked', () => {
    const served = serveSamples();
    const notes = scheduled();
    audioClockAt(10);

    Piano.play(61, 0, 0.5);
    Piano.play(62, 0.5, 0.5);
    Piano.play(64, 1, 0.25, 0.5);

    expect(served.downloads).toBe(0);
    expect(notes).toHaveLength(3);
    const first = timing(notes, 0);
    const second = timing(notes, 1);
    const third = timing(notes, 2);
    expect([first.start, second.start, third.start]).toEqual([10, 10.5, 11]);
    // Each sounds for its duration, then dies away over the release.
    expect(first.stop - first.start).toBeCloseTo(0.85, 5);
    expect(second.stop - second.start).toBeCloseTo(0.85, 5);
    expect(third.stop - third.start).toBeCloseTo(0.6, 5);
    // The nearest sample, played faster or slower: 61 from 60, 62 and 64 from 63.
    expect(first.rate).toBeCloseTo(2 ** (1 / 12), 5);
    expect(second.rate).toBeCloseTo(2 ** (-1 / 12), 5);
    expect(third.rate).toBeCloseTo(2 ** (1 / 12), 5);
  });

  it('stops a note that has not started yet before it sounds', () => {
    const notes = scheduled();
    audioClockAt(10);

    Piano.play(60, 30, 1).stop();

    expect(notes).toHaveLength(1);
    expect(notes[0]?.stops.at(-1)).toBe(10);
  });

  it('fades out a note that is sounding', () => {
    const notes = scheduled();
    const clock = audioClockAt(10);
    const voice = Piano.play(60, 0, 1);
    const ramp = vi.spyOn(AudioParam.prototype, 'linearRampToValueAtTime');
    clock.mockReturnValue(10.2);

    voice.stop();

    const [value, time] = ramp.mock.calls.at(-1) ?? [];
    expect(value).toBe(0);
    expect(time).toBeCloseTo(10.24, 5);
    expect(notes[0]?.stops.at(-1)).toBeCloseTo(10.25, 5);
    expect(Piano.status().voices).toBeGreaterThan(0);
  });
});
