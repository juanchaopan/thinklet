import { ComponentRegistry } from '../registry';

// Components written only for the engine's tests, in a registry of their
// own, on a runtime kept apart from the page's: each draws a plain block,
// records every command it is given and can send the events a child's
// touch would. The narrator holds each line until the test lets it go (or
// it is stopped), so a test can catch a scene halfway; the board keeps the
// marks it is told to show as its state, prepares what its inputs name,
// and fails when told to. Nothing here is a component of the product.

/** A command a test control was given. */
export interface TestCall {
  command: string;
  value: unknown;
  context: unknown;
  extra: unknown;
}

/** The interfaces each test component implements, by its name. */
const TEST_INTERFACES: Readonly<Record<string, readonly string[]>> = {
  'test-narrator': ['narrate'],
  'test-board': ['show'],
  'test-answer': ['answer'],
  'test-title': ['title'],
  'test-forward': ['forward'],
  'test-back': ['back'],
  'test-restart': ['restart'],
  'test-parts': ['parts'],
  'test-leave': ['leave'],
  'test-submit': ['submit'],
  'test-card': ['card'],
  'test-feedback': ['feedback'],
};

/** Components that fill what holds them; the rest are small buttons. */
const FILLING = new Set(['test-board', 'test-answer', 'test-narrator']);

/** A test component as it is drawn on a placeholder. */
export class TestControl implements LessonComponentInstance {
  readonly calls: TestCall[] = [];
  readonly element: HTMLElement;
  marks: unknown[] = [];
  private readonly listeners: Array<(event: LessonComponentEvent) => void> = [];

  constructor(
    readonly component: string,
    host: HTMLElement,
    private readonly bench: TestBench,
  ) {
    this.element = document.createElement('div');
    const filling = FILLING.has(component);
    this.element.style.width = filling ? '100%' : '96px';
    this.element.style.height = filling ? '100%' : '40px';
    this.element.style.minHeight = '40px';
    this.element.textContent = component;
    host.append(this.element);
  }

  call(command: string, value?: unknown, context?: unknown, extra?: unknown): unknown {
    this.calls.push({ command, value, context, extra });
    if (command === 'show.fail') throw new Error('画不出来');
    if (command === 'show.mark') this.marks.push(value);
    if (command === 'narrate.say') return this.bench.say();
    return command === 'answer.demo' ? Promise.resolve() : undefined;
  }

  on(listener: (event: LessonComponentEvent) => void): void {
    this.listeners.push(listener);
  }

  getState(): unknown {
    return [...this.marks];
  }

  setState(state: unknown): void {
    this.marks = Array.isArray(state) ? [...(state as unknown[])] : [];
  }

  /** A narrator stopped cuts its line short. */
  stop(): void {
    if (this.component === 'test-narrator') this.bench.release();
  }

  fit(): LessonSize | null {
    return null;
  }

  /** Sends an event as a child's touch would. */
  send(name: string, fields: Record<string, unknown> = {}): void {
    for (const listener of this.listeners) listener({ ...fields, name });
  }

  /** The values of the commands of a name, in order. */
  values(command: string): unknown[] {
    return this.calls.filter((call) => call.command === command).map((call) => call.value);
  }

  /** The value of the last command of a name. */
  last(command: string): unknown {
    return this.values(command).at(-1);
  }
}

/** The test components in their registry, with every control drawn so far. */
export class TestBench {
  readonly registry = new ComponentRegistry(new LessonRuntime());
  /** The inputs the board was asked to prepare for, in order. */
  readonly prepared: unknown[] = [];
  /** Whether the narrator says its lines at once rather than holding them. */
  instant = false;
  /** Every control drawn, by component, the latest last. */
  private readonly drawn = new Map<string, TestControl[]>();
  private held: Array<() => void> = [];

  constructor() {
    for (const [name, interfaces] of Object.entries(TEST_INTERFACES)) {
      this.registry.register(name, {
        interfaces,
        fluid: true,
        create: (host) => {
          const control = new TestControl(name, host, this);
          this.drawn.set(name, [...(this.drawn.get(name) ?? []), control]);
          return control;
        },
      });
    }
    this.registry.register('test-board', {
      ...this.registry.get('test-board'),
      prepare: (input, progress) => {
        this.prepared.push(input);
        progress(1, 'board');
        return Promise.resolve();
      },
    });
  }

  /** Whether the narrator is holding a line. */
  get speaking(): boolean {
    return this.held.length > 0;
  }

  /** The control a component was last drawn as. */
  control(component: string): TestControl {
    const found = this.drawn.get(component)?.at(-1);
    if (!found) throw new Error(`No ${component} drawn`);
    return found;
  }

  /** How many times a component has been drawn. */
  count(component: string): number {
    return this.drawn.get(component)?.length ?? 0;
  }

  /** Lets the narrator finish every line it holds. */
  release(): void {
    const held = this.held;
    this.held = [];
    for (const done of held) done();
  }

  /** A line the narrator says: held until released, unless lines are said at once. */
  say(): Promise<void> {
    if (this.instant) return Promise.resolve();
    return new Promise((done) => {
      this.held.push(done);
    });
  }
}
