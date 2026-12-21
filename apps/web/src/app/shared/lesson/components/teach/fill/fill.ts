// Fill-in: answers by writing, as on an exam paper. Answer boxes set into
// the question's sentence (or stacked as the two numbers of a time
// signature), or in a row under a score, and a tray of keys the question
// chooses (0–9, or I, II, IV and V). What the child writes appears in ink
// in a handwriting; what the workflow lights or confirms takes the accent,
// what is wrong the wrong colour with a dashed edge and a seal with a
// cross. It does not know the answer, nor what a valid number or chord is:
// the workflow tells it what is right or wrong. The look comes from the
// teach paper, the tray and its keys included; every colour is a theme
// constant.
//
// A box holds up to `size` characters; a `whole` box holds one key's label
// whatever its length (a chord's numeral, I or IV) and is full once one key
// has written in it. A full box hands the caret on to the next empty one.
// The child writes with the keys on the screen, the delete key and, with
// several boxes, the next key, or types on a keyboard: a typed character
// stands for the key with that label (any case), else for a character of a
// key's label. Typed into a whole box, a label that a longer label starts
// with (I, of II and IV) keeps the caret, so the next character typed can
// make it the longer one: typing I then V writes IV.
//
// Given a view (fit) it is too tall for, it first makes the tray compact:
// smaller keys in one row (two when one is not wide enough), still tall
// enough to press. Still too tall, it shows only the sentence that holds
// the box the keys write into (a row under a score shows without its
// sentence); the other sentences fold away and come back as the current
// box moves to them.
//
// In a lecture a box's answer is given once the box is full; a typed label
// that may still grow is given once it has stood for SETTLE_MS, or at once
// when the child goes on to another box. In a practice what stands in a box
// is the child's answer whenever it changes, full or not, since a practice
// judges only what is handed in: answer.given while the box holds
// something, answer.taken once it is emptied. Once an answer is judged, the
// right one may be shown beside its box (answer.reveal), in the accent and
// the handwriting, after the box in a sentence (after the pair, for two
// stacked boxes) or under it in a row; the child's own answer stays in its
// box. Locked, the tray folds away.
//
// Inputs: shape ('line' | 'row'), tag, prompt (parts: {text} | {term} |
// {field: {id, size, name, whole}} | {stack: [field, field]}), fields (a
// row's boxes), keys (labels), labels ({box: words} on the boxes' corners
// from the start). Interfaces: answer, point, positions.
//   answer.focus box             the box the keys write into
//   answer.clear {item}          empties that box for another try
//   answer.check {item, value}, right   marks the answer right or wrong
//   answer.demo {item, value}    writes it key by key, each key glowing
//   answer.lock on               no key writes while locked
//   answer.reveal {item, value}  the right answer beside the box
//   point.spotlight / highlight / label / clear
//   positions.rect box           a box's place on screen
// Events: answer.given {item, value}, answer.taken {item, value: null}.
// State: {values, checks, shown, spotlight, highlight, focus, labels,
// locked}.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type Timer = ReturnType<typeof setTimeout>;

  interface Field {
    readonly id: string;
    readonly size: number;
    readonly name: string;
    readonly whole: boolean;
  }

  /** A part of the sentence: words, a term, a box, or two boxes stacked. */
  interface PromptPart {
    readonly words: string;
    readonly term: boolean;
    readonly boxes: readonly Field[];
    readonly stacked: boolean;
  }

  interface Input {
    readonly line: boolean;
    readonly tag: string;
    readonly prompt: readonly PromptPart[];
    readonly fields: readonly Field[];
    readonly keys: readonly string[];
    readonly labels: Readonly<Record<string, string>>;
  }

  /** A key on the tray: one that writes its label, delete, or next. */
  interface Key {
    readonly id: string;
    readonly label: string;
    readonly ebony: boolean;
  }

  /** A piece of a sentence's words; the words kept on a box's line are peeled off it. */
  interface Piece {
    readonly term: boolean;
    words: string;
    lead: string;
    tail: string;
    readonly end: boolean;
  }

  interface FillState {
    values: Partial<Record<string, string>>;
    checks: Partial<Record<string, boolean>>;
    shown: Partial<Record<string, string>>;
    spotlight: string[];
    highlight: string[];
    focus: string | null;
    labels: Partial<Record<string, string>>;
    locked: boolean;
  }

  /** What a key did: the key, the box it wrote in, and whether it was taken. */
  interface Pressed {
    readonly key: string;
    readonly id: string;
    readonly accepted: boolean;
  }

  /** A typed answer in a lecture waiting to be given, in case the next character makes it longer. */
  interface Waiting {
    readonly id: string;
    readonly timer: Timer;
    readonly give: () => void;
  }

  const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
  const BACK = 'back';
  const NEXT = 'next';
  const KEY_W = 48;
  const KEY_W_NARROW = 44;
  const KEY_GAP = 8;
  const PAD_INSET = 10;
  /** The compact tray: keys at most this wide, at least the narrower width to stay in one row, closer together in a thinner tray. */
  const COMPACT_W = 44;
  const COMPACT_MIN_W = 30;
  const COMPACT_GAP = 4;
  const COMPACT_INSET = 6;
  /** What ends a sentence, for showing only the one with the current box. */
  const ENDS = '。！？；.!?;';
  const SENTENCES = new RegExp(`[^${ENDS}]*[${ENDS}]+\\s*|[^${ENDS}]+$`, 'g');
  const SENTENCE_END = new RegExp(`[${ENDS}]\\s*$`);
  /**
   * What stays on a box's line: the word before it, and the word after it
   * with a stop or comma right after that. Chinese has no spaces between
   * words, so there it is the two characters before and the one after.
   */
  const TAIL = /(?:[\w♯♭♮'’/.-]+|\S{1,2})\s*$/;
  const LEAD = /^(?:[\w♯♭♮'’/.-]+[,.;:!?，。、；：！？]?|\S[，。、；：！？]?)/;
  /** Boxes under a score keep at least this much space between them, so a seal on one stays clear of the next. */
  const BOX_GAP = 12;
  /** A press between two keys goes to the nearer one; a press near a box goes to it, further for the boxes under a score. */
  const KEY_REACH_PX = 8;
  const FIELD_REACH_PX = 10;
  const ROW_REACH_PX = 30;
  /** The arrow keys in a box move to the box beside it. */
  const MOVES: Readonly<Partial<Record<string, number>>> = { ArrowRight: 1, ArrowLeft: -1 };
  const TYPE_GAP_MS = 420;
  const SETTLE_MS = 900;
  const FULL_MS = 600;
  const LABEL_MS = 400;
  const DEMO_TAIL_MS = 400;
  const ERASE_MS = 200;
  const MOVE_MS = 520;
  const EASE = 'cubic-bezier(.6, 0, .25, 1)';
  const ICONS: Readonly<Record<string, string>> = {
    back: '<path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7z"/><path d="M12 9.5l5 5M17 9.5l-5 5"/>',
    next: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  };
  const KEY_NAMES: Readonly<Record<string, string>> = { back: '退格', next: '下一格' };

  const util = LessonComponents.util;
  const { element, text, record, words: wordsOf } = TeachPaper;

  const fieldOf = (value: unknown): Field | null => {
    const field = record(value);
    const id = text(field['id']);
    const size = field['size'];
    if (id === '') return null;
    return {
      id,
      size: typeof size === 'number' ? Math.max(1, Math.floor(size)) : 2,
      name: text(field['name']),
      whole: field['whole'] === true,
    };
  };

  const fieldsOf = (value: unknown): Field[] =>
    util.list(value).flatMap((field) => fieldOf(field) ?? []);

  const promptPartOf = (value: unknown): PromptPart => {
    const part = record(value);
    const stacked = part['stack'] !== undefined;
    return {
      words: text(part['term'] ?? part['text']),
      term: part['term'] !== undefined,
      boxes: stacked ? fieldsOf(part['stack']) : fieldsOf(part['field']),
      stacked,
    };
  };

  const inputOf = (value: unknown): Input => {
    const input = record(value);
    const line = input['shape'] !== 'row';
    const prompt = util.list(input['prompt']).map(promptPartOf);
    const keys = util.list(input['keys']).map(text).filter(Boolean);
    return {
      line,
      tag: text(input['tag']),
      prompt,
      fields: line ? prompt.flatMap((part) => part.boxes) : fieldsOf(input['fields']),
      keys: keys.length > 0 ? keys : DIGITS,
      labels: wordsOf(input['labels']),
    };
  };

  /** A box is as wide as what may be written in it, at least a fingertip. */
  const widthOf = (size: number): number => Math.max(48, 18 + size * 14);

  /** A part's words cut at the ends of its sentences; each piece knows whether a sentence ends with it. */
  const piecesOf = (part: PromptPart): Piece[] =>
    (part.words.match(SENTENCES) ?? [part.words]).map((words) => ({
      term: part.term,
      words,
      lead: '',
      tail: '',
      end: SENTENCE_END.test(words),
    }));

  /** Peels off a piece's words the word kept on the line of the box before it and of the box after it. */
  const peel = (piece: Piece, after: boolean, before: boolean): void => {
    const lead = after ? LEAD.exec(piece.words)?.[0] : undefined;
    if (lead !== undefined) {
      piece.lead = lead;
      piece.words = piece.words.slice(lead.length);
    }
    const tail = before ? TAIL.exec(piece.words)?.[0] : undefined;
    if (tail !== undefined) {
      piece.tail = tail;
      piece.words = piece.words.slice(0, piece.words.length - tail.length);
    }
  };

  const isBox = (piece: Piece | PromptPart | undefined): piece is PromptPart =>
    piece !== undefined && 'boxes' in piece;

  const span = (term: boolean, words: string): HTMLElement => {
    const made = element('span', term ? 'tl-fi-term' : 'tl-fi-text');
    TeachPaper.write(made, words);
    return made;
  };

  /** What the boxes under a score leave between them: each box in order pushed right of the one before, as little as needed. */
  const pushRight = (at: number[], widths: readonly number[]): void => {
    for (let index = 1; index < at.length; index += 1) {
      const after = (at.at(index - 1) ?? 0) + (widths.at(index - 1) ?? 0) + BOX_GAP;
      at[index] = Math.max(at.at(index) ?? 0, after);
    }
  };

  /** Each box in reverse order pulled left of the one after it and inside the row. */
  const pullLeft = (at: number[], widths: readonly number[], room: number): void => {
    for (let index = at.length - 1; index >= 0; index -= 1) {
      const width = widths.at(index) ?? 0;
      const before =
        index < at.length - 1 ? (at.at(index + 1) ?? 0) - width - BOX_GAP : room - width;
      at[index] = Math.max(0, Math.min(at.at(index) ?? 0, before));
    }
  };

  class Fill extends LessonComponents.Base implements LessonComponentInstance {
    private readonly input: Input;
    private readonly practice: boolean;
    private state: FillState;
    /** The fill-in's own box inside the host the stage gives it. */
    private readonly host = element('div', 'tl-fi');
    private readonly tokens = new Map<string, string[]>();
    private readonly inked = new Map<string, Array<{ token: string; node: HTMLElement }>>();
    private readonly drawn = new Map<string, string>();
    private readonly fieldEls = new Map<string, HTMLElement>();
    private readonly answerEls = new Map<string, HTMLElement>();
    private readonly keyEls = new Map<string, HTMLButtonElement>();
    private readonly keys: Key[];
    private readonly line = element('div', 'tl-fi-line');
    private readonly stem = element('div', 'tl-fi-stem');
    private readonly strip = element('div', 'tl-fi-strip');
    private readonly padWrap = element('div', 'tl-fi-padwrap');
    private readonly pad = element('div', 'tl-tray tl-fi-pad');
    private readonly layer = element('div', 'tl-layer');
    private sentences: HTMLElement[] = [];
    private current: string | null;
    private timers: Timer[] = [];
    private fullTimer: Timer | undefined;
    private waiting: Waiting | null = null;
    private view: LessonSize | null = null;
    private compact = false;
    private folded = false;
    private padShown: boolean | null = null;
    private cols = 1;

    private readonly commands: Readonly<Record<string, TeachCommand | undefined>> = {
      'point.spotlight': (value) => {
        this.state.spotlight = this.known(value);
        this.paint(true);
      },
      'point.highlight': (value) => {
        this.state.highlight = this.known(value);
        this.paint(true);
      },
      'point.label': (value, hurry) => {
        const labels = Object.entries(wordsOf(value)).filter(([key]) => this.fieldEls.has(key));
        for (const [key, words] of labels) this.state.labels[key] = words;
        this.paint(true);
        return hurry ? undefined : util.sleep(LABEL_MS);
      },
      'point.clear': () => {
        this.state.spotlight = [];
        this.state.highlight = [];
        this.paint(true);
      },
      'answer.focus': (value) => {
        this.focus(value);
      },
      'answer.check': (value, _hurry, right) => {
        this.check(value, right);
      },
      'answer.reveal': (value) => {
        const { item, value: answer } = record(value);
        if (this.fieldEls.has(text(item))) this.state.shown[text(item)] = text(answer);
        this.paint(true);
      },
      'answer.clear': (value) => {
        this.clear(value);
      },
      'answer.demo': (value, hurry) => this.demo(value, hurry),
      'answer.lock': (value) => {
        this.state.locked = value !== false;
        this.stopTyping();
        this.paint(true);
      },
      'positions.rect': (value) =>
        TeachPaper.rect(this.fieldEls.get(text(value))) ?? TeachPaper.rect(this.host),
    };

    readonly call = TeachPaper.commands('fill', this.commands);

    constructor(holder: HTMLElement, input: unknown, environment: LessonComponentEnvironment) {
      super();
      this.input = inputOf(input);
      this.practice = environment['mode'] === 'practice';
      for (const field of this.input.fields) this.tokens.set(field.id, []);
      this.keys = this.keySet();
      this.current = this.input.fields.at(0)?.id ?? null;
      this.state = this.blank();
      this.host.classList.add(this.input.line ? 'tl-fi-is-line' : 'tl-fi-is-row');
      TeachPaper.mount(holder, this.host);
      this.listen();
      this.build();
    }

    override getState(): FillState {
      return util.clone({ ...this.state, values: this.values() });
    }

    override setState(state: unknown): void {
      // A state is one getState gave, kept by the player; what it leaves out starts blank.
      this.state = { ...this.blank(), ...util.clone(record(state)) };
      this.redraw();
    }

    override stop(): void {
      this.stopTyping();
    }

    override fit(view: LessonSize | null): null {
      this.view = TeachPaper.view(view);
      this.relayout();
      return null;
    }

    private blank(): FillState {
      return {
        values: {},
        checks: {},
        shown: {},
        spotlight: [],
        highlight: [],
        focus: null,
        labels: { ...this.input.labels },
        locked: false,
      };
    }

    private known(value: unknown): string[] {
      return util
        .list(value)
        .map(text)
        .filter((id) => this.fieldEls.has(id));
    }

    private field(id: string): Field | undefined {
      return this.input.fields.find((field) => field.id === id);
    }

    private ids(): string[] {
      return this.input.fields.map((field) => field.id);
    }

    private written(id: string): string {
      return (this.tokens.get(id) ?? []).join('');
    }

    private values(): Record<string, string> {
      return Object.fromEntries(this.ids().map((id) => [id, this.written(id)]));
    }

    /** A box is full when nothing more may be written in it: one key's label in a whole box, its size in characters in any other. */
    private filled(id: string): boolean {
      const field = this.field(id);
      if (field === undefined) return false;
      return field.whole ? this.written(id) !== '' : this.written(id).length >= field.size;
    }

    /** The key label some words are, whatever their case. */
    private labelOf(words: string): string | undefined {
      const upper = words.toUpperCase();
      return this.input.keys.find((key) => key.toUpperCase() === upper);
    }

    /** Whether a longer key label starts with a label, whatever their case, so typing may still make it that one. */
    private grows(label: string): boolean {
      const upper = label.toUpperCase();
      return this.input.keys.some(
        (key) => key.length > label.length && key.toUpperCase().startsWith(upper),
      );
    }

    /** How wide a box is drawn: a whole box as wide as the longest key label. */
    private boxWidth(field: Field): number {
      if (!field.whole) return widthOf(field.size);
      return widthOf(Math.max(1, ...this.input.keys.map((key) => key.length)));
    }

    /** The keys: the question's own, then delete, then next when there are several boxes. */
    private keySet(): Key[] {
      const keys = this.input.keys.map((label) => ({ id: `k:${label}`, label, ebony: false }));
      keys.push({ id: BACK, label: '', ebony: true });
      if (this.input.fields.length > 1) keys.push({ id: NEXT, label: '', ebony: true });
      return keys;
    }

    /** What is to be written, split into the pieces the keys write: the longest key label that matches, else one character. */
    private split(words: string): string[] {
      const labels = [...this.input.keys].sort((a, b) => b.length - a.length);
      const pieces: string[] = [];
      let at = 0;
      while (at < words.length) {
        const piece = labels.find((label) => words.startsWith(label, at)) ?? words.charAt(at);
        pieces.push(piece);
        at += piece.length;
      }
      return pieces;
    }

    /** What is written in a box, cut to what fits in it. */
    private fitTo(id: string, words: string): string[] {
      const field = this.field(id);
      const pieces = this.split(words);
      if (field === undefined) return [];
      if (field.whole) return pieces.slice(0, 1);
      const kept: string[] = [];
      for (const piece of pieces) {
        if (kept.join('').length + piece.length <= field.size) kept.push(piece);
      }
      return kept;
    }

    private focus(value: unknown): void {
      const given = record(value);
      const id = text(Object.keys(given).length > 0 ? given['item'] : value);
      this.state.focus = id === '' ? null : id;
      if (!this.fieldEls.has(id)) return;
      this.current = id;
      this.paint(true);
    }

    private check(point: unknown, right: unknown): void {
      const id = text(record(point)['item']);
      if (typeof right === 'boolean') this.state.checks[id] = right;
      else Reflect.deleteProperty(this.state.checks, id);
      this.paint(true);
    }

    /** Empties a box for another try; the keys write into it next. */
    private clear(point: unknown): void {
      const { item } = record(point);
      if (item !== null && item !== undefined) {
        const id = text(item);
        this.tokens.set(id, []);
        Reflect.deleteProperty(this.state.checks, id);
        Reflect.deleteProperty(this.state.shown, id);
        this.state.focus = id;
      }
      this.state.values = this.values();
      this.redraw();
    }

    private demo(point: unknown, hurry: boolean): Promise<void> | undefined {
      const { item, value } = record(point);
      const id = text(item);
      if (!this.fieldEls.has(id)) return undefined;
      const pieces = this.fitTo(id, text(value));
      if (hurry) {
        this.tokens.set(id, pieces);
        this.state.values = this.values();
        this.redraw();
        return undefined;
      }
      this.type(id, pieces);
      return util.sleep(TYPE_GAP_MS * (pieces.length + 1) + DEMO_TAIL_MS);
    }

    /** Writes an answer key by key, as a lecture shows it: each key pressed glows on the tray. */
    private type(id: string, pieces: readonly string[]): void {
      this.stopTyping();
      this.tokens.set(id, []);
      this.current = id;
      this.paint(true);
      pieces.forEach((piece, index) => {
        const timer = setTimeout(
          () => {
            const key = this.keyEls.has(`k:${piece}`) ? `k:${piece}` : `c:${piece}`;
            this.flash(key);
            this.current = id;
            this.write(key, false);
            this.state.values = this.values();
          },
          TYPE_GAP_MS * (index + 1),
        );
        this.timers.push(timer);
      });
    }

    private stopTyping(): void {
      for (const timer of this.timers) clearTimeout(timer);
      this.timers = [];
      if (this.waiting !== null) clearTimeout(this.waiting.timer);
      this.waiting = null;
    }

    // ---------- Drawing ----------

    private build(): void {
      TeachPaper.hold(this.host);
      if (this.input.tag !== '') this.stem.append(element('span', 'tl-fi-tag', this.input.tag));
      this.stem.append(this.line);
      if (this.input.line) {
        this.sentence();
        this.host.append(this.stem);
      } else {
        this.buildRow();
      }
      this.sentences = [...this.line.querySelectorAll<HTMLElement>('.tl-fi-sent')];
      this.buildPad();
      this.host.append(this.padWrap, this.layer);
      this.layoutPad();
      this.placeBoxes();
      this.redraw();
    }

    private buildRow(): void {
      if (this.input.prompt.length > 0) {
        for (const part of this.input.prompt) this.line.append(span(part.term, part.words));
        this.host.append(this.stem);
      }
      this.strip.setAttribute('role', 'group');
      const ask = this.line.textContent;
      if (ask !== '') this.strip.setAttribute('aria-label', ask);
      for (const field of this.input.fields) {
        this.strip.append(this.box(field, this.boxWidth(field)));
      }
      this.host.append(this.strip);
    }

    /** The prompt's parts as pieces of words and boxes, each piece of words keeping the words next to a box off its own. */
    private pieces(): Array<Piece | PromptPart> {
      const pieces = this.input.prompt.flatMap((part): Array<Piece | PromptPart> =>
        part.boxes.length > 0 ? [part] : piecesOf(part),
      );
      pieces.forEach((piece, index) => {
        const before = index > 0 ? pieces.at(index - 1) : undefined;
        if (!isBox(piece)) peel(piece, isBox(before), isBox(pieces.at(index + 1)));
      });
      return pieces;
    }

    /**
     * The sentence with its boxes, in spans one per sentence. A box is kept
     * on one line with the word before it and the word after it, so a line
     * never breaks between a word and its box, and the rest still wraps.
     */
    private sentence(): void {
      const pieces = this.pieces();
      let sentence: HTMLElement | null = null;
      const into = (): HTMLElement => {
        sentence ??= this.line.appendChild(element('span', 'tl-fi-sent'));
        return sentence;
      };
      pieces.forEach((piece, index) => {
        if (isBox(piece)) {
          const before = index > 0 ? pieces.at(index - 1) : undefined;
          into().append(this.glue(piece, before, pieces.at(index + 1)));
          return;
        }
        if (piece.words !== '') into().append(span(piece.term, piece.words));
        if (piece.end && piece.tail === '') sentence = null;
      });
    }

    /** A box with the word before it and the word after it, kept on one line. */
    private glue(part: PromptPart, before?: Piece | PromptPart, after?: Piece | PromptPart) {
      const glue = element('span', 'tl-fi-glue');
      if (before !== undefined && !isBox(before) && before.tail !== '') {
        glue.append(span(before.term, before.tail));
      }
      glue.append(this.boxes(part));
      if (after !== undefined && !isBox(after) && after.lead !== '') {
        glue.append(span(after.term, after.lead));
      }
      return glue;
    }

    /** One box in the sentence, or two stacked as a time signature, the same width. */
    private boxes(part: PromptPart): HTMLElement {
      const first = part.boxes.at(0);
      if (!part.stacked && first !== undefined) return this.box(first, this.boxWidth(first));
      const stack = element('span', 'tl-fi-stack');
      const width = Math.max(0, ...part.boxes.map((field) => this.boxWidth(field)));
      for (const field of part.boxes) stack.append(this.box(field, width));
      return stack;
    }

    private box(field: Field, width: number): HTMLElement {
      const box = element('span', 'tl-fi-field');
      box.dataset['key'] = field.id;
      box.tabIndex = 0;
      box.setAttribute('role', 'textbox');
      box.style.width = `${width}px`;
      const ink = element('span', 'tl-fi-ink');
      const caret = element('span', 'tl-fi-caret');
      ink.setAttribute('aria-hidden', 'true');
      caret.setAttribute('aria-hidden', 'true');
      box.append(ink, caret);
      this.fieldEls.set(field.id, box);
      return box;
    }

    private buildPad(): void {
      this.pad.setAttribute('role', 'group');
      this.pad.setAttribute('aria-label', '键');
      this.keys.forEach((key, index) => {
        const button = element(
          'button',
          key.ebony ? 'tl-key tl-fi-key tl-ebony' : 'tl-key tl-fi-key',
        );
        button.type = 'button';
        button.dataset['key'] = key.id;
        button.tabIndex = index === 0 ? 0 : -1;
        if (key.ebony) {
          TeachPaper.drawing(button, ICONS[key.id] ?? '', '0 0 24 24');
          button.setAttribute('aria-label', KEY_NAMES[key.id] ?? key.id);
        } else {
          button.textContent = key.label;
        }
        this.pad.append(button);
        this.keyEls.set(key.id, button);
      });
      this.padWrap.append(this.pad);
    }

    /** Keys are all one size, in one row when it fits, else in rows of nearly equal length; a compact tray puts smaller keys in one row, or two. */
    private layoutPad(): void {
      const count = this.keys.length;
      let width = KEY_W;
      if (this.compact) {
        const room = this.padWrap.clientWidth - 4 - 2 * COMPACT_INSET;
        const keyWidth = (cols: number) =>
          Math.min(COMPACT_W, Math.floor((room + COMPACT_GAP) / cols - COMPACT_GAP));
        this.cols = keyWidth(count) >= COMPACT_MIN_W ? count : Math.ceil(count / 2);
        width = Math.max(COMPACT_MIN_W, keyWidth(this.cols));
      } else {
        const room = this.padWrap.clientWidth - 4 - 2 * PAD_INSET;
        const fit = (key: number) => Math.max(1, Math.floor((room + KEY_GAP) / (key + KEY_GAP)));
        let most = fit(width);
        if (most < count && fit(KEY_W_NARROW) >= count) {
          width = KEY_W_NARROW;
          most = count;
        }
        this.cols = Math.ceil(count / Math.ceil(count / most));
      }
      this.pad.style.setProperty('--kc', String(this.cols));
      this.pad.style.setProperty('--kw', `${width}px`);
    }

    /** The height the fill-in needs as drawn now, the tray at its full height whenever it is shown, even while it is still opening. */
    private need(): number {
      const tray = this.padWrap;
      const open = this.padShown === true ? tray.scrollHeight : 0;
      return this.host.offsetHeight - tray.offsetHeight + open;
    }

    /** Everything at its own size when it fits the view (or there is no view), else a compact tray, else only the sentence with the current box. */
    private relayout(): void {
      this.setMode(false, false);
      if (this.view === null || this.need() <= this.view.height + 1) return;
      this.setMode(true, false);
      if (this.need() <= this.view.height + 1) return;
      this.setMode(true, true);
    }

    private setMode(compact: boolean, folded: boolean): void {
      if (compact !== this.compact) {
        this.compact = compact;
        this.host.classList.toggle('tl-fi-compact', compact);
        this.layoutPad();
      }
      this.folded = folded;
      this.fold();
    }

    /** Folded, only the sentence with the current box shows; a row under a score shows without its sentence. */
    private fold(): void {
      const current = this.current === null ? undefined : this.fieldEls.get(this.current);
      if (!this.input.line) this.stem.hidden = this.folded;
      const holder = this.sentences.findIndex(
        (one) => current !== undefined && one.contains(current),
      );
      this.sentences.forEach((one, index) => {
        one.hidden = this.folded && index !== Math.max(0, holder);
      });
    }

    /** Boxes under a score spread evenly; boxes closer than they are wide push apart, in order, as little as needed, inside the row. */
    private placeBoxes(): void {
      if (this.input.line) return;
      const room = this.strip.clientWidth;
      const fields = this.input.fields;
      const widths = fields.map((field) => this.boxWidth(field));
      const at = fields.map(
        (_, index) => (room * (index + 0.5)) / fields.length - (widths.at(index) ?? 0) / 2,
      );
      pushRight(at, widths);
      pullLeft(at, widths, room);
      fields.forEach((field, index) => {
        const box = this.fieldEls.get(field.id);
        if (box !== undefined) box.style.left = `${(at.at(index) ?? 0).toFixed(1)}px`;
      });
    }

    /** Draws the state at once, nothing moving: the keys write into the box asked for, else the first empty one. */
    private redraw(): void {
      this.stopTyping();
      for (const field of this.input.fields) {
        this.tokens.set(field.id, this.fitTo(field.id, this.state.values[field.id] ?? ''));
      }
      const focus = this.state.focus;
      const empty = this.input.fields.find((field) => this.written(field.id) === '');
      const first = (empty ?? this.input.fields.at(0))?.id ?? null;
      this.current = focus !== null && this.fieldEls.has(focus) ? focus : first;
      TeachPaper.hold(this.host);
      this.paint(false);
    }

    /** Draws the state; ink already on the paper stays, only what changed is written (or fades) now, and only when animated. */
    private paint(animated: boolean): void {
      const moving = animated && !TeachPaper.still();
      this.host.classList.toggle('tl-fi-locked', this.state.locked);
      this.input.fields.forEach((field, index) => {
        const box = this.fieldEls.get(field.id);
        if (box !== undefined) this.paintBox(box, field, index, moving);
      });
      this.strip.classList.toggle('tl-fi-shows', Object.keys(this.state.shown).length > 0);
      this.showPad(!this.state.locked, moving);
      if (this.view !== null) this.relayout();
    }

    private sealOf(id: string): TeachSeal | null {
      const check = this.state.checks[id];
      if (check === undefined) return null;
      return check ? 'right' : 'wrong';
    }

    private paintBox(box: HTMLElement, field: Field, index: number, moving: boolean): void {
      const id = field.id;
      const seal = this.sealOf(id);
      const badge = this.state.labels[id] ?? null;
      const shown = this.state.shown[id] ?? null;
      const look = JSON.stringify([seal, badge, shown]);
      this.ink(box, id, moving);
      if (this.drawn.get(id) !== look) {
        TeachPaper.seal(box, seal, moving);
        TeachPaper.badge(box, badge, moving);
        this.answerTag(box, id, shown, moving);
        this.drawn.set(id, look);
      }
      const spotlight = this.state.spotlight;
      box.classList.toggle('tl-fi-cur', id === this.current && !this.state.locked);
      box.classList.toggle('tl-fi-right', seal === 'right');
      box.classList.toggle('tl-fi-wrong', seal === 'wrong');
      box.classList.toggle('tl-lit', this.state.highlight.includes(id));
      box.classList.toggle('tl-dim', spotlight.length > 0 && !spotlight.includes(id));
      box.setAttribute('aria-label', this.said(field, index, seal));
      box.setAttribute('aria-readonly', String(this.state.locked));
    }

    /** What a box says to a screen reader: its words, its name, what is written, how it was judged, the right answer. */
    private said(field: Field, index: number, seal: TeachSeal | null): string {
      const badge = this.state.labels[field.id];
      const shown = this.state.shown[field.id];
      const name = field.name || `第 ${index + 1} 格`;
      const words = [
        `${badge === undefined ? '' : `${badge}：`}${name}：${this.written(field.id) || '空'}`,
      ];
      if (seal !== null) words.push(seal === 'right' ? '对' : '错');
      if (shown !== undefined) words.push(`答案是 ${shown}`);
      return words.join('，');
    }

    /** What is written in a box, piece by piece: pieces already there stay, new ones are written left to right like a pen, deleted ones fade. */
    private ink(box: HTMLElement, id: string, moving: boolean): void {
      const want = this.tokens.get(id) ?? [];
      const have = this.inked.get(id) ?? [];
      let same = 0;
      while (same < have.length && same < want.length && have[same]?.token === want[same]) {
        same += 1;
      }
      this.fade(have.slice(same), moving);
      const ink = box.querySelector('.tl-fi-ink');
      const kept = have.slice(0, same);
      for (const token of want.slice(same)) {
        const node = element('span', moving ? 'tl-fi-tok tl-write' : 'tl-fi-tok', token);
        ink?.append(node);
        kept.push({ token, node });
      }
      this.inked.set(id, kept);
    }

    /** Ink taken out of a box: it fades when animated, else goes at once. */
    private fade(gone: ReadonlyArray<{ node: HTMLElement }>, moving: boolean): void {
      for (const { node } of gone) {
        if (!moving) {
          node.remove();
          continue;
        }
        node.classList.add('tl-fi-erase');
        setTimeout(() => {
          node.remove();
        }, ERASE_MS);
      }
    }

    /** The right answer beside a box: after it in a sentence (after the pair, for two stacked boxes), or under it in a row. */
    private answerTag(box: HTMLElement, id: string, words: string | null, moving: boolean): void {
      this.answerEls.get(id)?.remove();
      this.answerEls.delete(id);
      if (words === null) return;
      const tag = element('span', moving ? 'tl-fi-shown tl-write' : 'tl-fi-shown');
      tag.setAttribute('aria-hidden', 'true');
      TeachPaper.write(tag, words);
      const parent = box.parentElement;
      if (!this.input.line) box.append(tag);
      else if (parent?.classList.contains('tl-fi-stack') === true) parent.after(tag);
      else box.after(tag);
      this.answerEls.set(id, tag);
    }

    /** The tray of keys folds away once the answer is handed in and opens again when it is unlocked. */
    private showPad(show: boolean, moving: boolean): void {
      if (this.padShown === show) return;
      const tray = this.padWrap;
      const first = this.padShown === null;
      this.padShown = show;
      for (const animation of tray.getAnimations()) animation.cancel();
      tray.setAttribute('aria-hidden', String(!show));
      tray.inert = !show;
      if (moving && !first) {
        this.glide(show);
        return;
      }
      tray.style.height = show ? '' : '0px';
      tray.style.visibility = show ? '' : 'hidden';
    }

    /** The tray's height glides to open or shut and its keys fade. */
    private glide(show: boolean): void {
      const tray = this.padWrap;
      const from = tray.offsetHeight;
      tray.style.height = '';
      tray.style.visibility = '';
      const to = show ? tray.offsetHeight : 0;
      tray.style.height = show ? '' : '0px';
      const frames = [
        { height: `${from}px`, opacity: show ? 0 : 1 },
        { height: `${to}px`, opacity: show ? 1 : 0 },
      ];
      const glide = tray.animate(frames, { duration: MOVE_MS, easing: EASE });
      glide.onfinish = () => {
        if (this.padShown === false) tray.style.visibility = 'hidden';
      };
    }

    // ---------- The child ----------

    private listen(): void {
      const host = this.host;
      host.addEventListener('pointerdown', (event) => {
        this.down(event);
      });
      TeachPaper.keyboard(host, (event) => {
        this.key(event);
      });
      host.addEventListener('focusin', (event) => {
        const target = event.target instanceof Element ? event.target : null;
        const id = target?.closest<HTMLElement>('.tl-fi-field')?.dataset['key'];
        if (id === undefined || this.state.locked || id === this.current) return;
        this.current = id;
        this.paint(true);
      });
    }

    /** A press on a key (the nearest within a few pixels, so the gaps count), else on a box within reach. */
    private down(event: PointerEvent): void {
      const { clientX: x, clientY: y } = event;
      const keys = this.padShown === true ? [...this.keyEls.values()] : [];
      const key = TeachPaper.nearest(keys, x, y, KEY_REACH_PX);
      if (key !== null) {
        event.preventDefault();
        this.pressKey(key.dataset['key'] ?? '', event, false);
        return;
      }
      const reach = this.input.line ? FIELD_REACH_PX : ROW_REACH_PX;
      const box = TeachPaper.nearest([...this.fieldEls.values()], x, y, reach);
      if (box === null) return;
      event.preventDefault();
      this.tapField(box.dataset['key'] ?? '', event);
    }

    private key(event: KeyboardEvent): void {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.classList.contains('tl-fi-key')) {
        this.keyOnTray(event, target);
        return;
      }
      const id = target.closest<HTMLElement>('.tl-fi-field')?.dataset['key'];
      if (id !== undefined) this.keyInBox(event, id);
    }

    /** A key typed in a box writes, deletes or moves on; an arrow moves to the box beside. */
    private keyInBox(event: KeyboardEvent, id: string): void {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const move = MOVES[event.key];
      const written = this.keyFor(event.key);
      if (move === undefined && written === null) return;
      event.preventDefault();
      if (move !== undefined) this.moveFocus(id, move);
      else if (!this.grow(event.key)) this.pressKey(written ?? '', null, true);
    }

    /** The key on the tray a key on the keyboard stands for, if any. */
    private keyFor(key: string): string | null {
      if (key === 'Backspace' || key === 'Delete') return BACK;
      if (key === 'Enter') return this.input.fields.length > 1 ? NEXT : null;
      return key.length === 1 ? this.typed(key) : null;
    }

    /** The arrow keys move along the tray; Enter and the space bar press. */
    private keyOnTray(event: KeyboardEvent, key: HTMLElement): void {
      const ids = this.keys.map((one) => one.id);
      const at = ids.indexOf(key.dataset['key'] ?? '');
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.pressKey(key.dataset['key'] ?? '', null, false);
        return;
      }
      const steps: Readonly<Record<string, number>> = {
        ArrowRight: 1,
        ArrowLeft: -1,
        ArrowDown: this.cols,
        ArrowUp: -this.cols,
      };
      const step = steps[event.key] ?? 0;
      const next = this.keyEls.get(ids.at(Math.max(0, Math.min(ids.length - 1, at + step))) ?? '');
      if (step === 0 || next === undefined || next === key) return;
      event.preventDefault();
      key.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    }

    private moveFocus(id: string, step: number): void {
      const ids = this.ids();
      const to = ids.at(Math.max(0, Math.min(ids.length - 1, ids.indexOf(id) + step))) ?? id;
      if (to !== id) this.fieldEls.get(to)?.focus({ preventScroll: true });
    }

    /** The key a typed character stands for: a key with that label (any case), else a character of a key's label, written as one piece. */
    private typed(character: string): string | null {
      const upper = character.toUpperCase();
      const lower = character.toLowerCase();
      const labels = this.input.keys;
      const label = labels.find((one) => one === character) ?? this.labelOf(character);
      if (label !== undefined) return `k:${label}`;
      for (const one of labels) {
        const found = [character, upper, lower].find((form) => one.includes(form));
        if (found !== undefined) return `c:${found}`;
      }
      return null;
    }

    /** A character typed into a whole box that makes its label a longer one (I then V, IV) writes the longer one. */
    private grow(character: string): boolean {
      const id = this.current ?? '';
      const now = this.written(id);
      const label = this.labelOf(now + character);
      const whole = this.field(id)?.whole === true;
      if (this.state.locked || !whole || now === '' || label === undefined) return false;
      this.tokens.set(id, [label]);
      if (!this.grows(label)) this.advance(id);
      this.paint(true);
      this.follow(id);
      this.state.values = this.values();
      this.answer({ key: label, id, accepted: true }, true);
      return true;
    }

    /** A press on a box makes it the one the keys write into; locked, nothing changes. */
    private tapField(id: string, event: PointerEvent): void {
      const box = this.fieldEls.get(id);
      if (this.state.locked || box === undefined) return;
      TeachPaper.sink(box, 160);
      TeachPaper.ripple(this.layer, event.clientX, event.clientY);
      this.current = id;
      box.focus({ preventScroll: true });
      this.paint(true);
    }

    /** A key pressed by the child, on the tray or typed: it sinks, what it writes goes into the current box, and the answer goes out as the mode says. */
    private pressKey(key: string, event: PointerEvent | null, typed: boolean): void {
      if (this.state.locked) return;
      const button = this.keyEls.get(key);
      if (button !== undefined) TeachPaper.sink(button, 140);
      if (event !== null) TeachPaper.ripple(this.layer, event.clientX, event.clientY);
      const pressed = this.write(key, typed);
      this.state.values = this.values();
      if (pressed.accepted && pressed.key !== NEXT) this.answer(pressed, typed);
      else if (pressed.key === NEXT) this.giveWaiting();
    }

    /**
     * What a key wrote, sent out: in a practice whenever a box changes; in
     * a lecture once a box is full, a typed label that may still grow once
     * it has stood still, an answer waiting in another box at once.
     */
    private answer(pressed: Pressed, typed: boolean): void {
      const value = this.written(pressed.id);
      if (this.waiting?.id === pressed.id) clearTimeout(this.waiting.timer);
      else this.giveWaiting();
      this.waiting = null;
      if (this.practice) {
        if (value !== '') this.emit({ name: 'answer.given', item: pressed.id, value });
        else this.emit({ name: 'answer.taken', item: pressed.id, value: null });
        return;
      }
      if (pressed.key === BACK || !this.filled(pressed.id)) return;
      const give = () => {
        this.waiting = null;
        this.emit({ name: 'answer.given', item: pressed.id, value });
      };
      if (!typed || !this.grows(value)) give();
      else this.waiting = { id: pressed.id, timer: setTimeout(give, SETTLE_MS), give };
    }

    /** Gives at once an answer waiting to see whether it grows. */
    private giveWaiting(): void {
      const waiting = this.waiting;
      if (waiting === null) return;
      clearTimeout(waiting.timer);
      waiting.give();
    }

    /** What a key does to the current box: writes its label, deletes the last piece, or moves on to the next box. */
    private write(key: string, typed: boolean): Pressed {
      const ids = this.ids();
      const id = this.current ?? ids.at(0) ?? '';
      const pieces = this.tokens.get(id) ?? [];
      let accepted = true;
      if (key === BACK) accepted = this.back(id, pieces);
      else if (key === NEXT) this.current = ids.at((ids.indexOf(id) + 1) % ids.length) ?? id;
      else accepted = this.add(id, pieces, key.slice(2), typed);
      this.tokens.set(id, pieces);
      this.paint(true);
      this.follow(id);
      return { key: key === BACK || key === NEXT ? key : key.slice(2), id, accepted };
    }

    /** Deletes the last piece of a box; in an empty box, steps back to the box before. */
    private back(id: string, pieces: string[]): boolean {
      if (pieces.pop() !== undefined) return true;
      const ids = this.ids();
      this.current = ids.at(Math.max(0, ids.indexOf(id) - 1)) ?? id;
      return false;
    }

    /** The caret moves on to the next empty box after this one, if there is one. */
    private advance(id: string): void {
      const ids = this.ids();
      const empty = ids.slice(ids.indexOf(id) + 1).find((one) => this.written(one) === '');
      this.current = empty ?? this.current;
    }

    /** When the caret moved to another box while a box had the keyboard's focus, the focus follows it. */
    private follow(id: string): void {
      const active = document.activeElement;
      if (this.current === id || !(active instanceof HTMLElement)) return;
      if (!active.classList.contains('tl-fi-field')) return;
      this.fieldEls.get(this.current ?? '')?.focus({ preventScroll: true });
    }

    /** Writes a key's label into a box if it still has room; a full box hands the caret on (a typed label that may grow keeps it), a box with no room flashes. */
    private add(id: string, pieces: string[], label: string, typed: boolean): boolean {
      const field = this.field(id);
      const length = pieces.join('').length + label.length;
      const room =
        field !== undefined && (field.whole ? pieces.length === 0 : length <= field.size);
      if (!room) {
        this.full(id);
        return false;
      }
      pieces.push(label);
      this.tokens.set(id, pieces);
      const waits = typed && field.whole && this.grows(label);
      if (this.filled(id) && !waits) this.advance(id);
      return true;
    }

    /** A key that does not fit any more: the box flashes a dashed edge in the wrong colour. */
    private full(id: string): void {
      const box = this.fieldEls.get(id);
      if (box === undefined) return;
      box.classList.add('tl-fi-full');
      clearTimeout(this.fullTimer);
      this.fullTimer = setTimeout(() => {
        box.classList.remove('tl-fi-full');
      }, FULL_MS);
    }

    /** A key pressed by the workflow in a lecture: it sinks and glows in the accent, with a ripple at its centre. */
    private flash(key: string): void {
      const button = this.keyEls.get(key);
      if (button === undefined || this.padShown !== true) return;
      button.classList.add('tl-down', 'tl-fi-flash');
      setTimeout(() => {
        button.classList.remove('tl-down');
      }, 180);
      setTimeout(() => {
        button.classList.remove('tl-fi-flash');
      }, 520);
      const box = button.getBoundingClientRect();
      TeachPaper.ripple(this.layer, box.left + box.width / 2, box.top + box.height / 2);
    }
  }

  LessonComponents.register('fill', {
    interfaces: ['answer', 'point', 'positions'],
    create: (host, input, environment) => new Fill(host, input, environment),
  });
}
