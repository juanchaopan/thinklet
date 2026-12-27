import { useFixedClock } from '../../../../../../testing/clock';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import {
  expectToolAtEverySize,
  part,
  pause,
  press,
  useTeachTools,
  type Drawn,
} from '../../../../../../testing/teach-tools';
import { lessonComponents } from '../../../engine/registry';
import {
  controlStage,
  drawControl,
  drawLectureControl,
  eventNames,
  removeStages,
  type DrawnControl,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../../stage/stage-glass/stage-glass';
import '../teach-paper/teach-paper';
import './conclusion-stack';

const PART = 'parts.0.conclusions';
const UNIT = `${PART}.unit`;
const COUNT = `${PART}.count`;
const GROUP = `${PART}.group`;
/** The answer of a point of the part, built on what the whole part worked out. */
const ANSWER = 'parts.0.points.1.conclusions.answer';

const INPUT = {
  items: {
    [UNIT]: { parts: [{ text: '按八分音符数' }] },
    [COUNT]: { parts: [{ text: '一小节有 6 个八分音符' }] },
    [GROUP]: { parts: [{ text: '三个一组' }, { op: '→' }, { text: '复拍子' }] },
    [ANSWER]: {
      parts: [{ abc: 'M:6/8\nx' }, { op: '=' }, { term: 'six-eight' }, { gloss: 'compound' }],
      from: ['count', 'group'],
      final: true,
    },
  },
};

/** Where the answer is reached on screen, the place it flies from: low on every stage. */
const FROM = { left: 60, top: 560, width: 200, height: 80 };

function slip(host: HTMLElement, id: string): HTMLElement {
  return part(host, `.tl-cs-slip[data-id="${id}"]`);
}

function root(host: HTMLElement): HTMLElement {
  return part(host, '.tl-cs');
}

/** The board in a lecture with some conclusions up and maybe a blank, drawn at once. */
function board(order: readonly string[], pending: string | null = null): DrawnControl {
  const control = drawLectureControl('conclusion-stack', INPUT, 'top');
  control.instance.setState({ order, pending });
  return control;
}

/** The board given a narrow tall view, as a lecture's side column gives it. */
function column(order: readonly string[], pending: string | null, height: number): DrawnControl {
  const control = board(order, pending);
  control.instance.fit({ width: 240, height });
  return control;
}

/** The middle of an element on screen. */
function middle(element: Element): { x: number; y: number } {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/**
 * The answer pushed from below into its blank, its flight moved on frame by
 * frame to a moment and held there: animation frames and the clock they
 * read are faked while it flies.
 */
function inFlight(milliseconds: number): DrawnControl {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  try {
    const control = board([UNIT, COUNT, GROUP], ANSWER);
    void control.instance.call('conclude.push', undefined, { ref: ANSWER, from: FROM });
    vi.advanceTimersByTime(milliseconds);
    return control;
  } finally {
    vi.useRealTimers();
    useFixedClock();
  }
}

beforeAll(async () => {
  await useTeachTools(
    'stage/stage-glass/stage-glass.css',
    'teach/conclusion-stack/conclusion-stack.css',
  );
});

afterEach(async () => {
  await removeStages();
});

describe('conclusion-stack', () => {
  it('shows nothing until a conclusion is expected, then its blank, then fills it', async () => {
    const { host, instance } = drawLectureControl('conclusion-stack', INPUT, 'top');

    expect(root(host).hidden).toBe(true);
    expect(instance.call('positions.rect', UNIT)).toBeNull();
    instance.call('conclude.expect', undefined, { ref: UNIT, hurry: true });
    expect(root(host).hidden).toBe(false);
    expect(slip(host, UNIT).classList.contains('tl-cs-pending')).toBe(true);
    expect(slip(host, UNIT).getAttribute('aria-label')).toBe('第 1 步：还没得出');
    expect(instance.getState()).toEqual({ order: [], pending: UNIT });

    expect(instance.call('conclude.push', undefined, { ref: UNIT, hurry: true })).toBeUndefined();
    expect(slip(host, UNIT).classList.contains('tl-cs-pending')).toBe(false);
    expect(slip(host, UNIT).getAttribute('aria-label')).toBe('第 1 步：按八分音符数');
    expect(instance.getState()).toEqual({ order: [UNIT], pending: null });
    expect(instance.call('conclude.push', undefined, { ref: UNIT })).toBeUndefined();
    await expectNoAxeViolations(host);
  });

  it('builds a conclusion on others by key, from its own group or the part’s', () => {
    const { host } = board([UNIT, COUNT, GROUP, ANSWER]);

    const rings = [...slip(host, ANSWER).querySelectorAll('.tl-cs-ref')];
    expect(rings.map((ring) => ring.textContent)).toEqual(['2', '3']);
    expect(slip(host, ANSWER).querySelector('.tl-cs-seal')).not.toBeNull();
    expect(slip(host, ANSWER).getAttribute('aria-label')).toBe(
      '答案，由第 2、3 步得出：♪ 等于 six-eight compound',
    );
    const lines = [...host.querySelectorAll<SVGPathElement>('.tl-cs-links path')];
    expect(lines.map((line) => line.dataset['from'])).toEqual([COUNT, GROUP]);
  });

  it('clears when the part changes, and drops a blank for a conclusion already up', () => {
    const { host, instance } = board([UNIT, COUNT], GROUP);

    instance.call('conclude.expect', undefined, { ref: COUNT, hurry: true });
    expect(instance.getState()).toEqual({ order: [UNIT, COUNT], pending: GROUP });
    instance.call('conclude.expect', undefined, { ref: ANSWER, hurry: true });
    expect(instance.getState()).toEqual({ order: [UNIT, COUNT], pending: ANSWER });
    expect(host.querySelector(`.tl-cs-slip[data-id="${GROUP}"]`)).toBeNull();
    instance.call('conclude.set', []);
    expect(root(host).hidden).toBe(true);
    expect(instance.getState()).toEqual({ order: [], pending: null });
    expect(() => instance.call('answer.check')).toThrow('conclusion-stack: answer.check');
  });

  it('sends go.origin for a tapped conclusion in a lecture, and only turns to the blank', async () => {
    const control = column([UNIT, COUNT], GROUP, 420);
    const { host } = control;
    const enter = () => {
      part(host, '.tl-cs-view').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
    };
    const back = { name: 'go.origin', ref: UNIT };

    press(slip(host, UNIT));
    expect(control.events).toEqual([back]);
    await pause(700);
    enter();
    expect(control.events).toEqual([back, back]);
    press(slip(host, GROUP));
    await pause(700);
    enter();
    expect(control.events).toEqual([back, back]);
    expect(slip(host, GROUP).classList.contains('tl-cs-focus')).toBe(true);
  });

  it('sends nothing for a tap in a practice', () => {
    const control = drawControl('conclusion-stack', INPUT, 'top');
    control.instance.setState({ order: [UNIT], pending: null });

    press(slip(control.host, UNIT));
    expect(eventNames(control)).toEqual([]);
  });

  it('is as long as its conclusions in a view they fit, and a wheel in one they do not', async () => {
    const control = column([UNIT, COUNT], GROUP, 420);
    const shown = root(control.host);

    expect(shown.classList.contains('tl-cs-list')).toBe(true);
    expect(shown.classList.contains('tl-cs-y')).toBe(true);
    expect(shown.style.width).toBe('240px');
    expect(Number.parseFloat(shown.style.height)).toBeLessThan(420);
    control.instance.fit({ width: 240, height: 150 });
    expect(shown.classList.contains('tl-cs-list')).toBe(false);
    expect(shown.style.height).toBe('150px');
    control.instance.fit(null);
    expect(shown.classList.contains('tl-cs-own')).toBe(false);
    expect(shown.classList.contains('tl-cs-x')).toBe(true);
    await expectToolAtEverySize('conclusion-stack-list', () => column([UNIT, COUNT], GROUP, 420));
  });

  it('turns sideways covering a wide row, the answer in focus with lines to what it is built on', async () => {
    const { host } = board([UNIT, COUNT, GROUP, ANSWER]);

    expect(slip(host, ANSWER).classList.contains('tl-cs-focus')).toBe(true);
    expect(Number(slip(host, UNIT).style.opacity)).toBeLessThan(1);
    await expectToolAtEverySize('conclusion-stack-wheel', () =>
      board([UNIT, COUNT, GROUP, ANSWER]),
    );
  });

  it('lights, spotlights, covers and uncovers conclusions, and tells where one stands', async () => {
    const { host, instance } = column([UNIT, COUNT, GROUP, ANSWER], null, 240);

    instance.call('point.highlight', [COUNT, 'nothing']);
    expect(slip(host, COUNT).classList.contains('tl-lit')).toBe(true);
    instance.call('point.spotlight', [ANSWER]);
    expect(Number(slip(host, UNIT).style.opacity)).toBeLessThan(0.4);
    instance.call('mask.hide', [ANSWER]);
    expect(slip(host, ANSWER).querySelector('.tl-cover .tl-q')).not.toBeNull();
    expect(slip(host, ANSWER).getAttribute('aria-label')).toContain('还遮着');
    const rect = instance.call('positions.rect', ANSWER) as TeachRect | null;
    expect(rect?.width).toBeGreaterThan(0);

    const masked = () => {
      const shown = column([UNIT, COUNT, GROUP, ANSWER], null, 240);
      shown.instance.call('point.highlight', [COUNT]);
      shown.instance.call('mask.hide', [ANSWER]);
      return shown;
    };
    await expectToolAtEverySize('conclusion-stack-masked', masked);

    await instance.call('mask.reveal', [ANSWER]);
    instance.call('point.clear');
    expect(slip(host, ANSWER).querySelector('.tl-cover')).toBeNull();
    expect(Number(slip(host, UNIT).style.opacity)).toBeGreaterThan(0.4);
  });

  it('flies a conclusion from where it was reached into its dashed blank', async () => {
    const from = { x: FROM.left + FROM.width / 2, y: FROM.top + FROM.height / 2 };
    const start = inFlight(0);
    const flyer = part(start.host, '.tl-cs-flyer');
    expect(slip(start.host, ANSWER).classList.contains('tl-cs-pending')).toBe(true);
    expect(Number(flyer.style.opacity)).toBe(0);
    await removeStages();

    const half = inFlight(400);
    const target = middle(slip(half.host, ANSWER));
    const halfway = middle(part(half.host, '.tl-cs-flyer'));
    expect(Number(part(half.host, '.tl-cs-flyer').style.opacity)).toBe(1);
    expect(Math.hypot(halfway.x - target.x, halfway.y - target.y)).toBeLessThan(
      Math.hypot(from.x - target.x, from.y - target.y),
    );
    expect(slip(half.host, ANSWER).classList.contains('tl-cs-pending')).toBe(true);
    await removeStages();

    const landed = inFlight(900);
    expect(landed.host.querySelector('.tl-cs-flyer')).toBeNull();
    expect(slip(landed.host, ANSWER).classList.contains('tl-cs-pending')).toBe(false);
    await expectToolAtEverySize('conclusion-stack-flight', (): Drawn => inFlight(400));
  });

  it('flies in the stage’s flight layer when the stage has one, and lands in it', () => {
    const layer = controlStage();
    const align = vi.fn();
    const drop = vi.fn();
    const lift = vi.fn((element: HTMLElement) => {
      layer.append(element);
      return { align, drop };
    });
    const create = lessonComponents.get('conclusion-stack')?.create;
    const host = document.createElement('div');
    host.style.cssText = 'position: absolute; top: 16px; left: 16px; right: 16px';
    layer.append(host);
    const instance = create?.(host, INPUT, { mode: 'lecture', lift });
    instance?.setState({ order: [UNIT], pending: COUNT });

    void instance?.call('conclude.push', undefined, { ref: COUNT, from: [null, FROM] });
    expect(lift).toHaveBeenCalledOnce();
    expect(layer.querySelector(':scope > .tl-cs-air .tl-cs-flyer')).not.toBeNull();
    instance?.stop();
    expect(drop).toHaveBeenCalledOnce();
    expect(slip(host, COUNT).classList.contains('tl-cs-pending')).toBe(false);
  });

  it('renders { tex } parts and inline $...$ text on the dark glass panel and measures their height', async () => {
    await lessonComponents.load(['katex']);
    const mathInput = {
      items: {
        'steps.frac': {
          parts: [
            { text: '令 $a = 2$，得 ' },
            { tex: String.raw`\frac{a + 4}{3}` },
            { op: '=' },
            { tex: '2' },
          ],
          final: true,
        },
      },
    };
    const control = drawLectureControl('conclusion-stack', mathInput, 'top');
    control.instance.setState({ order: ['steps.frac'], pending: null });
    control.instance.fit({ width: 260, height: 260 });

    const rendered = slip(control.host, 'steps.frac');
    expect(rendered.querySelectorAll('.katex')).toHaveLength(3);
    expect(rendered.querySelectorAll('.tl-cs-tex')).toHaveLength(2);
    expect(rendered.offsetHeight).toBeGreaterThanOrEqual(56);
    await expectNoAxeViolations(control.host);
  });
});
