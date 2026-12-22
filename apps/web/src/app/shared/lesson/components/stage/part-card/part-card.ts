// Part card: how each part of a practice stands, on a layer over the whole
// screen (stage-glass): the stage dimmed a little, and in the middle a
// glass panel headed with the practice's number in a ring and its title,
// then a large chip for each part, labelled as the part switch labels it
// (a tag such as (a) in the serif italic). A chip says its state by colour
// and sign alone, with no words: right is the green fill with a tick under
// the tag, wrong the rose fill with a cross, not done the plain glass with
// nothing under the tag; every chip keeps the room for the sign, so the
// tags stand in one line. The state is in each chip's accessible name (such
// as "(a)，做对了"). There is no score and no button. Tapping a chip picks
// that part and closes the layer; tapping outside the panel, or Esc,
// closes it without a pick.
//
// While what was handed in has not reached the backend (the network is
// down), the panel says so instead, "网络断了，连上以后就交上", with
// 再试一次; the chips come in its place once everything is sent.
//
// The chips stand in as many columns as the panel is wide for, at most
// five, so a practice of many parts stays low on a phone on its side. The
// panel is never narrower than three chips, so the heading has room even
// over one or two chips, which then share that width; a title longer than
// the panel wraps rather than being cut. The layer comes in with the shade
// fading in and the panel rising a little, the chips popping in one after
// another; it goes the same way back. With reduced motion it comes and goes
// at once. Hidden, it takes no room. The layer is fixed to the screen, so
// it covers the whole stage wherever its region stands.
//
// Inputs: no (the practice's number), title.
// Interface: card. Commands: card.show {items: [{label, state: right |
// wrong | none}]}, card.show {offline: true}, card.hide.
// Events: card.pick {index}, card.close, card.retry.
// State: {open, offline, items}, so a redraw keeps an open layer open.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type PartState = 'right' | 'wrong' | 'none';

  interface CardItem {
    label: string;
    state: PartState;
  }

  interface CardState {
    open: boolean;
    offline: boolean;
    items: CardItem[];
  }

  const TICK = '<path d="M4.5 10.5l3.6 3.4L15.5 6.5"/>';
  const CROSS = '<path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/>';
  const WIFI =
    '<path d="M3.5 9.5a12 12 0 0 1 17 0"/><path d="M6.5 12.8a7.6 7.6 0 0 1 11 0"/><path d="M9.6 16a3.4 3.4 0 0 1 4.8 0"/><circle cx="12" cy="19" r=".9"/><path d="M4 4l16 16"/>';
  /** Each state's sign and the words its accessible name says. */
  const STATES: Readonly<Record<PartState, { said: string; sign: string }>> = {
    right: { said: '做对了', sign: TICK },
    wrong: { said: '做错了', sign: CROSS },
    none: { said: '没做', sign: '' },
  };
  const CHIP_MS = 360;
  const CHIP_STEP_MS = 45;
  /** The fewest and the most chips the panel is wide for. */
  const LEAST = 3;
  const MOST = 5;

  const stateOf = (value: unknown): PartState =>
    value === 'right' || value === 'wrong' ? value : 'none';

  /** The parts a command or a state lists. */
  const itemsOf = (value: unknown): CardItem[] =>
    LessonComponents.util.list<unknown>(value).map((item) => {
      const given = (item ?? {}) as { label?: unknown; state?: unknown };
      return { label: StageGlass.text(given.label), state: stateOf(given.state) };
    });

  class PartCard extends LessonComponents.Base implements LessonComponentInstance {
    private readonly state: CardState = { open: false, offline: false, items: [] };
    private readonly layer: StageLayer;
    private readonly grid = StageGlass.element('div', 'st-pc-grid');
    private readonly off = StageGlass.element('div', 'st-pc-off');
    private readonly retry = StageGlass.element('button', 'st-pc-retry', '再试一次');

    constructor(host: HTMLElement, input: unknown) {
      super();
      StageGlass.ui(host);
      const given = (input ?? {}) as { no?: unknown; title?: unknown };
      const no = StageGlass.text(given.no);
      const title = StageGlass.text(given.title);
      this.layer = StageGlass.layer(host, no === '' ? title : `${no} ${title}`, () => {
        this.dismiss();
      });
      this.layer.root.classList.add('st-pc');
      this.layer.panel.append(this.head(no, title), this.grid, this.off);
      this.offline();
      this.grid.addEventListener('click', (event) => {
        this.pick(event.target);
      });
      this.retry.addEventListener('click', () => {
        this.emit({ name: 'card.retry' });
      });
    }

    call(name: string, value?: unknown): void {
      if (name === 'card.show') {
        const given = (value ?? {}) as { offline?: unknown; items?: unknown };
        this.state.offline = given.offline === true;
        if (!this.state.offline) this.state.items = itemsOf(given.items);
        this.render(true);
        this.open(true, true);
        return;
      }
      if (name !== 'card.hide') throw new Error(`part-card: ${name}`);
      this.open(false, true);
    }

    override getState(): CardState {
      return LessonComponents.util.clone(this.state);
    }

    override setState(state: unknown): void {
      const given = (state ?? {}) as Partial<Record<keyof CardState, unknown>>;
      this.state.items = itemsOf(given.items);
      this.state.offline = given.offline === true;
      this.render(false);
      this.open(given.open === true, false);
    }

    /** Takes the layer away at once, for a stage taken down or a card drawn afresh. */
    override stop(): void {
      this.layer.hide();
      this.state.open = false;
    }

    private head(no: string, title: string): HTMLElement {
      const head = StageGlass.element('p', 'st-pc-head');
      if (no !== '') head.append(StageGlass.element('span', 'st-no', no));
      head.append(StageGlass.element('span', 'st-pc-title', title));
      return head;
    }

    private offline(): void {
      const icon = StageGlass.element('span', 'st-pc-icon');
      StageGlass.drawing(icon, WIFI);
      this.retry.type = 'button';
      this.off.hidden = true;
      this.off.append(
        icon,
        StageGlass.element('p', 'st-pc-note', '网络断了，连上以后就交上'),
        this.retry,
      );
    }

    private pick(target: EventTarget | null): void {
      const chip = target instanceof Element ? target.closest<HTMLElement>('.st-pc-chip') : null;
      if (chip === null || !this.state.open) return;
      this.open(false, true);
      this.emit({ name: 'card.pick', index: Number(chip.dataset['index']) });
    }

    /** Closed without a pick: a tap outside the panel, or Esc. */
    private dismiss(): void {
      if (!this.state.open) return;
      this.open(false, true);
      this.emit({ name: 'card.close' });
    }

    /** The chips, or the words that the network is down; animated, the chips pop in one after another. */
    private render(animated: boolean): void {
      const { offline, items } = this.state;
      this.layer.root.dataset['mode'] = offline ? 'offline' : 'parts';
      this.grid.hidden = offline;
      this.off.hidden = !offline;
      const columns = offline ? LEAST : Math.max(LEAST, Math.min(MOST, items.length));
      this.layer.panel.style.setProperty('--st-pc-cols', String(columns));
      this.grid.replaceChildren(...items.map((item, index) => this.chip(item, index)));
      if (!animated || offline || StageGlass.still()) return;
      [...this.grid.children].forEach((chip, index) => {
        chip.animate(
          [
            { opacity: 0, transform: 'translateY(8px) scale(.9)' },
            { opacity: 1, transform: 'none' },
          ],
          {
            duration: CHIP_MS,
            delay: 80 + index * CHIP_STEP_MS,
            easing: 'cubic-bezier(.2, 1.3, .4, 1)',
            fill: 'backwards',
          },
        );
      });
    }

    private chip(item: CardItem, index: number): HTMLButtonElement {
      const told = STATES[item.state];
      const chip = StageGlass.element('button', `st-pc-chip st-pc-${item.state}`);
      chip.type = 'button';
      chip.dataset['index'] = String(index);
      chip.dataset['state'] = item.state;
      chip.setAttribute('aria-label', `${item.label}，${told.said}`);
      const label = StageGlass.element('span', 'st-pc-label');
      label.append(StageGlass.label(item.label));
      const sign = StageGlass.element('span', 'st-pc-sign');
      sign.setAttribute('aria-hidden', 'true');
      if (told.sign !== '') StageGlass.drawing(sign, told.sign, '0 0 20 20');
      chip.append(label, sign);
      return chip;
    }

    /** Opens with the first chip, or 再试一次, ready for the keyboard; closes the same way back. */
    private open(on: boolean, animated: boolean): void {
      this.state.open = on;
      this.layer.show(on, animated);
      if (!on) return;
      const first = this.state.offline ? this.retry : this.grid.querySelector('button');
      first?.focus({ preventScroll: true });
    }
  }

  LessonComponents.register('part-card', {
    interfaces: ['card'],
    fluid: true,
    create: (host, input) => new PartCard(host, input),
  });
}
