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

afterEach(() => {
  vi.restoreAllMocks();
});

// The piano is one per page, so these tests run in order: before its
// samples are loaded, a failed download, the download, then the notes.
describe('piano', () => {
  it('registers as a component that draws nothing and preloads its samples', () => {
    expect(Object.keys(lessonComponents.get('piano') ?? {})).toEqual(['preload']);
  });

  it('makes no sound before its samples are loaded', () => {
    const notes = scheduled();

    Piano.play(60, 0, 1).stop();

    expect(notes).toEqual([]);
    expect(Piano.status().phase).toBe('idle');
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

  it('downloads and decodes every sample once, telling its progress', async () => {
    const served = serveSamples();
    const told: Array<[number | null, string]> = [];

    await lessonComponents.preload(['piano'], (fraction, text) => told.push([fraction, text]));
    await Piano.preload((fraction, text) => told.push([fraction, text]));

    expect(served.downloads).toBe(1);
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
