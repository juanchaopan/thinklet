import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { expectToolAtEverySize, part, useTeachTools } from '../../../../../../testing/teach-tools';
import { drawLectureControl, removeStages } from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../teach-paper/teach-paper';
import './word-card';

const WORDS = {
  words: [
    {
      id: 'a',
      tag: '(a)',
      text: 'diminuendo',
      parts: [
        { text: 'diminu', from: 'diminuire', gloss: '变小' },
        { text: 'endo', gloss: '正在' },
      ],
    },
    { id: 'b', tag: '(b)', text: 'vite', kin: { parts: ['vivo'], note: '同一个来源' } },
    { id: 'c', tag: '(c)', text: 'sehr' },
  ],
};

const OPEN = {
  spot: null,
  lit: [{ id: 'a', at: 'endo' }],
  labels: { a: '意大利语', b: '法语' },
  cut: ['a'],
  kins: ['b'],
};

function card(host: HTMLElement, id: string): HTMLElement {
  return part(host, `.tl-wc-card[data-id="${id}"]`);
}

/** The cards drawn at once in a state, nothing moving, for a screenshot. */
function drawnIn(state: unknown) {
  const shown = drawLectureControl('word-card', WORDS, 'top');
  shown.instance.setState(state);
  return shown;
}

beforeAll(async () => {
  await useTeachTools('teach/word-card/word-card.css');
});

afterEach(async () => {
  await removeStages();
});

describe('word-card', () => {
  it('draws a card for each word, its letters in columns by part, with room kept under them', async () => {
    const { host } = drawLectureControl('word-card', WORDS, 'top');

    expect([...host.querySelectorAll('.tl-wc-tag')].map((tag) => tag.textContent)).toEqual([
      '(a)',
      '(b)',
      '(c)',
    ]);
    expect(card(host, 'a').querySelectorAll('.tl-wc-col')).toHaveLength(2);
    expect(card(host, 'a').querySelectorAll('.tl-wc-ch')).toHaveLength(10);
    expect(card(host, 'a').querySelectorAll('.tl-wc-gloss')).toHaveLength(2);
    expect(card(host, 'b').querySelector('.tl-wc-kin.tl-wc-differs')?.textContent).toBe('vivo');
    expect(card(host, 'c').querySelector('.tl-wc-from, .tl-wc-kin')).toBeNull();
    await expectNoAxeViolations(host);
  });

  it('cuts a word open and writes in its parts, and sets one against its kin word', async () => {
    const { host, instance } = drawLectureControl('word-card', WORDS, 'top');

    const writing = instance.call('word.split', 'a');
    expect(writing).toBeInstanceOf(Promise);
    expect(card(host, 'a').classList.contains('tl-wc-cut')).toBe(true);
    expect(card(host, 'a').classList.contains('tl-wc-written')).toBe(true);
    expect(instance.call('word.split', 'a')).toBeUndefined();
    expect(instance.call('word.kin', 'b', { hurry: true })).toBeUndefined();
    expect(instance.call('word.kin', 'c')).toBeUndefined();
    expect(card(host, 'b').classList.contains('tl-wc-kin-written')).toBe(true);
    await writing;
    expect(instance.getState()).toEqual({
      spot: null,
      lit: [],
      labels: {},
      cut: ['a'],
      kins: ['b'],
    });
  });

  it('lights an ending, stamps the languages, and keeps it in its state', async () => {
    const { host, instance } = drawLectureControl('word-card', WORDS, 'top');

    instance.call('point.highlight', [{ id: 'a', at: 'endo' }, { id: 'c' }, { id: 'zz' }]);
    const lit = [...card(host, 'a').querySelectorAll('.tl-wc-ch.tl-lit')];
    expect(lit.map((letter) => letter.textContent).join('')).toBe('endo');
    expect(card(host, 'c').querySelectorAll('.tl-wc-ch.tl-lit')).toHaveLength(4);
    await instance.call('point.label', { a: '意大利语' });
    instance.call('point.label', { b: '法语' }, { hurry: true });
    expect(part(host, '.tl-wc-stamp.tl-wc-stamped').textContent).toBe('意大利语');
    instance.call('word.split', 'a', { hurry: true });
    instance.call('word.kin', 'b', { hurry: true });
    instance.call('point.highlight', [{ id: 'a', at: 'endo' }]);
    expect(instance.getState()).toEqual(OPEN);
    await expectToolAtEverySize('word-card-open', () => drawnIn(OPEN));
  });

  it('brings one card to the front, the others folded away, and shows them all again', async () => {
    const { host, instance } = drawLectureControl('word-card', WORDS, 'top');

    await instance.call('point.spotlight', 'b');
    expect(card(host, 'a').classList.contains('tl-wc-away')).toBe(true);
    expect(card(host, 'b').classList.contains('tl-wc-lead')).toBe(true);
    instance.call('point.clear');
    expect(host.querySelectorAll('.tl-wc-away, .tl-wc-lead')).toHaveLength(0);
    expect(() => instance.call('answer.check')).toThrow('word-card: answer.check');
    await expectToolAtEverySize('word-card-front', () => drawnIn({ ...OPEN, spot: 'a' }));
  });

  it('tells which word and part was tapped', async () => {
    const control = drawLectureControl('word-card', WORDS, 'top');

    await userEvent.click(part(card(control.host, 'a'), '.tl-wc-col[data-index="1"] .tl-wc-term'));
    await userEvent.click(part(card(control.host, 'c'), '.tl-wc-head'));
    expect(control.events).toEqual([
      { name: 'point.tap', item: 'a', part: 1 },
      { name: 'point.tap', item: 'c', part: null },
    ]);
  });

  it('shrinks its words into a narrow view, never below its floor, and grows back without one', () => {
    const { host, instance } = drawLectureControl('word-card', WORDS, 'top');
    const root = part(host, '.tl-wc');
    const factor = () => Number(root.style.getPropertyValue('--tl-wc-k'));

    instance.fit({ width: 300, height: 600 });
    expect(factor()).toBeLessThan(1);
    expect(factor()).toBeGreaterThanOrEqual(0.5);
    instance.fit({ width: 40, height: 600 });
    expect(factor()).toBe(0.5);
    instance.fit(null);
    expect(factor()).toBeGreaterThan(0.5);
  });
});
