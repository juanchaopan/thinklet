import { provideRouter } from '@angular/router';
import { render, screen, within } from '@testing-library/angular';
import type { BookContentItem, BookContentUnit, PracticePartResult } from '@thinklet/contracts';
import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations, heardText } from '../../../testing/accessibility';
import { UnitProgress, type PickedUnitItem, type UnitItemLink } from './unit-progress';

const HASH = 'b'.repeat(64);
const TAGS = ['(a)', '(b)', '(c)'] as const;

function practiceItem(
  name: string,
  submitted: boolean,
  results: readonly PracticePartResult[],
): BookContentItem {
  return {
    name,
    kind: 'practice',
    v: HASH,
    submitted,
    parts: results.map((result, index) => ({ tag: TAGS[index] ?? `(${index + 1})`, result })),
  };
}

const SAMPLE_UNITS: readonly BookContentUnit[] = [
  {
    number: 1,
    title: '基础节拍',
    free: true,
    locked: false,
    items: [
      { name: 'u1-lecture', kind: 'lecture', v: HASH, watched: true },
      practiceItem('u1-p1', true, ['right', 'right', 'right']),
      practiceItem('u1-p2', true, ['right', 'wrong', 'none']),
      practiceItem('u1-p3', false, ['none', 'none', 'none']),
    ],
  },
  {
    number: 2,
    title: '音高与谱号',
    free: true,
    locked: false,
    items: [
      { name: 'u2-lecture', kind: 'lecture', v: HASH, watched: false },
      practiceItem('u2-p1', false, []),
    ],
  },
];

function expectClasses(element: Element | null | undefined, classes: readonly string[]): void {
  expect(element).not.toBeNull();
  expect(Array.from(element?.classList ?? [])).toEqual(expect.arrayContaining([...classes]));
}

function inactiveTileSpan(labelElement: HTMLElement): Element | null {
  const tile = labelElement.closest('li')?.firstElementChild ?? null;
  expect(tile?.tagName).toBe('SPAN');
  return tile;
}

async function renderLinkedProgress(): Promise<PickedUnitItem[]> {
  const activated: PickedUnitItem[] = [];
  const link: UnitItemLink = (item) => ['/books/sample/items', item.name];
  await render(UnitProgress, {
    providers: [provideRouter([{ path: '**', children: [] }])],
    inputs: {
      units: SAMPLE_UNITS,
      showProgress: true,
      itemLink: link,
    },
    on: {
      linkActivated: (event: PickedUnitItem) => activated.push(event),
    },
  });
  return activated;
}

describe('UnitProgress', () => {
  it('draws bottom progress bars, counts, fill widths, spoken progress, and emits linkActivated on click', async () => {
    const activated = await renderLinkedProgress();

    const section = screen.getByRole('region', { name: '目录' });
    expect(
      within(section).getByRole('heading', { level: 3, name: '第 1 单元 · 基础节拍' }),
    ).toBeTruthy();
    const links = within(section).getAllByRole('link');
    expect(links.map((el) => el.getAttribute('href'))).toEqual([
      '/books/sample/items/u1-lecture',
      '/books/sample/items/u1-p1',
      '/books/sample/items/u1-p2',
      '/books/sample/items/u1-p3',
      '/books/sample/items/u2-lecture',
      '/books/sample/items/u2-p1',
    ]);

    expect(heardText(links[0])).toContain('讲题');
    expect(heardText(links[0])).toContain('看完了');
    expect(links[0].className).toContain('border-mint-ink/35');
    expect(links[0].querySelector<HTMLElement>('.bg-mint-ink')?.style.width).toBe('100%');

    expect(links[1].textContent).toContain('3/3');
    expect(links[1].className).toContain('border-mint-ink/35');
    expect(links[1].querySelector<HTMLElement>('.bg-mint-ink')?.style.width).toBe('100%');

    expect(links[2].textContent).toContain('1/3');
    expect(links[2].className).toContain('border-line');
    expect(links[2].querySelector<HTMLElement>('.bg-mint-ink')?.style.width).toBe('33.3%');
    expect(heardText(links[2])).toContain('做出来 1 题，共 3 题');

    expect(links[3].textContent).toContain('0/3');
    expect(links[3].querySelector('.bg-mint-ink')).toBeNull();

    expect(links[4].querySelector('.bg-mint-ink')).toBeNull();
    expect(links[5].textContent).toContain('0/0');

    await userEvent.click(links[0]);
    expect(activated).toEqual([{ unit: SAMPLE_UNITS[0], item: SAMPLE_UNITS[0].items[0] }]);
    await expectNoAxeViolations();
  });

  it('does not emit linkActivated on modified or non-primary clicks', async () => {
    const activated = await renderLinkedProgress();

    const firstLink = screen.getAllByRole('link')[0];
    const modifiedEvents: MouseEventInit[] = [
      { button: 0, ctrlKey: true, cancelable: true, bubbles: true },
      { button: 0, metaKey: true, cancelable: true, bubbles: true },
      { button: 0, shiftKey: true, cancelable: true, bubbles: true },
      { button: 0, altKey: true, cancelable: true, bubbles: true },
      { button: 1, cancelable: true, bubbles: true },
    ];
    for (const init of modifiedEvents) {
      const event = new MouseEvent('click', init);
      event.preventDefault();
      firstLink.dispatchEvent(event);
    }

    expect(activated).toEqual([]);
  });

  it('omits counts and fills when showProgress is false', async () => {
    const link: UnitItemLink = (item) => ['/books/sample/items', item.name];
    await render(UnitProgress, {
      providers: [provideRouter([])],
      inputs: {
        units: SAMPLE_UNITS,
        showProgress: false,
        itemLink: link,
      },
    });

    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(6);
    expect(links[1].textContent?.trim()).toBe('练习 1');
    expect(links[1].querySelector('.bg-mint-ink')).toBeNull();
  });

  it('renders non-interactive tiles and the note when locked', async () => {
    const { rerender } = await render(UnitProgress, {
      providers: [provideRouter([])],
      inputs: {
        units: SAMPLE_UNITS,
        locked: true,
        showProgress: true,
        note: '获取以后可以预览每一道题。',
      },
    });

    expect(screen.getByText('获取以后可以预览每一道题。')).toBeTruthy();
    expect(screen.queryAllByRole('link')).toEqual([]);
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.getAllByText('讲题')).toHaveLength(2);
    expect(screen.getAllByText('练习 1')).toHaveLength(2);

    expectClasses(screen.getByRole('heading', { level: 3, name: '第 1 单元 · 基础节拍' }), [
      'font-semibold',
      'text-base',
      'text-ink',
    ]);
    expectClasses(inactiveTileSpan(screen.getAllByText('讲题')[0]), [
      'rounded-xl',
      'border',
      'text-ink-muted',
      'min-h-15',
      'border-line/75',
      'bg-canvas/55',
    ]);
    await expectNoAxeViolations();

    await rerender({
      inputs: {
        units: SAMPLE_UNITS,
        size: 'child',
        locked: true,
        showProgress: true,
        note: '获取以后可以预览每一道题。',
      },
    });

    expectClasses(screen.getByRole('heading', { level: 3, name: '第 1 单元 · 基础节拍' }), [
      'font-semibold',
      'text-xl',
      'text-ink',
    ]);
    expectClasses(inactiveTileSpan(screen.getAllByText('讲题')[0]), [
      'rounded-xl',
      'border',
      'text-ink-muted',
      'min-h-child-tile-min',
      'border-line/75',
      'bg-canvas/55',
    ]);
    await expectNoAxeViolations();
  });

  it('renders buttons that emit itemPicked when itemLink returns null, supporting child size', async () => {
    const picked: PickedUnitItem[] = [];
    const link: UnitItemLink = (item) =>
      item.kind === 'practice' && item.submitted ? null : ['/child/books/sample/items', item.name];
    await render(UnitProgress, {
      providers: [provideRouter([])],
      inputs: {
        units: SAMPLE_UNITS,
        size: 'child',
        showProgress: true,
        itemLink: link,
      },
      on: {
        itemPicked: (event: PickedUnitItem) => picked.push(event),
      },
    });

    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(2);
    expect(buttons[0].className).toContain('min-h-child-tile-min');
    expect(buttons[0].querySelector('.h-1')).not.toBeNull();

    buttons[0].focus();
    await userEvent.keyboard('{Enter}');

    expect(picked).toEqual([{ unit: SAMPLE_UNITS[0], item: SAMPLE_UNITS[0].items[1] }]);
    await expectNoAxeViolations();
  });

  it('renders per-unit locked state with 需解锁 (parent, no tile lock icon) and 需家长解锁 (child, single-line lock tile)', async () => {
    const mixedUnits: readonly BookContentUnit[] = [
      SAMPLE_UNITS[0],
      { ...SAMPLE_UNITS[1], free: false, locked: true },
    ];
    const link: UnitItemLink = (item) => ['/books/sample/items', item.name];

    const { rerender } = await render(UnitProgress, {
      providers: [provideRouter([])],
      inputs: {
        units: mixedUnits,
        size: 'parent',
        showProgress: true,
        itemLink: link,
      },
    });

    expectClasses(screen.getByRole('heading', { level: 3, name: '第 1 单元 · 基础节拍' }), [
      'font-semibold',
      'text-base',
      'text-ink',
    ]);
    const parentLockedHeading = screen.getByRole('heading', {
      level: 3,
      name: '第 2 单元 · 音高与谱号',
    });
    expectClasses(parentLockedHeading, ['font-semibold', 'text-base', 'text-ink-soft']);
    const parentLockedCard = parentLockedHeading.closest('li');
    expect(parentLockedCard).not.toBeNull();
    if (parentLockedCard) {
      expect(within(parentLockedCard).getByText('需解锁')).toBeTruthy();
      expect(within(parentLockedCard).queryAllByRole('link')).toEqual([]);
      expect(within(parentLockedCard).queryAllByRole('button')).toEqual([]);
      const parentTile = inactiveTileSpan(within(parentLockedCard).getByText('讲题'));
      expectClasses(parentTile, [
        'rounded-xl',
        'border',
        'text-ink-muted',
        'min-h-15',
        'border-line/70',
        'bg-canvas/50',
      ]);
      expect(parentTile?.querySelector('app-line-icon')).toBeNull();
      expect(parentTile?.querySelector('.h-1\\.5')).not.toBeNull();
      expect(parentTile ? heardText(parentTile) : '').toContain('需解锁');
    }
    expect(screen.getAllByRole('link')).toHaveLength(4);
    await expectNoAxeViolations();

    await rerender({
      inputs: {
        units: mixedUnits,
        size: 'child',
        showProgress: true,
        itemLink: link,
      },
    });

    expectClasses(screen.getByRole('heading', { level: 3, name: '第 1 单元 · 基础节拍' }), [
      'font-semibold',
      'text-xl',
      'text-ink',
    ]);
    const childLockedHeading = screen.getByRole('heading', {
      level: 3,
      name: '第 2 单元 · 音高与谱号',
    });
    expectClasses(childLockedHeading, ['font-semibold', 'text-xl', 'text-ink']);
    const childLockedCard = childLockedHeading.closest('li');
    expect(childLockedCard).not.toBeNull();
    if (childLockedCard) {
      expect(within(childLockedCard).getByText('需家长解锁')).toBeTruthy();
      expect(within(childLockedCard).queryAllByRole('link')).toEqual([]);
      expect(within(childLockedCard).queryAllByRole('button')).toEqual([]);
      const childTile = inactiveTileSpan(within(childLockedCard).getByText('讲题'));
      expectClasses(childTile, [
        'rounded-xl',
        'border',
        'text-ink-muted',
        'min-h-child-tile-min',
        'items-center',
        'border-line/80',
        'bg-canvas/70',
      ]);
      expect(childTile?.querySelector('app-line-icon')).not.toBeNull();
      expect(childTile?.querySelector('.h-1')).toBeNull();
      expect(childTile?.querySelector('.h-1\\.5')).toBeNull();
      expect(childTile ? heardText(childTile) : '').toContain('需家长解锁');
    }
    await expectNoAxeViolations();
  });
});
