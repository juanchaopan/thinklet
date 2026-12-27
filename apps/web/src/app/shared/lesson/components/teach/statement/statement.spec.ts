import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import {
  expectToolAtEverySize,
  expectWritingToFit,
  part,
  useTeachTools,
} from '../../../../../../testing/teach-tools';
import { lessonComponents } from '../../../engine/registry';
import { drawControl, removeStages } from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../teach-paper/teach-paper';
import './statement';

const LINES = {
  lines: [
    {
      tag: '1',
      parts: [{ text: '开头的旋律由' }, { text: '木管组', mark: 'winds' }, { text: '吹奏。' }],
      gloss: 'The woodwinds play the opening tune.',
    },
    {
      tag: '2',
      parts: [{ text: '第 5 小节以后是' }, { text: 'G 小调', mark: 'key', as: 'line' }],
      gloss: 'From bar 5 the music is in G minor.',
    },
    {
      tag: '3',
      parts: [{ text: '低音的第一个音是' }, { text: 'E♭', mark: 'bass' }, { text: '。' }],
    },
  ],
};

function marks(host: HTMLElement): HTMLElement[] {
  return [...host.querySelectorAll<HTMLElement>('.tl-st-mark')];
}

/** The strip drawn at once with marks lit, nothing moving, for a screenshot. */
function drawnLit(lit: readonly string[]) {
  const shown = drawControl('statement', LINES, 'top');
  shown.instance.setState({ lit });
  return shown;
}

beforeAll(async () => {
  await useTeachTools('teach/statement/statement.css');
});

afterEach(async () => {
  await removeStages();
});

describe('statement', () => {
  it('writes each sentence with its tag and gloss, marking words the way the item asks', async () => {
    const control = drawControl('statement', LINES, 'top');
    const { host } = control;

    expect([...host.querySelectorAll('.tl-st-tag')].map((tag) => tag.textContent)).toEqual([
      '1',
      '2',
      '3',
    ]);
    expect(marks(host).map((mark) => mark.dataset['as'])).toEqual(['glow', 'line', 'glow']);
    expect(host.querySelectorAll('.tl-st-gloss[lang="en"]')).toHaveLength(2);
    expect(part(host, '.tl-st-line[data-tag="2"] .tl-st-gloss').textContent).toBe(
      'From bar 5 the music is in G minor.',
    );
    expect(part(host, '.tl-st-mark[data-mark="bass"]').querySelector('svg.tl-acc')).not.toBeNull();
    await expectNoAxeViolations(host);
  });

  it('lights the marks it is pointed at, keeps them in its state and clears them', async () => {
    const control = drawControl('statement', LINES, 'top');
    const { host, instance } = control;

    await instance.call('point.highlight', ['winds', 'key']);
    expect(marks(host).map((mark) => mark.classList.contains('tl-lit'))).toEqual([
      true,
      true,
      false,
    ]);
    expect(instance.getState()).toEqual({ lit: ['winds', 'key'] });
    expect(instance.call('point.highlight', ['bass'], { hurry: true })).toBeUndefined();
    expect(instance.call('point.clear')).toBeUndefined();
    expect(host.querySelectorAll('.tl-lit')).toHaveLength(0);
    instance.setState({ lit: ['bass'] });
    expect(marks(host).at(2)?.classList.contains('tl-lit')).toBe(true);
    await expectToolAtEverySize('statement-lit', () => drawnLit(['winds', 'key']));
  });

  it('tells which mark or sentence was pressed, and where a mark stands', async () => {
    const control = drawControl('statement', LINES, 'top');
    const { host, instance } = control;

    await userEvent.click(part(host, '.tl-st-mark[data-mark="key"]'));
    await userEvent.click(part(host, '.tl-st-line[data-tag="1"] .tl-st-gloss'));

    expect(control.events).toEqual([
      { name: 'point.tap', item: 'key' },
      { name: 'point.tap', item: '1' },
    ]);
    const rect = instance.call('positions.rect', 'key') as TeachRect | null;
    expect(rect?.width).toBeGreaterThan(0);
    expect(instance.call('positions.rect', 'zz')).toBeNull();
    expect(() => instance.call('answer.check')).toThrow('statement: answer.check');
  });

  it('shows one sentence alone and larger when the item names it', async () => {
    const control = drawControl('statement', { ...LINES, only: '2' }, 'top');
    const root = part(control.host, '.tl-st');

    expect(root.classList.contains('tl-st-one')).toBe(true);
    expect(root.querySelectorAll('.tl-st-line')).toHaveLength(1);
    await expectToolAtEverySize('statement-one', () =>
      drawControl('statement', { ...LINES, only: '2' }, 'top'),
    );
  });

  it('makes its writing smaller to fit a low room, not below its floor, and full size without a view', () => {
    const control = drawControl('statement', LINES, 'top');

    expectWritingToFit(control, '.tl-st', '--tl-st-k', 0.7);
  });

  it('renders { tex } parts and inline $...$ spans with KaTeX and supports highlight and rect', async () => {
    await lessonComponents.load(['katex']);
    const control = drawControl(
      'statement',
      {
        lines: [
          {
            tag: '①',
            parts: [
              { text: '已知 $a > 0$，且 ' },
              { tex: String.raw`\frac{a}{2} + 3 = 7`, mark: 'eq', as: 'glow' },
              { text: '。' },
            ],
          },
        ],
      },
      'top',
    );
    const { host, instance } = control;

    expect(host.querySelectorAll('.katex')).toHaveLength(2);
    await instance.call('point.highlight', ['eq']);
    expect(part(host, '.tl-st-mark[data-mark="eq"]').classList.contains('tl-lit')).toBe(true);
    const rect = instance.call('positions.rect', 'eq') as TeachRect | null;
    expect(rect?.width).toBeGreaterThan(0);
    await expectNoAxeViolations(host);
  });
});
