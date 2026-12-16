import { page, userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import {
  expectToolAtEverySize,
  part,
  pause,
  useTeachTools,
} from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  eventNames,
  removeStages,
  type DrawnControl,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../teach-paper/teach-paper';
import './fill';

const SENTENCE = {
  shape: 'line',
  tag: '(b)',
  prompt: [
    { text: '这一段的拍号是' },
    {
      stack: [
        { id: 'top', size: 2 },
        { id: 'bottom', size: 2 },
      ],
    },
    { text: '，每小节有' },
    { field: { id: 'beats', size: 2, name: '拍数' } },
    { text: '拍。' },
  ],
};

const CHORDS = {
  shape: 'row',
  prompt: [{ text: '在每个框里写出和弦' }],
  fields: [
    { id: '1', whole: true },
    { id: '2', whole: true },
    { id: '3', whole: true },
  ],
  keys: ['I', 'II', 'IV', 'V'],
};

/** Two sentences, each with a box, for a room too low for both. */
const TWO = {
  prompt: [
    { text: 'The first bar has ' },
    { field: { id: 'one', size: 1 } },
    { text: ' beats. 第二小节有' },
    { field: { id: 'two', size: 1 } },
    { text: '拍。' },
  ],
};

/** The time signature answered 3/4 with two beats, handed in and judged, the right number of beats shown. */
const CHECKED = {
  values: { top: '3', bottom: '4', beats: '2' },
  checks: { top: true, bottom: true, beats: false },
  shown: { beats: '3' },
  labels: { beats: 'B' },
  locked: true,
};

/** Three chords handed in, the second judged wrong and the right one shown under it. */
const CHORDS_CHECKED = {
  values: { '1': 'IV', '2': 'I', '3': 'V' },
  checks: { '1': true, '2': false },
  shown: { '2': 'II' },
  locked: true,
};

/** The beats lit, a letter on the time signature's top box and on the beats. */
const POINTED = { highlight: ['beats'], labels: { top: 'A', beats: 'B' } };

const key = (name: string) => page.getByRole('button', { name, exact: true });

function box(host: HTMLElement, id: string): HTMLElement {
  return part(host, `.tl-fi-field[data-key="${id}"]`);
}

/** The ink standing in a box, leaving out what is fading away. */
function written(host: HTMLElement, id: string): string {
  const tokens = box(host, id).querySelectorAll('.tl-fi-tok:not(.tl-fi-erase)');
  return [...tokens].map((token) => token.textContent).join('');
}

/** A fill-in drawn at once in a state, nothing moving, for a screenshot. */
function drawnIn(input: unknown, state: unknown): DrawnControl {
  const shown = drawControl('fill', input, 'top');
  shown.instance.setState(state);
  return shown;
}

beforeAll(async () => {
  await useTeachTools('teach/fill/fill.css');
});

afterEach(async () => {
  await removeStages();
});

describe('fill', () => {
  it('writes with the keys 0–9 and deletes with backspace, giving a box once it is full in a lecture', async () => {
    const control = drawLectureControl('fill', SENTENCE, 'top');
    const { host } = control;

    await userEvent.click(key('3'));
    expect(box(host, 'top').getAttribute('aria-label')).toBe('第 1 格：3');
    expect(control.events).toEqual([]);
    await userEvent.click(key('4'));
    expect(control.events).toEqual([{ name: 'answer.given', item: 'top', value: '34' }]);
    expect(box(host, 'bottom').classList.contains('tl-fi-cur')).toBe(true);
    await userEvent.click(key('退格'));
    expect(box(host, 'top').classList.contains('tl-fi-cur')).toBe(true);
    await userEvent.click(key('退格'));
    expect(written(host, 'top')).toBe('3');
    await userEvent.click(key('下一格'));
    await userEvent.click(key('0'));

    expect(written(host, 'bottom')).toBe('0');
    expect(control.events).toHaveLength(1);
    expect(control.instance.getState()).toMatchObject({
      values: { top: '3', bottom: '0', beats: '' },
    });
  });

  it('gives what stands in a box whenever it changes in a practice, and takes it back once emptied', async () => {
    const control = drawControl('fill', SENTENCE, 'top');

    await userEvent.click(key('4'));
    await userEvent.click(key('退格'));
    await userEvent.click(key('退格'));

    expect(control.events).toEqual([
      { name: 'answer.given', item: 'top', value: '4' },
      { name: 'answer.taken', item: 'top', value: null },
    ]);
  });

  it('fills one box with one key of I, II, IV and V, and a full box takes no more', async () => {
    const control = drawLectureControl('fill', CHORDS, 'top');

    for (const name of ['V', 'IV', 'II', 'I']) await userEvent.click(key(name));

    expect(eventNames(control)).toEqual(['answer.given', 'answer.given', 'answer.given']);
    expect(control.events.map((event) => event['value'])).toEqual(['V', 'IV', 'II']);
    expect(box(control.host, '3').classList.contains('tl-fi-full')).toBe(true);
    expect(page.getByRole('group', { name: '在每个框里写出和弦' }).element()).toBeDefined();
  });

  it('takes the digits, backspace, Enter and the arrows from a keyboard', async () => {
    const control = drawLectureControl('fill', SENTENCE, 'top');
    const { host } = control;
    box(host, 'top').focus();

    await userEvent.keyboard('12');
    expect(document.activeElement).toBe(box(host, 'bottom'));
    await userEvent.keyboard('x{ArrowLeft}');
    expect(document.activeElement).toBe(box(host, 'top'));
    await userEvent.keyboard('{Backspace}{Enter}');
    expect(box(host, 'bottom').classList.contains('tl-fi-cur')).toBe(true);
    await userEvent.keyboard('{ArrowRight}{ArrowRight}9');

    expect(control.instance.getState()).toMatchObject({
      values: { top: '1', bottom: '', beats: '9' },
    });
    expect(control.events).toEqual([{ name: 'answer.given', item: 'top', value: '12' }]);
  });

  it('writes a chord typed on a keyboard, I then V as IV, and gives a label that may grow once it has stood', async () => {
    const control = drawLectureControl('fill', CHORDS, 'top');
    const { host } = control;
    box(host, '1').focus();

    await userEvent.keyboard('i');
    expect(written(host, '1')).toBe('I');
    expect(control.events).toEqual([]);
    await userEvent.keyboard('v');
    expect(written(host, '1')).toBe('IV');
    expect(document.activeElement).toBe(box(host, '2'));
    await userEvent.keyboard('vi');
    await pause(1100);

    expect(control.events).toEqual([
      { name: 'answer.given', item: '1', value: 'IV' },
      { name: 'answer.given', item: '2', value: 'V' },
      { name: 'answer.given', item: '3', value: 'I' },
    ]);
  });

  it('gives a waiting chord at once when the child goes on to the next box', async () => {
    const control = drawLectureControl('fill', { ...CHORDS, keys: ['i', 'ii', 'v'] }, 'top');
    box(control.host, '1').focus();

    await userEvent.keyboard('I');
    expect(control.events).toEqual([]);
    await userEvent.keyboard('{Enter}');

    expect(control.events).toEqual([{ name: 'answer.given', item: '1', value: 'i' }]);
  });

  it('demonstrates an answer key by key in a lecture, marks it and clears it for another try', async () => {
    const control = drawLectureControl('fill', SENTENCE, 'top');
    const { host } = control;

    await control.instance.call('answer.demo', { item: 'beats', value: '3' });
    expect(written(host, 'beats')).toBe('3');
    control.instance.call('answer.check', { item: 'beats', value: '3' }, {}, false);
    expect(box(host, 'beats').classList.contains('tl-fi-wrong')).toBe(true);
    control.instance.call('answer.check', { item: 'beats', value: '3' }, {});
    expect(box(host, 'beats').querySelector('.tl-seal')).toBeNull();
    control.instance.call('answer.clear', { item: 'beats' });

    expect(written(host, 'beats')).toBe('');
    expect(box(host, 'beats').classList.contains('tl-fi-cur')).toBe(true);
    expect(control.events).toEqual([]);
  });

  it('locks what was handed in, marks it in a practice and writes the right answer beside a box', async () => {
    const control = drawControl('fill', SENTENCE, 'top');
    const { host, instance } = control;
    instance.setState({ values: CHECKED.values });
    instance.call('answer.lock', true);
    instance.call('answer.check', { item: 'top', value: '3' }, {}, true);
    instance.call('answer.check', { item: 'bottom', value: '4' }, {}, true);
    instance.call('answer.check', { item: 'beats', value: '2' }, {}, false);
    instance.call('answer.reveal', { item: 'beats', value: '3' });
    instance.call('point.label', { beats: 'B', zz: 'Z' }, { hurry: true });
    box(host, 'top').focus();
    await userEvent.keyboard('5');

    expect(box(host, 'beats').getAttribute('aria-label')).toBe('B：拍数：2，错，答案是 3');
    expect(part(host, '.tl-fi-padwrap').getAttribute('aria-hidden')).toBe('true');
    expect(written(host, 'top')).toBe('3');
    expect(instance.getState()).toMatchObject(CHECKED);
    expect(eventNames(control)).toEqual([]);
    await expectNoAxeViolations(host);
    instance.call('answer.lock', false);
    expect(part(host, '.tl-fi-padwrap').getAttribute('aria-hidden')).toBe('false');
    await expectToolAtEverySize('fill-checked', () => drawnIn(SENTENCE, CHECKED));
  });

  it('writes the right chord under its box in a row under a score', async () => {
    const control = drawnIn(CHORDS, CHORDS_CHECKED);

    expect(part(box(control.host, '2'), '.tl-fi-shown').textContent).toBe('II');
    expect(part(control.host, '.tl-fi-strip').classList.contains('tl-fi-shows')).toBe(true);
    await expectToolAtEverySize('fill-chords', () => drawnIn(CHORDS, CHORDS_CHECKED));
  });

  it('lights, spotlights and labels boxes, and tells where a box stands', async () => {
    const control = drawControl('fill', SENTENCE, 'top');
    const { host, instance } = control;

    instance.call('point.highlight', ['beats', 'zz']);
    instance.call('point.spotlight', ['top', 'bottom']);
    await instance.call('point.label', { top: 'A' });
    expect(box(host, 'beats').classList.contains('tl-lit')).toBe(true);
    expect(box(host, 'beats').classList.contains('tl-dim')).toBe(true);
    expect(box(host, 'top').getAttribute('aria-label')).toBe('A：第 1 格：空');
    instance.call('answer.focus', { item: 'beats' });
    expect(box(host, 'beats').classList.contains('tl-fi-cur')).toBe(true);
    instance.call('answer.focus', 'bottom');
    expect(box(host, 'bottom').classList.contains('tl-fi-cur')).toBe(true);
    instance.call('point.clear');
    expect(host.querySelectorAll('.tl-lit, .tl-dim')).toHaveLength(0);

    const rect = instance.call('positions.rect', 'beats') as TeachRect | null;
    expect(rect?.width).toBeGreaterThanOrEqual(48);
    expect(instance.call('positions.rect', 'zz')).not.toBeNull();
    expect(() => instance.call('strike', ['top'])).toThrow('fill: strike');
    await expectToolAtEverySize('fill-pointed', () => drawnIn(SENTENCE, POINTED));
  });

  it('makes its keys compact, then shows only the sentence with the current box, when the room is low', () => {
    const control = drawControl('fill', TWO, 'top');
    const root = part(control.host, '.tl-fi');
    const sentences = [...root.querySelectorAll<HTMLElement>('.tl-fi-sent')];
    const full = root.offsetHeight;

    expect(sentences).toHaveLength(2);
    control.instance.fit({ width: 340, height: full - 6 });
    expect(root.classList.contains('tl-fi-compact')).toBe(true);
    expect(sentences.map((one) => one.hidden)).toEqual([false, false]);
    control.instance.fit({ width: 340, height: 1 });
    expect(sentences.map((one) => one.hidden)).toEqual([false, true]);
    control.instance.call('answer.focus', 'two');
    expect(sentences.map((one) => one.hidden)).toEqual([true, false]);
    control.instance.fit(null);
    expect(root.classList.contains('tl-fi-compact')).toBe(false);
    expect(sentences.map((one) => one.hidden)).toEqual([false, false]);
  });

  it('shows a row under a score without its sentence when the room is low', () => {
    const control = drawControl('fill', CHORDS, 'top');
    const stem = part(control.host, '.tl-fi-stem');

    control.instance.fit({ width: 340, height: 1 });
    expect(stem.hidden).toBe(true);
    control.instance.fit(null);
    expect(stem.hidden).toBe(false);
  });

  it('moves along the keys with the arrow keys and presses with Enter', async () => {
    const control = drawControl('fill', SENTENCE, 'top');
    const first = key('1').element() as HTMLElement;
    first.focus();

    await userEvent.keyboard('{ArrowRight}{ArrowRight}{Enter}{ArrowLeft} ');

    expect(document.activeElement).toBe(key('2').element());
    expect(control.instance.getState()).toMatchObject({ values: { top: '32' } });
  });

  it('keeps its state and draws it again at once', async () => {
    const first = drawControl('fill', SENTENCE, 'top');
    await userEvent.click(key('7'));
    first.instance.call('answer.check', { item: 'top', value: '7' }, {}, true);
    const state = first.instance.getState();

    const second = drawnIn(SENTENCE, state);

    expect(second.instance.getState()).toEqual(state);
    expect(written(second.host, 'top')).toBe('7');
    expect(box(second.host, 'top').classList.contains('tl-fi-right')).toBe(true);
  });
});
