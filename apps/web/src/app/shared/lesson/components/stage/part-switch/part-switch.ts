// Part switch: a glass bar (stage-glass) of short labels, one per part of
// the question as the workflow divides it (reading the question, (a), (b),
// (c)...); the current part sits in a violet disc that glides to the part
// picked. A part the child may not go to yet is dimmed and cannot be
// pressed. With one part or none it is not shown.
//
// A part may carry how it stands, each optional:
//   done  a small dot under its label (handed in, or every answer of it
//         given, as the player means it)
//   tick  a green seal with a tick at its upper right (the part was right
//         before, as the record keeps it)
//   mark  right or wrong, in the same place: the green seal with a tick,
//         or a rose seal with a cross, the colours the part card uses for
//         做对了 and 做错了
// A mark takes the dot's place and the tick's; a seal pops in when it
// comes.
//
// When its labels need more width than it is given, the bar keeps that
// width and its row of labels slides inside it: the current part comes to
// the middle (as near as the row's ends allow), and an end with labels
// beyond it fades out. The child can swipe the row along; a swipe does not
// press a label. The row moves with a transform (nothing scrolls), in the
// stage's easing, at once under reduced motion.
//
// Inputs: items, current (as parts.set takes them).
// Interface: parts. Commands: parts.set {items: [{label, enabled, done,
// tick, mark}], current}. Events: parts.pick {index}.
// State: {items, current}.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type Seal = 'right' | 'wrong' | 'tick';

  interface PartItem {
    label: string;
    enabled: boolean;
    done: boolean;
    tick: boolean;
    mark: 'right' | 'wrong' | null;
  }

  interface SwitchState {
    items: PartItem[];
    current: number;
  }

  const TICK = '<path d="M3.5 8.5l3 3L12.5 5"/>';
  const SEALS: Readonly<Record<Seal, string>> = {
    right: TICK,
    tick: TICK,
    wrong: '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>',
  };
  const SAID: Readonly<Record<Seal, string>> = {
    right: '，做对了',
    wrong: '，做错了',
    tick: '，以前做对了',
  };
  const STEPS: Readonly<Partial<Record<string, number>>> = { ArrowRight: 1, ArrowLeft: -1 };

  /** The seal a part carries: its mark, else its tick, else none. */
  const sealOf = (item: PartItem): Seal | null => item.mark ?? (item.tick ? 'tick' : null);

  const itemsOf = (value: unknown): PartItem[] =>
    LessonComponents.util.list<unknown>(value).map((item) => {
      const given = (item ?? {}) as Record<string, unknown>;
      const mark = given['mark'];
      return {
        label: StageGlass.text(given['label']),
        enabled: given['enabled'] !== false,
        done: given['done'] === true,
        tick: given['tick'] === true,
        mark: mark === 'right' || mark === 'wrong' ? mark : null,
      };
    });

  class PartSwitch extends LessonComponents.Base implements LessonComponentInstance {
    private readonly state: SwitchState = { items: [], current: 0 };
    private readonly root = StageGlass.element('div', 'st-ps st-glass');
    private readonly row = StageGlass.element('div', 'st-ps-row');
    private readonly dot = StageGlass.element('i', 'st-ps-dot st-still');
    private readonly slide: StageSlide;
    private labels: string | null = null;
    private placed = false;

    constructor(host: HTMLElement, input: unknown) {
      super();
      StageGlass.ui(host);
      this.root.setAttribute('role', 'tablist');
      this.root.setAttribute('aria-label', '小题');
      this.dot.setAttribute('aria-hidden', 'true');
      this.row.append(this.dot);
      this.root.append(this.row);
      host.append(this.root);
      this.slide = StageGlass.slide(this.root, this.row, 'x', false);
      this.listen();
      this.call('parts.set', input ?? {});
    }

    call(name: string, value?: unknown): void {
      if (name !== 'parts.set') throw new Error(`part-switch: ${name}`);
      const moved = this.take(value);
      this.render(this.placed && !StageGlass.still());
      this.place(moved && this.placed);
      this.placed = true;
    }

    override getState(): SwitchState {
      return LessonComponents.util.clone(this.state);
    }

    override setState(state: unknown): void {
      this.take(state);
      this.render(false);
      this.place(false);
    }

    /** Takes what a command or a state gives; tells whether the current part changed. */
    private take(value: unknown): boolean {
      if (typeof value !== 'object' || value === null) return false;
      const given = value as { items?: unknown; current?: unknown };
      if (given.items !== undefined) this.state.items = itemsOf(given.items);
      if (typeof given.current !== 'number' || given.current === this.state.current) return false;
      this.state.current = given.current;
      return true;
    }

    private listen(): void {
      this.root.addEventListener('click', (event) => {
        const segment = this.segmentOf(event.target);
        if (segment === null || segment.disabled) return;
        const index = Number(segment.dataset['index']);
        if (index !== this.state.current) this.emit({ name: 'parts.pick', index });
      });
      this.root.addEventListener('keydown', (event) => {
        this.step(event);
      });
      this.root.addEventListener('focusin', (event) => {
        const segment = this.segmentOf(event.target);
        if (segment !== null && !this.slide.pressing) this.center(segment, true);
      });
      let width = -1;
      let length = -1;
      new ResizeObserver(() => {
        if (this.root.clientWidth === width && this.row.offsetWidth === length) return;
        width = this.root.clientWidth;
        length = this.row.offsetWidth;
        this.place(false);
      }).observe(this.root);
    }

    private segmentOf(target: EventTarget | null): HTMLButtonElement | null {
      return target instanceof Element ? target.closest<HTMLButtonElement>('.st-ps-seg') : null;
    }

    /** The arrow keys move the focus along the parts that can be pressed. */
    private step(event: KeyboardEvent): void {
      const step = STEPS[event.key];
      if (step === undefined) return;
      const segments = [
        ...this.row.querySelectorAll<HTMLButtonElement>('.st-ps-seg:not([disabled])'),
      ];
      const at = segments.findIndex((segment) => segment === document.activeElement);
      if (at < 0) return;
      event.preventDefault();
      segments.at(Math.max(0, Math.min(segments.length - 1, at + step)))?.focus();
    }

    /** The row's buttons, made afresh when the labels change. */
    private segments(): HTMLButtonElement[] {
      const key = JSON.stringify(this.state.items.map((item) => item.label));
      if (key !== this.labels) {
        this.labels = key;
        for (const old of this.row.querySelectorAll('.st-ps-seg')) old.remove();
        this.state.items.forEach((item, index) => {
          const segment = StageGlass.element('button', 'st-ps-seg');
          segment.type = 'button';
          segment.setAttribute('role', 'tab');
          segment.dataset['index'] = String(index);
          segment.append(StageGlass.label(item.label));
          this.row.append(segment);
        });
      }
      return [...this.row.querySelectorAll<HTMLButtonElement>('.st-ps-seg')];
    }

    private render(animated: boolean): void {
      const segments = this.segments();
      this.state.items.forEach((item, index) => {
        const segment = segments.at(index);
        if (segment !== undefined) this.draw(segment, item, index === this.state.current, animated);
      });
      this.root.hidden = this.state.items.length < 2;
    }

    private draw(
      segment: HTMLButtonElement,
      item: PartItem,
      current: boolean,
      animated: boolean,
    ): void {
      const seal = sealOf(item);
      const done = item.done && item.mark === null;
      segment.setAttribute('aria-current', String(current));
      segment.setAttribute('aria-selected', String(current));
      segment.disabled = !current && !item.enabled;
      segment.classList.toggle('st-ps-done', done);
      const said = `${item.label}${seal === null ? '' : SAID[seal]}${done ? '，交了' : ''}`;
      segment.setAttribute('aria-label', said);
      this.seal(segment, seal, animated);
    }

    private seal(segment: HTMLElement, seal: Seal | null, animated: boolean): void {
      const old = segment.querySelector<HTMLElement>('.st-ps-seal');
      if ((old?.dataset['mark'] ?? null) === seal) return;
      old?.remove();
      if (seal === null) return;
      const made = StageGlass.element(
        'span',
        `st-ps-seal st-ps-${seal}${animated ? ' st-ps-pop' : ''}`,
      );
      made.dataset['mark'] = seal;
      made.setAttribute('aria-hidden', 'true');
      StageGlass.drawing(made, SEALS[seal], '0 0 16 16');
      segment.append(made);
    }

    /** Brings a label to the middle of the bar, as near as the ends allow. */
    private center(segment: HTMLElement, animated: boolean): void {
      const middle = this.slide.startOf(segment) + segment.offsetWidth / 2;
      this.slide.moveTo(this.root.clientWidth / 2 - middle, animated);
    }

    /** The violet disc under the current part, which glides when the part changes, and the row slid to it. */
    private place(animated: boolean): void {
      const segment = this.row.querySelector<HTMLElement>('.st-ps-seg[aria-current="true"]');
      if (segment === null) return;
      this.dot.classList.toggle('st-still', !animated || StageGlass.still());
      this.dot.style.width = `${segment.offsetWidth}px`;
      this.dot.style.transform = `translateX(${segment.offsetLeft}px)`;
      this.center(segment, animated);
    }
  }

  LessonComponents.register('part-switch', {
    interfaces: ['parts'],
    fluid: true,
    create: (host, input) => new PartSwitch(host, input),
  });
}
