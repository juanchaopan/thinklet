import { page, userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { nextFrames } from '../../../../../../testing/pointer';
import { expectScreenshotsAtEverySize } from '../../../../../../testing/screenshots';
import {
  drawControl,
  eventNames,
  removeStages,
  useComponentStyles,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../stage-glass/stage-glass';
import './question-title';

/** A question written for the tests, not one of the book's. */
const QUESTION = {
  no: '2.1',
  title: '写出下面每个术语的意思',
  text: '写出下面每个音乐术语的中文意思，每个写一行。',
  gloss: 'Give the meaning of each of the following musical terms.',
};

function panelOf(host: HTMLElement): HTMLElement {
  const panel = host.querySelector<HTMLElement>('.st-qt-more');
  if (panel === null) throw new Error('No panel');
  return panel;
}

beforeAll(async () => {
  await useComponentStyles(
    'base/font-cormorant-garamond/font-cormorant-garamond.css',
    'stage/stage-glass/stage-glass.css',
    'stage/question-title/question-title.css',
  );
});

afterEach(async () => {
  await removeStages();
});

describe('question-title', () => {
  it('writes the number and title as a heading, and unfolds the question’s text from its fold mark', async () => {
    const control = drawControl('question-title', QUESTION, 'top');
    const panel = panelOf(control.host);
    expect(page.getByRole('heading', { name: QUESTION.title }).element()).toBeDefined();
    expect(panel.hidden).toBe(true);

    await userEvent.click(page.getByRole('button', { name: '展开题目' }));

    expect(panel.hidden).toBe(false);
    expect(panel.querySelector('[lang="en"]')?.textContent).toBe(QUESTION.gloss);
    const fold = page.getByRole('button', { name: '收起题目' });
    await expect.element(fold).toHaveAttribute('aria-expanded', 'true');
    expect(control.instance.getState()).toEqual({ open: true, preview: false });
    await userEvent.click(fold);
    await expect.poll(() => panel.hidden).toBe(true);
    expect(control.events).toEqual([]);
  });

  it('folds away on Esc, on a touch outside, and when the engine says so', async () => {
    const control = drawControl('question-title', QUESTION, 'top');
    const panel = panelOf(control.host);

    control.instance.call('title.set', { open: true });
    await userEvent.keyboard('{Escape}');
    await expect.poll(() => panel.hidden).toBe(true);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('展开题目');

    control.instance.setState({ open: true });
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    control.instance.stop();
    expect(panel.hidden).toBe(true);

    control.instance.setState({ open: true });
    control.instance.call('title.set', { open: false });
    await expect.poll(() => panel.hidden).toBe(true);
    expect(eventNames(control)).toEqual([]);
    expect(() => control.instance.call('parts.set')).toThrow('question-title: parts.set');
  });

  it('has nothing to unfold without the question’s text', () => {
    const control = drawControl('question-title', { title: '读题' }, 'top');
    control.instance.call('title.set', { open: true });

    expect(control.host.querySelector<HTMLElement>('.st-qt-fold')?.hidden).toBe(true);
    expect(control.instance.getState()).toEqual({ open: false, preview: false });
  });

  it('shows 预览 for a parent looking, unfolded with the English under the Chinese', async () => {
    const control = drawControl('question-title', { ...QUESTION, preview: true }, 'top');
    control.instance.setState({ open: true, preview: true });
    control.instance.call('title.set', { preview: true });

    expect(control.host.querySelector<HTMLElement>('.st-qt-preview')?.hidden).toBe(false);
    await expectNoAxeViolations(control.host);
    await expectScreenshotsAtEverySize('question-title-open');

    control.instance.call('title.set', { preview: false });
    expect(control.host.querySelector<HTMLElement>('.st-qt-preview')?.hidden).toBe(true);
  });

  it('draws the title smaller in a narrow room, down to a least size', async () => {
    const control = drawControl('question-title', { title: QUESTION.title.repeat(3) }, 'top');
    control.host.style.right = 'auto';
    control.host.style.width = '200px';
    await nextFrames();

    const root = control.host.querySelector<HTMLElement>('.st-qt');
    await expect.poll(() => root?.style.getPropertyValue('--qt-nk')).toBe('0.780');
  });
});
