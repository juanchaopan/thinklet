import { screen, within } from '@testing-library/angular';
import { http, HttpResponse } from 'msw';
import type { MockInstance } from 'vitest';
import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../testing/accessibility';
import { renderApp } from '../../../testing/app';
import { stubChildShelf } from '../../../testing/child-books';
import { expectChildLogin, stubChildSignedIn, stubRemembered } from '../../../testing/child-login';
import {
  cleanupLessonPlayerTest,
  confirmDialogAndExpectUrl,
  expectNoStartScreen,
  expectNoTransformedAncestor,
  expectStaleRefreshToPractice1,
  FakeLessonBackend,
  LECTURE_ITEM,
  PRACTICE_ITEM_1,
  PRACTICE_ITEM_2,
  stubLessonBackend,
  stubRequestFullscreen,
  stubSecondBookPractice,
  waitForStageRelayout,
} from '../../../testing/lesson-player';
import { ABRSM_BOOK_ID, stubLibrary } from '../../../testing/library';
import { worker } from '../../../testing/network';
import { moveMouseOffPage, nextFrames, resetFocusModality } from '../../../testing/pointer';
import { ERROR_NUMBER, errorBody, stubError, stubVisitor } from '../../../testing/sample-data';
import { expectScreenshotsAtEverySize } from '../../../testing/screenshots';

const BOOK_ID = ABRSM_BOOK_ID;
const SECOND_BOOK_ID = 'carrot-counting';
const LOAD_TIMEOUT = { timeout: 10_000 };

/** Opens the child player route as 小米 with no parent signed in. */
async function openChildPlayer(itemName: string, query = '') {
  stubVisitor();
  stubChildSignedIn();
  return renderApp(`/child/books/${BOOK_ID}/items/${itemName}${query}`);
}

/** Captures the current player screen across phone, tablet and desktop after axe checks. */
async function expectPlayerScreenshots(name: string): Promise<void> {
  await moveMouseOffPage();
  // Let TeachPaper.sink (.tl-down, 180 ms timer) finish before axe settles transitions so the
  // clicked option tile does not stay promoted across the phone viewport resize and trigger
  // partial-tile re-rasterization when it demotes.
  await vi.waitFor(() => {
    expect(document.querySelector('.tl-down')).toBeNull();
  });
  await nextFrames();
  await expectNoAxeViolations();
  await nextFrames();
  await expectScreenshotsAtEverySize(name, undefined, { prepare: waitForStageRelayout });
}

/** Finds a choice option tile on stage by its accessible label. */
function optionRadio(label: string): HTMLElement {
  return screen.getByRole('radio', { name: label });
}

/** Submits part (a) of practice 1 while the submission endpoint rejects with the given error. */
async function submitPracticeWithError(
  status: number,
  code: Parameters<typeof errorBody>[0],
  dialogTitle: string,
  actionLabel: string,
): Promise<void> {
  const { router } = await openChildPlayer(PRACTICE_ITEM_1);
  await screen.findByRole('button', { name: '提交' }, LOAD_TIMEOUT);
  worker.use(
    http.post(`/api/child/books/${BOOK_ID}/items/${PRACTICE_ITEM_1}/parts/:tag/submission`, () =>
      HttpResponse.json(errorBody(code), { status }),
    ),
  );
  await userEvent.click(optionRadio('6/8'));
  await userEvent.click(screen.getByRole('button', { name: '提交' }));
  await confirmDialogAndExpectUrl(dialogTitle, actionLabel, router, `/child/books/${BOOK_ID}`);
}

describe('ChildPlayer', () => {
  let backend: FakeLessonBackend;
  let requestFullscreenSpy: MockInstance<() => Promise<void>>;

  beforeEach(async () => {
    await resetFocusModality();
    await moveMouseOffPage();
    const library = stubLibrary();
    stubChildShelf(library);
    backend = stubLessonBackend();
    requestFullscreenSpy = stubRequestFullscreen();
  });

  afterEach(async () => {
    await cleanupLessonPlayerTest(requestFullscreenSpy);
  });

  describe('loading screen and lecture playback (AC6, AC7, AC9)', () => {
    it('enters the lecture stage directly without 准备好了 or 开始, records watched once, sends zero requests on lecture answer, and tracks study time', async () => {
      const { router } = await openChildPlayer(LECTURE_ITEM);

      // Scene 1 opens directly on stage, finishes speaking its short silent clip and lights up 下一幕.
      const nextButton = await screen.findByRole('button', { name: '下一幕' }, LOAD_TIMEOUT);
      expectNoStartScreen();
      expect(document.title).toBe('讲题 1 · 判断拍号 - 好奇星球');
      await vi.waitFor(() => {
        expect(nextButton.classList.contains('st-ready')).toBe(true);
      });

      // Fixed stage layers must have no transformed ancestor.
      const stage = document.querySelector<HTMLElement>('.lx-stage');
      const menuLayer = document.querySelector<HTMLElement>('.st-layer');
      const titleMore = document.querySelector<HTMLElement>('.st-qt-more');
      expect(stage).not.toBeNull();
      if (stage) expectNoTransformedAncestor(stage);
      if (menuLayer) expectNoTransformedAncestor(menuLayer);
      if (titleMore) expectNoTransformedAncestor(titleMore);

      await expectPlayerScreenshots('player-lecture');

      // Study session opened on start.
      await vi.waitFor(() => {
        expect(backend.sessions).toHaveLength(1);
      });
      expect(backend.sessions[0].item).toBe(LECTURE_ITEM);

      // Move to scene 2 (interactive answer).
      await userEvent.click(nextButton);
      const answerOption = await screen.findByRole('radio', { name: '6/8' });
      const writesBeforeAnswer = backend.writes.length;

      // Answer wrong once (retry) then right: ZERO requests for lecture answers (AC7).
      await userEvent.click(optionRadio('3/4'));
      await vi.waitFor(() => {
        expect(screen.getByText('再数一数，三个八分音符为一拍。')).toBeTruthy();
      });
      expect(backend.writes.length).toBe(writesBeforeAnswer);
      expect(backend.submissions).toHaveLength(0);

      await userEvent.click(answerOption);
      await vi.waitFor(() => {
        expect(backend.watchedItems).toEqual([LECTURE_ITEM]);
      });
      expect(backend.submissions).toHaveLength(0);
      expect(await screen.findByRole('button', { name: '从头再讲一遍' })).toBeTruthy();

      // Leaving exits player back to the child's book contents page.
      await userEvent.click(screen.getByRole('button', { name: '回到书本' }));
      await vi.waitFor(() => {
        expect(router.url).toBe(`/child/books/${BOOK_ID}`);
      });
    });

    it('offers 再试一次 on load failure and enters the stage directly without 准备好了 or 开始 once retried', async () => {
      backend.failNextItemLoad = true;
      await openChildPlayer(LECTURE_ITEM);

      const retry = await screen.findByRole('button', { name: '再试一次' }, LOAD_TIMEOUT);
      expect(screen.getByText('网络可能断了，请再试一次')).toBeTruthy();
      await userEvent.click(retry);

      expect(await screen.findByRole('button', { name: '下一幕' }, LOAD_TIMEOUT)).toBeTruthy();
      expectNoStartScreen();
    });

    it('refreshes contents and retries with the fresh hash on stale 404 item_not_found', async () => {
      await openChildPlayer(LECTURE_ITEM);
      await screen.findByRole('button', { name: '下一幕' }, LOAD_TIMEOUT);

      await expectStaleRefreshToPractice1(backend, 'child', '提交');
    });

    it('stacks expanded question-title (.st-qt-more) and question-menu (.st-layer) strictly above the mid-scene wait pill', async () => {
      // Use a fresh version hash so narration's module cache cannot reuse finish.wav from earlier tests.
      backend.versions.set(LECTURE_ITEM, 'd'.repeat(64));
      worker.use(
        http.get(`/api/books/${BOOK_ID}/items/${LECTURE_ITEM}/files/narration/finish.wav`, () =>
          HttpResponse.error(),
        ),
      );

      await openChildPlayer(LECTURE_ITEM);
      const nextButton = await screen.findByRole('button', { name: '下一幕' }, LOAD_TIMEOUT);
      await userEvent.click(nextButton);

      const pill = await vi.waitFor(() => {
        const el = document.querySelector<HTMLButtonElement>(
          'button.pl-scene-pill.pl-scene-failed',
        );
        expect(el?.textContent).toContain('没加载出来，点此重试');
        return el;
      });
      if (!pill) throw new Error('Expected scene wait pill to be rendered');

      const pillRect = pill.getBoundingClientRect();
      const pillX = pillRect.left + pillRect.width / 2;
      const pillY = pillRect.top + pillRect.height / 2;

      // Expand question-title: .st-qt-more hangs directly below the title over the pill and must stack above it.
      await userEvent.click(screen.getByRole('button', { name: '展开题目' }));
      const titleMore = await vi.waitFor(() => {
        const el = document.querySelector<HTMLElement>('.st-qt-more');
        expect(el).not.toBeNull();
        expect(el?.hidden).toBe(false);
        return el;
      });
      if (!titleMore) throw new Error('Expected .st-qt-more to be visible');
      const titleHits = document.elementsFromPoint(pillX, pillY);
      const titleMoreIndex = titleHits.findIndex((el) => titleMore.contains(el));
      const pillIndexUnderTitle = titleHits.findIndex((el) => pill.contains(el));
      expect(titleMoreIndex).toBeGreaterThanOrEqual(0);
      expect(pillIndexUnderTitle).toBeGreaterThan(titleMoreIndex);

      // Open question-menu: .st-layer covers the stage and must stack above the pill and stay clickable.
      await userEvent.click(screen.getByRole('button', { name: '换一道题' }));
      const menuDialog = await screen.findByRole('dialog', { name: '换一道题' });
      expect(menuDialog.hidden).toBe(false);
      const menuHits = document.elementsFromPoint(pillX, pillY);
      const menuLayerIndex = menuHits.findIndex((el) => menuDialog.contains(el));
      const pillIndexUnderMenu = menuHits.findIndex((el) => pill.contains(el));
      expect(menuLayerIndex).toBeGreaterThanOrEqual(0);
      expect(pillIndexUnderMenu).toBeGreaterThan(menuLayerIndex);

      // Closing the menu dialog via its close button succeeds without hitting the wait pill beneath it.
      await userEvent.click(within(menuDialog).getByRole('button', { name: '关上' }));
      await vi.waitFor(() => {
        expect(menuDialog.hidden).toBe(true);
      });
    });
  });

  describe('practice flow, part-card, redo, ?part and mute persistence (AC8)', () => {
    it('submits each page, shows part-card at round end, supports redo, and preserves mute across item switch', async () => {
      const { router } = await openChildPlayer(PRACTICE_ITEM_1);

      const submit = await screen.findByRole('button', { name: '提交' }, LOAD_TIMEOUT);
      expectNoStartScreen();
      expect(document.title).toBe('练习 1-1 · 判断拍号 - 好奇星球');
      await expectPlayerScreenshots('player-practice');

      // Part (a): answer right.
      await userEvent.click(optionRadio('6/8'));
      await userEvent.click(submit);

      // Part (b): answer wrong.
      await userEvent.click(await screen.findByRole('radio', { name: '4/4' }));
      await userEvent.click(screen.getByRole('button', { name: '提交' }));

      // Part (c): submit blank.
      await screen.findByRole('radio', { name: '2/4' });
      await userEvent.click(screen.getByRole('button', { name: '提交' }));

      await vi.waitFor(() => {
        expect(backend.submissions.map((item) => item.part)).toEqual(['(a)', '(b)', '(c)']);
      });

      const cardDialog = await screen.findByRole('dialog', { name: '1-1 判断拍号' }, LOAD_TIMEOUT);
      expect(cardDialog.hidden).toBe(false);
      expectNoTransformedAncestor(cardDialog);
      expect(within(cardDialog).getByRole('button', { name: '(a)，做对了' })).toBeTruthy();
      expect(within(cardDialog).getByRole('button', { name: '(b)，做错了' })).toBeTruthy();
      expect(within(cardDialog).getByRole('button', { name: '(c)，没做' })).toBeTruthy();
      await expectPlayerScreenshots('player-part-card');

      // Pick part (b) on the card to start a redo round.
      await userEvent.click(within(cardDialog).getByRole('button', { name: '(b)，做错了' }));
      await vi.waitFor(() => {
        expect(cardDialog.hidden).toBe(true);
      });
      expect(screen.getByRole('button', { name: '提交' })).toBeTruthy();

      // Mute feedback sound, then switch to practice 2 via question-menu without a second 开始 click.
      await userEvent.click(screen.getByRole('button', { name: '关掉提示音' }));
      expect(screen.getByRole('button', { name: '打开提示音' }).getAttribute('aria-pressed')).toBe(
        'true',
      );

      await userEvent.click(screen.getByRole('button', { name: '换一道题' }));
      await userEvent.click(screen.getByRole('button', { name: /练习 2/ }));

      await vi.waitFor(() => {
        expect(router.url).toBe(`/child/books/${BOOK_ID}/items/${PRACTICE_ITEM_2}`);
      });
      expectNoStartScreen();
      expect(document.title).toBe('练习 1-2 · 判断拍号 - 好奇星球');
      expect(
        (await screen.findByRole('button', { name: '打开提示音' })).getAttribute('aria-pressed'),
      ).toBe('true');
    }, 30_000);

    it('opens part-card first for a previously submitted practice', async () => {
      backend.submitted.set(PRACTICE_ITEM_1, true);
      backend.results.set(PRACTICE_ITEM_1, { '(a)': 'right', '(b)': 'wrong', '(c)': 'none' });

      await openChildPlayer(PRACTICE_ITEM_1);
      const card = await screen.findByRole('dialog', { name: '1-1 判断拍号' }, LOAD_TIMEOUT);
      expectNoStartScreen();
      expect(card.hidden).toBe(false);
    });

    it('skips part-card and starts at the requested ?part tag', async () => {
      backend.submitted.set(PRACTICE_ITEM_1, true);
      backend.results.set(PRACTICE_ITEM_1, { '(a)': 'right', '(b)': 'wrong', '(c)': 'none' });

      const { router } = await openChildPlayer(PRACTICE_ITEM_1, '?part=(b)');
      await vi.waitFor(() => {
        expect(router.url).toContain('part=');
      });
      expect(await screen.findByRole('radio', { name: '4/4' }, LOAD_TIMEOUT)).toBeTruthy();
      expectNoStartScreen();
      const hiddenCard = document.querySelector<HTMLElement>('.st-pc');
      expect(hiddenCard?.hidden).toBe(true);
    });

    it('reloads and submits to the new book when navigating to another book with the same item name', async () => {
      const second = stubSecondBookPractice(SECOND_BOOK_ID, 'child');

      const { router } = await openChildPlayer(PRACTICE_ITEM_1);
      expect(await screen.findByRole('radio', { name: '6/8' }, LOAD_TIMEOUT)).toBeTruthy();

      await router.navigate(['/child/books', SECOND_BOOK_ID, 'items', PRACTICE_ITEM_1]);

      expect(await screen.findByRole('radio', { name: '9/8' }, LOAD_TIMEOUT)).toBeTruthy();
      expectNoStartScreen();
      expect(document.title).toBe('练习 1-1 · 第二册拍号 - 好奇星球');

      await userEvent.click(optionRadio('9/8'));
      await userEvent.click(screen.getByRole('button', { name: '提交' }));

      await vi.waitFor(() => {
        expect(second.submissions).toEqual(['(a)']);
      });
      expect(backend.submissions).toEqual([]);
    });
  });

  describe('offline queue and recovery', () => {
    it('queues failed submissions, shows offline card, and resends via 再试一次 and online event', async () => {
      backend.offlineSubmissions = true;
      await openChildPlayer(PRACTICE_ITEM_1);

      // Submit all 3 parts while offline.
      await userEvent.click(await screen.findByRole('radio', { name: '6/8' }, LOAD_TIMEOUT));
      await userEvent.click(screen.getByRole('button', { name: '提交' }));
      await userEvent.click(await screen.findByRole('radio', { name: '3/4' }));
      await userEvent.click(screen.getByRole('button', { name: '提交' }));
      await userEvent.click(await screen.findByRole('radio', { name: '2/4' }));
      await userEvent.click(screen.getByRole('button', { name: '提交' }));

      // Offline card shows with message and 再试一次.
      expect(await screen.findByText('网络断了，连上以后就交上')).toBeTruthy();
      const retry = screen.getByRole('button', { name: '再试一次' });
      await expectPlayerScreenshots('player-offline');

      // Clicking 再试一次 while still offline keeps the offline card up.
      await userEvent.click(retry);
      expect(screen.getByText('网络断了，连上以后就交上')).toBeTruthy();

      // Reconnecting automatically flushes queued submissions and shows the scored part card.
      backend.offlineSubmissions = false;
      window.dispatchEvent(new Event('online'));

      const cardDialog = await screen.findByRole('dialog', { name: '1-1 判断拍号' }, LOAD_TIMEOUT);
      await vi.waitFor(() => {
        expect(within(cardDialog).getByRole('button', { name: '(a)，做对了' })).toBeTruthy();
        expect(within(cardDialog).getByRole('button', { name: '(b)，做对了' })).toBeTruthy();
        expect(within(cardDialog).getByRole('button', { name: '(c)，做对了' })).toBeTruthy();
      });
    });

    it('shows the missing-item dialog instead of deadlocking when submission returns item_not_found', async () => {
      await submitPracticeWithError(404, 'item_not_found', '找不到这道题', '返回目录');
    });
  });

  describe('gone book, missing item and auth failures', () => {
    it('shows the gone-book dialog when the book is no longer assigned and navigates to child home', async () => {
      backend.childAssigned = false;
      const { router } = await openChildPlayer(LECTURE_ITEM);
      await confirmDialogAndExpectUrl('这本书不在你的书里了', '知道了', router, '/child/home');
    });

    it('shows missing-item dialog for an unknown item and returns to the book contents page', async () => {
      const { router } = await openChildPlayer('unknown-item');
      await confirmDialogAndExpectUrl(
        '找不到这道题',
        '返回目录',
        router,
        `/child/books/${BOOK_ID}`,
      );
    });

    it('shows 这部分还没解锁 when directly loading a locked unit item and clears it on same-book navigation to a free item', async () => {
      stubError(`get /api/child/books/${BOOK_ID}/items/${PRACTICE_ITEM_1}`, 403, 'unit_locked');
      const { router } = await openChildPlayer(PRACTICE_ITEM_1);
      expect(await screen.findByRole('heading', { name: '这部分还没解锁' })).toBeTruthy();

      await router.navigate(['/child/books', BOOK_ID, 'items', LECTURE_ITEM]);

      expect(await screen.findByRole('button', { name: '下一幕' }, LOAD_TIMEOUT)).toBeTruthy();
      await vi.waitFor(() => {
        expect(screen.queryByRole('heading', { name: '这部分还没解锁' })).toBeNull();
      });
    });

    it('shows 这本书的解锁授权已失效 when a practice submission returns 403 unit_locked mid-session', async () => {
      await submitPracticeWithError(403, 'unit_locked', '这本书的解锁授权已失效', '知道了');
    });

    it('redirects an unauthenticated child to child login', async () => {
      stubVisitor();
      stubRemembered();
      const { router } = await renderApp(`/child/books/${BOOK_ID}/items/${LECTURE_ITEM}`);
      await expectChildLogin(router);
    });

    it('recovers when child/me fails with 500 and the child retries', async () => {
      stubVisitor();
      stubError('get /api/child/me', 500, 'internal');
      await renderApp(`/child/books/${BOOK_ID}/items/${LECTURE_ITEM}`);
      expect(screen.getByText(`错误编号 ${ERROR_NUMBER}`)).toBeTruthy();
      stubChildSignedIn();
      await userEvent.click(screen.getByRole('button', { name: '重试' }));
      expect(await screen.findByRole('button', { name: '下一幕' }, LOAD_TIMEOUT)).toBeTruthy();
      expectNoStartScreen();
    });
  });
});
