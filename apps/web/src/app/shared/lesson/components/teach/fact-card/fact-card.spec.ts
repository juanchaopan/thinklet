import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { expectToolAtEverySize, part, useTeachTools } from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  removeStages,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../../stage/stage-glass/stage-glass';
import '../teach-paper/teach-paper';
import './fact-card';

const CARD = {
  entries: {
    recorder: {
      head: '竖笛',
      tag: '乐器',
      rows: [
        { field: 'family', label: '哪一族', text: '木管组', note: '对着吹口吹气发声' },
        { field: 'key', label: '调', text: 'C 调，也有 F 调和 B♭ 调' },
        { field: 'shake', label: '颤音', abc: 'L:1/4\n!trill!c2' },
        { field: 'range', label: '音域', range: ['C5', 'D7'] },
      ],
    },
    drum: { head: '小鼓', rows: [{ field: 'family', text: '打击乐组' }] },
  },
  entry: 'recorder',
  playable: true,
  caption: '一张示例卡片',
};

/** A card with many rows, too tall for a low view. */
const TALL = {
  entries: {
    long: {
      head: '一张长卡片',
      rows: Array.from({ length: 8 }, (_, i) => ({
        field: `f${String(i)}`,
        label: `第 ${String(i + 1)} 行`,
        text: `第 ${String(i + 1)} 行写的话`,
      })),
    },
  },
};

const MARKED = {
  held: ['key'],
  spot: [],
  labels: { family: 'a', key: 'b' },
  masked: ['head'],
  claims: {
    family: { text: '属于铜管组', holds: false },
    key: { text: '有不同的调', holds: true },
  },
  spans: { range: { low: 'A4', high: 'E7' } },
};

/**
 * The piano the card sounds notes on: the real one when a test file before
 * this one loaded it, else one that plays nothing (the piano's script
 * starts on the sound's as it runs, so this file does not import it).
 */
function usePiano(): void {
  if ('Piano' in globalThis) return;
  Reflect.set(globalThis, 'Piano', { play: () => ({ stop: () => undefined }) });
}

function row(host: HTMLElement, field: string): HTMLElement {
  return part(host, `.tl-fc-row[data-field="${field}"]`);
}

/** What describes a row to a screen reader. */
function description(shown: HTMLElement): string | null {
  return document.getElementById(shown.getAttribute('aria-describedby') ?? '')?.textContent ?? null;
}

/** The card drawn at once in a state, nothing moving, for a screenshot. */
function drawnIn(input: unknown, state: unknown) {
  const shown = drawControl('fact-card', input, 'top');
  shown.instance.setState(state);
  return shown;
}

beforeAll(async () => {
  usePiano();
  await useTeachTools('stage/stage-glass/stage-glass.css', 'teach/fact-card/fact-card.css');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await removeStages();
});

describe('fact-card', () => {
  it('draws the card shown: its tag and name, words, a stave and a range on the keyboard', async () => {
    const { host } = drawControl('fact-card', CARD, 'top');

    expect(part(host, '.tl-fc-tag').textContent).toBe('乐器');
    expect(part(host, '.tl-fc-word').textContent).toBe('竖笛');
    expect(row(host, 'key').querySelector('svg.tl-acc')).not.toBeNull();
    expect(row(host, 'key').getAttribute('aria-label')).toBe('调：C 调，也有 F 调和 B♭ 调');
    expect(row(host, 'shake').querySelector('.tl-fc-staff svg')).not.toBeNull();
    const names = [...row(host, 'range').querySelectorAll('.tl-fc-name')];
    expect(names.map((name) => name.textContent)).toEqual(['C5', 'D7']);
    expect(row(host, 'range').querySelectorAll('.tl-fc-wk.tl-fc-in')).toHaveLength(16);
    const ticks = [...row(host, 'range').querySelectorAll<HTMLElement>('.tl-fc-tick')];
    expect(ticks.map((tick) => tick.dataset['c'])).toEqual([
      'C1',
      'C2',
      'C3',
      'C4',
      'C5',
      'C6',
      'C7',
      'C8',
    ]);
    expect(description(row(host, 'range'))).toBe('C5 到 D7');
    expect(part(host, '.tl-fc-caption').textContent).toBe('一张示例卡片');
    expect(host.querySelector('.tl-fc-play')).toBeNull();
    await expectNoAxeViolations(host);
  });

  it('shows only the rows asked for, of the card asked for', () => {
    const { host } = drawControl('fact-card', { ...CARD, fields: ['family', 'range'] }, 'top');
    const fields = [...host.querySelectorAll<HTMLElement>('.tl-fc-row')].map(
      (shown) => shown.dataset['field'],
    );

    expect(fields).toEqual(['family', 'range']);
    const drum = drawControl('fact-card', { entries: CARD.entries, entry: 'drum' }, 'top');
    expect(part(drum.host, '.tl-fc-word').textContent).toBe('小鼓');
  });

  it('lights, letters, covers and judges rows, keeping it all in its state', async () => {
    const { host, instance } = drawControl('fact-card', CARD, 'top');

    instance.call('point.highlight', ['key', 'nothing']);
    await instance.call('point.label', { family: 'a', key: 'b', nothing: 'c' });
    instance.call('mask.hide', ['head', 'range']);
    expect(description(row(host, 'range'))).toBe('还遮着');
    instance.call('mask.reveal', ['range'], { hurry: true });
    await instance.call('claim.check', { field: 'family', text: '属于铜管组', holds: false });
    instance.call(
      'claim.check',
      { field: 'key', text: '有不同的调', holds: true },
      { hurry: true },
    );
    instance.call('claim.check', { field: 'range', low: 'A4', high: 'E7' }, { hurry: true });
    expect(
      instance.call('claim.check', { field: 'family', low: 'A4', high: 'E7' }),
    ).toBeUndefined();
    expect(instance.call('claim.check', { field: 'nothing', text: 'x' })).toBeUndefined();

    expect(instance.getState()).toEqual(MARKED);
    expect(row(host, 'key').classList.contains('tl-lit')).toBe(true);
    expect([...host.querySelectorAll('.tl-fc-badge')].map((one) => one.textContent)).toEqual([
      'a',
      'b',
    ]);
    expect(part(host, '.tl-fc-head').getAttribute('aria-label')).toBe('名称还遮着');
    expect(part(host, '.tl-fc-claim.tl-fc-fails s').textContent).toBe('属于铜管组');
    expect(part(host, '.tl-fc-verdict').textContent).toBe('这一段 A4–E7：太低也太高');
    expect(row(host, 'range').querySelectorAll('.tl-fc-beyond')).toHaveLength(2);
    await expectToolAtEverySize('fact-card-marked', () => drawnIn(CARD, MARKED));

    await instance.call('mask.reveal', ['head']);
    instance.call('claim.clear');
    instance.call('point.clear');
    expect(
      host.querySelectorAll('.tl-fc-claim, .tl-fc-verdict, .tl-fc-badge, .tl-lit'),
    ).toHaveLength(0);
    expect(() => instance.call('answer.check')).toThrow('fact-card: answer.check');
  });

  it('says in the card’s words whether a part fits the range', () => {
    const { host, instance } = drawControl(
      'fact-card',
      { ...CARD, words: { part: 'part', sep: ': ', fits: 'fits', low: 'too low' } },
      'top',
    );
    const verdict = () => part(host, '.tl-fc-verdict');

    instance.call('claim.check', { field: 'range', low: 'D5', high: 'C7' }, { hurry: true });
    expect(verdict().textContent).toBe('part D5–C7: fits');
    expect(verdict().classList.contains('tl-fc-holds')).toBe(true);
    instance.call('claim.check', { field: 'range', low: 'B4', high: 'C7' }, { hurry: true });
    expect(verdict().textContent).toBe('part B4–C7: too low');
    instance.call('claim.check', { field: 'range', low: 'D5', high: 'F#7' }, { hurry: true });
    expect(verdict().textContent).toBe('part D5–F7: 太高');
    expect(verdict().querySelector('svg.tl-acc')).not.toBeNull();
  });

  it('lights, sounds and explains a tapped row in a lecture, and tells which row it was', async () => {
    const voice = { stop: vi.fn() };
    const play = vi.spyOn(Piano, 'play').mockReturnValue(voice);
    const control = drawLectureControl('fact-card', CARD, 'top');
    const { host } = control;

    await userEvent.click(row(host, 'range'));
    expect(play.mock.calls.map((call) => call[0])).toEqual([72, 98]);
    expect(row(host, 'range').classList.contains('tl-lit')).toBe(true);
    await userEvent.click(row(host, 'family'));
    expect(part(host, '.tl-fc-bubble').textContent).toBe('对着吹口吹气发声');
    await userEvent.click(row(host, 'shake'));
    expect(play.mock.calls.length).toBeGreaterThan(4);
    await userEvent.click(part(host, '.tl-fc-word'));
    expect(part(host, '.tl-fc-head').classList.contains('tl-lit')).toBe(true);
    expect(control.events).toEqual([
      { name: 'point.tap', item: 'range' },
      { name: 'point.tap', item: 'family' },
      { name: 'point.tap', item: 'shake' },
    ]);
  });

  it('plays every row that sounds from its button in a lecture, and nothing in a practice', async () => {
    const play = vi.spyOn(Piano, 'play').mockReturnValue({ stop: vi.fn() });
    const lecture = drawLectureControl('fact-card', CARD, 'top');
    const button = part(lecture.host, '.tl-fc-play');

    expect(button.getAttribute('aria-label')).toBe('播放');
    await userEvent.click(button);
    expect(button.getAttribute('aria-label')).toBe('停止');
    expect(play.mock.calls.length).toBeGreaterThan(2);
    await userEvent.click(button);
    expect(button.getAttribute('aria-label')).toBe('播放');

    const practice = drawControl('fact-card', CARD, 'top');
    await userEvent.click(row(practice.host, 'range'));
    expect(practice.events).toEqual([]);
    expect(practice.host.querySelector('.tl-lit')).toBeNull();
  });

  it('slides its rows inside the card under the name when a view is too low for them', async () => {
    const control = drawControl('fact-card', TALL, 'top');
    const card = part(control.host, '.tl-fc-card');
    const rows = part(control.host, '.tl-fc-rows');

    control.instance.fit({ width: 360, height: 300 });
    expect(card.classList.contains('tl-fc-sliding')).toBe(true);
    expect(card.offsetHeight).toBeLessThanOrEqual(300);
    expect(card.offsetWidth).toBeLessThanOrEqual(360);
    control.instance.call('point.highlight', ['f7']);
    expect(rows.style.transform).toMatch(/^translateY\(-\d/);
    control.instance.call('point.highlight', ['f0']);
    expect(rows.style.transform).toBe('');
    control.instance.fit(null);
    expect(card.classList.contains('tl-fc-sliding')).toBe(false);

    const sliding = () => {
      const shown = drawControl('fact-card', TALL, 'top');
      shown.instance.fit({ width: 360, height: 300 });
      shown.instance.setState({ held: ['f5'] });
      return shown;
    };
    await expectToolAtEverySize('fact-card-sliding', sliding);
  });
});
