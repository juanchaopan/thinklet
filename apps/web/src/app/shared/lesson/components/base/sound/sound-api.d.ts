// What the sound component gives the components that need it, as the
// global its script sets (sound.ts).

/** How the output stands: the audio context's state and the silent clip's. */
interface LessonSoundStatus {
  readonly engine: string;
  readonly media: string;
}

/** Universal practice feedback chime kinds synthesized in real time via Web Audio. */
type LessonSoundChimeKind = 'right' | 'wrong' | 'all' | 'some';

/** Subtle universal interaction and animation cue kinds synthesized via Web Audio. */
type LessonSoundCueKind = 'move' | 'merge' | 'cancel' | 'split' | 'tick' | 'branch' | 'pop';

/** A handle to a playing synthesized sound that cancels it cleanly when stopped. */
interface LessonSoundHandle {
  stop(): void;
}

/** The sound component's audio output, press sound, feedback chimes and interaction cues. */
interface LessonSound {
  /** The page's one audio context, or null where the browser has no Web Audio. */
  context(): AudioContext | null;
  /** Resumes the context and keeps the silent clip playing; runs on every gesture by itself. */
  unlock(): void;
  /** The press sound: a short, dry click made from noise, with no pitch. */
  tap(): void;
  /** Synthesizes a universal practice feedback chime and returns a handle to cancel it. */
  chime(kind: LessonSoundChimeKind): LessonSoundHandle;
  /** Plays a subtle, quiet synthesized interaction or animation cue without covering narration. */
  cue(kind: LessonSoundCueKind): void;
  /** From now on a press on anything inside the element that shows the pointing hand, and is not disabled, plays tap(). */
  pressable(element: Element): void;
  /** Tells a listener how the output stands, now and whenever it changes. */
  watch(listener: (status: LessonSoundStatus) => void): void;
  status(): LessonSoundStatus;
}

/** The sound component, once its script has run. */
declare var Sound: LessonSound;
