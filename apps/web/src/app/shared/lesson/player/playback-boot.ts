import { requestFullscreenSafely } from './lesson-book';

// Lightweight entry-gesture playback boot bridge (decision 0049, section 3).
// Invoked synchronously inside the click handler on a book page, contents page
// or part card so fullscreen and audio unlock happen inside the original user
// gesture before the `sound` and `narration` component scripts have loaded.
// Created resources are stored on `globalThis.LessonPlaybackBoot` for `sound`
// and `narration` to adopt without creating duplicate contexts or `<audio>`
// elements.

interface BootGlobals {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
  Sound?: { unlock?: () => void };
  LessonComponents?: { get?: (name: string) => unknown };
  LessonPlaybackBoot?: LessonPlaybackBoot;
}

interface AudioSessionNavigator {
  audioSession?: { type: string };
}

const LOOP_SAMPLES = 8000;
const SPARE_SAMPLES = 400;
const SPARE_COUNT = 2;

let loopWavUrl = '';
let spareWavUrl = '';
const startingMedia = new WeakSet<HTMLAudioElement>();

/** Encodes silent 8 kHz 16-bit mono PCM WAV bytes as an in-memory `blob:` URL (CSP-safe). */
function createSilentWavUrl(sampleCount: number): string {
  const sampleRate = 8000;
  const dataBytes = sampleCount * 2;
  const bytes = new Uint8Array(44 + dataBytes);
  // RIFF/WAVE PCM header (mono, 16-bit, 8 kHz); trailing sample bytes stay zeroed.
  bytes.set([0x52, 0x49, 0x46, 0x46], 0);
  bytes.set([0x57, 0x41, 0x56, 0x45, 0x66, 0x6d, 0x74, 0x20], 8);
  bytes.set([0x64, 0x61, 0x74, 0x61], 36);
  const header = new DataView(bytes.buffer);
  header.setUint32(4, 36 + dataBytes, true);
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, sampleRate, true);
  header.setUint32(28, sampleRate * 2, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  header.setUint32(40, dataBytes, true);
  return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
}

function getOrCreateBoot(globals: BootGlobals): LessonPlaybackBoot {
  globals.LessonPlaybackBoot ??= { context: null, media: null, spares: [] };
  return globals.LessonPlaybackBoot;
}

function setPlaybackAudioSession(): void {
  const session = (navigator as AudioSessionNavigator).audioSession;
  if (session !== undefined && session.type !== 'playback') {
    session.type = 'playback';
  }
}

function wakeAudioContext(audio: AudioContext): void {
  void audio.resume().catch(() => undefined);
  const sample = audio.createBuffer(1, 1, audio.sampleRate || 22050);
  const node = audio.createBufferSource();
  node.buffer = sample;
  node.connect(audio.destination);
  node.start();
}

function unlockBootContext(globals: BootGlobals, boot: LessonPlaybackBoot): void {
  if (boot.context === null) {
    const Context = globals.AudioContext ?? globals.webkitAudioContext;
    if (Context === undefined) return;
    try {
      boot.context = new Context();
    } catch {
      return;
    }
  }
  if (boot.context.state === 'running') return;
  try {
    wakeAudioContext(boot.context);
  } catch {
    // Ignore audio engine errors; `sound` will retry on the next gesture.
  }
}

function startBootMedia(boot: LessonPlaybackBoot): void {
  if (boot.media === null) {
    loopWavUrl ||= createSilentWavUrl(LOOP_SAMPLES);
    const media = new Audio(loopWavUrl);
    media.loop = true;
    media.setAttribute('playsinline', '');
    boot.media = media;
  }
  const media = boot.media;
  if (!media.paused || startingMedia.has(media)) return;
  startingMedia.add(media);
  const done = (): void => {
    startingMedia.delete(media);
  };
  try {
    const played: unknown = media.play();
    if (played instanceof Promise) {
      void played.then(done, done);
    } else {
      done();
    }
  } catch {
    done();
  }
}

function isNarrationLoaded(globals: BootGlobals): boolean {
  const registry = globals.LessonComponents;
  return typeof registry?.get === 'function' && registry.get('narration') !== null;
}

function warmSpareAudio(boot: LessonPlaybackBoot): void {
  spareWavUrl ||= createSilentWavUrl(SPARE_SAMPLES);
  const audio = new Audio();
  audio.preload = 'auto';
  audio.setAttribute('playsinline', '');
  audio.src = spareWavUrl;
  boot.spares.push(audio);
  const discard = (): void => {
    const index = boot.spares.indexOf(audio);
    if (index >= 0) boot.spares.splice(index, 1);
  };
  try {
    const played: unknown = audio.play();
    if (played instanceof Promise) {
      void played.then(() => {
        if (boot.spares.includes(audio)) audio.pause();
      }, discard);
    } else if (boot.spares.includes(audio)) {
      audio.pause();
    }
  } catch {
    discard();
  }
}

function warmBootSpares(globals: BootGlobals, boot: LessonPlaybackBoot): void {
  if (isNarrationLoaded(globals)) return;
  const needed = SPARE_COUNT - boot.spares.length;
  for (let i = 0; i < needed; i += 1) {
    warmSpareAudio(boot);
  }
}

/**
 * Synchronously requests fullscreen and unlocks/pre-warms audio inside an entry
 * click gesture before `sound` and `narration` scripts finish loading.
 * Safe to call repeatedly and degrades silently when APIs are unavailable.
 */
export function preparePlaybackFromGesture(target?: HTMLElement | null): void {
  const fullscreenTarget = target ?? document.documentElement;
  requestFullscreenSafely(fullscreenTarget);

  const globals = globalThis as BootGlobals;
  const boot = getOrCreateBoot(globals);

  if (typeof globals.Sound?.unlock === 'function') {
    try {
      globals.Sound.unlock();
    } catch {
      // Ignore unlock failures; `sound` retries on subsequent gestures.
    }
  } else {
    setPlaybackAudioSession();
    unlockBootContext(globals, boot);
    startBootMedia(boot);
  }

  warmBootSpares(globals, boot);
}
