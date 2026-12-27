import {
  acceptedOfPoint,
  firstCorrectOf,
  isAnswerGiven,
  pagePoints,
  pointsOf,
  type BookUnitContext,
  type PagePoint,
  type PartResult,
  type ScoredPoint,
} from '@thinklet/engine';
import { LessonProcess, textOf, type Drawn, type ProcessOptions } from './process';

// A practice: the same files on the same stage as a lecture, gone through
// page by page. Each scene with `answer` is a page the child answers on
// that scene's answer control, each segment a part (one page as a rule).
// There is no narrator and no hint; components are told they are in a
// practice (env.mode), so nothing sounds when touched.
//
// A round. The child works through the parts the record does not have
// right (every part when it has them all). A page is handed in with the
// submit control, answered or not, and is locked at once; once every page
// of its part is, the part goes to the page with its answers by point id
// (ProcessEvent `submit`), and the practice moves to the next page of the
// round not yet handed in. Nothing shows how it went until every part of
// the round has its result from the page (scored()); then each page
// handed in shows its marks and the right answers where the child's are
// wrong or missing, the part switch marks the parts, and the part card
// comes up with every part's state. Tapping a part on the card starts a
// new round from it, the parts not right blank again. The practice never
// scores: the backend does, and the page hands its results back.
//
// The network. A part the page cannot send stays the page's to send
// again; the page says so (setOffline). When a round is over while a
// result is missing and the network is down, the card says so instead of
// the parts, and its retry asks the page to send again (`retry`).
//
// Opening. A practice the child never handed in opens on its first page.
// One handed in before (`submitted`, blank hand-ins included, as a part's
// result cannot tell those from none) opens with the part card over the
// first page of the round. The page may open it at a part: the card is
// skipped and that part joins the round. A parent sees the same pages but
// cannot answer: the answers stay locked, the submit control shows every
// point's answer, there is no card and nothing is sent.

/** The controls whose state belongs to the practice rather than to a page. */
const COURSE = [
  'leave',
  'questions',
  'parts',
  'back',
  'forward',
  'restart',
  'submit',
  'card',
  'feedback',
  'title',
];
/** The part card comes this long after a round's marks. */
const CARD_MS = 650;

/** What a practice is made from: a lecture's files, with the child's record and where to open. */
export interface PracticeOptions extends ProcessOptions {
  /** How each part stands by the child's last hand-in, by its tag. */
  results?: Readonly<Record<string, PartResult>>;
  /** The part to open at, by its tag; the part card is skipped. */
  part?: string;
}

/** A part as the backend scored it: how it stands, and each point with whether it is right and its first accepted answer. */
export interface PartOutcome {
  result: PartResult;
  points: readonly ScoredPoint[];
}

/** How the round stands: pages open, every page handed in and results awaited, or results shown. */
type RoundState = 'open' | 'waiting' | 'marked';
/** What the card shows: the parts, the network being down, or nothing. */
type CardKind = 'parts' | 'offline' | null;
type Move = 'start' | 'next' | 'back' | 'jump';

/** A practice on a stage. */
export class PracticeProcess extends LessonProcess {
  private readonly results = new Map<number, PartResult>();
  private ticks = new Map<number, PartResult>();
  /** The child's answers on each page, by point id. */
  private readonly given = new Map<number, Map<string, unknown>>();
  /** The pages handed in this round. */
  private readonly sent = new Set<number>();
  /** The parts of this round. */
  private readonly todo = new Set<number>();
  /** The parts sent this round whose results have not come. */
  private readonly pending = new Set<number>();
  private readonly outcomes = new Map<number, PartOutcome>();
  /** The pages whose marks have sounded. */
  private readonly sounded = new Set<number>();
  /** Whether the child handed in any part before this opening. */
  private readonly handed: boolean;
  private readonly openAt: number | null;
  private round: RoundState = 'open';
  private shown: CardKind = null;
  private hush = false;
  private offline = false;
  private revealed = false;
  private wipe = false;
  private swapping = false;
  private heldBook: readonly BookUnitContext[] | null = null;
  private cardTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(options: PracticeOptions) {
    super(options, 'practice');
    this.parts.forEach((label, segment) => {
      const result = options.results?.[label];
      if (result !== undefined) this.results.set(segment, result);
    });
    this.handed = options.submitted === true;
    this.ticks = new Map(this.results);
    const at = options.part === undefined ? -1 : this.parts.indexOf(options.part);
    this.openAt = at >= 0 ? at : null;
  }

  /** A part's result from the backend; once every part of the round has one, the marks and the card come. */
  scored(part: string, outcome: PartOutcome): void {
    const segment = this.parts.indexOf(part);
    if (segment < 0 || !this.pending.delete(segment)) return;
    this.outcomes.set(segment, outcome);
    this.results.set(segment, outcome.result);
    if (this.round === 'waiting' && this.pending.size === 0) this.mark();
  }

  /** Whether the page cannot send now; a round over and waiting then shows the card that says so. */
  setOffline(offline: boolean): void {
    this.offline = offline;
    if (this.round !== 'waiting') return;
    this.updateNav();
    if (offline && !this.hush) this.showCard('offline');
  }

  /** The book with the child's progress waits while a round runs, as it would tell how the round goes. */
  override setBook(book: readonly BookUnitContext[]): void {
    if (this.role === 'child' && this.round !== 'marked') {
      this.heldBook = book;
      return;
    }
    this.heldBook = null;
    super.setBook(book);
  }

  override destroy(): void {
    clearTimeout(this.cardTimer);
    super.destroy();
  }

  protected override startSceneIndex(): number {
    if (this.scenes.length === 0) return 0;
    if (this.openAt !== null) return Math.max(0, this.firstOf(this.openAt));
    if (this.role === 'parent') return 0;
    const first = this.scenes.findIndex(
      (scene) => scene.segment >= 0 && this.results.get(scene.segment) !== 'right',
    );
    if (first >= 0) return first;
    return Math.max(
      0,
      this.scenes.findIndex((scene) => scene.segment >= 0),
    );
  }

  protected begin(): void {
    if (this.role === 'parent') {
      this.go(this.startSceneIndex(), 'start');
      return;
    }
    this.newRound();
    if (this.openAt !== null) {
      this.enter(this.openAt);
      this.go(this.startSceneIndex(), 'start');
      return;
    }
    this.go(this.startSceneIndex(), 'start');
    if (this.handed) this.showCard('parts');
  }

  protected keeps(drawn: Drawn): boolean {
    return drawn.interfaces.some((face) => COURSE.includes(face));
  }

  /** A page's answer control drawn afresh for another page crossfades into its place. */
  protected override mount(name: string, component: string | null, input: unknown): void {
    if (this.swapping && component !== null && this.drawn.has(name)) {
      this.stageLayout().crossfade(name, () => {
        super.mount(name, component, input);
      });
      return;
    }
    super.mount(name, component, input);
  }

  /** A practice is answered on its pages; an `await` step asks nothing here. */
  protected answerTurn(): Promise<unknown> {
    return Promise.resolve();
  }

  protected forward(): void {
    const index = (this.cursor?.index ?? this.scenes.length) + 1;
    const scene = this.sceneAt(index);
    if (!scene) return;
    this.enter(scene.segment);
    this.go(index, 'next');
  }

  protected back(): void {
    const index = (this.cursor?.index ?? 0) - 1;
    const scene = this.sceneAt(index);
    if (!scene) return;
    this.enter(scene.segment);
    this.go(index, 'back');
  }

  /** Any part may be picked; one not in the round joins it. */
  protected jumpTo(segment: number): void {
    const target = this.firstOf(segment);
    if (!this.cursor || target < 0) return;
    this.enter(segment);
    this.go(target, 'jump');
  }

  protected other(name: string, event: LessonComponentEvent): void {
    switch (event.name) {
      case 'submit.press':
        this.press();
        return;
      case 'card.pick':
        this.shown = null;
        this.startRound(Number(event['index']));
        return;
      case 'card.close':
        this.shown = null;
        if (this.round === 'waiting') this.hush = true;
        return;
      case 'card.retry':
        this.emit({ type: 'retry' });
        return;
      case 'answer.given':
      case 'answer.taken':
        this.take(name, event);
    }
  }

  protected updateNav(): void {
    const cursor = this.cursor;
    if (!cursor) return;
    const index = cursor.index;
    this.control('forward')?.instance.call('forward.set', {
      enabled: index < this.scenes.length - 1,
      ready: false,
      shown: true,
    });
    this.control('back')?.instance.call('back.set', { enabled: index > 0 });
    this.control('parts')?.instance.call('parts.set', {
      current: this.sceneAt(index)?.segment ?? -1,
      items: this.parts.map((label, segment) => this.partItem(label, segment)),
    });
    this.control('submit')?.instance.call('submit.set', this.submitState(index));
  }

  private child(): boolean {
    return this.role === 'child';
  }

  /** The control a page is answered on, or null. */
  private answerAt(index: number): string | null {
    const scene = this.sceneAt(index);
    const answer = scene?.scene.answer;
    return scene && answer ? this.nameOf(answer.control, scene.scope) : null;
  }

  private pointsAt(index: number): PagePoint[] {
    const scene = this.sceneAt(index);
    return scene ? pagePoints(scene) : [];
  }

  private pagesOf(segment: number): number[] {
    return this.scenes.flatMap((scene) => (scene.segment === segment ? [scene.index] : []));
  }

  /** Whether every page of a part is handed in this round. */
  private partSent(segment: number): boolean {
    const pages = this.pagesOf(segment);
    return pages.length > 0 && pages.every((page) => this.sent.has(page));
  }

  /** The next page after one in the round and not yet handed in, going round; null when there is none. */
  private nextOpen(index: number): number | null {
    const count = this.scenes.length;
    for (let step = 1; step <= count; step++) {
      const scene = this.sceneAt((index + step) % count);
      if (scene && this.todo.has(scene.segment) && !this.sent.has(scene.index)) return scene.index;
    }
    return null;
  }

  /** A part the child goes to while the round runs joins it. */
  private enter(segment: number): void {
    if (!this.child() || this.round !== 'open' || segment < 0) return;
    this.todo.add(segment);
  }

  /** The parts of a new round: those the record does not have right, or every part when it has them all. */
  private newRound(): void {
    const all = this.parts.map((_, segment) => segment);
    const open = all.filter((segment) => this.results.get(segment) !== 'right');
    this.todo.clear();
    for (const segment of open.length > 0 ? open : all) this.todo.add(segment);
    this.sent.clear();
    this.round = 'open';
  }

  /** A part on the part switch: a dot when handed in this round, a tick when right before it, its mark once scored. */
  private partItem(label: string, segment: number) {
    const child = this.child();
    const sent = this.partSent(segment);
    const result = this.round === 'marked' && sent ? this.outcomes.get(segment)?.result : undefined;
    return {
      label,
      enabled: true,
      done: child && sent,
      tick: child && this.ticks.get(segment) === 'right',
      mark: result === 'right' || result === 'wrong' ? result : null,
    };
  }

  private submitState(index: number) {
    const mode = this.submitMode(index);
    const points = this.pointsAt(index);
    const answers = this.given.get(index);
    const ready =
      mode === 'submit' &&
      points.length > 0 &&
      points.every((point) => isAnswerGiven(answers?.get(point.id)));
    const enabled =
      mode === 'score'
        ? this.round === 'marked' || this.offline
        : mode !== 'sent' && !(mode === 'reveal' && this.revealed);
    return { mode, ready, enabled };
  }

  private submitMode(index: number): 'submit' | 'sent' | 'score' | 'reveal' {
    if (!this.child()) return 'reveal';
    if (this.round !== 'open') return 'score';
    return this.sent.has(index) ? 'sent' : 'submit';
  }

  /** The page on stage, while the child may still answer it. */
  private openPage(name: string): number | null {
    const index = this.cursor?.index ?? -1;
    if (name !== this.answerAt(index) || !this.child()) return null;
    return this.round === 'open' && !this.sent.has(index) ? index : null;
  }

  /** The point an answer event is about: the page's lone point, or the one the control calls by the event's item. */
  private pointOf(index: number, event: LessonComponentEvent): PagePoint | undefined {
    const points = this.pointsAt(index);
    if (points.length === 1 && points[0].item === null) return points[0];
    const id = textOf(event['item']);
    return points.find((point) => point.id === id);
  }

  /** An answer given or taken back on the page on stage, while it is open. */
  private take(name: string, event: LessonComponentEvent): void {
    const index = this.openPage(name);
    const point = index === null ? undefined : this.pointOf(index, event);
    if (index === null || point === undefined) return;
    const answers = this.given.get(index) ?? new Map<string, unknown>();
    this.given.set(index, answers);
    if (event.name === 'answer.given' && isAnswerGiven(event['value'])) {
      answers.set(point.id, event['value']);
    } else {
      answers.delete(point.id);
    }
    this.updateNav();
  }

  /** The submit control: a parent sees the answers; after the marks it brings the card back; else the page is handed in. */
  private press(): void {
    const cursor = this.cursor;
    if (!cursor) return;
    if (!this.child()) {
      this.reveal(cursor.index);
      return;
    }
    if (this.round === 'marked') {
      this.showCard('parts');
      return;
    }
    if (this.round === 'open') {
      this.hand(cursor.index);
      return;
    }
    if (this.offline) {
      this.hush = false;
      this.showCard('offline');
    }
  }

  /** Hands a page in: locked, its part sent once all of it is, then the next open page, or the round's end. */
  private hand(index: number): void {
    if (this.sent.has(index)) return;
    const segment = this.sceneAt(index)?.segment ?? -1;
    this.sent.add(index);
    if (segment >= 0 && this.partSent(segment)) this.send(segment);
    const next = this.nextOpen(index);
    if (next === null) this.finishRound();
    else this.go(next, 'next');
  }

  /** Sends a part's answers, from all its pages, to the page. */
  private send(segment: number): void {
    const answers: Record<string, unknown> = {};
    for (const page of this.pagesOf(segment)) {
      for (const [id, value] of this.given.get(page) ?? []) answers[id] = value;
    }
    this.pending.add(segment);
    this.emit({ type: 'submit', part: this.parts.at(segment) ?? '', answers });
  }

  /** Every page of the round handed in: the marks come once every result has. */
  private finishRound(): void {
    this.round = 'waiting';
    this.hush = false;
    this.settleCurrent();
    this.updateNav();
    if (this.pending.size === 0) this.mark();
    else if (this.offline) this.showCard('offline');
  }

  /** The round is over and scored: its pages show their marks, the ticks follow the record, and the card comes up. */
  private mark(): void {
    this.round = 'marked';
    this.ticks = new Map(this.results);
    this.settleCurrent();
    this.updateNav();
    if (this.heldBook) this.setBook(this.heldBook);
    clearTimeout(this.cardTimer);
    const all = this.parts.every((_, segment) => this.results.get(segment) === 'right');
    this.cardTimer = setTimeout(
      () => {
        if (this.destroyed || this.round !== 'marked') return;
        this.showCard('parts');
        this.play(all ? 'all' : 'some');
      },
      this.shown === 'offline' ? 0 : CARD_MS,
    );
  }

  /** A part tapped on the card: during a round it joins it; after the marks a new round begins with it, every page blank. */
  private startRound(segment: number): void {
    if (!this.child() || !(segment >= 0 && segment < this.parts.length)) return;
    const fresh = this.round === 'marked';
    if (fresh) {
      this.newRound();
      this.given.clear();
      this.sounded.clear();
      this.snaps.clear();
      this.outcomes.clear();
      this.hush = false;
    }
    this.enter(segment);
    this.wipe = fresh;
    this.go(Math.max(0, this.firstOf(segment)), 'jump');
    this.wipe = false;
  }

  private reveal(index: number): void {
    if (this.revealed) return;
    this.revealed = true;
    this.settle(index);
    this.updateNav();
  }

  /** Shows the part card, the card that says the network is down, or neither. */
  private showCard(kind: CardKind): void {
    const card = this.control('card');
    clearTimeout(this.cardTimer);
    if (!card || kind === this.shown) return;
    this.shown = kind;
    if (kind === null) {
      card.instance.call('card.hide');
      return;
    }
    const items = this.parts.map((label, segment) => ({
      label,
      state: this.results.get(segment) ?? 'none',
    }));
    card.instance.call('card.show', kind === 'offline' ? { offline: true } : { items });
  }

  private play(kind: 'right' | 'wrong' | 'all' | 'some'): void {
    this.control('feedback')?.instance.call('feedback.play', { kind });
  }

  private settleCurrent(): void {
    if (this.cursor) this.settle(this.cursor.index);
  }

  /**
   * Puts the practice's state on a page's answer control: open while the
   * round runs and the page is not handed in, else locked; once the round
   * is scored, the marks of a page handed in, sounded the first time they
   * show; for a parent who asked, the answers.
   */
  private settle(index: number): void {
    const name = this.answerAt(index);
    const drawn = name === null ? undefined : this.drawn.get(name);
    if (!drawn) return;
    const locked = !this.child() || this.round !== 'open' || this.sent.has(index);
    drawn.instance.call('answer.lock', locked);
    if (this.round === 'marked' && this.sent.has(index)) this.markPage(index, drawn);
    if (this.revealed) this.revealPage(index, drawn);
  }

  /** A scored page: each answer marked right or wrong, the right answer shown beside a wrong or missing one. */
  private markPage(index: number, drawn: Drawn): void {
    const outcome = this.outcomes.get(this.sceneAt(index)?.segment ?? -1);
    if (!outcome) return;
    const points = this.pointsAt(index);
    const marks = points.map((point) => this.markPoint(index, point, outcome, drawn));
    if (points.length === 0 || this.sounded.has(index)) return;
    this.sounded.add(index);
    this.play(marks.every(Boolean) ? 'right' : 'wrong');
  }

  /** Marks one point of a scored page; returns whether it is right. */
  private markPoint(index: number, point: PagePoint, outcome: PartOutcome, drawn: Drawn): boolean {
    const scored = outcome.points.find((one) => one.id === point.id);
    const value = this.given.get(index)?.get(point.id);
    const right = scored?.right === true;
    if (value !== undefined) {
      drawn.instance.call('answer.check', { item: point.item, value }, {}, right);
    }
    const correct = scored?.correct;
    if (!right && correct !== null && correct !== undefined) {
      drawn.instance.call('answer.reveal', { item: point.item, value: correct });
    }
    return right;
  }

  /** A parent's practice came with its answers: each point shows its first accepted scalar or set. */
  private revealPage(index: number, drawn: Drawn): void {
    const scene = this.sceneAt(index);
    for (const point of scene ? pointsOf(scene) : []) {
      const correct = firstCorrectOf(acceptedOfPoint(point));
      if (correct !== null) {
        drawn.instance.call('answer.reveal', { item: point.item, value: correct });
      }
    }
  }

  /**
   * Shows a page: the page left is kept as it stands (not when a new
   * round wipes every page); the new one comes back as it was left, or with
   * its answer control drawn afresh when nothing of it is kept. Its steps
   * run, at once where the practice starts; then the stage decides afresh
   * how the page fits, and a page that turns as a wheel turns to the answer.
   */
  private go(index: number, how: Move): void {
    const scene = this.sceneAt(index);
    if (scene === undefined) return;
    const previous = this.cursor;
    if (previous && previous.index !== index && !this.wipe) {
      this.snaps.set(previous.index, this.snapshot());
    }
    const run = this.newRun(how === 'start');
    this.stopScene();
    if (this.shown === 'parts') this.showCard(null);
    this.showPage(index, how);
    const ready = how === 'start' ? Promise.resolve() : this.ensureScene(index, run);
    ready
      .then(() => this.runSteps(scene.scene.steps, scene, run))
      .then(() => {
        this.pageReady(index);
      })
      .catch((error: unknown) => {
        this.failed(error);
      });
  }

  private showPage(index: number, how: Move): void {
    const scene = this.sceneAt(index);
    if (scene === undefined) return;
    const name = this.answerAt(index);
    const snap = this.snaps.get(index);
    if (!snap && name !== null) this.forgetDrawing(name);
    this.cursor = { index, phase: 'run' };
    this.swapping = how !== 'start';
    this.compose(scene, false, null);
    this.swapping = false;
    if (snap) this.putBack(snap);
    if (name !== null) this.stageLayout().focus(name);
    this.settle(index);
    this.updateNav();
  }

  private pageReady(index: number): void {
    if (this.cursor?.index !== index) return;
    this.cursor = { index, phase: 'end' };
    const layout = this.stageLayout();
    layout.anew();
    const name = this.answerAt(index);
    if (name !== null) layout.focus(name);
  }
}
