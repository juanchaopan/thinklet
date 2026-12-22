import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { spyPiano, usePiano } from '../../../../../../testing/piano';
import {
  expectToolAtEverySize,
  part,
  press,
  useTeachTools,
} from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  removeStages,
  type DrawnControl,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../../stage/stage-glass/stage-glass';
import '../../teach/teach-paper/teach-paper';
import './note-place';

/** A bass stave in A major (F♯, C♯, G♯) with E3 printed and one note to write after it. */
const INPUT = {
  tag: '(a)',
  clef: 'bass',
  key: 'A',
  columns: [{ given: 'E3' }, { id: 'a' }],
  name: '上方三度',
  range: ['C2', 'C4'],
};

/** A treble stave in C with three notes to write after a printed C4. */
const ROW = {
  clef: 'treble',
  key: 'C',
  columns: [
    { given: 'C4' },
    { id: 'x', under: '二度' },
    { id: 'y', under: '三度' },
    { id: 'z', under: '四度' },
  ],
};

/** Lines and spaces up from the bass stave's bottom line, G2. */
const E3 = 5;
const G3 = 7;
const A3 = 8;

/** F4, up from the treble stave's bottom line, E4. */
const F4 = 1;

/** Where a line or space of a column is on the screen. */
function at(
  control: DrawnControl,
  pos: number,
  item: string | null = null,
): { x: number; y: number } {
  const rect = control.instance.call('positions.rect', item) as TeachRect;
  const lines = [...control.host.querySelectorAll('.tl-np-drawing .abcjs-staff path')];
  const top = lines.at(0)?.getBoundingClientRect();
  const bottom = lines.at(-1)?.getBoundingClientRect();
  if (top === undefined || bottom === undefined) throw new Error('No stave drawn');
  const topY = top.top + top.height / 2;
  const bottomY = bottom.top + bottom.height / 2;
  return { x: rect.left + rect.width / 2, y: bottomY - (pos * (bottomY - topY)) / 8 };
}

function pointer(control: DrawnControl, type: string, where: { x: number; y: number }): void {
  part(control.host, '.tl-np-box').dispatchEvent(
    new PointerEvent(type, { bubbles: true, pointerId: 1, clientX: where.x, clientY: where.y }),
  );
}

/** Writes a note with a finger: pressed on a line or space and let go there. */
function write(control: DrawnControl, pos: number, item: string | null = null): void {
  pointer(control, 'pointerdown', at(control, pos, item));
  pointer(control, 'pointerup', at(control, pos, item));
}

function key(control: DrawnControl, name: string): HTMLElement {
  return part(control.host, `.tl-np-key[data-key="${name}"]`);
}

function notes(control: DrawnControl): unknown {
  return (control.instance.getState() as { notes: unknown }).notes;
}

/** The note place drawn at once in a state, nothing moving, for a screenshot. */
function drawnIn(input: unknown, state: unknown) {
  const shown = drawLectureControl('note-place', input, 'top');
  shown.instance.setState(state);
  return shown;
}

beforeAll(async () => {
  usePiano();
  await useTeachTools('stage/stage-glass/stage-glass.css', 'music/note-place/note-place.css');
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await removeStages();
});

describe('note place', () => {
  it('draws its stave with the printed note, its keys and what is written, for screen readers too', async () => {
    const control = drawLectureControl('note-place', INPUT, 'top');
    const { host } = control;

    expect(host.querySelectorAll('.tl-np-drawing .abcjs-note')).toHaveLength(1);
    expect(part(host, '.tl-np-tag').textContent).toBe('(a)');
    expect(part(host, '.tl-np-name').textContent).toBe('上方三度');
    expect(
      [...host.querySelectorAll('.tl-np-key')].map((one) => one.getAttribute('aria-label')),
    ).toEqual(['重降号', '降号', '还原号', '升号', '重升号', '擦掉这个音']);
    expect(part(host, '.tl-np-box').getAttribute('aria-label')).toMatch(
      /^低音谱号的谱，还没有写音。/,
    );
    write(control, A3);
    expect(part(host, '.tl-np-box').getAttribute('aria-label')).toMatch(
      /^低音谱号的谱，写的是 A3。/,
    );
    await expectNoAxeViolations(host);
  });

  it('in a lecture writes a note where the finger lets go, and gives it once it has stood still for 0.9 s', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const play = spyPiano();
    const control = drawLectureControl('note-place', INPUT, 'top');

    pointer(control, 'pointerdown', at(control, E3));
    pointer(control, 'pointermove', at(control, A3));
    pointer(control, 'pointerup', at(control, A3));
    expect(notes(control)).toEqual({ a: 'A3' });
    expect(play.mock.calls).toEqual([[57, 0, 0.9, 0.8]]);
    vi.advanceTimersByTime(800);
    write(control, G3);
    vi.advanceTimersByTime(800);
    expect(control.events).toEqual([]);
    vi.advanceTimersByTime(100);
    expect(control.events).toEqual([{ name: 'answer.given', item: null, value: 'G♯3' }]);
  });

  it('gives the note as it sounds in the key, so a sharp the key gives counts the same written or not', () => {
    const control = drawControl('note-place', INPUT, 'top');

    write(control, G3);
    press(key(control, 'acc:sharp'));
    press(key(control, 'acc:sharp'));
    press(key(control, 'acc:natural'));
    expect(control.events.map((event) => event['value'])).toEqual(['G♯3', 'G♯3', 'G♯3', 'G3']);
    expect(notes(control)).toEqual({ a: 'Gn3' });
    expect(key(control, 'acc:natural').getAttribute('aria-pressed')).toBe('true');
    expect(key(control, 'acc:sharp').getAttribute('aria-pressed')).toBe('false');
  });

  it('in a practice gives a note at once, sounds nothing, and takes it back when rubbed out', () => {
    const play = spyPiano();
    const control = drawControl('note-place', INPUT, 'top');

    write(control, A3);
    press(key(control, 'erase'));
    expect(control.events).toEqual([
      { name: 'answer.given', item: null, value: 'A3' },
      { name: 'answer.taken', item: null, value: null },
    ]);
    expect(notes(control)).toEqual({});
    expect(play).not.toHaveBeenCalled();
  });

  it('flashes the column when a key has no note to act on', () => {
    const control = drawControl('note-place', INPUT, 'top');

    press(key(control, 'acc:flat'));
    expect(control.host.querySelectorAll('.tl-np-flash')).toHaveLength(1);
    expect(control.events).toEqual([]);
  });

  it('writes with the keyboard: arrows move the note, #, b, n, x write accidentals, backspace rubs out', async () => {
    const control = drawControl('note-place', INPUT, 'top');
    part(control.host, '.tl-np-box').focus();

    await userEvent.keyboard('{ArrowUp}');
    expect(notes(control)).toEqual({ a: 'E3' });
    await userEvent.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}');
    expect(notes(control)).toEqual({ a: 'A3' });
    await userEvent.keyboard('b');
    expect(notes(control)).toEqual({ a: 'Ab3' });
    await userEvent.keyboard('b');
    expect(notes(control)).toEqual({ a: 'Abb3' });
    await userEvent.keyboard('x');
    expect(notes(control)).toEqual({ a: 'Ax3' });
    await userEvent.keyboard('{Backspace}');
    expect(notes(control)).toEqual({});
    expect(control.events.map((event) => event['value'])).toEqual([
      'E3',
      'F♯3',
      'G♯3',
      'A3',
      'A♭3',
      'A𝄫3',
      'A𝄪3',
      null,
    ]);
  });

  it('walks the columns, giving every column by its id including the first on both given and taken', async () => {
    const control = drawControl('note-place', ROW, 'top');
    part(control.host, '.tl-np-box').focus();

    await userEvent.keyboard('{ArrowUp}{ArrowRight}{ArrowUp}{ArrowUp}');
    control.instance.call('answer.focus', 'z');
    write(control, F4, 'z');
    control.instance.call('answer.focus', 'x');
    press(key(control, 'erase'));
    expect(control.events).toEqual([
      { name: 'answer.given', item: 'x', value: 'C4' },
      { name: 'answer.given', item: 'y', value: 'C4' },
      { name: 'answer.given', item: 'y', value: 'D4' },
      { name: 'answer.given', item: 'z', value: 'F4' },
      { name: 'answer.taken', item: 'x', value: null },
    ]);
    expect(notes(control)).toEqual({ y: 'D4', z: 'F4' });
    expect(control.host.querySelectorAll('.tl-np-caret')).toHaveLength(1);
  });

  it('marks a note right or wrong, shows the right note beside it as the paper writes it, and clears', () => {
    const control = drawControl('note-place', INPUT, 'top');
    const { host, instance } = control;
    write(control, G3);

    instance.call('answer.check', { item: null, value: 'G♯3' }, {}, false);
    expect(part(host, '.tl-np-col').classList.contains('tl-np-wrong')).toBe(true);
    expect(host.querySelectorAll('.tl-np-overlay .tl-seal-wrong')).toHaveLength(1);
    instance.call('answer.reveal', { item: null, value: 'G3' });
    expect(instance.getState()).toMatchObject({ reveal: { a: 'Gn3' } });
    instance.call('answer.reveal', { item: null, value: 'G♯3' });
    expect(instance.getState()).toMatchObject({ reveal: { a: 'G3' } });
    expect(part(host, '.tl-np-reveal').style.display).toBe('');
    instance.call('answer.check', { item: null, value: 'G♯3' }, {}, true);
    expect(host.querySelectorAll('.tl-np-overlay .tl-seal-right')).toHaveLength(1);
    instance.call('answer.clear', { item: null });
    expect(instance.getState()).toMatchObject({ notes: {}, checks: {}, reveal: {} });
    expect(host.querySelectorAll('.tl-np-overlay .tl-seal')).toHaveLength(0);
  });

  it('writes the teacher’s note as the paper writes it, without telling it as the child’s', async () => {
    const play = spyPiano();
    const control = drawLectureControl('note-place', INPUT, 'top');

    await control.instance.call('answer.demo', { item: null, value: 'G3' });
    expect(notes(control)).toEqual({ a: 'G3' });
    expect(play.mock.calls.map(([midi]) => midi)).toEqual([56]);
    expect(control.events).toEqual([]);
  });

  it('locks: nothing can be written, and the keys fold away and come back', () => {
    const control = drawControl('note-place', INPUT, 'top');
    const tray = part(control.host, '.tl-np-padwrap');

    control.instance.call('answer.lock', true);
    write(control, A3);
    press(key(control, 'acc:sharp'));
    expect(notes(control)).toEqual({});
    expect(control.events).toEqual([]);
    expect(tray.getAttribute('aria-hidden')).toBe('true');
    expect(tray.inert).toBe(true);
    control.instance.call('answer.lock', false);
    expect(tray.inert).toBe(false);
    write(control, A3);
    expect(notes(control)).toEqual({ a: 'A3' });
  });

  it('counts the lines and spaces from the printed note step by step, and settles after the last', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const play = spyPiano();
    const { host, instance } = drawLectureControl('note-place', INPUT, 'top');
    let settled = false;

    const counted = instance.call('count.run', { id: 'a', to: 'G3' }) as Promise<void>;
    void counted.then(() => {
      settled = true;
    });
    vi.advanceTimersByTime(2 * 450);
    expect(host.querySelectorAll('.tl-np-dot')).toHaveLength(3);
    expect(part(host, '.tl-np-num').textContent).toBe('3');
    expect(play.mock.calls.map(([midi]) => midi)).toEqual([52, 54, 56]);
    await Promise.resolve();
    expect(settled).toBe(false);
    vi.advanceTimersByTime(3 * 450 + 500);
    await counted;
    expect(instance.call('count.run', { id: 'a', to: 'C2' }, { hurry: true })).toBeUndefined();
    expect(host.querySelectorAll('.tl-np-dot')).toHaveLength(10);
  });

  it('lights columns, given notes too, and puts words over answer columns', () => {
    const { host, instance } = drawLectureControl('note-place', ROW, 'top');

    instance.call('point.highlight', ['given0', 'y', 'nowhere']);
    expect(host.querySelectorAll('.tl-np-drawing .abcjs-note.tl-np-lit')).toHaveLength(1);
    expect(host.querySelectorAll('.tl-np-col.tl-np-lit')).toHaveLength(1);
    instance.call('point.label', { x: '2', given0: '1' });
    expect(
      [...host.querySelectorAll('.tl-np-overlay .tl-badge')].map((one) => one.textContent),
    ).toEqual(['2']);
    instance.call('point.clear');
    expect(host.querySelectorAll('.tl-np-lit, .tl-np-overlay .tl-badge')).toHaveLength(0);
  });

  it('keeps steps a finger can hit in a narrow view, sliding the stave to the column in play', () => {
    const { host, instance } = drawLectureControl('note-place', ROW, 'top');

    instance.fit({ width: 300, height: 400 });
    expect(part(host, '.tl-np-box').classList.contains('tl-np-sliding')).toBe(true);
    instance.call('answer.focus', 'z');
    expect(part(host, '.tl-np-row').style.transform).toMatch(/translateX\(-/);
    instance.fit(null);
    expect(part(host, '.tl-np-box').classList.contains('tl-np-sliding')).toBe(false);
  });

  it('draws the same notes and marks again from its state, and refuses a command it does not know', () => {
    const first = drawControl('note-place', ROW, 'top');
    first.instance.call('answer.demo', { item: null, value: 'D4' }, { hurry: true });
    first.instance.call('answer.demo', { item: 'y', value: 'Fn4' }, { hurry: true });
    first.instance.call('answer.check', { item: 'y' }, {}, false);
    first.instance.call('answer.reveal', { item: 'y', value: 'E4' });
    first.instance.call('point.label', { z: '4' });
    first.instance.call('count.run', { id: 'z', to: 'F4' }, { hurry: true });
    first.instance.call('answer.lock', true);
    const state = first.instance.getState();

    const again = drawControl('note-place', ROW, 'top');
    again.instance.setState(state);
    expect(again.instance.getState()).toEqual(state);
    expect(again.host.querySelectorAll('.tl-np-dot')).toHaveLength(4);
    expect(again.host.querySelectorAll('.tl-np-overlay .tl-seal-wrong')).toHaveLength(1);
    expect(() => again.instance.call('answer.taken')).toThrow('note-place: answer.taken');
  });

  it('looks right with a note written, judged wrong, the right one beside it and the steps counted', async () => {
    const state = {
      notes: { a: 'F3' },
      checks: { a: false },
      reveal: { a: 'G3' },
      count: { id: 'a', to: 'G3', from: null },
    };
    await expectToolAtEverySize('note-place-revealed', () => drawnIn(INPUT, state));
  });

  it('looks right with several columns, words over one and the keys folded away', async () => {
    const state = {
      notes: { x: 'D4', y: 'Eb4' },
      labels: { z: '4' },
      highlight: ['given0'],
      locked: true,
    };
    await expectToolAtEverySize('note-place-row', () => drawnIn(ROW, state));
  });
});
