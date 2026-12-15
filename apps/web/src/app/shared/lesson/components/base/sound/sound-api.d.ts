// What the sound component gives the components that need it, as the
// global its script sets (sound.ts).

/** How the output stands: the audio context's state and the silent clip's. */
interface LessonSoundStatus {
  readonly engine: string;
  readonly media: string;
}

/** The sound component's audio output and press sound. */
interface LessonSound {
  /** The page's one audio context, or null where the browser has no Web Audio. */
  context(): AudioContext | null;
  /** Resumes the context and keeps the silent clip playing; runs on every gesture by itself. */
  unlock(): void;
  /** The press sound: a short, dry click made from noise, with no pitch. */
  tap(): void;
  /** From now on a press on anything inside the element that shows the pointing hand, and is not disabled, plays tap(). */
  pressable(element: Element): void;
  /** Tells a listener how the output stands, now and whenever it changes. */
  watch(listener: (status: LessonSoundStatus) => void): void;
  status(): LessonSoundStatus;
}

/** The sound component, once its script has run. */
declare var Sound: LessonSound;
