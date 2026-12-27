import type { AwaitStep, Step } from '@thinklet/contracts';
import {
  firstCorrectOf,
  matchesAccepted,
  parseAcceptedAnswers,
  valueOf,
  type AcceptedAnswers,
  type ExpandedScene,
} from '@thinklet/engine';
import { MOVE_MS, stillMotion } from './motion';
import {
  LessonProcess,
  sleep,
  textOf,
  type Cursor,
  type Drawn,
  type ProcessOptions,
  type Run,
} from './process';

// A lecture: scene by scene. Each scene's steps run as it comes; once
// they are done, 下一幕 lights up and the child presses it to go on (a
// scene that says `end: go` goes on by itself). Pressed while a scene
// runs, 下一幕 runs the rest of it in a hurry, without speech and with
// every mark drawn at once, and goes on. 上一幕 is always there and sets
// the stage straight back to how the scene before began. The child may go
// on only past scenes that are done or may be left before they are done
// (`forward: done` holds a scene until it has been done once), so a scene
// that asks the child to answer is never passed unanswered. When the last
// scene is over, the replay control comes in and the page is told, once,
// that the child watched the lecture.
//
// The child's turn (`await`) is on a control that implements `answer`,
// which can be touched only then. A right answer is marked and the
// workflow's `right` steps run; a wrong one is marked, then the workflow's
// `wrong` entry for that attempt runs (the last one repeats) and either
// asks again (`retry`) or shows the answer (`show`). Nothing the child
// answers in a lecture is recorded. A parent previewing is never asked:
// every turn shows its answer at once and nothing holds 下一幕 back.

/** The controls whose state belongs to the child rather than to a scene. */
const NAVIGATION = ['leave', 'questions', 'parts', 'back', 'forward', 'restart'];
/** How long a wrong answer stays marked before the answer is shown. */
const SHOW_AFTER_MS = 600;
/** How long the stage brightens when it is set straight back to how a scene began. */
const BRIGHTEN_MS = 420;

/** How the course moves to a scene: in turn, back to how it began, to one not seen yet, or skipping the rest of it. */
type Move = 'start' | 'next' | 'back' | 'jump' | 'skip';

/** A turn the lecture waits on: an event from a control, for one answer point or any. */
interface Waiting {
  control: string;
  event: string;
  item: unknown;
  resolve(event: LessonComponentEvent): void;
}

/** One `await` step as it runs; resolves the control's live drawn instance by name so redraws stay wired. */
interface Turn {
  readonly spec: AwaitStep['await'];
  readonly name: string;
  readonly scene: ExpandedScene;
  readonly run: Run;
  readonly item: unknown;
  readonly accept: AcceptedAnswers;
  readonly shown: unknown;
}

/** Calls `found` with each control an `await` step among some steps waits on. */
function awaitedIn(steps: readonly Step[] | undefined, found: (control: unknown) => void): void {
  for (const step of steps ?? []) {
    if ('together' in step) awaitedIn(step.together, found);
    if (!('await' in step)) continue;
    found(step.await.control);
    awaitedIn(step.await.right, found);
    for (const wrong of step.await.wrong ?? []) awaitedIn(wrong.steps, found);
  }
}

/** Whether an event is for the answer point a turn waits on: any point, or that one. */
function sameItem(waited: unknown, given: unknown): boolean {
  return waited === null || waited === undefined || textOf(waited) === textOf(given);
}

/** A lecture on a stage. */
export class LectureProcess extends LessonProcess {
  private readonly done = new Set<number>();
  /** The controls the child answers on, touched only on the child's turn. */
  private readonly waitedOn = new Set<string>();
  private waiting: Waiting | null = null;
  private next: (() => void) | null = null;
  private finished = false;
  private watched = false;

  constructor(options: ProcessOptions) {
    super(options, 'lecture');
    for (const scene of this.scenes) {
      const found = (control: unknown) => {
        const name = this.nameOf(control, scene.scope);
        if (name !== null) this.waitedOn.add(name);
      };
      for (const steps of [scene.start, scene.scene.steps, scene.scene.leave]) {
        awaitedIn(steps, found);
      }
    }
  }

  protected begin(): void {
    this.go(0, 'start');
  }

  protected keeps(drawn: Drawn): boolean {
    return drawn.interfaces.some((face) => NAVIGATION.includes(face));
  }

  protected override dressed(name: string, drawn: Drawn): void {
    super.dressed(name, drawn);
    const slot = this.stageLayout().slot(name);
    if (slot && this.waitedOn.has(name)) slot.inert = this.waiting?.control !== name;
  }

  protected override stopScene(): void {
    super.stopScene();
    this.waiting = null;
    this.next = null;
    void this.narrate('turn', false);
  }

  /** 下一幕: goes on once the scene is over; while it runs, skips the rest of it. */
  protected forward(): void {
    const cursor = this.cursor;
    if (!cursor || cursor.phase === 'leave') return;
    if (cursor.phase === 'end') {
      const next = this.next;
      this.next = null;
      next?.();
      return;
    }
    if (this.canLeave(cursor.index)) this.go(cursor.index, 'skip');
  }

  protected back(): void {
    const cursor = this.cursor;
    if (!cursor || cursor.index === 0) return;
    this.go(cursor.index - 1, 'back');
  }

  protected jumpTo(segment: number): void {
    const cursor = this.cursor;
    const target = this.firstOf(segment);
    if (!cursor || target < 0 || !this.canGo(cursor.index, target)) return;
    this.go(target, this.snaps.has(target) ? 'back' : 'jump');
  }

  protected other(name: string, event: LessonComponentEvent): void {
    if (event.name === 'restart.press') {
      this.restart();
      return;
    }
    if (event.name === 'go.origin') {
      this.toOrigin(textOf(event['ref']));
      return;
    }
    const waiting = this.waiting;
    if (waiting?.control !== name || waiting.event !== event.name) return;
    if (!sameItem(waiting.item, event['item'])) return;
    this.waiting = null;
    waiting.resolve(event);
  }

  protected updateNav(): void {
    const cursor = this.cursor;
    if (!cursor) return;
    this.control('forward')?.instance.call('forward.set', this.forwardState(cursor));
    this.control('back')?.instance.call('back.set', { enabled: cursor.index > 0 });
    this.control('restart')?.instance.call('restart.set', { shown: this.finished });
    this.control('parts')?.instance.call('parts.set', this.partsState(cursor.index));
  }

  protected answerTurn(spec: AwaitStep['await'], scene: ExpandedScene, run: Run): Promise<unknown> {
    const name = this.nameOf(spec.control, scene.scope);
    const drawn = name === null ? undefined : this.drawn.get(name);
    if (name === null || drawn === undefined) return Promise.resolve();
    const accept = parseAcceptedAnswers(valueOf(spec.accept, scene.scope));
    const shown = spec.show === undefined ? undefined : valueOf(spec.show, scene.scope);
    const turn: Turn = {
      spec,
      name,
      scene,
      run,
      item: spec.item === undefined ? null : valueOf(spec.item, scene.scope),
      accept,
      shown: shown ?? firstCorrectOf(accept),
    };
    this.stageLayout().focus(name);
    if (run.hurry || this.parent()) return this.demonstrate(turn, true);
    drawn.instance.call('answer.clear', { item: turn.item });
    return this.ask(turn, 0);
  }

  private parent(): boolean {
    return this.role === 'parent';
  }

  /** 下一幕 skips a running scene, lights up once the scene is over, and is held while its leave steps run. */
  private forwardState(cursor: Cursor) {
    const last = cursor.index >= this.scenes.length - 1;
    const ended = cursor.phase === 'end';
    const leaving = cursor.phase === 'leave';
    return {
      enabled: !leaving && (ended ? !last : this.canLeave(cursor.index)),
      ready: ended && !last,
      shown: !((ended || leaving) && last),
    };
  }

  /** A scene that may be left before it is done; a parent is never held. */
  private leavable(index: number): boolean {
    return this.parent() || this.sceneAt(index)?.scene.forward !== 'done';
  }

  private canLeave(index: number): boolean {
    if (this.done.has(index)) return true;
    return this.leavable(index) && !(this.waiting !== null && this.cursor?.index === index);
  }

  /** Whether the child may go from one scene to another: back always, on only past scenes that may be left. */
  private canGo(from: number, to: number): boolean {
    if (to <= from) return true;
    if (!this.canLeave(from)) return false;
    for (let index = from + 1; index < to; index++) {
      if (!this.done.has(index) && !this.leavable(index)) return false;
    }
    return true;
  }

  private partsState(index: number) {
    const current = this.sceneAt(index)?.segment ?? -1;
    return {
      current,
      items: this.parts.map((label, segment) => {
        const first = this.firstOf(segment);
        return {
          label,
          enabled: segment === current || (first >= 0 && this.canGo(index, first)),
        };
      }),
    };
  }

  private toOrigin(path: string): void {
    const target = this.originOf(path);
    const cursor = this.cursor;
    if (target === undefined || !cursor || !this.canGo(cursor.index, target)) return;
    this.go(target, 'back');
  }

  private restart(): void {
    this.finished = false;
    this.done.clear();
    this.go(0, this.snaps.has(0) ? 'back' : 'jump');
  }

  /** Moves to a scene and runs from there. */
  private go(index: number, how: Move): void {
    const scene = this.sceneAt(index);
    if (scene === undefined) return;
    const previous = this.sceneAt(this.cursor?.index ?? -1) ?? null;
    const run = this.newRun(how === 'skip');
    this.stopScene();
    void this.narrate('flag', null);
    this.cursor = { index, phase: 'run' };
    this.setStage(scene, how, previous);
    if (!this.snaps.has(index)) this.snaps.set(index, this.snapshot());
    this.updateNav();
    this.play(scene, how, run).catch((error: unknown) => {
      this.failed(error);
    });
  }

  /**
   * Sets a scene on stage: going back (or skipping a scene seen before)
   * sets it straight to how it began, the picture brightening from a dim;
   * going on moves from the scene before; else it is set up afresh.
   */
  private setStage(scene: ExpandedScene, how: Move, previous: ExpandedScene | null): void {
    const snap = this.snaps.get(scene.index);
    if (snap && (how === 'back' || how === 'skip')) {
      this.compose(scene, false, null);
      this.putBack(snap);
      if (!stillMotion()) {
        this.stageLayout().frame.animate([{ opacity: 0.55 }, { opacity: 1 }], {
          duration: BRIGHTEN_MS,
          easing: 'ease-out',
        });
      }
      return;
    }
    this.compose(scene, how === 'next', how === 'next' ? previous : null);
  }

  /** Runs a scene's steps, waits for 下一幕 unless it goes on by itself, runs its leave steps and goes on. */
  private async play(scene: ExpandedScene, how: Move, run: Run): Promise<void> {
    if (how !== 'skip' && how !== 'start') await this.ensureScene(scene.index, run);
    const opening = how === 'start' && !run.hurry && !stillMotion();
    await run.guard(sleep(opening ? MOVE_MS : 0));
    await this.runSteps(scene.start, scene, run);
    await this.runSteps(scene.scene.steps, scene, run);
    await run.guard(undefined);
    this.done.add(scene.index);
    this.cursor = { index: scene.index, phase: 'end' };
    const last = scene.index >= this.scenes.length - 1;
    if (!last && !run.hurry && scene.scene.end !== 'go') {
      this.updateNav();
      await run.guard(
        new Promise<void>((pressed) => {
          this.next = pressed;
        }),
      );
    }
    await this.depart(scene, run);
    await run.guard(undefined);
    if (last) this.finish();
    else this.go(scene.index + 1, 'next');
  }

  private async depart(scene: ExpandedScene, run: Run): Promise<void> {
    if ((scene.scene.leave ?? []).length === 0) return;
    this.cursor = { index: scene.index, phase: 'leave' };
    this.updateNav();
    await this.runSteps(scene.scene.leave, scene, run);
  }

  /** The end: the subtitle says so, the replay control comes in, and the child has watched it, told once. */
  private finish(): void {
    this.finished = true;
    const cursor = this.cursor;
    if (cursor) this.cursor = { index: cursor.index, phase: 'end' };
    void this.narrate('flag', '讲完了');
    this.updateNav();
    if (this.parent() || this.watched) return;
    this.watched = true;
    this.emit({ type: 'watched' });
  }

  /** The child's turn: the control can be touched until it reports the event the step waits for. */
  private async childTurn(turn: Turn): Promise<LessonComponentEvent> {
    const live = (on: boolean) => {
      const slot = this.stageLayout().slot(turn.name);
      if (slot) slot.inert = !on;
      this.updateNav();
    };
    void this.narrate('turn', true);
    const answered = new Promise<LessonComponentEvent>((resolve) => {
      this.waiting = { control: turn.name, event: turn.spec.event, item: turn.item, resolve };
    });
    live(true);
    try {
      return (await turn.run.guard(answered)) as LessonComponentEvent;
    } finally {
      live(false);
    }
  }

  /** Asks until the answer is right or shown: a wrong answer is marked, then the workflow's entry for that attempt runs. */
  private async ask(turn: Turn, attempts: number): Promise<void> {
    const event = await this.childTurn(turn);
    void this.narrate('turn', false);
    const value = event['value'];
    const right = matchesAccepted(value, turn.accept);
    this.drawn
      .get(turn.name)
      ?.instance.call('answer.check', { item: turn.item, value }, { hurry: false }, right);
    if (right) {
      await this.runSteps(turn.spec.right, turn.scene, turn.run);
      return;
    }
    const wrong = turn.spec.wrong ?? [];
    const entry = wrong.at(Math.min(attempts + 1, wrong.length) - 1) ?? { then: 'show' };
    const clear = () =>
      this.drawn.get(turn.name)?.instance.call('answer.clear', { item: turn.item, value });
    if (entry.then === 'retry') {
      await this.runSteps(entry.steps, turn.scene, turn.run);
      clear();
      await this.ask(turn, attempts + 1);
      return;
    }
    await turn.run.guard(sleep(SHOW_AFTER_MS));
    clear();
    await this.runSteps(entry.steps, turn.scene, turn.run);
    await this.demonstrate(turn, false);
  }

  /** Shows the answer on the control, then marks it right; at once in a hurry. */
  private async demonstrate(turn: Turn, hurry: boolean): Promise<void> {
    const context = { hurry };
    const point = { item: turn.item, value: turn.shown };
    await turn.run.guard(this.drawn.get(turn.name)?.instance.call('answer.demo', point, context));
    this.drawn.get(turn.name)?.instance.call('answer.check', point, context, true);
  }
}
