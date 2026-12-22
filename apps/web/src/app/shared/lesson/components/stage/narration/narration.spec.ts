import { http, HttpResponse } from 'msw';
import { page, userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { worker } from '../../../../../../testing/network';
import { nextFrames } from '../../../../../../testing/pointer';
import { expectScreenshotsAtEverySize } from '../../../../../../testing/screenshots';
import { lessonComponents } from '../../../engine/registry';
import {
  drawControl,
  eventNames,
  publishedFile,
  removeStages,
  useComponentStyles,
  type DrawnControl,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../stage-glass/stage-glass';
import './narration';

/** The lines of a narration folder written for the tests: their files, paths, words and lengths. */
const LINES = [
  { file: 'test-first.wav', path: 'test.first', text: '这是测试用的第一句话。', seconds: 1 },
  {
    file: 'test-second.wav',
    path: 'test.second',
    text: '第二句长一些，字幕最多两行，一句话比两行长的时候，会随着声音一行一行往上卷，让正在听的那一行留在眼前。',
    seconds: 2,
  },
] as const;

const PORTRAIT = publishedFile('stage/narration/teacher.webp');

/** The tone's samples per second, one byte each. */
const RATE = 8000;

/** A tone as an 8 kHz, 8-bit mono WAV of a length in seconds: its header written field by field, then a 220 Hz sine. */
function tone(seconds: number): ArrayBuffer {
  const count = RATE * seconds;
  const bytes = new Uint8Array(44 + count);
  const view = new DataView(bytes.buffer);
  const tags: Array<[number, string]> = [
    [0, 'RIFF'],
    [8, 'WAVEfmt '],
    [36, 'data'],
  ];
  for (const [at, tag] of tags) bytes.set(new TextEncoder().encode(tag), at);
  const words: Array<[number, number]> = [
    [20, 1],
    [22, 1],
    [32, 1],
    [34, 8],
  ];
  for (const [at, value] of words) view.setUint16(at, value, true);
  const longs: Array<[number, number]> = [
    [4, 36 + count],
    [16, 16],
    [24, RATE],
    [28, RATE],
    [40, count],
  ];
  for (const [at, value] of longs) view.setUint32(at, value, true);
  for (let at = 0; at < count; at += 1) {
    bytes[44 + at] = Math.round(128 + 80 * Math.sin((2 * Math.PI * 220 * at) / RATE));
  }
  return bytes.buffer;
}

/** A file's name and query, as the test sees what was downloaded. */
function fileOf(url: string): string {
  const parsed = new URL(url);
  return `${parsed.pathname.split('/').at(-1) ?? ''}${parsed.search}`;
}

/** Serves a narration folder of the test lines under a name, recording the downloads. */
function serveFolder(name: string): { downloads: string[] } {
  const served = { downloads: [] as string[] };
  const manifest = Object.fromEntries(
    LINES.map(({ file, path, text }) => [file, { path, text, hash: 'test' }]),
  );
  worker.use(
    http.get(`*/${name}/manifest.json`, ({ request }) => {
      served.downloads.push(fileOf(request.url));
      return HttpResponse.json(manifest);
    }),
    http.get(`*/${name}/:file`, ({ params, request }) => {
      served.downloads.push(fileOf(request.url));
      const line = LINES.find(({ file }) => file === params['file']);
      if (line === undefined) return new HttpResponse(null, { status: 404 });
      return HttpResponse.arrayBuffer(tone(line.seconds), {
        headers: { 'Content-Type': 'audio/wav' },
      });
    }),
  );
  return served;
}

/** Audio elements asked to play, in order; none plays aloud, each says it is playing. */
const played: HTMLMediaElement[] = [];

function silentAudio(): void {
  played.length = 0;
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    played.push(this);
    queueMicrotask(() => this.dispatchEvent(new Event('playing')));
    return Promise.resolve();
  });
}

/** Says a value on a band, returning what settles when it is over and the element it plays through. */
function say(control: DrawnControl, value: string): { said: unknown; audio: HTMLMediaElement } {
  played.length = 0;
  const said = control.instance.call('narrate.say', value);
  const audio = played.at(-1);
  if (audio === undefined) throw new Error(`Nothing played for ${value}`);
  return { said, audio };
}

/** A band for a folder, its lines prepared first as the loading screen does. */
async function band(folder: string, input: Record<string, unknown> = {}): Promise<DrawnControl> {
  serveFolder(folder);
  silentAudio();
  await lessonComponents.get('narration')?.prepare?.({ folder }, () => undefined);
  const control = drawControl('narration', { folder, portrait: PORTRAIT, ...input }, 'bottom');
  await nextFrames();
  return control;
}

function subtitle(host: HTMLElement): string {
  return [...host.querySelectorAll('.st-nb-line:not(.st-nb-leave)')].at(-1)?.textContent ?? '';
}

function flag(host: HTMLElement): string {
  const tag = host.querySelector<HTMLElement>('.st-nb-flag');
  return tag === null || tag.hidden ? '' : tag.textContent;
}

function lectureContext(
  scenes: readonly LessonScenePlan[],
  signal = new AbortController().signal,
): LessonPrepareContext {
  return { mode: 'lecture', role: 'child', startScene: 0, scenes, signal };
}

function testManifest(): Record<string, { path: string; text: string; hash: string }> {
  return Object.fromEntries(
    LINES.map(({ file, path, text }) => [file, { path, text, hash: 'test' }]),
  );
}

beforeAll(async () => {
  await useComponentStyles('stage/stage-glass/stage-glass.css', 'stage/narration/narration.css');
});

afterEach(async () => {
  await removeStages();
  vi.restoreAllMocks();
});

describe('narration', () => {
  it('prepares every recording its folder’s manifest names, keeping the folder’s query', async () => {
    const served = serveFolder('narration-prepare');
    const progress = vi.fn();
    const prepare = lessonComponents.get('narration')?.prepare;

    await prepare?.({ folder: 'narration-prepare/?v=7' }, progress);
    await prepare?.({ folder: 'narration-prepare/?v=7' }, progress);

    expect(served.downloads.sort()).toEqual([
      'manifest.json?v=7',
      'test-first.wav?v=7',
      'test-second.wav?v=7',
    ]);
    expect(progress).toHaveBeenLastCalledWith(1, '旁白 2 / 2');
  });

  it('revokes created blob URLs when preparing a folder partially fails', async () => {
    const manifest = Object.fromEntries(
      LINES.map(({ file, path, text }) => [file, { path, text, hash: 'test' }]),
    );
    worker.use(
      http.get('*/narration-partial-fail/manifest.json', () => HttpResponse.json(manifest)),
      http.get('*/narration-partial-fail/test-first.wav', () =>
        HttpResponse.arrayBuffer(tone(1), { headers: { 'Content-Type': 'audio/wav' } }),
      ),
      http.get('*/narration-partial-fail/test-second.wav', async () => {
        await new Promise((resolve) => setTimeout(resolve, 25));
        return new HttpResponse(null, { status: 500 });
      }),
    );
    const created: string[] = [];
    const origCreate = URL.createObjectURL.bind(URL);
    vi.spyOn(URL, 'createObjectURL').mockImplementation((obj) => {
      const url = origCreate(obj);
      created.push(url);
      return url;
    });
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL');
    const prepare = lessonComponents.get('narration')?.prepare;

    await expect(prepare?.({ folder: 'narration-partial-fail/' }, () => undefined)).rejects.toThrow(
      /500/,
    );
    await vi.waitFor(() => {
      expect(created.length).toBeGreaterThan(0);
      for (const url of created) {
        expect(revokeSpy).toHaveBeenCalledWith(url);
      }
    });
  });

  it('says a line by its path, shows its words, and settles when it ends', async () => {
    const control = await band('narration-say');

    const { said, audio } = say(control, 'test.first');

    expect(subtitle(control.host)).toBe(LINES[0].text);
    expect(control.events[0]).toEqual({
      name: 'narrate.lineStart',
      id: 'test.first',
      replay: false,
    });
    expect(control.host.querySelector('.st-nb')?.getAttribute('data-state')).toBe('speaking');
    audio.dispatchEvent(new Event('ended'));
    await expect(said).resolves.toEqual({ id: 'test.first', by: 'end' });
    expect(eventNames(control)).toEqual(['narrate.lineStart', 'narrate.lineEnd']);
    expect(control.instance.getState()).toEqual({ line: 'test.first' });

    control.instance.call('narrate.turn', true);
    expect(flag(control.host)).toBe('轮到你了');
    control.instance.call('narrate.flag', '讲完了');
    expect(flag(control.host)).toBe('讲完了');
  });

  it('cuts a line said over by the next, and stops one when the scene stops', async () => {
    const control = await band('narration-cut');

    const first = say(control, 'test.first').said;
    const second = say(control, 'test.second').said;
    control.instance.stop();

    await expect(first).resolves.toEqual({ id: 'test.first', by: 'cut' });
    await expect(second).resolves.toEqual({ id: 'test.second', by: 'stop' });
  });

  it('waits on a value with no recording, showing its words, until the player moves on', async () => {
    const control = await band('narration-missing');

    control.instance.call('narrate.say', '这一句没有录音。');
    const waiting = control.instance.call('narrate.wait') as Promise<void>;
    let done = false;
    void waiting.then(() => {
      done = true;
    });

    expect(subtitle(control.host)).toBe('这一句没有录音。');
    expect(control.events.at(-1)).toEqual({
      name: 'narrate.lineFail',
      id: '这一句没有录音。',
      reason: 'missing',
    });
    expect(flag(control.host)).toBe('没放出来，点 ▶ 再听');
    await userEvent.click(page.getByRole('button', { name: '再听这一句' }));
    expect(eventNames(control).slice(-2)).toEqual(['narrate.lineRetry', 'narrate.lineFail']);
    expect(done).toBe(false);
    control.instance.call('narrate.clear');
    await waiting;
  });

  it('pauses and goes on from the play button, and the lecture waits while it is paused', async () => {
    const control = await band('narration-pause');
    say(control, 'test.second');

    await userEvent.click(page.getByRole('button', { name: '暂停' }));
    const waiting = control.instance.call('narrate.wait') as Promise<void>;
    expect(flag(control.host)).toBe('暂停了');
    await userEvent.click(page.getByRole('button', { name: '继续' }));
    await waiting;

    expect(eventNames(control)).toEqual(['narrate.lineStart', 'narrate.pause', 'narrate.resume']);
  });

  it('plays at the speed set, keeping the pitch, and the child changes it on the slider', async () => {
    const control = await band('narration-rate', { rate: 0.8 });
    const { audio } = say(control, 'test.first');
    expect(audio.playbackRate).toBe(0.8);
    expect(audio.preservesPitch).toBe(true);

    await userEvent.click(page.getByRole('button', { name: '语速 0.8×' }));
    const slider = page.getByRole('slider', { name: '语速' });
    await expect.element(slider).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}');
    expect(audio.playbackRate).toBe(0.85);
    await userEvent.keyboard('{Home}');
    await expect.element(slider).toHaveAttribute('aria-valuetext', '0.6×');
    await userEvent.keyboard('{Escape}');
    control.instance.call('narrate.rate', 1.02);

    expect(audio.playbackRate).toBe(1);
    expect(control.events.filter((event) => event.name === 'narrate.rate')).toEqual([
      { name: 'narrate.rate', value: 0.85 },
      { name: 'narrate.rate', value: 0.6 },
    ]);
  });

  it('moves along the line with the arrow keys, and says when it is muted', async () => {
    const control = await band('narration-seek', { muted: true });
    const { audio } = say(control, 'test.second');

    control.host.querySelector<HTMLElement>('.st-nb-seek')?.focus();
    await userEvent.keyboard('{ArrowRight}');

    expect(audio.currentTime).toBeCloseTo(1.95, 1);
    expect(control.events.at(-1)).toEqual({ name: 'narrate.seek', id: 'test.second', at: 1.95 });
    expect(audio.muted).toBe(true);
    expect(control.host.querySelector<HTMLElement>('.st-nb-mute')?.hidden).toBe(false);
    control.instance.call('narrate.mute', false);
    expect(control.host.querySelector<HTMLElement>('.st-nb-mute')?.hidden).toBe(true);
    expect(() => control.instance.call('narrate.skip')).toThrow('narration: narrate.skip');
  });

  it('shows a line as said when its state is set, with the buttons the workflow gives', async () => {
    const control = await band('narration-state', { buttons: ['pause'] });

    control.instance.setState({ line: 'test.second' });
    control.instance.call('narrate.turn', true);

    expect(subtitle(control.host)).toBe(LINES[1].text);
    expect(control.host.querySelector('.st-nb-rate')).toBeNull();
    await expect.element(page.getByRole('button', { name: '从头再听这一句' })).toBeEnabled();
    await expectNoAxeViolations(control.host);
    await expectScreenshotsAtEverySize('narration-turn');
  });

  it('prepareInitial fetches manifest and only scene 0 first line, falling back to first manifest entry', async () => {
    const served = serveFolder('narration-initial');
    const progress = vi.fn();
    const def = lessonComponents.get('narration');
    const controller = new AbortController();

    await def?.prepareInitial?.({ folder: 'narration-initial/?v=3' }, progress, {
      mode: 'lecture',
      role: 'child',
      startScene: 0,
      scenes: [
        {
          index: 0,
          calls: [
            { call: 'narrate.say', value: LINES[1].text, ref: 'test.second' },
            { call: 'narrate.say', value: LINES[0].text, ref: 'test.first' },
          ],
        },
      ],
      signal: controller.signal,
    });

    expect(served.downloads).toEqual(['manifest.json?v=3', 'test-second.wav?v=3']);
    expect(progress).toHaveBeenLastCalledWith(1, '旁白 1 / 1');

    // Falls back to first manifest entry when scenes have no matching line.
    const fallbackServed = serveFolder('narration-initial-fallback');
    await def?.prepareInitial?.({ folder: 'narration-initial-fallback/' }, () => undefined, {
      mode: 'lecture',
      role: 'child',
      startScene: 0,
      scenes: [{ index: 0, calls: [] }],
      signal: controller.signal,
    });
    expect(fallbackServed.downloads).toEqual(['manifest.json', 'test-first.wav']);
  });

  it('prepareBackground prefetches remaining lines in scene order, aborts on signal, and survives single-line failures', async () => {
    const def = lessonComponents.get('narration');
    const orderedServed = serveFolder('narration-bg-order');

    // Pre-fetch scene 0's first line (`test.second`), then background should fetch `test.first`.
    const scenes: LessonScenePlan[] = [
      { index: 0, calls: [{ call: 'narrate.say', value: LINES[1].text, ref: 'test.second' }] },
      { index: 1, calls: [{ call: 'narrate.say', value: LINES[0].text, ref: 'test.first' }] },
    ];
    const orderContext = lectureContext(scenes);
    await def?.prepareInitial?.({ folder: 'narration-bg-order/' }, () => undefined, orderContext);
    expect(orderedServed.downloads).toEqual(['manifest.json', 'test-second.wav']);

    await def?.prepareBackground?.(
      { folder: 'narration-bg-order/' },
      () => undefined,
      orderContext,
    );
    expect(orderedServed.downloads).toEqual(['manifest.json', 'test-second.wav', 'test-first.wav']);

    const twoScenes: LessonScenePlan[] = [
      { index: 0, calls: [{ call: 'narrate.say', value: 'test.first', ref: null }] },
      { index: 1, calls: [{ call: 'narrate.say', value: 'test.second', ref: null }] },
    ];

    // Single-line 500 failure in background does not throw and continues to the next line.
    const manifest = testManifest();
    const partialDownloads: string[] = [];
    worker.use(
      http.get('*/narration-bg-fail/manifest.json', () => HttpResponse.json(manifest)),
      http.get('*/narration-bg-fail/test-first.wav', () => {
        partialDownloads.push('test-first.wav');
        return new HttpResponse(null, { status: 500 });
      }),
      http.get('*/narration-bg-fail/test-second.wav', () => {
        partialDownloads.push('test-second.wav');
        return HttpResponse.arrayBuffer(tone(1), { headers: { 'Content-Type': 'audio/wav' } });
      }),
    );
    await expect(
      def?.prepareBackground?.(
        { folder: 'narration-bg-fail/' },
        () => undefined,
        lectureContext(twoScenes),
      ),
    ).resolves.toBeUndefined();
    expect(partialDownloads).toEqual(['test-first.wav', 'test-second.wav']);

    // Aborting mid-background stops fetching further lines immediately.
    const abortDownloads: string[] = [];
    const abortController = new AbortController();
    worker.use(
      http.get('*/narration-bg-abort/manifest.json', () => HttpResponse.json(manifest)),
      http.get('*/narration-bg-abort/test-first.wav', () => {
        abortDownloads.push('test-first.wav');
        abortController.abort();
        return HttpResponse.arrayBuffer(tone(1), { headers: { 'Content-Type': 'audio/wav' } });
      }),
      http.get('*/narration-bg-abort/test-second.wav', () => {
        abortDownloads.push('test-second.wav');
        return HttpResponse.arrayBuffer(tone(1), { headers: { 'Content-Type': 'audio/wav' } });
      }),
    );
    await def?.prepareBackground?.(
      { folder: 'narration-bg-abort/' },
      () => undefined,
      lectureContext(twoScenes, abortController.signal),
    );
    expect(abortDownloads).toEqual(['test-first.wav']);
  });

  it('prepareScene awaits target scene lines and propagates network failure for retry recovery', async () => {
    const manifest = Object.fromEntries(
      LINES.map(({ file, path, text }) => [file, { path, text, hash: 'test' }]),
    );
    let failSecond = true;
    worker.use(
      http.get('*/narration-scene-retry/manifest.json', () => HttpResponse.json(manifest)),
      http.get('*/narration-scene-retry/test-second.wav', () => {
        if (failSecond) return new HttpResponse(null, { status: 500 });
        return HttpResponse.arrayBuffer(tone(1), { headers: { 'Content-Type': 'audio/wav' } });
      }),
    );
    const def = lessonComponents.get('narration');
    const scene: LessonScenePlan = {
      index: 1,
      calls: [{ call: 'narrate.say', value: LINES[1].text, ref: 'test.second' }],
    };
    const context: LessonPrepareContext = {
      mode: 'lecture',
      role: 'child',
      startScene: 0,
      scenes: [scene],
      signal: new AbortController().signal,
    };

    await expect(
      def?.prepareScene?.({ folder: 'narration-scene-retry/' }, scene, () => undefined, context),
    ).rejects.toThrow(/500/);

    failSecond = false;
    const progress = vi.fn();
    await expect(
      def?.prepareScene?.({ folder: 'narration-scene-retry/' }, scene, progress, context),
    ).resolves.toBeUndefined();
    expect(progress).toHaveBeenLastCalledWith(1, '旁白 1 / 1');
  });

  it('fetches an uncached line on demand during say(), shows subtitle immediately, and retries on play button after error', async () => {
    const manifest = Object.fromEntries(
      LINES.map(({ file, path, text }) => [file, { path, text, hash: 'test' }]),
    );
    let failSecond = true;
    const downloads: string[] = [];
    worker.use(
      http.get('*/narration-ondemand/manifest.json', () => {
        downloads.push('manifest.json');
        return HttpResponse.json(manifest);
      }),
      http.get('*/narration-ondemand/test-first.wav', () => {
        downloads.push('test-first.wav');
        return HttpResponse.arrayBuffer(tone(1), { headers: { 'Content-Type': 'audio/wav' } });
      }),
      http.get('*/narration-ondemand/test-second.wav', () => {
        downloads.push('test-second.wav');
        if (failSecond) return new HttpResponse(null, { status: 500 });
        return HttpResponse.arrayBuffer(tone(1), { headers: { 'Content-Type': 'audio/wav' } });
      }),
    );
    silentAudio();
    const def = lessonComponents.get('narration');
    await def?.prepareInitial?.({ folder: 'narration-ondemand/' }, () => undefined, {
      mode: 'lecture',
      role: 'child',
      startScene: 0,
      scenes: [{ index: 0, calls: [{ call: 'narrate.say', value: 'test.first', ref: null }] }],
      signal: new AbortController().signal,
    });
    const control = drawControl(
      'narration',
      { folder: 'narration-ondemand/', portrait: PORTRAIT },
      'bottom',
    );
    await nextFrames();
    // Constructor must NOT trigger full-folder prefetch of test-second.wav.
    expect(downloads).toEqual(['manifest.json', 'test-first.wav']);

    // Saying uncached `test.second` shows its manifest text immediately, then fails to retryable state on 500.
    const said = control.instance.call('narrate.say', 'test.second');
    expect(subtitle(control.host)).toBe(LINES[1].text);
    await vi.waitFor(() => {
      expect(control.events.at(-1)).toEqual({
        name: 'narrate.lineFail',
        id: 'test.second',
        reason: 'error',
      });
    });
    expect(flag(control.host)).toBe('没放出来，点 ▶ 再听');

    // Recover network and click ▶ to retry fetching & playing.
    failSecond = false;
    await userEvent.click(page.getByRole('button', { name: '再听这一句' }));
    await vi.waitFor(() => {
      expect(control.events.at(-1)).toEqual({
        name: 'narrate.lineStart',
        id: 'test.second',
        replay: false,
      });
    });
    const audio = played.at(-1);
    audio?.dispatchEvent(new Event('ended'));
    await expect(said).resolves.toEqual({ id: 'test.second', by: 'end' });
  });

  it('adopts a pre-warmed audio element from LessonPlaybackBoot and keeps autoplay-blocked fallback', async () => {
    serveFolder('narration-boot-adopt');
    await lessonComponents
      .get('narration')
      ?.prepare?.({ folder: 'narration-boot-adopt/' }, () => undefined);
    const prewarmed = new Audio();
    const playSpy = vi
      .spyOn(prewarmed, 'play')
      .mockRejectedValue(new DOMException('not allowed', 'NotAllowedError'));
    globalThis.LessonPlaybackBoot = { context: null, media: null, spares: [prewarmed] };

    try {
      const control = drawControl(
        'narration',
        { folder: 'narration-boot-adopt/', portrait: PORTRAIT },
        'bottom',
      );
      await nextFrames();

      expect(globalThis.LessonPlaybackBoot.spares).toEqual([]);
      control.instance.call('narrate.say', 'test.first');

      await vi.waitFor(() => {
        expect(playSpy).toHaveBeenCalledTimes(1);
        expect(control.events.at(-1)).toEqual({
          name: 'narrate.lineFail',
          id: 'test.first',
          reason: 'blocked',
        });
      });
      expect(flag(control.host)).toBe('没放出来，点 ▶ 再听');
    } finally {
      Reflect.deleteProperty(globalThis, 'LessonPlaybackBoot');
    }
  });

  it('evicts an aborted line decode immediately so a subsequent caller succeeds without AbortError', async () => {
    serveFolder('narration-abort-decode-retry');
    const origDecode = Reflect.get<OfflineAudioContext, 'decodeAudioData'>(
      OfflineAudioContext.prototype,
      'decodeAudioData',
    );
    let firstDecodeReject: ((error: Error) => void) | undefined;
    let decodeCalls = 0;
    vi.spyOn(OfflineAudioContext.prototype, 'decodeAudioData').mockImplementation(function (
      this: OfflineAudioContext,
      data: ArrayBuffer,
    ) {
      decodeCalls += 1;
      if (decodeCalls === 1) {
        return new Promise<AudioBuffer>((_resolve, reject) => {
          firstDecodeReject = reject;
        });
      }
      return origDecode.call(this, data);
    });

    const def = lessonComponents.get('narration');
    const scene: LessonScenePlan = {
      index: 0,
      calls: [{ call: 'narrate.say', value: 'test.first', ref: null }],
    };
    const controller1 = new AbortController();
    const caller1 = def?.prepareScene?.(
      { folder: 'narration-abort-decode-retry/' },
      scene,
      () => undefined,
      lectureContext([scene], controller1.signal),
    );

    await vi.waitFor(() => expect(firstDecodeReject).toBeDefined());

    // Caller 1 aborts mid-decode; caller 2 immediately requests the same line and succeeds.
    controller1.abort();
    const caller2 = def?.prepareScene?.(
      { folder: 'narration-abort-decode-retry/' },
      scene,
      () => undefined,
      lectureContext([scene]),
    );

    await expect(caller1).rejects.toThrow();
    await expect(caller2).resolves.toBeUndefined();

    // Settling caller 1's late decode must not disrupt the cached line.
    firstDecodeReject?.(new Error('late decode rejection'));
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

  it('aborts right after ensureManifest resolves without starting an orphan audio fetch', async () => {
    const manifest = testManifest();
    const audioRequests: string[] = [];
    let releaseManifest: (() => void) | undefined;
    worker.use(
      http.get('*/narration-abort-after-manifest/manifest.json', async () => {
        await new Promise<void>((resolve) => {
          releaseManifest = resolve;
        });
        return HttpResponse.json(manifest);
      }),
      http.get('*/narration-abort-after-manifest/:file', ({ params }) => {
        audioRequests.push(String(params['file']));
        return HttpResponse.arrayBuffer(tone(1), { headers: { 'Content-Type': 'audio/wav' } });
      }),
    );

    const def = lessonComponents.get('narration');
    const scene: LessonScenePlan = {
      index: 0,
      calls: [{ call: 'narrate.say', value: 'test.first', ref: null }],
    };
    const controller = new AbortController();
    const caller = def?.prepareScene?.(
      { folder: 'narration-abort-after-manifest/' },
      scene,
      () => undefined,
      lectureContext([scene], controller.signal),
    );

    await vi.waitFor(() => expect(releaseManifest).toBeDefined());
    // Keep another waiter on manifest.json (an empty scene needs no audio) so ensureManifest resolves,
    // then abort `caller` right as manifest resolves before audio download starts.
    const emptyScene: LessonScenePlan = { index: 0, calls: [] };
    const manifestKeepAlive = def?.prepareScene?.(
      { folder: 'narration-abort-after-manifest/' },
      emptyScene,
      () => undefined,
      lectureContext([emptyScene]),
    );
    controller.abort();
    releaseManifest?.();

    await expect(caller).rejects.toThrow();
    await expect(manifestKeepAlive).resolves.toBeUndefined();
    expect(audioRequests).toEqual([]);
  });

  it('pauses the previous line immediately when say() fetches an uncached line, and stop() aborts the fetch', async () => {
    const manifest = testManifest();
    let secondSignal: AbortSignal | undefined;
    let fetchSecondStarted = false;
    worker.use(
      http.get('*/narration-ondemand-pause/manifest.json', () => HttpResponse.json(manifest)),
      http.get('*/narration-ondemand-pause/test-first.wav', () =>
        HttpResponse.arrayBuffer(tone(1), { headers: { 'Content-Type': 'audio/wav' } }),
      ),
    );
    const origFetch = globalThis.fetch.bind(globalThis);
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('narration-ondemand-pause/test-second.wav')) {
        fetchSecondStarted = true;
        secondSignal = init?.signal ?? undefined;
        return new Promise<Response>((_resolve, reject) => {
          secondSignal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      }
      return origFetch(input, init);
    });
    silentAudio();
    const def = lessonComponents.get('narration');
    await def?.prepareInitial?.(
      { folder: 'narration-ondemand-pause/' },
      () => undefined,
      lectureContext([
        { index: 0, calls: [{ call: 'narrate.say', value: 'test.first', ref: null }] },
      ]),
    );

    const control = drawControl(
      'narration',
      { folder: 'narration-ondemand-pause/', portrait: PORTRAIT },
      'bottom',
    );
    await nextFrames();

    const { audio } = say(control, 'test.first');
    const pauseSpy = vi.spyOn(audio, 'pause');

    // Saying uncached `test.second` must immediately pause the old line's audio while fetching.
    const secondSaid = control.instance.call('narrate.say', 'test.second');
    expect(pauseSpy).toHaveBeenCalledTimes(1);

    await vi.waitFor(() => expect(fetchSecondStarted).toBe(true));
    expect(secondSignal?.aborted).toBe(false);

    // Stopping narration must abort the in-flight on-demand fetch without emitting a failure event.
    control.instance.stop();
    await expect(secondSaid).resolves.toEqual({ id: 'test.second', by: 'stop' });
    await vi.waitFor(() => expect(secondSignal?.aborted).toBe(true));
    expect(control.events.filter((event) => event.name === 'narrate.lineFail')).toEqual([]);
  });
});
