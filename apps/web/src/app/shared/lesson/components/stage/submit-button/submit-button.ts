// Submit: a glass pill with a word on it (stage-glass), for a practice's
// dock or top row. 提交 on a page not handed in yet; 已提交 on one handed
// in (the practice disables it); 看成绩 once a round is handed in (the part
// card comes back); 看答案 for a parent. It turns violet with a breathing
// ring (ready) once every answer of the page is given. A press is the
// child's own decision, so nothing asks first: a page handed in without an
// answer is one the child could not do. The word changes with a short
// slide; disabled, it cannot be pressed.
//
// Interface: submit. Commands: submit.set {mode: submit | sent | score |
// reveal, ready, enabled}. Events: submit.press.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type Mode = 'submit' | 'sent' | 'score' | 'reveal';
  const WORDS: Readonly<Record<Mode, string>> = {
    submit: '提交',
    sent: '已提交',
    score: '看成绩',
    reveal: '看答案',
  };
  const SWAP_MS = 200;

  interface SubmitState {
    mode: Mode;
    ready: boolean;
    enabled: boolean;
  }

  const isMode = (value: unknown): value is Mode => typeof value === 'string' && value in WORDS;

  class SubmitButton extends LessonComponents.Base implements LessonComponentInstance {
    private readonly state: SubmitState = { mode: 'submit', ready: false, enabled: true };
    private readonly button = StageGlass.element('button', 'st-pill st-glass');
    private readonly word = StageGlass.element('span', 'st-pill-word');
    private swap: ReturnType<typeof setTimeout> | undefined;

    constructor(host: HTMLElement) {
      super();
      StageGlass.ui(host);
      this.button.type = 'button';
      this.button.append(this.word);
      this.button.addEventListener('click', () => {
        if (!this.button.disabled) this.emit({ name: 'submit.press' });
      });
      host.append(this.button);
      this.apply(false);
    }

    call(name: string, value?: unknown): void {
      if (name !== 'submit.set') throw new Error(`submit-button: ${name}`);
      this.take(value);
      this.apply(true);
    }

    override getState(): SubmitState {
      return { ...this.state };
    }

    override setState(state: unknown): void {
      this.take(state);
      this.apply(false);
    }

    override stop(): void {
      clearTimeout(this.swap);
      this.word.classList.remove('st-pill-swap');
      this.word.textContent = WORDS[this.state.mode];
    }

    private take(value: unknown): void {
      if (typeof value !== 'object' || value === null) return;
      const given = value as Partial<Record<keyof SubmitState, unknown>>;
      if (given.mode !== undefined) this.state.mode = isMode(given.mode) ? given.mode : 'submit';
      if (given.ready !== undefined) this.state.ready = given.ready === true;
      if (given.enabled !== undefined) this.state.enabled = given.enabled === true;
    }

    private apply(animated: boolean): void {
      const words = WORDS[this.state.mode];
      if (this.word.textContent !== words) this.change(words, animated);
      this.button.setAttribute('aria-label', words);
      this.button.disabled = !this.state.enabled;
      this.button.classList.toggle('st-ready', this.state.enabled && this.state.ready);
    }

    /** Puts the new word in, sliding the old one out first when animated. */
    private change(words: string, animated: boolean): void {
      clearTimeout(this.swap);
      if (!animated || this.word.textContent === '' || StageGlass.still()) {
        this.word.classList.remove('st-pill-swap');
        this.word.textContent = words;
        return;
      }
      this.word.classList.add('st-pill-swap');
      this.swap = setTimeout(() => {
        this.word.textContent = words;
        this.word.classList.remove('st-pill-swap');
      }, SWAP_MS);
    }
  }

  LessonComponents.register('submit-button', {
    interfaces: ['submit'],
    fluid: true,
    create: (host) => new SubmitButton(host),
  });
}
