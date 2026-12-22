import { page, userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { nextFrames } from '../../../../../../testing/pointer';
import {
  expectToolAtEverySize,
  part,
  pause,
  press,
  useTeachTools,
} from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  eventNames,
  removeStages,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../teach-paper/teach-paper';
import './choice';

const OPTIONS = [
  { id: 'a', parts: [{ text: '两个升号' }, { term: 'two sharps' }] },
  { id: 'b', parts: [{ text: '三个升号' }] },
  { id: 'c', parts: [{ term: 'Allegro' }] },
  { id: 'd', parts: [{ text: '一个降号' }] },
];

const LIST = {
  shape: 'list',
  tag: '(a)',
  prompt: [{ text: '选出' }, { term: 'A major' }, { text: '的调号' }],
  options: OPTIONS,
};

/** Eight options, too many to stand in a low room. */
const MANY = {
  ...LIST,
  options: [...OPTIONS, ...OPTIONS.map((one) => ({ ...one, id: `${one.id}2` }))],
};

const STAVES = {
  options: [
    { id: 'key', parts: [{ abc: 'K:C clef=treble\n^f ^c', signs: true }], name: '升 F、升 C' },
    { id: 'time', parts: [{ abc: 'M:3/4\nK:C\nx' }], name: '四三拍' },
    { id: 'notes', parts: [{ abc: 'K:D\nD F A d' }], name: '四个音' },
  ],
};

const MARKS = { shape: 'marks', boxes: 3, labels: { '0': '调号' } };

const picked = (value: string) => ({ item: null, value });

function tiles(host: HTMLElement): HTMLElement[] {
  return [...host.querySelectorAll<HTMLElement>('.tl-ch-opt')];
}

function boxes(host: HTMLElement): HTMLElement[] {
  return [...host.querySelectorAll<HTMLElement>('.tl-ch-mark')];
}

function labels(targets: readonly HTMLElement[]): Array<string | null> {
  return targets.map((target) => target.getAttribute('aria-label'));
}

/**
 * The piano the choice sounds notes on: the real one when a test file
 * before this one loaded it, else one that plays nothing. The piano's
 * script starts on the sound's as it runs, and the bundler may run a
 * module that several test files share before another, so this file does
 * not import it.
 */
function usePiano(): void {
  if ('Piano' in globalThis) return;
  Reflect.set(globalThis, 'Piano', { play: () => ({ stop: () => undefined }) });
}

/** A choice drawn at once in a state, nothing moving, for a screenshot. */
function drawnIn(input: unknown, state: unknown) {
  const shown = drawControl('choice', input, 'top');
  shown.instance.setState(state);
  return shown;
}

beforeAll(async () => {
  usePiano();
  await useTeachTools('teach/choice/choice.css');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await removeStages();
});

describe('choice', () => {
  it('ticks one option at a time, gives each pick, and takes no tick on a struck option', async () => {
    const control = drawControl('choice', LIST, 'top');

    expect(page.getByRole('radiogroup', { name: '选出A major的调号' }).element()).toBeDefined();
    await userEvent.click(page.getByRole('radio', { name: '三个升号' }));
    await userEvent.click(page.getByRole('radio', { name: 'Allegro' }));
    await userEvent.click(page.getByRole('radio', { name: 'Allegro' }));
    await control.instance.call('strike', ['d', 'zz'], { hurry: true });
    press(page.getByRole('radio', { name: '一个降号，已排除' }).element());

    expect(control.events).toEqual([
      { name: 'answer.given', item: null, value: 'b' },
      { name: 'answer.given', item: null, value: 'c' },
      { name: 'answer.taken', item: null, value: 'c' },
    ]);
    const all = tiles(control.host);
    expect(all.map((tile) => tile.getAttribute('aria-checked'))).toEqual([
      'false',
      'false',
      'false',
      'false',
    ]);
    expect(all.at(3)?.getAttribute('aria-disabled')).toBe('true');
    expect(control.instance.getState()).toMatchObject({ selected: [], struck: ['d'] });
  });

  it('lets several be picked when the question asks for several, the oldest giving way', async () => {
    const control = drawControl('choice', { ...LIST, pick: 2 }, 'top');

    for (const name of ['三个升号', 'Allegro', '一个降号']) {
      await userEvent.click(page.getByRole('checkbox', { name }));
    }

    expect(control.instance.getState()).toMatchObject({ selected: ['c', 'd'] });
  });

  it('moves along the options with the arrow keys and ticks with Enter and the space bar', async () => {
    const control = drawControl('choice', LIST, 'top');
    const all = tiles(control.host);
    all.at(0)?.focus();

    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(all.at(1));
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft} ');

    expect(document.activeElement).toBe(all.at(0));
    expect(all.map((tile) => tile.tabIndex)).toEqual([0, -1, -1, -1]);
    expect(control.instance.getState()).toMatchObject({ selected: ['a'] });
  });

  it('turns a box tick, cross and empty, and gives a mark only once it has stood 0.9 s in a lecture', async () => {
    const control = drawLectureControl('choice', MARKS, 'top');
    const first = boxes(control.host).at(0);
    if (first === undefined) throw new Error('No box');

    await userEvent.click(first);
    expect(first.getAttribute('aria-label')).toBe('调号：第 1 个框：打勾');
    await userEvent.click(first);
    expect(first.getAttribute('aria-label')).toBe('调号：第 1 个框：打叉');
    await pause(400);
    expect(control.events).toEqual([]);
    await pause(700);
    expect(control.events).toEqual([{ name: 'answer.given', item: 0, value: 'cross' }]);
    await userEvent.click(first);

    expect(first.getAttribute('aria-label')).toBe('调号：第 1 个框：空');
    expect(control.events.at(-1)).toEqual({ name: 'answer.taken', item: 0, value: null });
  });

  it('gives a box’s mark at once in a practice', async () => {
    const control = drawControl('choice', MARKS, 'top');
    const second = boxes(control.host).at(1);
    if (second === undefined) throw new Error('No box');

    await userEvent.click(second);

    expect(control.events).toEqual([{ name: 'answer.given', item: 1, value: 'tick' }]);
  });

  it('demonstrates a pick in a lecture, marks it right or wrong, and clears it for another try', async () => {
    const control = drawLectureControl('choice', LIST, 'top');
    const second = tiles(control.host).at(1);

    await control.instance.call('answer.demo', picked('b'));
    control.instance.call('answer.check', picked('b'), { hurry: true }, false);
    expect(second?.classList.contains('tl-ch-wrong')).toBe(true);
    expect(second?.querySelector('.tl-seal-wrong')).not.toBeNull();
    expect(second?.getAttribute('aria-label')).toBe('三个升号，错');
    control.instance.call('answer.check', picked('b'), { hurry: true }, true);
    expect(second?.getAttribute('aria-label')).toBe('三个升号，对');
    control.instance.call('answer.check', picked('b'), { hurry: true });
    expect(second?.querySelector('.tl-seal')).toBeNull();
    control.instance.call('answer.check', picked('b'), { hurry: true }, false);
    control.instance.call('answer.clear', picked('b'));

    expect(control.instance.getState()).toMatchObject({ selected: [], checks: {} });
    expect(control.events).toEqual([]);
  });

  it('locks what was handed in, marks it in a practice and shows the right option', async () => {
    const control = drawControl('choice', LIST, 'top');
    await userEvent.click(page.getByRole('radio', { name: '三个升号' }));
    control.instance.call('answer.lock', true);
    control.instance.call('answer.check', picked('b'), {}, false);
    control.instance.call('answer.reveal', picked('a'));
    control.instance.call('point.label', { a: 'A', b: 'B', zz: 'Z' });
    control.instance.call('strike', ['d'], { hurry: true });
    press(page.getByRole('radio', { name: 'Allegro' }).element());

    expect(labels(tiles(control.host))).toEqual([
      'A：两个升号 two sharps，对',
      'B：三个升号，错',
      'Allegro',
      '一个降号，已排除',
    ]);
    expect(control.instance.getState()).toMatchObject({ selected: ['b'], locked: true });
    expect(eventNames(control)).toEqual(['answer.given']);
    await expectNoAxeViolations(control.host);
    const state = control.instance.getState();
    await expectToolAtEverySize('choice-checked', () => drawnIn(LIST, state));
  });

  it('lights, spotlights and labels options, and clears what it pointed at', async () => {
    const control = drawControl('choice', LIST, 'top');
    const all = tiles(control.host);

    control.instance.call('point.highlight', ['c']);
    control.instance.call('point.spotlight', ['b', 'c']);
    control.instance.call('point.label', { b: 'B', c: 'C' });
    expect(all.map((tile) => tile.classList.contains('tl-lit'))).toEqual([
      false,
      false,
      true,
      false,
    ]);
    expect(all.map((tile) => tile.classList.contains('tl-dim'))).toEqual([
      true,
      false,
      false,
      true,
    ]);
    const state = control.instance.getState();
    control.instance.call('point.clear');
    expect(control.host.querySelectorAll('.tl-lit, .tl-dim')).toHaveLength(0);
    expect(control.instance.call('answer.focus', 'b')).toBeUndefined();
    await expectToolAtEverySize('choice-pointed', () => drawnIn(LIST, state));
  });

  it('draws staves, a time signature and a key signature sign by sign, and sounds notes in a lecture only', async () => {
    const voice = { stop: vi.fn() };
    const play = vi.spyOn(Piano, 'play').mockReturnValue(voice);
    const control = drawLectureControl('choice', STAVES, 'top');
    const signs = part(control.host, '.tl-ch-signs');

    expect(control.host.querySelectorAll('.tl-ch-staff svg')).toHaveLength(3);
    expect(control.host.querySelector('.tl-ch-tall')).not.toBeNull();
    expect(signs.querySelector('.abcjs-notehead')).toBeNull();
    expect(signs.querySelector('path')).not.toBeNull();
    await userEvent.click(page.getByRole('radio', { name: '四个音' }));
    await userEvent.click(page.getByRole('radio', { name: '升 F、升 C' }));
    control.instance.stop();

    expect(play.mock.calls.map((call) => call[0])).toEqual([62, 66, 69, 74]);
    expect(voice.stop).toHaveBeenCalledTimes(4);
    const practice = drawControl('choice', STAVES, 'top');
    await userEvent.click(part(practice.host, '[data-key="notes"]'));
    expect(play).toHaveBeenCalledTimes(4);
    expect(practice.events).toEqual([{ name: 'answer.given', item: null, value: 'notes' }]);
    await expectToolAtEverySize('choice-staves', () => drawControl('choice', STAVES, 'top'));
  });

  it('stands its options in one sliding row when the room is too low, the option in question in the middle', () => {
    const control = drawControl('choice', MANY, 'top');
    const root = part(control.host, '.tl-ch');
    const row = part(control.host, '.tl-ch-opts');

    expect(control.instance.fit({ width: 360, height: 80 })).toBeNull();
    expect(root.classList.contains('tl-ch-row')).toBe(true);
    control.instance.call('point.spotlight', ['c2']);
    const slid = row.style.transform;
    expect(slid).toMatch(/^translateX\(-\d/);

    const box = root.getBoundingClientRect();
    const y = box.top + box.height / 2;
    const at = (type: string, x: number) =>
      new PointerEvent(type, { bubbles: true, pointerId: 3, clientX: x, clientY: y });
    root.dispatchEvent(at('pointerdown', box.left + 320));
    root.dispatchEvent(at('pointermove', box.left + 240));
    root.dispatchEvent(at('pointermove', box.left + 20));
    expect(row.classList.contains('tl-ch-drag')).toBe(true);
    root.dispatchEvent(at('pointerup', box.left + 20));
    expect(row.classList.contains('tl-ch-drag')).toBe(false);
    expect(row.style.transform).not.toBe(slid);
    root.dispatchEvent(at('pointerdown', box.left + 200));
    root.dispatchEvent(at('pointercancel', box.left + 200));
    expect(control.events).toEqual([]);

    const rect = control.instance.call('positions.rect', 'c2') as TeachRect | null;
    expect(rect?.width).toBeGreaterThan(0);
    expect(control.instance.call('positions.rect', 'zz')).toEqual(
      expect.objectContaining({ width: box.width }),
    );
    control.instance.fit(null);
    expect(root.classList.contains('tl-ch-row')).toBe(false);
    expect(row.style.transform).toBe('');
  });

  it('keeps its state, shows the right mark under a box, and knows no other command', async () => {
    const first = drawControl('choice', MARKS, 'top');
    const box = boxes(first.host).at(0);
    if (box === undefined) throw new Error('No box');
    await userEvent.click(box);
    first.instance.call('answer.check', { item: 0, value: 'tick' }, {}, true);
    first.instance.call('answer.reveal', { item: 1, value: 'cross' });
    first.instance.call('answer.demo', { item: 2, value: 'cross' }, { hurry: true });
    const state = first.instance.getState();

    const second = drawnIn(MARKS, state);
    await nextFrames();

    expect(second.instance.getState()).toEqual(state);
    expect(labels(boxes(second.host))).toEqual([
      '调号：第 1 个框：打勾，对',
      '第 2 个框：空，答案是打叉',
      '第 3 个框：打叉',
    ]);
    second.instance.call('answer.clear', { item: 0 });
    expect(second.instance.getState()).toMatchObject({ values: [null, null, 'cross'] });
    second.instance.call('answer.clear', { item: null });
    expect(second.instance.getState()).toMatchObject({ values: [null, null, null] });
    expect(eventNames(first)).toEqual(['answer.given']);
    expect(() => second.instance.call('play')).toThrow('choice: play');
    await expectNoAxeViolations(first.host);
    await expectToolAtEverySize('choice-marks', () => drawnIn(MARKS, state));
  });
});
