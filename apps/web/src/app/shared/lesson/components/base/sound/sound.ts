// Sound (draws nothing): the press sound every component shares, and the
// audio output under it, one audio context for the page, kept able to play
// on phones. A component that makes a sound names "sound" in its manifest's
// needs and calls the global Sound (sound-api.d.ts); an instrument such as
// the piano plays through Sound.context().
//
// The audio context can be created and can decode before any gesture; it
// only stays suspended until unlock() resumes it. On iPhones Web Audio stays
// muted by the ring/silent switch until a media element is playing, and
// phones only start audio inside a gesture, so unlock() resumes the context
// and keeps a silent clip looping through an <audio> element, played from a
// blob: address made on the page. It runs on every touch, click and key
// press, so a start the browser refused is tried again on the next one.
// Where the browser has an audio session, its type is set to playback before
// the context is made, so the silent switch does not mute the page.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block. A page that already has Sound keeps it,
// so loading the script again does not attach a second set of document
// gesture listeners.
{
  // The click: two bursts of noise heard as one, a bright tick over a
  // short, lower body (a band around hz, gone in length seconds); quiet, so
  // it never covers the narration.
  const CLICK_GAIN = 0.3;
  const CLICK_ATTACK = 0.0008;
  const CLICK_LAYERS = [
    { hz: 3800, q: 0.8, length: 0.009, gain: 1 },
    { hz: 1200, q: 1.4, length: 0.024, gain: 0.5 },
  ] as const;
  const NOISE_SECONDS = 0.06;
  // Only these count as a gesture for starting media on phones.
  const GESTURES = ['pointerup', 'touchend', 'click', 'keydown'] as const;

  interface AudioWindow {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  }

  interface AudioSessionNavigator {
    audioSession?: { type: string };
  }

  /** One second of silence as an 8 kHz, 16-bit mono WAV. */
  const silentWav = (): Blob => {
    const rate = 8000;
    const buffer = new ArrayBuffer(44 + rate * 2);
    const view = new DataView(buffer);
    const text = (offset: number, value: string) => {
      for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
    };
    text(0, 'RIFF');
    view.setUint32(4, 36 + rate * 2, true);
    text(8, 'WAVE');
    text(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    text(36, 'data');
    view.setUint32(40, rate * 2, true);
    return new Blob([buffer], { type: 'audio/wav' });
  };

  class SoundOutput implements LessonSound {
    private audio: AudioContext | null = null;
    private media: HTMLAudioElement | null = null;
    private mediaStarting = false;
    private noise: AudioBuffer | null = null;
    private readonly watchers: Array<(status: LessonSoundStatus) => void> = [];

    constructor() {
      this.adoptFromBoot();
    }

    context(): AudioContext | null {
      const session = (navigator as AudioSessionNavigator).audioSession;
      if (session !== undefined && session.type !== 'playback') session.type = 'playback';
      this.adoptFromBoot();
      if (this.audio === null) {
        const audioWindow = globalThis as AudioWindow;
        const Context = audioWindow.AudioContext ?? audioWindow.webkitAudioContext;
        if (Context === undefined) return null;
        this.audio = new Context();
        this.attachAudio(this.audio);
      }
      return this.audio;
    }

    unlock(): void {
      const audio = this.context();
      if (audio === null) return;
      if (audio.state !== 'running') {
        audio.resume().catch(() => undefined);
        // A silent buffer started inside the gesture wakes the output on
        // browsers that only resume once something plays.
        const wake = audio.createBufferSource();
        wake.buffer = audio.createBuffer(1, 1, 22050);
        wake.connect(audio.destination);
        wake.start(0);
      }
      this.keepMediaPlaying();
    }

    tap(): void {
      const audio = this.context();
      if (audio?.state !== 'running') return;
      const start = audio.currentTime + 0.003;
      const noise = this.noiseOf(audio);
      for (const layer of CLICK_LAYERS) {
        const source = audio.createBufferSource();
        const band = audio.createBiquadFilter();
        const gain = audio.createGain();
        source.buffer = noise;
        band.type = 'bandpass';
        band.frequency.value = layer.hz;
        band.Q.value = layer.q;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(CLICK_GAIN * layer.gain, start + CLICK_ATTACK);
        gain.gain.exponentialRampToValueAtTime(0.0005, start + layer.length);
        source.connect(band);
        band.connect(gain);
        gain.connect(audio.destination);
        source.onended = () => {
          source.disconnect();
          band.disconnect();
          gain.disconnect();
        };
        const offset = Math.random() * (NOISE_SECONDS - layer.length - 0.01);
        source.start(start, offset, layer.length + 0.01);
      }
    }

    pressable(element: Element): void {
      // The press is heard when the finger goes down, before the click.
      element.addEventListener(
        'pointerdown',
        (event) => {
          const target = event.target;
          if (!(target instanceof Element) || target.closest('[disabled]') !== null) return;
          if (getComputedStyle(target).cursor === 'pointer') this.tap();
        },
        true,
      );
    }

    watch(listener: (status: LessonSoundStatus) => void): void {
      this.watchers.push(listener);
      listener(this.status());
    }

    status(): LessonSoundStatus {
      let media = '还没创建';
      if (this.media !== null) media = this.media.paused ? '没有播放' : '播放中';
      return { engine: this.audio?.state ?? '还没创建', media };
    }

    private adoptFromBoot(): void {
      const boot = globalThis.LessonPlaybackBoot;
      if (boot === undefined) return;
      if (this.audio === null && boot.context !== null) {
        this.audio = boot.context;
        boot.context = null;
        this.attachAudio(this.audio);
      }
      if (this.media === null && boot.media !== null) {
        this.media = boot.media;
        boot.media = null;
        this.attachMedia(this.media);
      }
    }

    private attachAudio(audio: AudioContext): void {
      audio.onstatechange = () => {
        this.report();
      };
    }

    private attachMedia(media: HTMLAudioElement): void {
      media.loop = true;
      media.setAttribute('playsinline', '');
      media.addEventListener('playing', () => {
        this.report();
      });
      media.addEventListener('pause', () => {
        this.report();
      });
    }

    private report(): void {
      const status = this.status();
      for (const watcher of this.watchers) watcher(status);
    }

    private keepMediaPlaying(): void {
      this.adoptFromBoot();
      if (this.media === null) {
        this.media = new Audio(URL.createObjectURL(silentWav()));
        this.attachMedia(this.media);
      }
      if (!this.media.paused || this.mediaStarting) return;
      this.mediaStarting = true;
      const settled = () => {
        this.mediaStarting = false;
        this.report();
      };
      this.media.play().then(settled, settled);
    }

    /** White noise the clicks are cut from, made once for the context. */
    private noiseOf(audio: AudioContext): AudioBuffer {
      if (this.noise?.sampleRate === audio.sampleRate) return this.noise;
      const length = Math.round(audio.sampleRate * NOISE_SECONDS);
      const noise = audio.createBuffer(1, length, audio.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < length; i++) samples[i] = Math.random() * 2 - 1;
      this.noise = noise;
      return noise;
    }
  }

  if (!('Sound' in globalThis)) {
    const sound = new SoundOutput();
    for (const gesture of GESTURES) {
      document.addEventListener(
        gesture,
        () => {
          sound.unlock();
        },
        { capture: true, passive: true },
      );
    }
    globalThis.Sound = sound;
  }
  if (LessonComponents.get('sound') === null) {
    LessonComponents.register('sound', {});
  }
}
