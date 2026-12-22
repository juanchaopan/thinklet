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
});
