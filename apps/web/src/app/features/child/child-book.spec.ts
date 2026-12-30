import type { Router } from '@angular/router';
import { screen, within } from '@testing-library/angular';
import type {
  BookContentsResponse,
  PracticeContentItem,
  PracticePartResult,
} from '@thinklet/contracts';
import { http, HttpResponse } from 'msw';
import type { MockInstance } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { expectNoAxeViolations, heardText, seenText } from '../../../testing/accessibility';
import { renderApp } from '../../../testing/app';
import { pageAtTop } from '../../../testing/books';
import {
  recordApiPaths,
  stubChildBookContents,
  stubChildShelf,
  type FakeChildShelf,
} from '../../../testing/child-books';
import {
  expectChildLogin,
  findSettingsLink,
  stubChildSignedIn,
  stubRemembered,
} from '../../../testing/child-login';
import { XIAOMI_ID } from '../../../testing/children';
import { backToFront } from '../../../testing/family-page';
import { gradeHolder } from '../../../testing/grades';
import {
  clickEntryAndExpectBoot,
  deferred,
  expectFullscreenDegradesSilently,
  resetPlaybackBoot,
  stubRequestFullscreen,
} from '../../../testing/lesson-player';
import { ABRSM_BOOK_ID, stubLibrary, type FakeLibrary } from '../../../testing/library';
import { worker } from '../../../testing/network';
import { moveMouseOffPage } from '../../../testing/pointer';
import { ERROR_NUMBER, errorBody, stubError, stubVisitor } from '../../../testing/sample-data';
import { expectScreenshotsAtEverySize } from '../../../testing/screenshots';

const ABRSM = '英皇乐理五级精讲';
const ITEM_HASH = 'a'.repeat(64);

/** Opens a child book contents page as 小米 with no parent signed in. */
async function renderChildBook(bookId = ABRSM_BOOK_ID) {
  stubVisitor();
  stubChildSignedIn();
  return renderApp(`/child/books/${bookId}`);
}

/** The unit list region on the page. */
function contentsRegion(): HTMLElement {
  return screen.getByRole('region', { name: '目录' });
}

/** One unit card found by its heading text. */
function unitCard(heading: string): HTMLElement {
  const card = within(contentsRegion())
    .getByRole('heading', { level: 3, name: heading })
    .closest('li');
  if (!card) {
    throw new Error(`No unit card ${heading}`);
  }
  return card;
}

/** Captures the page as it is now at every size, with nothing hovered. */
async function expectPageAtEverySize(name: string): Promise<void> {
  await moveMouseOffPage();
  await expectNoAxeViolations();
  await expectScreenshotsAtEverySize(name, undefined, { prepare: pageAtTop });
}

/** Creates a synthetic 3-part practice item for wrapping layout tests. */
function extraPractice(
  name: string,
  submitted: boolean,
  results: readonly [PracticePartResult, PracticePartResult, PracticePartResult],
): PracticeContentItem {
  const tags = ['(a)', '(b)', '(c)'] as const;
  return {
    name,
    kind: 'practice',
    v: ITEM_HASH,
    submitted,
    parts: tags.map((tag, index) => ({ tag, result: results[index] })),
  };
}

/** Builds contents where Unit 1 has six practices to exercise multi-row wrapping. */
function wrapContents(base: BookContentsResponse): BookContentsResponse {
  return {
    ...base,
    units: base.units.map((unit) =>
      unit.number === 1
        ? {
            ...unit,
            items: [
              ...unit.items,
              extraPractice('rhythm-practice-4', true, ['right', 'right', 'none']),
              extraPractice('rhythm-practice-5', false, ['none', 'none', 'none']),
              extraPractice('rhythm-practice-6', false, ['none', 'none', 'none']),
            ],
          }
        : unit,
    ),
  };
}

/** Confirms the gone-book dialog via 知道了 and waits for navigation back to `/child/home`. */
async function acknowledgeGone(router: Router): Promise<void> {
  const dialog = await screen.findByRole('dialog', { name: '这本书不在你的书里了' });
  await userEvent.click(within(dialog).getByRole('button', { name: '知道了' }));
  await vi.waitFor(() => {
    expect(router.url).toBe('/child/home');
  });
}

describe('ChildBook', () => {
  let library: FakeLibrary;
  let shelf: FakeChildShelf;
  let requestFullscreenSpy: MockInstance<() => Promise<void>>;

  beforeEach(() => {
    library = stubLibrary();
    shelf = stubChildShelf(library);
    requestFullscreenSpy = stubRequestFullscreen();
  });

  afterEach(() => {
    requestFullscreenSpy.mockRestore();
    resetPlaybackBoot();
  });

  describe('what the page shows', () => {
    it('shows the top bar, cover band, title and the child’s own progress across units', async () => {
      await renderChildBook();

      expect(document.title).toBe(`${ABRSM} - 好奇星球`);
      const bar = screen.getByRole('banner');
      expect(within(bar).getByRole('img', { name: '好奇星球' })).toBeTruthy();
      expect(bar.contains(await findSettingsLink())).toBe(true);
      expect(screen.getByRole('link', { name: '返回' }).getAttribute('href')).toBe('/child/home');

      expect(screen.getByRole('heading', { level: 1, name: ABRSM })).toBeTruthy();
      const gradePill = gradeHolder(screen.getByRole('main'));
      expect(seenText(gradePill)).toBe('四年级～初二');
      expect(heardText(gradePill)).toBe('四年级到初二');
      expect(screen.getByText('音乐')).toBeTruthy();
      expect(screen.queryByText(/把英皇五级乐理考试/)).toBeNull();
      expect(screen.queryByRole('contentinfo')).toBeNull();

      const unit1 = unitCard('第 1 单元 · 基础节拍');
      const lecture = within(unit1).getByRole('link', { name: /讲题/ });
      expect(lecture.getAttribute('href')).toBe(`/child/books/${ABRSM_BOOK_ID}/items/rhythm-intro`);
      expect(heardText(lecture)).toContain('看完了');
      expect(within(unit1).getByRole('button', { name: /练习 1/ }).textContent).toContain('3/3');
      expect(within(unit1).getByRole('button', { name: /练习 2/ }).textContent).toContain('1/3');
      const practice3 = within(unit1).getByRole('link', { name: /练习 3/ });
      expect(practice3.getAttribute('href')).toBe(
        `/child/books/${ABRSM_BOOK_ID}/items/rhythm-practice-3`,
      );
      expect(practice3.textContent).toContain('0/3');

      await expectPageAtEverySize('child-book');
    });

    it('wraps a unit with many practices onto further rows without horizontal scrolling', async () => {
      const response = (await shelf.contents(ABRSM_BOOK_ID).json()) as BookContentsResponse;
      stubChildBookContents(ABRSM_BOOK_ID, wrapContents(response));
      await renderChildBook();

      const unit1 = unitCard('第 1 单元 · 基础节拍');
      expect(within(unit1).getByRole('button', { name: /练习 4/ }).textContent).toContain('2/3');
      expect(within(unit1).getByRole('link', { name: /练习 6/ }).textContent).toContain('0/3');
      await expectPageAtEverySize('child-book-wrap');
    });

    it('asks only the child’s own api, never the parents’', async () => {
      const paths = recordApiPaths();
      await renderChildBook();

      expect(paths).toContain(`/api/child/books/${ABRSM_BOOK_ID}`);
      expect(paths).toContain(`/api/child/books/${ABRSM_BOOK_ID}/contents`);
      expect(paths.filter((path) => path.startsWith('/api/families/'))).toEqual([]);
    });

    it('renders locked units with 需家长解锁 and non-clickable tiles, with zero unlock-code or purchase copy', async () => {
      const base = (await shelf.contents(ABRSM_BOOK_ID).json()) as BookContentsResponse;
      stubChildBookContents(ABRSM_BOOK_ID, {
        ...base,
        unlocked: false,
        units: base.units.map((unit) => ({
          ...unit,
          free: unit.number <= 2,
          locked: unit.number > 2,
        })),
      });

      await renderChildBook();

      const lockedCard = unitCard('第 3 单元 · 数拍子和时值');
      expect(within(lockedCard).getByText('需家长解锁')).toBeTruthy();
      expect(within(lockedCard).queryAllByRole('link')).toEqual([]);
      expect(within(lockedCard).queryAllByRole('button')).toEqual([]);
      expect(document.body.textContent).not.toContain('输入解锁码');
      expect(document.body.textContent).not.toContain('购买');
      expect(document.body.textContent).not.toContain('淘宝');
      await expectPageAtEverySize('child-book-locked');
    });
  });

  describe('marking the book opened', () => {
    it('calls PUT opened once on open, clears 新 on return, and does not repeat on refresh', async () => {
      let openedCalls = 0;
      worker.use(
        http.put(`/api/child/books/${ABRSM_BOOK_ID}/opened`, () => {
          openedCalls += 1;
          return shelf.markOpened(ABRSM_BOOK_ID);
        }),
      );
      const { fixture, router } = await renderChildBook();
      expect(openedCalls).toBe(1);

      backToFront();
      await fixture.whenStable();
      expect(openedCalls).toBe(1);
      expect(shelf.answer().newCount).toBe(2);

      await userEvent.click(screen.getByRole('link', { name: '返回' }));
      await vi.waitFor(() => {
        expect(router.url).toBe('/child/home');
      });
      const homeHeading = await screen.findByRole('heading', { level: 2, name: /^我的书/ });
      expect(homeHeading.querySelector('[appBadge]')?.textContent.trim()).toBe('2');
    });

    it('still shows the book when PUT opened fails', async () => {
      stubError(`put /api/child/books/${ABRSM_BOOK_ID}/opened`, 500, 'internal');
      await renderChildBook();

      expect(screen.getByRole('heading', { level: 1, name: ABRSM })).toBeTruthy();
      expect(screen.queryByRole('heading', { name: '页面没能打开' })).toBeNull();
    });

    it('ignores a stale book_not_found from PUT opened after navigating to another book', async () => {
      const delayedOpened = deferred<Response>();
      const { router, fixture } = await renderChildBook('forest-clues');
      expect(screen.getByRole('heading', { level: 1, name: '森林推理大冒险' })).toBeTruthy();

      worker.use(http.put(`/api/child/books/${ABRSM_BOOK_ID}/opened`, () => delayedOpened.promise));
      await router.navigate(['/child/books', ABRSM_BOOK_ID]);
      expect(await screen.findByRole('heading', { level: 1, name: ABRSM })).toBeTruthy();

      await router.navigate(['/child/books', 'forest-clues']);
      expect(await screen.findByRole('heading', { level: 1, name: '森林推理大冒险' })).toBeTruthy();

      // The previous book's PUT /opened finally rejects with book_not_found; the current book must stay open.
      delayedOpened.resolve(HttpResponse.json(errorBody('book_not_found'), { status: 404 }));
      await fixture.whenStable();
      expect(screen.queryByRole('dialog', { name: '这本书不在你的书里了' })).toBeNull();
      expect(screen.getByRole('heading', { level: 1, name: '森林推理大冒险' })).toBeTruthy();
    });
  });

  describe('opening items and part-card', () => {
    it('navigates straight to the player and triggers fullscreen and audio unlock on lecture or unsubmitted practice click', async () => {
      const { router } = await renderChildBook();
      const navigateSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

      const unit1 = unitCard('第 1 单元 · 基础节拍');
      await clickEntryAndExpectBoot(
        within(unit1).getByRole('link', { name: /讲题/ }),
        requestFullscreenSpy,
        1,
      );
      expect(String(navigateSpy.mock.calls[0][0])).toBe(
        `/child/books/${ABRSM_BOOK_ID}/items/rhythm-intro`,
      );
      expect(screen.queryByRole('dialog')).toBeNull();

      await clickEntryAndExpectBoot(
        within(unit1).getByRole('link', { name: /练习 3/ }),
        requestFullscreenSpy,
        2,
      );
      expect(String(navigateSpy.mock.calls[1][0])).toBe(
        `/child/books/${ABRSM_BOOK_ID}/items/rhythm-practice-3`,
      );
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('opens part-card for a submitted practice, triggers fullscreen and audio unlock on part chip click, and dismisses cleanly', async () => {
      const { router } = await renderChildBook();
      const navigateSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

      const unit1 = unitCard('第 1 单元 · 基础节拍');
      const trigger = within(unit1).getByRole('button', { name: /练习 2/ });
      await userEvent.click(trigger);

      const dialog = await screen.findByRole('dialog', { name: '练习 2 · 基础节拍' });
      expect(dialog.hidden).toBe(false);
      expect(screen.getByRole('button', { name: '(a)，做对了' })).toBeTruthy();
      expect(screen.getByRole('button', { name: '(b)，做错了' })).toBeTruthy();
      expect(screen.getByRole('button', { name: '(c)，没做' })).toBeTruthy();
      await expectPageAtEverySize('child-book-parts');

      await clickEntryAndExpectBoot(
        screen.getByRole('button', { name: '(b)，做错了' }),
        requestFullscreenSpy,
        1,
      );
      expect(navigateSpy).toHaveBeenCalledTimes(1);
      expect(decodeURIComponent(String(navigateSpy.mock.calls[0][0]))).toBe(
        `/child/books/${ABRSM_BOOK_ID}/items/rhythm-practice-2?part=(b)`,
      );

      await userEvent.click(trigger);
      await expect.element(page.getByRole('dialog', { name: '练习 2 · 基础节拍' })).toBeVisible();
      await userEvent.keyboard('{Escape}');
      expect(navigateSpy).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(trigger);

      await userEvent.click(trigger);
      await expect.element(page.getByRole('dialog', { name: '练习 2 · 基础节拍' })).toBeVisible();
      const shade = document.querySelector<HTMLElement>('.st-layer-shade');
      if (!shade) {
        throw new Error('No backdrop shade rendered');
      }
      shade.click();
      expect(navigateSpy).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(trigger);

      await userEvent.click(trigger);
      await vi.waitFor(() => {
        expect(document.activeElement).toBe(screen.getByRole('button', { name: '(a)，做对了' }));
      });
      await userEvent.click(screen.getByRole('button', { name: '关闭' }));
      await vi.waitFor(() => {
        expect(screen.queryByRole('dialog', { name: '练习 2 · 基础节拍' })).toBeNull();
      });
      expect(navigateSpy).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(trigger);
    });

    it('degrades silently when requestFullscreen is unavailable or rejects on entry clicks', async () => {
      const { router } = await renderChildBook();
      vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
      const unit1 = unitCard('第 1 单元 · 基础节拍');
      const lectureLink = within(unit1).getByRole('link', { name: /讲题/ });

      requestFullscreenSpy = await expectFullscreenDegradesSilently(
        lectureLink,
        requestFullscreenSpy,
      );
    });

    it('opens part-card for a blank-submitted practice whose parts are all none', async () => {
      const base = (await shelf.contents(ABRSM_BOOK_ID).json()) as BookContentsResponse;
      stubChildBookContents(ABRSM_BOOK_ID, {
        ...base,
        units: base.units.map((unit) =>
          unit.number === 1
            ? {
                ...unit,
                items: unit.items.map((item) =>
                  item.name === 'rhythm-practice-3' && item.kind === 'practice'
                    ? { ...item, submitted: true }
                    : item,
                ),
              }
            : unit,
        ),
      });
      const { router } = await renderChildBook();
      const navigateSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

      const unit1 = unitCard('第 1 单元 · 基础节拍');
      await userEvent.click(within(unit1).getByRole('button', { name: /练习 3/ }));
      await expect.element(page.getByRole('dialog', { name: '练习 3 · 基础节拍' })).toBeVisible();
      await userEvent.click(screen.getByRole('button', { name: '(a)，没做' }));

      expect(decodeURIComponent(String(navigateSpy.mock.calls[0][0]))).toBe(
        `/child/books/${ABRSM_BOOK_ID}/items/rhythm-practice-3?part=(a)`,
      );
    });

    it('supports keyboard navigation to open, move through and dismiss part-card', async () => {
      await renderChildBook();
      const unit1 = unitCard('第 1 单元 · 基础节拍');
      const trigger = within(unit1).getByRole('button', { name: /练习 2/ });
      trigger.focus();

      await userEvent.keyboard('{Enter}');
      await expect.element(page.getByRole('dialog', { name: '练习 2 · 基础节拍' })).toBeVisible();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: '(a)，做对了' }));

      await userEvent.tab();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: '(b)，做错了' }));

      await userEvent.keyboard('{Escape}');
      expect(document.activeElement).toBe(trigger);
    });
  });

  describe('book gone and errors', () => {
    it('shows the gone dialog over the book when taken back and returns to child home', async () => {
      const { fixture, router } = await renderChildBook();
      library.owned.set(
        ABRSM_BOOK_ID,
        (library.owned.get(ABRSM_BOOK_ID) ?? []).filter((id) => id !== XIAOMI_ID),
      );

      backToFront();
      await fixture.whenStable();

      await expect
        .element(page.getByRole('dialog', { name: '这本书不在你的书里了' }))
        .toBeVisible();
      await expectPageAtEverySize('child-book-gone');
      await acknowledgeGone(router);
    });

    it('shows the gone dialog when opening a book not assigned to the child', async () => {
      const { router } = await renderChildBook('moon-phases');
      await acknowledgeGone(router);
    });

    it('shows PageProblem on unexpected server error and retries cleanly', async () => {
      stubError(`get /api/child/books/${ABRSM_BOOK_ID}`, 500, 'internal');
      await renderChildBook();

      expect(screen.getByText(`错误编号 ${ERROR_NUMBER}`)).toBeTruthy();
      expect(await findSettingsLink()).toBeTruthy();
      await expectNoAxeViolations();

      stubChildShelf(library);
      await userEvent.click(screen.getByRole('button', { name: '重试' }));
      expect(await screen.findByRole('heading', { level: 1, name: ABRSM })).toBeTruthy();
    });

    it('sends an unauthenticated child or expired session to the child login', async () => {
      stubVisitor();
      stubRemembered();
      const { router } = await renderApp(`/child/books/${ABRSM_BOOK_ID}`);
      await expectChildLogin(router);
    });

    it('goes to the child login when the book api answers 401', async () => {
      stubError(`get /api/child/books/${ABRSM_BOOK_ID}`, 401, 'unauthenticated');
      stubRemembered();
      const { router } = await renderChildBook();
      await expectChildLogin(router);
    });

    it('recovers when the child session fails to load and the child retries', async () => {
      stubVisitor();
      stubError('get /api/child/me', 500, 'internal');
      await renderApp(`/child/books/${ABRSM_BOOK_ID}`);

      expect(screen.getByText(`错误编号 ${ERROR_NUMBER}`)).toBeTruthy();
      stubChildSignedIn();
      await userEvent.click(screen.getByRole('button', { name: '重试' }));
      expect(await screen.findByRole('heading', { level: 1, name: ABRSM })).toBeTruthy();
    });
  });
});
