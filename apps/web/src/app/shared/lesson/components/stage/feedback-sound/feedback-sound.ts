// Feedback sound: a round glass button with a speaker (stage-glass) that
// turns the practice's feedback sounds off and on, and the sounds
// themselves, a few notes on the piano: right, two notes going up; wrong,
// two notes going down, softly; all right, a rising arpeggio; not all
// right, a calm chord. Off, nothing sounds. Whether it is off holds for the
// whole page, so the next practice starts the same way.
//
// Interface: feedback. Commands: feedback.play {kind: right | wrong | all |
// some}, feedback.set {muted}.
// State: {muted}.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type Kind = 'right' | 'wrong' | 'all' | 'some';
  /** A note of a sound: its MIDI number, when it starts and how long it lasts in seconds, and how loud from 0 to 1. */
  type Note = readonly [midi: number, delay: number, length: number, loudness: number];

  const SOUNDS: Readonly<Record<Kind, readonly Note[]>> = {
    right: [
      [72, 0, 0.35, 0.55],
      [79, 0.13, 0.7, 0.6],
    ],
    wrong: [
      [67, 0, 0.35, 0.4],
      [63, 0.16, 0.8, 0.38],
    ],
    all: [
      [60, 0, 1.6, 0.5],
      [64, 0.09, 1.5, 0.5],
      [67, 0.18, 1.4, 0.52],
      [72, 0.27, 1.3, 0.55],
      [76, 0.36, 1.4, 0.58],
    ],
    some: [
      [53, 0, 1.6, 0.36],
      [60, 0.03, 1.6, 0.34],
      [65, 0.06, 1.6, 0.34],
      [69, 0.09, 1.6, 0.36],
    ],
  };
  const SPEAKER = '<path d="M4.5 9.5h3l4.5-4v13l-4.5-4h-3z"/>';
  const ICONS = {
    on: `${SPEAKER}<path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18 6.5a7.5 7.5 0 0 1 0 11"/>`,
    off: `${SPEAKER}<path d="M16 9.5l5 5M21 9.5l-5 5"/>`,
  };

  /** Whether the sounds are off, for every practice the page opens. */
  let muted = false;

  const isKind = (value: unknown): value is Kind => typeof value === 'string' && value in SOUNDS;

  /** The muted flag a command or a state carries, if it carries one. */
  const mutedIn = (value: unknown): boolean | undefined => {
    if (typeof value !== 'object' || value === null || !('muted' in value)) return undefined;
    return value.muted === true;
  };

  class FeedbackSound extends LessonComponents.Base implements LessonComponentInstance {
    private readonly button = StageGlass.element('button', 'st-btn st-glass');
    private voices: LessonPianoVoice[] = [];

    constructor(host: HTMLElement) {
      super();
      StageGlass.ui(host);
      this.button.type = 'button';
      this.button.addEventListener('click', () => {
        this.mute(!muted);
      });
      host.append(this.button);
      this.draw();
    }

    call(name: string, value?: unknown): void {
      if (name === 'feedback.set') {
        const given = mutedIn(value);
        if (given !== undefined) this.mute(given);
        return;
      }
      if (name !== 'feedback.play') throw new Error(`feedback-sound: ${name}`);
      const kind = (value as { kind?: unknown } | undefined)?.kind;
      if (!isKind(kind) || muted) return;
      this.stop();
      this.voices = SOUNDS[kind].map(([midi, delay, length, loudness]) =>
        Piano.play(midi, delay, length, loudness),
      );
    }

    override stop(): void {
      for (const voice of this.voices) voice.stop();
      this.voices = [];
    }

    override getState(): { muted: boolean } {
      return { muted };
    }

    override setState(state: unknown): void {
      const given = mutedIn(state);
      if (given !== undefined) this.mute(given);
    }

    private mute(on: boolean): void {
      muted = on;
      if (muted) this.stop();
      this.draw();
    }

    private draw(): void {
      StageGlass.drawing(this.button, muted ? ICONS.off : ICONS.on);
      this.button.setAttribute('aria-pressed', String(muted));
      this.button.setAttribute('aria-label', muted ? '打开提示音' : '关掉提示音');
    }
  }

  LessonComponents.register('feedback-sound', {
    interfaces: ['feedback'],
    fluid: true,
    create: (host) => new FeedbackSound(host),
  });
}
