// Demo kit (draws nothing on a stage): what a component's demo page stands
// on. A demo page lists its scripts itself, in order: the runtime, this
// kit, what the component needs, the component and the page's own demo.js,
// which calls ComponentDemo.show (demo-kit-api.d.ts). The kit builds the
// page: a heading, 开始, a mock stage at a phone's, a tablet's and a
// desktop's width painted with the kit's own sample theme (demo-kit.css),
// a button for each command, and the event log. 开始 is a press, so sound
// may play after it: it runs the preload of every component on the page
// and the prepare of the one shown, then draws the component on each stage
// and listens to its events. A command sends what the engine sends with
// it: its value, the context and, for some, one more argument (whether an
// answer is right). A component that draws nothing shows buttons that run
// code instead, with a box to draw in.
//
// The page keeps the errors it meets (uncaught errors, rejections nobody
// handled, console errors) in ComponentDemo.errors and lists them in the
// log, so a test can open a demo page and see that it runs clean. The
// browser's notice that a resize observer's notifications waited for the
// next frame is not an error of the page: a component that sizes itself
// to its width may cause it, and the notifications still arrive.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  /** The mock stages: a label and a width in CSS pixels. */
  const STAGES = [
    { label: '手机', width: 390 },
    { label: '平板', width: 768 },
    { label: '电脑', width: 1180 },
  ] as const;

  /** How the browser's notice that resize notifications were put off to the next frame begins. */
  const RESIZE_NOTICE = 'ResizeObserver loop';

  /** What the stage offers a component the page draws: lecture timing, and no flights between regions. */
  const ENVIRONMENT: LessonComponentEnvironment = {
    mode: 'lecture',
    moveMs: 520,
    swap: (change: () => void) => {
      change();
    },
    lift: () => undefined,
  };

  interface Drawn {
    readonly label: string;
    readonly instance: LessonComponentInstance;
  }

  interface Head {
    readonly root: HTMLElement;
    readonly start: HTMLButtonElement;
    readonly status: HTMLElement;
  }

  const errors: string[] = [];
  const drawn: Drawn[] = [];
  const log = document.createElement('ol');
  let settle: () => void = () => undefined;
  const ready = new Promise<void>((resolve) => {
    settle = resolve;
  });

  const element = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className: string,
    text = '',
  ): HTMLElementTagNameMap[K] => {
    const made = document.createElement(tag);
    made.className = className;
    made.textContent = text;
    return made;
  };

  /** A value as the log writes it: JSON where it can be, else its message or its kind. */
  const shown = (value: unknown): string => {
    if (value === undefined) return '';
    if (value instanceof Error) return value.message;
    try {
      return JSON.stringify(value);
    } catch {
      return Object.prototype.toString.call(value);
    }
  };

  const write = (text: string): void => {
    log.prepend(element('li', 'dk-line', text));
  };

  const failed = (text: string): void => {
    errors.push(text);
    log.prepend(element('li', 'dk-line dk-error', text));
  };

  window.addEventListener('error', (event) => {
    if (event.message.startsWith(RESIZE_NOTICE)) return;
    failed(`错误：${event.message}`);
  });
  window.addEventListener('unhandledrejection', (event) => {
    failed(`没有处理的拒绝：${shown(event.reason)}`);
  });
  const consoleError = console.error.bind(console);
  console.error = (...parts: unknown[]) => {
    failed(`console.error：${parts.map((part) => shown(part)).join(' ')}`);
    consoleError(...parts);
  };

  const definitionOf = (setup: ComponentDemoSetup): LessonComponentDefinition | null =>
    setup.component === undefined ? null : LessonComponents.get(setup.component);

  /** Runs the preload of every component on the page and the prepare of the one shown, telling progress. */
  const prepare = async (setup: ComponentDemoSetup, status: HTMLElement): Promise<void> => {
    const progress: LessonProgress = (fraction, text) => {
      status.textContent = fraction === null ? text : `${text} ${Math.round(fraction * 100)}%`;
    };
    for (const name of LessonComponents.names()) {
      await LessonComponents.get(name)?.preload?.(progress);
    }
    await definitionOf(setup)?.prepare?.(setup.input ?? {}, progress);
    status.textContent = '准备好了';
  };

  /** Draws the component on a stage and logs its events under the stage's label. */
  const draw = (setup: ComponentDemoSetup, host: HTMLElement, label: string): void => {
    const create = definitionOf(setup)?.create;
    if (create === undefined) throw new Error(`没有可以画的组件：${setup.component ?? ''}`);
    const instance = create(host, LessonComponents.util.clone(setup.input ?? {}), ENVIRONMENT);
    instance.on((event) => {
      const { name, ...detail } = event;
      write(`[${label}] ${name} ${shown(detail)}`);
    });
    drawn.push({ label, instance });
  };

  /** The mock stages, each with a host where the component stands. */
  const stages = (place: ComponentDemoPlace): { root: HTMLElement; hosts: HTMLElement[] } => {
    const root = element('div', 'dk-stages');
    const hosts = STAGES.map(({ label, width }) => {
      const figure = element('figure', 'dk-figure');
      const stage = element('div', 'dk-stage');
      stage.style.width = `${width}px`;
      const host = element('div', `dk-host dk-${place}`);
      stage.append(host);
      figure.append(element('figcaption', 'dk-caption', `${label} ${width}`), stage);
      root.append(figure);
      return host;
    });
    return { root, hosts };
  };

  /** Logs how a command or an action that takes time settles. */
  const later = (answer: unknown, label: string): void => {
    if (!(answer instanceof Promise)) return;
    answer.then(
      (value: unknown) => {
        write(`${label} ← ${shown(value)}`);
      },
      (error: unknown) => {
        failed(`${label}：${shown(error)}`);
      },
    );
  };

  /** Sends a command to the component on every stage, as the engine sends it, logging what each gives back. */
  const command = (entry: ComponentDemoCommand): void => {
    for (const { label, instance } of drawn) {
      write(`[${label}] → ${entry.call} ${shown(entry.value)}`);
      const value = LessonComponents.util.clone(entry.value);
      try {
        const answer = instance.call(entry.call, value, entry.context, entry.extra);
        later(answer, `[${label}] ${entry.call}`);
      } catch (error) {
        failed(`[${label}] ${entry.call}：${shown(error)}`);
      }
    }
  };

  /** Runs an action with the box to draw in, logging what it gives back. */
  const act = (action: ComponentDemoAction, box: HTMLElement): void => {
    try {
      const answer = action.run(box);
      if (answer instanceof Promise) later(answer, action.label);
      else write(`${action.label} ${shown(answer)}`);
    } catch (error) {
      failed(`${action.label}：${shown(error)}`);
    }
  };

  /** Logs what each stage's component shows now. */
  const states = (): void => {
    for (const { label, instance } of drawn) write(`[${label}] 状态 ${shown(instance.getState())}`);
  };

  const button = (text: string, press: () => void): HTMLButtonElement => {
    const made = element('button', 'dk-button', text);
    made.type = 'button';
    made.disabled = true;
    made.addEventListener('click', press);
    return made;
  };

  /** The buttons the page offers once it has started. */
  const buttons = (setup: ComponentDemoSetup, box: HTMLElement): HTMLButtonElement[] => [
    ...(setup.commands ?? []).map((entry) =>
      button(entry.label, () => {
        command(entry);
      }),
    ),
    ...(setup.actions ?? []).map((action) =>
      button(action.label, () => {
        act(action, box);
      }),
    ),
    ...(setup.component === undefined ? [] : [button('取出状态', states)]),
  ];

  /** The heading, 开始 and the status line. */
  const head = (setup: ComponentDemoSetup): Head => {
    const root = element('header', 'dk-head');
    const start = element('button', 'dk-button dk-start', '开始');
    start.type = 'button';
    const status = element('span', 'dk-status', '按「开始」准备声音和字体，再画出组件');
    const row = element('div', 'dk-row');
    row.append(start, status);
    root.append(element('h1', 'dk-title', setup.title), element('p', 'dk-about', setup.about), row);
    return { root, start, status };
  };

  /** 开始: prepares, draws the component on every stage and lets the buttons be pressed. */
  const begin = (
    setup: ComponentDemoSetup,
    top: Head,
    hosts: HTMLElement[],
    controls: HTMLButtonElement[],
  ): void => {
    top.start.disabled = true;
    prepare(setup, top.status)
      .then(() => {
        hosts.forEach((host, index) => {
          draw(setup, host, STAGES[index]?.label ?? '');
        });
        for (const control of controls) control.disabled = false;
      })
      .catch((error: unknown) => {
        failed(`开始：${shown(error)}`);
      })
      .finally(settle);
  };

  const show = (setup: ComponentDemoSetup): void => {
    document.body.classList.add('dk-page');
    const top = head(setup);
    const box = element('div', 'dk-box dk-stage');
    const room = setup.component === undefined ? null : stages(setup.place ?? 'center');
    const controls = buttons(setup, box);
    const bar = element('div', 'dk-row dk-commands');
    bar.append(...controls);
    log.className = 'dk-log';
    log.setAttribute('aria-label', '事件');
    document.body.append(
      top.root,
      bar,
      room?.root ?? box,
      element('h2', 'dk-subtitle', '事件'),
      log,
    );
    top.start.addEventListener('click', () => {
      begin(setup, top, room?.hosts ?? [], controls);
    });
  };

  globalThis.ComponentDemo = {
    errors,
    ready,
    show,
    log: write,
  };
  LessonComponents.register('demo-kit', {});
}
