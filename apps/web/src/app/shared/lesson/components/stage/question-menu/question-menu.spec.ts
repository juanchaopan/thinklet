import { page, userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { emulateReducedMotion } from '../../../../../../testing/pointer';
import { expectScreenshotsAtEverySize } from '../../../../../../testing/screenshots';
import {
  drawControl,
  removeStages,
  useComponentStyles,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../stage-glass/stage-glass';
import './question-menu';

/** A made-up book of three units: a lecture each, practices in the first two, some begun. */
const UNITS = [
  {
    no: 1,
    title: '音符和休止符',
    items: [
      { id: 'u1-lecture', kind: 'lecture', progress: { done: true } },
      { id: 'u1-practice-1', kind: 'practice', progress: { got: 3, total: 4 } },
      { id: 'u1-practice-2', kind: 'practice', progress: { got: 0, total: 5 } },
    ],
  },
  {
    no: 2,
    title: '拍号和小节',
    items: [
      { id: 'u2-lecture', kind: 'lecture', progress: null },
      { id: 'u2-practice-1', kind: 'practice', progress: { got: 5, total: 5 } },
    ],
  },
  { no: 3, title: '音阶和调号', items: [{ id: 'u3-lecture', kind: 'lecture' }] },
];

/** The names of the first unit's questions: the words on each, then its numbers in words. */
const LECTURE_NAME = '音符和休止符 讲题，看完了';
const FIRST_PRACTICE_NAME = '音符和休止符 练习 1 3/4，做对 3 题，共 4 题';
const SECOND_PRACTICE_NAME = '音符和休止符 练习 2 0/5，做对 0 题，共 5 题';

function unitsOpen(host: HTMLElement): boolean[] {
  return [...host.querySelectorAll('.st-qm-unit')].map((unit) =>
    unit.classList.contains('st-qm-open'),
  );
}

function unitHead(host: HTMLElement, index: number): HTMLElement {
  const head = host.querySelectorAll<HTMLElement>('.st-qm-head')[index];
  if (head === undefined) throw new Error(`No unit ${index}`);
  return head;
}

function part(host: HTMLElement, selector: string): HTMLElement {
  const found = host.querySelector<HTMLElement>(selector);
  if (found === null) throw new Error(`No ${selector}`);
  return found;
}

/** How far the list has slid, in pixels, by the transform on it. */
function slidBy(list: HTMLElement): number {
  return Number(/-?[\d.]+/.exec(list.style.transform)?.[0] ?? 0);
}

/** The text of every element the selector finds, in order. */
function textsOf(host: HTMLElement, selector: string): Array<string | null> {
  return [...host.querySelectorAll(selector)].map((found) => found.textContent);
}

beforeAll(async () => {
  await useComponentStyles(
    'stage/stage-glass/stage-glass.css',
    'stage/question-menu/question-menu.css',
  );
});

afterEach(async () => {
  await removeStages();
  await emulateReducedMotion(false);
});

describe('question-menu', () => {
  it('opens with only the current question’s unit unfolded and that question marked', async () => {
    const input = { units: UNITS, current: 'u1-practice-1' };
    const menu = drawControl('question-menu', input, 'top-end');

    await userEvent.click(page.getByRole('button', { name: '换一道题' }));

    await expect.element(page.getByRole('dialog', { name: '换一道题' })).toBeVisible();
    expect(unitsOpen(menu.host)).toEqual([true, false, false]);
    const current = page.getByRole('button', { name: FIRST_PRACTICE_NAME });
    await expect.element(current).toHaveAttribute('aria-current', 'true');
    await expect.element(current).toHaveFocus();
    expect(menu.instance.getState()).toEqual({ current: 'u1-practice-1', open: true });
    await expectNoAxeViolations(menu.host);
    await expectScreenshotsAtEverySize('question-menu-open');
  });

  it('draws progress as the contents page does: a share of green and x/y, a lecture watched full', () => {
    const menu = drawControl('question-menu', { units: UNITS, current: 'u1-lecture' }, 'top-end');
    const items = [...menu.host.querySelectorAll<HTMLElement>('.st-qm-item')];

    expect(items.map((item) => item.getAttribute('aria-label'))).toEqual([
      LECTURE_NAME,
      FIRST_PRACTICE_NAME,
      SECOND_PRACTICE_NAME,
      '拍号和小节 讲题',
      '拍号和小节 练习 1 5/5，做对 5 题，共 5 题',
      '音阶和调号 讲题',
    ]);
    const fills = items.map((item) => item.querySelector<HTMLElement>('.st-qm-fill')?.style.width);
    expect(fills).toEqual(['100%', '75%', undefined, undefined, '100%', undefined]);
    const numbers = items.map((item) => item.querySelector('.st-qm-mark')?.textContent ?? '');
    expect(numbers).toEqual(['', '3/4', '0/5', '', '5/5', '']);
    expect(menu.host.querySelectorAll('.st-qm-none')).toHaveLength(1);
    expect(textsOf(menu.host, '.st-qm-count')).toEqual(['2 道练习', '1 道练习', '']);
  });

  it('unfolds the unit tapped and folds the one open before; an open unit tapped folds', async () => {
    await emulateReducedMotion(true);
    const menu = drawControl('question-menu', { units: UNITS, current: 'u1-lecture' }, 'top-end');
    await userEvent.click(page.getByRole('button', { name: '换一道题' }));

    await userEvent.click(unitHead(menu.host, 1));
    expect(unitsOpen(menu.host)).toEqual([false, true, false]);
    expect(unitHead(menu.host, 1).getAttribute('aria-expanded')).toBe('true');
    await userEvent.click(unitHead(menu.host, 1));
    expect(unitsOpen(menu.host)).toEqual([false, false, false]);
    expect(menu.events).toEqual([]);
  });

  it('asks for the question picked and closes; the current one, the close button and Esc just close', async () => {
    await emulateReducedMotion(true);
    const menu = drawControl('question-menu', { units: UNITS, current: 'u1-lecture' }, 'top-end');
    const open = page.getByRole('button', { name: '换一道题' });

    await userEvent.click(open);
    await userEvent.click(page.getByRole('button', { name: LECTURE_NAME }));
    await userEvent.click(open);
    await userEvent.click(page.getByRole('button', { name: '关上' }));
    await expect.element(open).toHaveFocus();
    await userEvent.click(open);
    await userEvent.keyboard('{Escape}');
    await userEvent.click(open);
    await userEvent.click(page.getByRole('button', { name: SECOND_PRACTICE_NAME }));

    expect(menu.events).toEqual([{ name: 'questions.pick', id: 'u1-practice-2' }]);
    expect(menu.instance.getState()).toEqual({ current: 'u1-lecture', open: false });
  });

  it('cannot be pressed with fewer than two questions, and takes a new book and question', () => {
    const one = [{ no: 1, title: '音符', items: [{ id: 'only', kind: 'lecture' }] }];
    const menu = drawControl('question-menu', { units: one, current: 'only' }, 'top-end');
    const button = part(menu.host, '.st-qm-btn') as HTMLButtonElement;
    expect(button.disabled).toBe(true);

    menu.instance.call('questions.set', { units: UNITS, current: 'u2-lecture' });
    expect(button.disabled).toBe(false);
    menu.instance.setState({ current: 'u3-lecture', open: true });
    expect(unitsOpen(menu.host)).toEqual([false, false, true]);
    menu.instance.stop();
    expect(menu.instance.getState()).toEqual({ current: 'u3-lecture', open: false });
    expect(() => menu.instance.call('parts.set')).toThrow('question-menu: parts.set');
  });

  it('slides the list with the wheel when the units are taller than the panel', async () => {
    const many = Array.from({ length: 30 }, (_, index) => ({
      no: index + 1,
      title: `第 ${index + 1} 单元`,
      items: [{ id: `u${index + 1}`, kind: 'lecture' }],
    }));
    await emulateReducedMotion(true);
    const menu = drawControl('question-menu', { units: many, current: 'u1' }, 'top-end');
    await userEvent.click(page.getByRole('button', { name: '换一道题' }));
    const view = part(menu.host, '.st-qm-view');
    const list = part(menu.host, '.st-qm-list');
    const before = slidBy(list);

    view.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true }));

    expect(slidBy(list)).toBeCloseTo(before - 120, 0);
    expect(view.classList.contains('st-cut-start')).toBe(true);
  });

  it('renders locked units with 需解锁 tag and disabled question buttons that never emit questions.pick', async () => {
    await emulateReducedMotion(true);
    const units = [...UNITS.slice(0, 1), { ...UNITS[1], locked: true }];
    const menu = drawControl('question-menu', { units, current: 'u1-lecture' }, 'top-end');

    await userEvent.click(page.getByRole('button', { name: '换一道题' }));
    const lockedHead = unitHead(menu.host, 1);
    expect(lockedHead.textContent).toContain('需解锁');

    await userEvent.click(lockedHead);
    expect(unitsOpen(menu.host)).toEqual([false, true]);
    const lockedItems = [
      ...menu.host.querySelectorAll<HTMLButtonElement>('.st-qm-locked .st-qm-item'),
    ];
    expect(lockedItems).toHaveLength(2);
    expect(lockedItems.every((btn) => btn.disabled)).toBe(true);
    expect(lockedItems[0]?.getAttribute('aria-label')).toBe('拍号和小节 讲题，需解锁');

    lockedItems[0]?.click();
    expect(menu.events).toEqual([]);
    await expectNoAxeViolations(menu.host);
  });
});
