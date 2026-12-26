import { screen } from '@testing-library/angular';
import { http, HttpResponse } from 'msw';
import type { MockInstance } from 'vitest';
import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../testing/accessibility';
import { renderApp } from '../../../testing/app';
import {
  cleanupLessonPlayerTest,
  confirmDialogAndExpectUrl,
  expectNoStartScreen,
  expectNoTransformedAncestor,
  expectStaleRefreshToPractice1,
  FakeLessonBackend,
  LECTURE_ITEM,
  PRACTICE_ITEM_1,
  stubLessonBackend,
  stubRequestFullscreen,
  stubSecondBookPractice,
  waitForStageRelayout,
} from '../../../testing/lesson-player';
import { ABRSM_BOOK_ID, stubLibrary } from '../../../testing/library';
import { worker } from '../../../testing/network';
import { moveMouseOffPage } from '../../../testing/pointer';
import {
  LINYUE,
  LINYUE_FAMILY_ID,
  LINYUE_WITHOUT_FAMILY,
  stubError,
  stubSignedIn,
} from '../../../testing/sample-data';
import { expectScreenshotsAtEverySize } from '../../../testing/screenshots';

const BOOK_ID = ABRSM_BOOK_ID;
const SECOND_BOOK_ID = 'carrot-counting';
const LOAD_TIMEOUT = { timeout: 10_000 };

/** Opens the parent preview route as signed-in parent 林悦. */
async function openParentPreview(itemName: string, bookId = BOOK_ID) {
  stubSignedIn();
  return renderApp(`/books/${bookId}/items/${itemName}`);
}

describe('ParentPreview', () => {
  let backend: FakeLessonBackend;
  let requestFullscreenSpy: MockInstance<() => Promise<void>>;

  beforeEach(() => {
    stubLibrary();
    backend = stubLessonBackend();
    requestFullscreenSpy = stubRequestFullscreen();
  });

  afterEach(async () => {
    await cleanupLessonPlayerTest(requestFullscreenSpy);
  });

  it('previews a practice with 预览 badge, locked answers, 看答案 reveal, no part-card, no start screen, and ZERO write requests (AC4)', async () => {
    const { router } = await openParentPreview(PRACTICE_ITEM_1);

    const revealButton = await screen.findByRole('button', { name: '看答案' }, LOAD_TIMEOUT);
    expectNoStartScreen();
    expect(document.title).toBe('练习 1-1 · 判断拍号 - 好奇星球');
    expect(screen.getByText('预览')).toBeTruthy();

    // No transformed ancestor on stage or fixed layers.
    const stage = document.querySelector<HTMLElement>('.lx-stage');
    expect(stage).not.toBeNull();
    if (stage) expectNoTransformedAncestor(stage);

    // Practice answers are locked; clicking an option does nothing.
    const option = await screen.findByRole('radio', { name: '3/4' });
    expect(option.getAttribute('aria-disabled')).toBe('true');
    option.click();
    expect(option.getAttribute('aria-checked')).toBe('false');

    // Clicking 看答案 reveals the right answer without opening part-card.
    await userEvent.click(revealButton);
    expect(screen.queryByRole('dialog', { name: '1-1 判断拍号' })).toBeNull();

    await moveMouseOffPage();
    await expectNoAxeViolations();
    await expectScreenshotsAtEverySize('player-preview', undefined, {
      prepare: waitForStageRelayout,
    });

    // Switch to lecture via question-menu directly with no start screen and no progress shown.
    await userEvent.click(screen.getByRole('button', { name: '换一道题' }));
    await userEvent.click(screen.getByRole('button', { name: /讲题/ }));
    await vi.waitFor(() => {
      expect(router.url).toBe(`/books/${BOOK_ID}/items/${LECTURE_ITEM}`);
    });
    expect(await screen.findByRole('button', { name: '下一幕' }, LOAD_TIMEOUT)).toBeTruthy();
    expectNoStartScreen();
    expect(document.title).toBe('讲题 1 · 判断拍号 - 好奇星球');
    expect(screen.getByText('预览')).toBeTruthy();

    // Closing returns to the parent book page.
    await userEvent.click(screen.getByRole('button', { name: '回到书本' }));
    await vi.waitFor(() => {
      expect(router.url).toBe(`/books/${BOOK_ID}`);
    });

    // Parent preview sends ZERO write requests.
    expect(backend.writes).toEqual([]);
    expect(backend.watchedItems).toEqual([]);
    expect(backend.submissions).toEqual([]);
    expect(backend.sessions).toEqual([]);
  });

  it('reloads cleanly when navigating to another book with the same item name', async () => {
    stubSecondBookPractice(SECOND_BOOK_ID, 'parent');

    const { router } = await openParentPreview(PRACTICE_ITEM_1);
    expect(await screen.findByRole('radio', { name: '6/8' }, LOAD_TIMEOUT)).toBeTruthy();
    expectNoStartScreen();

    await router.navigate(['/books', SECOND_BOOK_ID, 'items', PRACTICE_ITEM_1]);

    expect(await screen.findByRole('radio', { name: '9/8' }, LOAD_TIMEOUT)).toBeTruthy();
    expectNoStartScreen();
    expect(document.title).toBe('练习 1-1 · 第二册拍号 - 好奇星球');
    expect(backend.writes).toEqual([]);
  });

  it('refreshes contents and retries on stale 404 item_not_found', async () => {
    await openParentPreview(LECTURE_ITEM);
    await screen.findByRole('button', { name: '下一幕' }, LOAD_TIMEOUT);

    await expectStaleRefreshToPractice1(backend, 'parent', '看答案');
    expect(backend.writes).toEqual([]);
  });

  it('handles 409 book_not_acquired by returning to the book page', async () => {
    backend.acquired = false;
    const { router } = await openParentPreview(PRACTICE_ITEM_1);
    await confirmDialogAndExpectUrl(
      '这本书已经不在我家的书里了',
      '知道了',
      router,
      `/books/${BOOK_ID}`,
    );
  });

  it('handles 404 book_not_found with book-not-found problem page', async () => {
    stubError(
      `get /api/families/${LINYUE_FAMILY_ID}/books/missing-book/contents`,
      404,
      'book_not_found',
    );
    await openParentPreview(LECTURE_ITEM, 'missing-book');
    expect(await screen.findByRole('heading', { name: '找不到这本书' })).toBeTruthy();
    expect(document.title).toBe('找不到这本书 - 好奇星球');
  });

  it('handles 404 item_not_found with missing item dialog', async () => {
    const { router } = await openParentPreview('unknown-item');
    await confirmDialogAndExpectUrl('找不到这道题', '返回书本', router, `/books/${BOOK_ID}`);
  });

  it('shows 这部分还没解锁 when directly loading a locked unit item and clears it on same-book navigation to a free item', async () => {
    stubError(
      `get /api/families/${LINYUE_FAMILY_ID}/books/${BOOK_ID}/items/${LECTURE_ITEM}`,
      403,
      'unit_locked',
    );
    const { router } = await openParentPreview(LECTURE_ITEM);
    expect(await screen.findByRole('heading', { name: '这部分还没解锁' })).toBeTruthy();

    await router.navigate(['/books', BOOK_ID, 'items', PRACTICE_ITEM_1]);

    expect(await screen.findByRole('button', { name: '看答案' }, LOAD_TIMEOUT)).toBeTruthy();
    await vi.waitFor(() => {
      expect(screen.queryByRole('heading', { name: '这部分还没解锁' })).toBeNull();
    });
  });

  it('shows 这本书的解锁授权已失效 when switching items after unlock is revoked mid-session', async () => {
    const { router } = await openParentPreview(LECTURE_ITEM);
    await screen.findByRole('button', { name: '下一幕' }, LOAD_TIMEOUT);

    stubError(
      `get /api/families/${LINYUE_FAMILY_ID}/books/${BOOK_ID}/items/${PRACTICE_ITEM_1}`,
      403,
      'unit_locked',
    );
    await userEvent.click(screen.getByRole('button', { name: '换一道题' }));
    await userEvent.click(screen.getByRole('button', { name: /练习 1/ }));

    await confirmDialogAndExpectUrl(
      '这本书的解锁授权已失效',
      '知道了',
      router,
      `/books/${BOOK_ID}`,
    );
  });

  it('handles 404 family_not_found by leaving the lost family', async () => {
    let meCalls = 0;
    worker.use(
      http.get('/api/me', () => {
        meCalls += 1;
        return HttpResponse.json(meCalls === 1 ? LINYUE : LINYUE_WITHOUT_FAMILY);
      }),
      http.get('/api/join-requests', () => HttpResponse.json([])),
    );
    stubError(
      `get /api/families/${LINYUE_FAMILY_ID}/books/${BOOK_ID}/contents`,
      404,
      'family_not_found',
    );
    const { router } = await renderApp(`/books/${BOOK_ID}/items/${LECTURE_ITEM}`);
    await vi.waitFor(() => {
      expect(router.url).toBe('/start');
    });
  });
});
