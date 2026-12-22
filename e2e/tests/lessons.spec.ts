import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { expectAccessiblePage } from '../support/accessibility.ts';
import {
  LESSON_BOOK,
  acquireBook,
  addReadersDialog,
  bookCard,
  bookPage,
  pickFilter,
  readerRadio,
  readerRow,
  setReaders,
} from '../support/books.ts';
import {
  familyWithXiaomi,
  familyWithXiaomiWithPassword,
  xiaomiSignsIn,
} from '../support/children.ts';
import { expect, test, type OpenParentPage } from '../support/fixtures.ts';
import {
  LESSON_ITEMS,
  LESSON_UNITS,
  childBookPage,
  childItemPage,
  expectLessonStarted,
  expectNoTransformedAncestors,
  parentPreviewPage,
  pressFillKey,
  trackApiWrites,
  trackComponentResponses,
  trackThirdPartyRequests,
  unitCard,
} from '../support/lessons.ts';
import { collectPageProblems, settle } from '../support/page-problems.ts';

/** Minimum foreground duration so `StudySessionTimer` flushes a non-zero `PATCH` on leave. */
const MIN_SESSION_MS = 1_200;

/** Accessible name of a watched lecture tile on parent and child book pages. */
const WATCHED_LECTURE = /^讲题\s*，看完了$/;

/** Sets up 林悦's family with 小米 assigned `英皇乐理五级精讲`, signs 小米 in, and starts problem/origin tracking. */
async function setupAssignedLessonBook(
  page: Page,
  openParentPage: OpenParentPage,
  request: APIRequestContext,
) {
  const linyue = await familyWithXiaomiWithPassword(openParentPage, request);
  const { admin, family, child } = linyue;
  await acquireBook(admin, family.id, LESSON_BOOK.id);
  await setReaders(admin, family.id, LESSON_BOOK.id, [child.id]);

  const childProblems = await collectPageProblems(page);
  await xiaomiSignsIn(page, linyue);
  const childThirdParty = trackThirdPartyRequests(page, new URL(page.url()).origin);
  return { admin, childProblems, childThirdParty };
}

/** Verifies Unit 1 and Unit 2 show zero progress on a parent or child book page. */
async function expectEmptyBookProgress(page: Page): Promise<void> {
  const u1 = unitCard(page, LESSON_UNITS.unit1);
  await expect(u1.getByRole('link', { name: '讲题', exact: true })).toBeVisible();
  await expect(u1.getByRole('link', { name: /练习 1.*0\/2/ })).toBeVisible();
  await expect(u1.getByRole('link', { name: /练习 2.*0\/2/ })).toBeVisible();

  const u2 = unitCard(page, LESSON_UNITS.unit2);
  await expect(u2.getByRole('link', { name: '讲题', exact: true })).toBeVisible();
  await expect(u2.getByRole('link', { name: /练习 1.*0\/2/ })).toBeVisible();
}

/** Waits for a practice `part-card` dialog and checks the two chip states (`做对了` / `做错了`). */
async function expectTwoPartCard(
  card: Locator,
  firstState: '做对了' | '做错了',
  secondState: '做对了' | '做错了',
): Promise<void> {
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card.getByRole('button', { name: `(a)，${firstState}` })).toBeVisible();
  await expect(card.getByRole('button', { name: `(b)，${secondState}` })).toBeVisible();
}

/** Dismisses an open `part-card` with Escape and leaves back to the child's book contents page. */
async function leavePracticeFromCard(page: Page, card: Locator): Promise<void> {
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await page.getByRole('button', { name: '回到书本' }).click();
  await expect(page).toHaveURL(childBookPage(LESSON_BOOK.id));
}

/** Runs the parent preview walkthrough on `rhythm-practice-1` and `rhythm-intro`, verifying zero writes. */
async function verifyParentPreview(admin: Page): Promise<void> {
  const writes = trackApiWrites(admin);
  const thirdParty = trackThirdPartyRequests(admin, new URL(admin.url()).origin);

  const u1 = unitCard(admin, LESSON_UNITS.unit1);
  await u1.getByRole('link', { name: /练习 1/ }).click();
  await expect(admin).toHaveURL(parentPreviewPage(LESSON_BOOK.id, LESSON_ITEMS.rhythmPractice1));
  await expectLessonStarted(admin);

  await expect(admin.getByText('预览', { exact: true })).toBeVisible();
  await expectNoTransformedAncestors(admin, ['.lx-stage', '.st-pc', '.st-layer', '.st-qt-more']);

  const lockedOption = admin.getByRole('radio', { name: '2/4' });
  await expect(lockedOption).toHaveAttribute('aria-disabled', 'true');
  await lockedOption.click({ force: true });
  await expect(lockedOption).toHaveAttribute('aria-checked', 'false');

  await admin.getByRole('button', { name: '看答案' }).click();
  await expect(admin.getByRole('dialog', { name: '1-1 拍号选择' })).toHaveCount(0);
  await expectAccessiblePage(admin);

  // Switch to the unit's lecture via question-menu with no 开始 or 准备好了 curtain.
  await admin.getByRole('button', { name: '换一道题' }).click();
  await admin.getByRole('button', { name: /基础节拍 讲题/ }).click();
  await expect(admin).toHaveURL(parentPreviewPage(LESSON_BOOK.id, LESSON_ITEMS.rhythmIntro));
  await expect(admin.getByRole('button', { name: '下一幕' })).toBeVisible({ timeout: 20_000 });
  await expectLessonStarted(admin);
  await expect(admin.getByText('预览', { exact: true })).toBeVisible();

  await admin.getByRole('button', { name: '回到书本' }).click();
  await expect(admin).toHaveURL(bookPage(LESSON_BOOK.id));
  await settle(admin);

  expect(writes).toEqual([]);
  expect(thirdParty).toEqual([]);
}

/** Exercises the child lecture player: loading screen, speed, next/prev, answer, watched, replay, study session. */
async function watchLectureAndLeave(page: Page): Promise<void> {
  const writes = trackApiWrites(page);

  const sessionOpened = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname ===
        `/api/child/books/${LESSON_BOOK.id}/items/${LESSON_ITEMS.rhythmIntro}/sessions`,
  );

  await unitCard(page, LESSON_UNITS.unit1).getByRole('link', { name: '讲题', exact: true }).click();
  await expect(page).toHaveURL(childItemPage(LESSON_BOOK.id, LESSON_ITEMS.rhythmIntro));
  await expectLessonStarted(page);

  const sessionResponse = await sessionOpened;
  expect(sessionResponse.status()).toBe(201);
  const openedAt = Date.now();
  const { id: sessionId } = (await sessionResponse.json()) as { id: string };

  const next = page.getByRole('button', { name: '下一幕' });
  await expect(next).toHaveClass(/st-ready/, { timeout: 10_000 });
  await expectNoTransformedAncestors(page, ['.lx-stage', '.st-layer', '.st-qt-more']);
  await expectAccessiblePage(page);

  // Adjust narration speed via the vertical slider popup, then close with Escape.
  await page.getByRole('button', { name: '语速 1×' }).click();
  const slider = page.getByRole('slider', { name: '语速' });
  await expect(slider).toBeVisible();
  await slider.press('ArrowUp');
  await expect(page.getByRole('button', { name: '语速 1.05×' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(slider).toBeHidden();

  // Exercise 下一幕, 上一幕, and return to scene 2.
  await next.click();
  await expect(page.getByRole('radio', { name: '4/4' })).toBeVisible();
  await page.getByRole('button', { name: '上一幕' }).click();
  await expect(next).toHaveClass(/st-ready/, { timeout: 10_000 });
  await next.click();
  await expect(page.getByRole('radio', { name: '4/4' })).toBeVisible();

  // Answering the lecture question sends zero practice submissions and marks watched once.
  const watchedResponse = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' &&
      new URL(response.url()).pathname ===
        `/api/child/books/${LESSON_BOOK.id}/items/${LESSON_ITEMS.rhythmIntro}/watched`,
  );
  await page.getByRole('radio', { name: '4/4' }).click();
  expect((await watchedResponse).status()).toBe(204);

  const replay = page.getByRole('button', { name: '从头再讲一遍' });
  await expect(replay).toBeVisible({ timeout: 10_000 });
  expect(writes.filter((write) => write.pathname.includes('/submission'))).toEqual([]);

  // Replay restarts from scene 1 without recording watched a second time.
  await replay.click();
  await expect(next).toBeVisible();

  // Ensure >= 1s foreground time so leaving flushes `PATCH /api/child/study-sessions/:id`.
  const remaining = MIN_SESSION_MS - (Date.now() - openedAt);
  if (remaining > 0) {
    await page.waitForTimeout(remaining);
  }
  const sessionPatched = page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' &&
      new URL(response.url()).pathname === `/api/child/study-sessions/${sessionId}`,
  );
  await page.getByRole('button', { name: '回到书本' }).click();
  expect((await sessionPatched).status()).toBe(204);
  await expect(page).toHaveURL(childBookPage(LESSON_BOOK.id));
}

/** Completes `rhythm-practice-1` (choice) with a wrong answer, redoes via `part-card`, then switches to practice 2. */
async function completeChoicePracticeAndSwitch(page: Page): Promise<void> {
  await unitCard(page, LESSON_UNITS.unit1)
    .getByRole('link', { name: /练习 1/ })
    .click();
  await expect(page).toHaveURL(childItemPage(LESSON_BOOK.id, LESSON_ITEMS.rhythmPractice1));
  await expectLessonStarted(page);
  await expectAccessiblePage(page);

  // Part (a) right (`3/4`), Part (b) wrong (`4/4`; right is `2/4`).
  await page.getByRole('radio', { name: '3/4' }).click();
  await page.getByRole('button', { name: '提交' }).click();
  await page.getByRole('radio', { name: '4/4' }).click();
  await page.getByRole('button', { name: '提交' }).click();

  const card = page.getByRole('dialog', { name: '1-1 拍号选择' });
  await expectTwoPartCard(card, '做对了', '做错了');
  await expectNoTransformedAncestors(page, ['.st-pc']);

  // Redo part (b) directly from `part-card` and get it right.
  await card.getByRole('button', { name: '(b)，做错了' }).click();
  await expect(card).toBeHidden();
  await page.getByRole('radio', { name: '2/4' }).click();
  await page.getByRole('button', { name: '提交' }).click();
  await expectTwoPartCard(card, '做对了', '做对了');

  // Dismiss part-card and switch to practice 2 via question-menu without 开始 or 准备好了.
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await page.getByRole('button', { name: '换一道题' }).click();
  await page.getByRole('button', { name: /基础节拍 练习 2/ }).click();
  await expect(page).toHaveURL(childItemPage(LESSON_BOOK.id, LESSON_ITEMS.rhythmPractice2));
  await expect(page.getByRole('textbox', { name: '分子：空' })).toBeVisible({ timeout: 20_000 });
  await expectLessonStarted(page);
}

/** Completes `rhythm-practice-2` (fill) using on-screen keypad + physical keyboard, then redoes via `?part=(b)`. */
async function completeFillPracticeAndRedoViaContents(page: Page): Promise<void> {
  // Part (a): on-screen 0-9 keypad + 退格 backspace (`top='4'`, `bottom='4'`).
  await expect(page.getByRole('textbox', { name: '分子：空' })).toBeVisible();
  await pressFillKey(page, '5');
  await pressFillKey(page, '退格');
  await pressFillKey(page, '退格');
  await pressFillKey(page, '4');
  await pressFillKey(page, '4');
  await expect(page.getByRole('textbox', { name: '分子：4' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: '分母：4' })).toBeVisible();
  await page.getByRole('button', { name: '提交' }).click();

  // Part (b): physical keyboard typing + Backspace, submitting wrong (`2`) first.
  const beatsBox = page.getByRole('textbox', { name: '拍数：空' });
  await expect(beatsBox).toBeVisible();
  await beatsBox.click();
  await page.keyboard.press('5');
  await expect(page.getByRole('textbox', { name: '拍数：5' })).toBeVisible();
  await page.keyboard.press('Backspace');
  await expect(page.getByRole('textbox', { name: '拍数：空' })).toBeVisible();
  await page.keyboard.press('2');
  await expect(page.getByRole('textbox', { name: '拍数：2' })).toBeVisible();
  await page.getByRole('button', { name: '提交' }).click();

  const card = page.getByRole('dialog', { name: '1-2 拍号填空' });
  await expectTwoPartCard(card, '做对了', '做错了');
  await leavePracticeFromCard(page, card);

  const u1 = unitCard(page, LESSON_UNITS.unit1);
  await expect(u1.getByRole('button', { name: /练习 1.*2\/2/ })).toBeVisible();
  await expect(u1.getByRole('button', { name: /练习 2.*1\/2/ })).toBeVisible();

  // Submitted practice tile opens hosted `part-card`; picking `(b)` opens `?part=(b)` directly.
  await u1.getByRole('button', { name: /练习 2.*1\/2/ }).click();
  const hostedCard = page.getByRole('dialog', { name: '练习 2 · 基础节拍' });
  await expect(hostedCard).toBeVisible();
  await hostedCard.getByRole('button', { name: '(b)，做错了' }).click();

  await expect(page).toHaveURL(
    new RegExp(
      `${childItemPage(LESSON_BOOK.id, LESSON_ITEMS.rhythmPractice2)}\\?part=(?:\\(b\\)|%28b%29)$`,
    ),
  );
  await expectLessonStarted(page);
  await expect(card).toBeHidden();

  // Fix part (b) with physical keyboard (`3`) and submit.
  await page.getByRole('textbox', { name: '拍数：空' }).click();
  await page.keyboard.press('3');
  await expect(page.getByRole('textbox', { name: '拍数：3' })).toBeVisible();
  await page.getByRole('button', { name: '提交' }).click();

  await expectTwoPartCard(card, '做对了', '做对了');
  await leavePracticeFromCard(page, card);
}

// End-to-end journey for `英皇乐理五级精讲` with the fixed 2-unit / 5-item
// fixtures uploaded into throwaway storage before `rebuild` (.docs/design/
// lessons.md, rules.md, interfaces.md): parent acquisition, assignment, and
// read-only preview (AC1, AC4); child clearing 新, watching a lecture with
// study-session tracking (AC6, AC7, AC9); completing choice and fill practices
// via on-screen keypad and physical keyboard, `part-card`, and redo (AC8,
// AC10); and identical progress on the parent's book page (AC5).
test.describe('music theory lessons', () => {
  // Multi-actor journeys load audio, exercise multiple players, and run axe on every screen.
  test.slow();

  test('parent finds, acquires, assigns 英皇乐理五级精讲, and previews items without creating any records', async ({
    openParentPage,
  }) => {
    const { admin } = await familyWithXiaomi(openParentPage);
    const problems = await collectPageProblems(admin);

    await admin.goto('/');
    await pickFilter(admin, '学科', ['音乐']);
    const card = bookCard(admin, LESSON_BOOK.title);
    await expect(card).toBeVisible();
    await expect(card.getByText('四年级～初二')).toBeVisible();
    await expect(card.getByText('音乐')).toBeVisible();

    await card.getByRole('link', { name: LESSON_BOOK.title }).click();
    await expect(admin).toHaveURL(bookPage(LESSON_BOOK.id));
    await expect(admin.getByText('获取以后可以预览每一道题。')).toBeVisible();
    await expect(admin.getByRole('region', { name: '目录' }).getByRole('link')).toHaveCount(0);
    await expectAccessiblePage(admin);

    // Acquire and assign to 小米 from the book page.
    await admin.getByRole('button', { name: '获取', exact: true }).click();
    await expect(admin.getByText('已获取')).toBeVisible();
    await expect(admin.getByText('获取以后可以预览每一道题。')).toHaveCount(0);

    await admin.getByRole('button', { name: '选择谁能读' }).click();
    const dialog = addReadersDialog(admin, LESSON_BOOK.title);
    await readerRow(dialog, '小米').click();
    await dialog.getByRole('button', { name: '确定' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(readerRadio(admin, '小米')).toHaveAttribute('aria-checked', 'true');
    await expectEmptyBookProgress(admin);

    await verifyParentPreview(admin);

    // After previewing both practice and lecture, 小米's progress is still empty.
    await admin.reload();
    await expect(readerRadio(admin, '小米')).toHaveAttribute('aria-checked', 'true');
    await expectEmptyBookProgress(admin);
    expect(problems).toEqual([]);
  });

  test('child clears 新, watches a lecture with study-session tracking, and parent sees watched progress', async ({
    page,
    openParentPage,
    request,
  }) => {
    const { admin, childProblems, childThirdParty } = await setupAssignedLessonBook(
      page,
      openParentPage,
      request,
    );

    // Book arrives marked 新 on child home; opening clears 新.
    const homeCard = bookCard(page, LESSON_BOOK.title);
    await expect(homeCard.getByText('新', { exact: true })).toBeVisible();
    await homeCard.getByRole('link', { name: LESSON_BOOK.title }).click();
    await expect(page).toHaveURL(childBookPage(LESSON_BOOK.id));
    await expect(page.getByRole('heading', { level: 3, name: LESSON_UNITS.unit1 })).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: LESSON_UNITS.unit2 })).toBeVisible();
    await expectAccessiblePage(page);

    await page.getByRole('link', { name: '返回' }).click();
    await expect(page).toHaveURL('/child/home');
    await expect(bookCard(page, LESSON_BOOK.title).getByText('新', { exact: true })).toHaveCount(0);
    await bookCard(page, LESSON_BOOK.title).getByRole('link', { name: LESSON_BOOK.title }).click();
    await expect(page).toHaveURL(childBookPage(LESSON_BOOK.id));

    await watchLectureAndLeave(page);
    await expect(
      unitCard(page, LESSON_UNITS.unit1).getByRole('link', { name: WATCHED_LECTURE }),
    ).toBeVisible();

    // Parent sees the watched lecture on the book page.
    const parentProblems = await collectPageProblems(admin);
    await admin.goto(bookPage(LESSON_BOOK.id));
    await expect(readerRadio(admin, '小米')).toHaveAttribute('aria-checked', 'true');
    await expect(
      unitCard(admin, LESSON_UNITS.unit1).getByRole('link', { name: WATCHED_LECTURE }),
    ).toBeVisible();

    expect(childThirdParty).toEqual([]);
    expect(childProblems).toEqual([]);
    expect(parentProblems).toEqual([]);
  });

  test('child completes choice and fill practices via keypad and keyboard, redoes via part-card and ?part, and parent sees identical progress', async ({
    page,
    openParentPage,
    request,
  }) => {
    const { admin, childProblems, childThirdParty } = await setupAssignedLessonBook(
      page,
      openParentPage,
      request,
    );

    await page.goto(childBookPage(LESSON_BOOK.id));
    await completeChoicePracticeAndSwitch(page);
    await completeFillPracticeAndRedoViaContents(page);

    // Child's contents page reflects full practice completion in Unit 1 and untouched Unit 2.
    const childU1 = unitCard(page, LESSON_UNITS.unit1);
    await expect(childU1.getByRole('button', { name: /练习 1.*2\/2/ })).toBeVisible();
    await expect(childU1.getByRole('button', { name: /练习 2.*2\/2/ })).toBeVisible();
    const childU2 = unitCard(page, LESSON_UNITS.unit2);
    await expect(childU2.getByRole('link', { name: '讲题', exact: true })).toBeVisible();
    await expect(childU2.getByRole('link', { name: /练习 1.*0\/2/ })).toBeVisible();

    // Parent opens the book page and sees identical progress for 小米.
    const parentProblems = await collectPageProblems(admin);
    await admin.goto(bookPage(LESSON_BOOK.id));
    await expect(readerRadio(admin, '小米')).toHaveAttribute('aria-checked', 'true');
    const parentU1 = unitCard(admin, LESSON_UNITS.unit1);
    await expect(parentU1.getByRole('link', { name: /练习 1.*2\/2/ })).toBeVisible();
    await expect(parentU1.getByRole('link', { name: /练习 2.*2\/2/ })).toBeVisible();
    const parentU2 = unitCard(admin, LESSON_UNITS.unit2);
    await expect(parentU2.getByRole('link', { name: '讲题', exact: true })).toBeVisible();
    await expect(parentU2.getByRole('link', { name: /练习 1.*0\/2/ })).toBeVisible();
    await expectAccessiblePage(admin);

    expect(childThirdParty).toEqual([]);
    expect(childProblems).toEqual([]);
    expect(parentProblems).toEqual([]);
  });

  test('player loads components via manifests.json and versioned immutable paths, attempts fullscreen on entry click, and degrades cleanly on reload and direct URL', async ({
    page,
    openParentPage,
    request,
  }) => {
    const { childProblems, childThirdParty } = await setupAssignedLessonBook(
      page,
      openParentPage,
      request,
    );
    const componentResponses = trackComponentResponses(page);

    await page.goto(childBookPage(LESSON_BOOK.id));
    await expect(unitCard(page, LESSON_UNITS.unit1)).toBeVisible();

    // Spy on documentElement.requestFullscreen on the book page to verify the entry click triggers it.
    await page.evaluate(() => {
      const root = document.documentElement;
      const original = root.requestFullscreen?.bind(root);
      const win = window as unknown as { __fullscreenAttempts?: number };
      win.__fullscreenAttempts = 0;
      root.requestFullscreen = () => {
        win.__fullscreenAttempts = (win.__fullscreenAttempts ?? 0) + 1;
        return original ? original() : Promise.reject(new DOMException('Unsupported'));
      };
    });

    await unitCard(page, LESSON_UNITS.unit1)
      .getByRole('link', { name: '讲题', exact: true })
      .click();
    await expect(page).toHaveURL(childItemPage(LESSON_BOOK.id, LESSON_ITEMS.rhythmIntro));
    await expectLessonStarted(page);

    const fullscreenAttempts = await page.evaluate(
      () => (window as unknown as { __fullscreenAttempts?: number }).__fullscreenAttempts ?? 0,
    );
    expect(fullscreenAttempts).toBe(1);

    // Component loading uses the single manifests.json index and build-hashed immutable assets only.
    const manifestsResponses = componentResponses.filter(
      (entry) => entry.pathname === '/lesson/components/manifests.json',
    );
    expect(manifestsResponses.length).toBeGreaterThanOrEqual(1);
    for (const entry of manifestsResponses) {
      expect(entry.status).toBe(200);
      expect(entry.cacheControl).toBe('public, max-age=0, must-revalidate');
    }
    expect(
      componentResponses.filter((entry) => entry.pathname.endsWith('/component.json')),
    ).toEqual([]);
    expect(
      componentResponses.filter((entry) => entry.pathname === '/lesson/components/catalog.json'),
    ).toEqual([]);

    const assetResponses = componentResponses.filter(
      (entry) => entry.pathname !== '/lesson/components/manifests.json',
    );
    expect(assetResponses.length).toBeGreaterThan(0);
    for (const entry of assetResponses) {
      expect(entry.pathname).toMatch(/^\/lesson\/components\/v\/[a-f0-9]+\//);
      expect(entry.status).toBe(200);
      expect(entry.cacheControl).toBe('public, max-age=31536000, immutable');
    }

    // Reloading and navigating directly to an item URL open without click gestures or page errors.
    await page.reload();
    await expectLessonStarted(page);
    await expect(page.getByRole('button', { name: '下一幕' })).toBeVisible();

    await page.goto(childItemPage(LESSON_BOOK.id, LESSON_ITEMS.rhythmPractice1));
    await expectLessonStarted(page);
    await expect(page.getByRole('radio', { name: '3/4' })).toBeVisible();

    expect(childThirdParty).toEqual([]);
    expect(childProblems).toEqual([]);
  });

  test('tiered loading opens without blocking on later scenes and recovers via mid-scene wait and retry pill', async ({
    page,
    openParentPage,
    request,
  }) => {
    const { childProblems, childThirdParty } = await setupAssignedLessonBook(
      page,
      openParentPage,
      request,
    );

    let finishAttempts = 0;
    let releaseFirstFinish!: () => void;
    const firstFinishGate = new Promise<void>((resolve) => {
      releaseFirstFinish = resolve;
    });
    await page.route('**/lines-finish.mp3*', async (route) => {
      finishAttempts += 1;
      if (finishAttempts === 1) {
        await firstFinishGate;
        await route.fulfill({ status: 503, contentType: 'text/plain', body: 'unavailable' });
        return;
      }
      await route.continue();
    });

    await page.goto(childBookPage(LESSON_BOOK.id));
    await unitCard(page, LESSON_UNITS.unit1)
      .getByRole('link', { name: '讲题', exact: true })
      .click();
    await expect(page).toHaveURL(childItemPage(LESSON_BOOK.id, LESSON_ITEMS.rhythmIntro));

    // Stage opens immediately even while scene 2's narration MP3 is still held.
    await expectLessonStarted(page);

    const next = page.getByRole('button', { name: '下一幕' });
    await expect(next).toHaveClass(/st-ready/, { timeout: 10_000 });
    await next.click();

    // Waiting past 350 ms shows the mid-scene glass pill while top bar navigation stays enabled.
    const waitPill = page.getByRole('status').filter({ hasText: '正在加载这一幕…' });
    await expect(waitPill).toBeVisible({ timeout: 5_000 });
    await expect(page.getByRole('button', { name: '回到书本' })).toBeEnabled();
    await expect(page.getByRole('button', { name: '换一道题' })).toBeEnabled();

    // Failing the held fetch switches the pill immediately to the retry button.
    releaseFirstFinish();
    const retryPill = page.getByRole('button', { name: '没加载出来，点此重试' });
    await expect(retryPill).toBeVisible({ timeout: 5_000 });
    await expect(waitPill).toBeHidden();

    // Clicking retry re-fetches scene 2's narration, hides the pill, and lets the lecture finish.
    await retryPill.click();
    await expect(retryPill).toBeHidden({ timeout: 10_000 });
    await expect(waitPill).toBeHidden();
    expect(finishAttempts).toBe(2);

    await page.getByRole('radio', { name: '4/4' }).click();
    await expect(page.getByRole('button', { name: '从头再讲一遍' })).toBeVisible({
      timeout: 10_000,
    });

    await page.unroute('**/lines-finish.mp3*');
    expect(childThirdParty).toEqual([]);
    const unexpectedProblems = childProblems.filter(
      (problem) =>
        !problem.includes('Failed to load resource: the server responded with a status of 503'),
    );
    expect(unexpectedProblems).toEqual([]);
  });
});
