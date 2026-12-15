// What the piano component gives the components that need it, as the
// global its script sets (piano.ts).

/** A scheduled note. */
interface LessonPianoVoice {
  /** Fades it out in a few milliseconds, or keeps it from starting. */
  stop(): void;
}

/** How the piano stands: idle, loading, ready or failed, a detail, the notes sounding, and the sound output's state. */
interface LessonPianoStatus {
  readonly phase: 'idle' | 'loading' | 'ready' | 'failed';
  readonly detail: string;
  readonly voices: number;
  readonly engine: string;
  readonly media: string;
}

/** The piano's samples and the notes it plays. */
interface LessonPiano {
  /** Downloads and decodes every sample, telling the progress. */
  preload(progress?: LessonProgress): Promise<void>;
  /** Schedules a note: delay and duration in seconds, velocity from 0 to 1. */
  play(midi: number, delay?: number, duration?: number, velocity?: number): LessonPianoVoice;
  /** Tells a listener how the piano stands, now and whenever it changes. */
  watch(listener: (status: LessonPianoStatus) => void): void;
  status(): LessonPianoStatus;
}

/** The piano component, once its script has run. */
declare var Piano: LessonPiano;
