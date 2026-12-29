import { randomUUID } from 'node:crypto';
import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { query } from '../../apps/api/test/support/database.ts';
import { expectAccessiblePage } from '../support/accessibility.ts';
import {
  BATCH_SIZE,
  acquireBook,
  assignChildOnBookPage,
  bookCard,
  bookCards,
  bookPage,
  coversOf,
  expectCoversLoaded,
  filterButton,
  pickFilter,
  readerRadio,
  setReaders,
} from '../support/books.ts';
import { familyWithXiaomiWithPassword, xiaomiSignsIn } from '../support/children.ts';
import { expect, test, type OpenParentPage } from '../support/fixtures.ts';
import {
  childBookPage,
  childItemPage,
  exerciseNarrationSpeed,
  expectLessonStarted,
  parentPreviewPage,
  trackApiWrites,
  trackComponentResponses,
  trackThirdPartyRequests,
  unitCard,
  type RecordedComponentResponse,
} from '../support/lessons.ts';
import {
  LOGIC_BOOK,
  LOGIC_ITEMS,
  LOGIC_UNITS,
  THINKING_ADVENTURE_BOOK,
} from '../support/logic-book.ts';
import { opsBatchUnlockKeys } from '../support/ops.ts';
import { collectPageProblems, settle } from '../support/page-problems.ts';
import { confirmPermanentUnlock, expectUnitLockedResponse } from '../support/unlock.ts';
import { PHONE_SCREEN, SIDEBAR_SCREEN } from '../support/viewports.ts';

/** Path fragments that belong exclusively to music lessons and must never load for logic items. */
const MUSIC_ASSET_PATTERN = /\/music\/|\/piano|\/abcjs/i;

/** Accessible name of a watched lecture tile on parent and child book pages. */
const WATCHED_LECTURE = /^讲题\s*，看完了$/;

/** Records any browser request targeting music components, piano samples, or abcjs. */
function trackMusicAssetRequests(page: Page): string[] {
  const musicRequests: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (MUSIC_ASSET_PATTERN.test(pathname)) {
      musicRequests.push(request.url());
    }
  });
  return musicRequests;
}

/** Verifies the viewport has neither vertical nor horizontal scrollbars. */
async function expectZeroScrollbars(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.innerHeight);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
}

interface BoxRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Returns true when both boxes are non-empty and do not overlap (side-by-side on wide screens). */
function boxesSeparated(leadBox: BoxRect | null, matchBox: BoxRect | null, wide: boolean): boolean {
  if (leadBox === null || matchBox === null) return false;
  if (Math.min(leadBox.width, leadBox.height, matchBox.width, matchBox.height) <= 0) return false;
  if (wide) {
    // On desktop wide layout, `lead` stays on the left and `match` sits side-by-side on the right.
    return leadBox.x + leadBox.width <= matchBox.x + 1;
  }
  return (
    leadBox.x + leadBox.width <= matchBox.x + 1 ||
    matchBox.x + matchBox.width <= leadBox.x + 1 ||
    leadBox.y + leadBox.height <= matchBox.y + 1 ||
    matchBox.y + matchBox.height <= leadBox.y + 1
  );
}

/** Verifies primary visual (`lead`) and derivation (`match`) render together without overlap. */
async function expectCoDisplayNonOverlapping(
  page: Page,
  leadSelector: string,
  matchSelector: string,
): Promise<void> {
  const lead = page.locator(leadSelector);
  const match = page.locator(matchSelector);
  await expect(lead).toBeVisible();
  await expect(match).toBeVisible();

  const viewport = page.viewportSize();
  const wide = viewport !== null && viewport.width >= 900;

  await expect
    .poll(
      async () => {
        const [leadBox, matchBox] = await Promise.all([lead.boundingBox(), match.boundingBox()]);
        return boxesSeparated(leadBox, matchBox, wide);
      },
      {
        timeout: 10_000,
        message: `expected ${leadSelector} and ${matchSelector} to settle visible and non-overlapping`,
      },
    )
    .toBe(true);
}

/** Checks that all requested component path prefixes loaded cleanly with HTTP 200. */
function expectComponentsLoaded(
  responses: readonly RecordedComponentResponse[],
  fragments: readonly string[],
): void {
  for (const fragment of fragments) {
    const matched = responses.filter((entry) => entry.pathname.includes(fragment));
    expect(matched.length, `expected component asset matching ${fragment}`).toBeGreaterThan(0);
    for (const entry of matched) {
      expect(entry.status).toBe(200);
    }
  }
}

/** Presses one key on `logic-answer`'s numeric keypad (`0`–`9`, `退格`, `清空`). */
async function pressLogicKey(page: Page, key: string): Promise<void> {
  await page
    .getByRole('group', { name: '数字键盘' })
    .getByRole('button', { name: key, exact: true })
    .click();
}

/** Enters a multi-digit number on `logic-answer`'s keypad and commits it with `+ 添加`. */
async function addSetEntry(page: Page, digits: string): Promise<void> {
  for (const digit of digits) {
    await pressLogicKey(page, digit);
  }
  await page.getByRole('button', { name: '+ 添加' }).click();
  await expect(page.locator(`.lg-capsule[data-capsule="${digits}"]`)).toBeVisible();
}

/** Reads the throwaway database URL set by `task test-e2e`. */
function databaseUrl(): string {
  const url = process.env['TEST_DATABASE_URL'];
  if (!url) {
    throw new Error('Set TEST_DATABASE_URL to the throwaway database');
  }
  return url;
}

/** Asserts the child has zero study records (`lecture_views`, `practice_results`, `study_sessions`). */
async function expectNoStudyRecords(childId: string, bookId: string): Promise<void> {
  const url = databaseUrl();
  const tables = ['lecture_views', 'practice_results', 'study_sessions'] as const;
  const results = await Promise.all(
    tables.map(async (table) => ({
      table,
      rows: await query<{ count: string }>(
        url,
        `select count(*)::text as count from ${table} where child_id = $1 and book_id = $2`,
        [childId, bookId],
      ),
    })),
  );
  for (const { table, rows } of results) {
    expect(Number(rows[0]?.count ?? '0'), `expected 0 rows in ${table}`).toBe(0);
  }
}

/** Sets up 林悦's family with 小米 assigned `LOGIC_BOOK` (`大数有多大`), and signs 小米 in. */
async function setupAssignedLogicBook(
  page: Page,
  openParentPage: OpenParentPage,
  request: APIRequestContext,
) {
  const linyue = await familyWithXiaomiWithPassword(openParentPage, request);
  const { admin, family, child } = linyue;
  await acquireBook(admin, family.id, LOGIC_BOOK.id);
  await setReaders(admin, family.id, LOGIC_BOOK.id, [child.id]);

  const childProblems = await collectPageProblems(page);
  await xiaomiSignsIn(page, linyue);
  const childOrigin = new URL(page.url()).origin;
  const childThirdParty = trackThirdPartyRequests(page, childOrigin);
  const childMusicRequests = trackMusicAssetRequests(page);
  const childComponents = trackComponentResponses(page);
  return {
    admin,
    child,
    childProblems,
    childThirdParty,
    childMusicRequests,
    childComponents,
  };
}

/** Clicks `下一幕` once the current scene's narration finishes and lights it up. */
async function advanceWhenReady(page: Page): Promise<void> {
  const next = page.getByRole('button', { name: '下一幕' });
  await expect(next).toHaveClass(/st-ready/, { timeout: 10_000 });
  await next.click();
}

/** Submits the current practice part and verifies the backend grading verdict. */
async function submitPracticePart(page: Page, expectedResult: 'right' | 'wrong'): Promise<void> {
  const submission = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname.endsWith('/submission'),
  );
  await page.getByRole('button', { name: '提交' }).click();
  const score = (await (await submission).json()) as { result: string };
  expect(score.result).toBe(expectedResult);
}

/** Submits a lecture answer turn, waits for watched HTTP 204, and returns to the book. */
async function submitLectureTurnAndReturn(
  page: Page,
  itemName: string,
  unitHeading: string,
  submit: () => Promise<void>,
): Promise<void> {
  const watchedResponse = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' &&
      new URL(response.url()).pathname ===
        `/api/child/books/${LOGIC_BOOK.id}/items/${itemName}/watched`,
  );
  await submit();
  expect((await watchedResponse).status()).toBe(204);

  await expect(page.getByRole('button', { name: '从头再讲一遍' })).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: '回到书本' }).click();
  await expect(page).toHaveURL(childBookPage(LOGIC_BOOK.id));
  await expect(
    unitCard(page, unitHeading).getByRole('link', { name: WATCHED_LECTURE }),
  ).toBeVisible();
}

/** Answers a `logic-answer` chip turn in a lecture, waits for watched HTTP 204, and returns to the book. */
async function finishLectureChipTurn(
  page: Page,
  itemName: string,
  unitHeading: string,
  optionId: string,
): Promise<void> {
  const answerChip = page.locator(`.lg-chip[data-opt="${optionId}"]`);
  await expect(answerChip).toBeEnabled({ timeout: 10_000 });
  await expectZeroScrollbars(page);
  await submitLectureTurnAndReturn(page, itemName, unitHeading, () => answerChip.click());
}

/** Plays the Unit 1 logic lecture from opening through prev/next/speed controls to watched state. */
async function playLogicLectureToWatched(page: Page): Promise<void> {
  await unitCard(page, LOGIC_UNITS.unit1).getByRole('link', { name: '讲题', exact: true }).click();
  await expect(page).toHaveURL(childItemPage(LOGIC_BOOK.id, LOGIC_ITEMS.exprCalc));
  await expectLessonStarted(page);
  await expect(page.locator('.katex').first()).toBeVisible();
  await expectZeroScrollbars(page);

  // Exercise speed slider control, then close popup with Escape.
  await exerciseNarrationSpeed(page);

  // Advance read -> present-expr, step back to read with 上一幕, then advance through canvas-step -> answer-step.
  await advanceWhenReady(page);
  await expect(page.locator('.lg-ec')).toBeVisible();
  await expectZeroScrollbars(page);

  await page.getByRole('button', { name: '上一幕' }).click();
  await advanceWhenReady(page);
  await advanceWhenReady(page);
  await advanceWhenReady(page);

  await finishLectureChipTurn(page, LOGIC_ITEMS.exprCalc, LOGIC_UNITS.unit1, 'b');
}

/** Plays the Unit 2 `number-line-deduce` lecture verifying co-display and upgraded `motion`. */
async function playAxisDeduceLectureToWatched(page: Page): Promise<void> {
  await unitCard(page, LOGIC_UNITS.unit2).getByRole('link', { name: '讲题', exact: true }).click();
  await expect(page).toHaveURL(childItemPage(LOGIC_BOOK.id, LOGIC_ITEMS.axisDeduce));
  await expectLessonStarted(page);
  await expect(page.locator('.katex').first()).toBeVisible();
  await expectZeroScrollbars(page);

  // read -> present-axis (`number-line` initial freeze).
  await advanceWhenReady(page);
  await expect(page.locator('.lg-nl')).toBeVisible();
  await expectZeroScrollbars(page);

  // present-axis -> canvas-step (`number-line` stays in `lead` alongside stacked `expr-canvas` in `match`).
  await advanceWhenReady(page);
  await expect(page.locator('.lg-ec[data-layout="stack"]')).toBeVisible();
  await expect(page.locator('.lg-ec-stack')).toBeVisible();
  await expect(page.locator('.lg-ec-line-hist')).toBeVisible({ timeout: 10_000 });
  await expectCoDisplayNonOverlapping(page, '.lg-nl', '.lg-ec');
  await expectZeroScrollbars(page);

  // canvas-step -> slide -> upgraded motion (bounds + countIntegers) -> answer-step.
  await advanceWhenReady(page);
  await expect(page.locator('.lg-nl')).toBeVisible();
  await expectZeroScrollbars(page);
  await advanceWhenReady(page);
  await expect(page.locator('.lg-nl')).toBeVisible();
  await expectZeroScrollbars(page);
  await advanceWhenReady(page);

  await finishLectureChipTurn(page, LOGIC_ITEMS.axisDeduce, LOGIC_UNITS.unit2, 'b');
}

/** Plays the Unit 3 `segment-deduce` lecture verifying co-display and lecture-mode keypad confirm. */
async function playSegmentKeypadLectureToWatched(page: Page): Promise<void> {
  await unitCard(page, LOGIC_UNITS.unit3).getByRole('link', { name: '讲题', exact: true }).click();
  await expect(page).toHaveURL(childItemPage(LOGIC_BOOK.id, LOGIC_ITEMS.segmentKeypadDeduce));
  await expectLessonStarted(page);
  await expectZeroScrollbars(page);

  // read -> present-segment -> segment-step (`segment.divide`).
  await advanceWhenReady(page);
  await expect(page.locator('.lg-sb')).toBeVisible();
  await expectZeroScrollbars(page);

  await advanceWhenReady(page);
  await expect(page.locator('.lg-sb')).toBeVisible();
  await expectZeroScrollbars(page);

  // segment-step -> canvas-step (`segment-board` in `lead` + `expr-canvas` in `match`).
  await advanceWhenReady(page);
  await expect(page.locator('.lg-ec-line-hist')).toBeVisible({ timeout: 10_000 });
  await expectCoDisplayNonOverlapping(page, '.lg-sb', '.lg-ec');
  await expectZeroScrollbars(page);
  await expectAccessiblePage(page);

  // canvas-step -> answer-step (lecture-mode `keypad` requires explicit 「确认答案」).
  await advanceWhenReady(page);
  await expect(page.locator('.lg-sb')).toBeVisible();
  const confirm = page.getByRole('button', { name: '确认答案' });
  await expect(confirm).toBeVisible({ timeout: 10_000 });
  await expect(confirm).toBeDisabled();
  await expectZeroScrollbars(page);

  // Entering the first digit of `12` must NOT submit or trigger completion prematurely.
  await pressLogicKey(page, '1');
  await expect(confirm).toBeEnabled();
  await expect(page.getByRole('button', { name: '从头再讲一遍' })).toHaveCount(0);

  await pressLogicKey(page, '2');
  await submitLectureTurnAndReturn(page, LOGIC_ITEMS.segmentKeypadDeduce, LOGIC_UNITS.unit3, () =>
    confirm.click(),
  );
}

/** Verifies the summary part card, closes it, optionally checks purple reveal, and returns to the book. */
async function finishPracticeAndReturn(
  page: Page,
  options: {
    readonly cardTitle: string;
    readonly statuses: readonly string[];
    readonly expectReveal?: boolean;
    readonly unitHeading: string;
    readonly scorePattern: RegExp;
  },
): Promise<void> {
  const card = page.getByRole('dialog', { name: options.cardTitle });
  await expect(card).toBeVisible({ timeout: 10_000 });
  for (const status of options.statuses) {
    await expect(card.getByRole('button', { name: status })).toBeVisible();
  }

  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  if (options.expectReveal === true) {
    await expect(page.locator('.lg-chip.wrong')).toBeVisible();
    await expect(page.locator('.lg-chip.reveal')).toBeVisible();
  }

  await page.getByRole('button', { name: '回到书本' }).click();
  await expect(page).toHaveURL(childBookPage(LOGIC_BOOK.id));
  await expect(
    unitCard(page, options.unitHeading).getByRole('button', { name: options.scorePattern }),
  ).toBeVisible();
}

/** Verifies a visual diagram component is rendered without scrollbars, selects a chip, and submits. */
async function answerChipPartWithVisual(
  page: Page,
  visualSelector: string,
  optionLabel: string,
  expectedResult: 'right' | 'wrong',
): Promise<void> {
  await expect(page.locator(visualSelector)).toBeVisible({ timeout: 10_000 });
  await expectZeroScrollbars(page);
  await page.getByRole('button', { name: optionLabel, exact: true }).click();
  await submitPracticePart(page, expectedResult);
}

/** Completes the Unit 1 logic practice with a reverse-ordered set (`["13", "11"]`) and a scalar keypad fill (`8`). */
async function completeLogicPracticeWithUnorderedSet(page: Page): Promise<void> {
  await unitCard(page, LOGIC_UNITS.unit1)
    .getByRole('link', { name: /练习 1/ })
    .click();
  await expect(page).toHaveURL(childItemPage(LOGIC_BOOK.id, LOGIC_ITEMS.logicMixPractice));
  await expectLessonStarted(page);
  await expect(page.locator('.katex').first()).toBeVisible();
  await expectZeroScrollbars(page);

  // Part (a): submit unordered set in reverse order (`["13", "11"]` for `{ set: ["11", "13"] }`).
  await addSetEntry(page, '13');
  await addSetEntry(page, '11');
  await submitPracticePart(page, 'right');

  // Part (b): place-blocks static diagram + scalar keypad entry (`8`).
  await expect(page.locator('.lg-pb')).toBeVisible({ timeout: 10_000 });
  await expectZeroScrollbars(page);
  await pressLogicKey(page, '8');
  await submitPracticePart(page, 'right');

  await finishPracticeAndReturn(page, {
    cardTitle: '1-1 巧算与多解练习',
    statuses: ['(a)，做对了', '(b)，做对了'],
    unitHeading: LOGIC_UNITS.unit1,
    scorePattern: /练习 1.*2\/2/,
  });
}

/** Completes the Unit 2 practice covering interactive `number-line`, `geo-motion`, `flow-chart`, `relation-table` and purple reveal. */
async function completeDynamicLogicPractice(page: Page): Promise<void> {
  await unitCard(page, LOGIC_UNITS.unit2)
    .getByRole('link', { name: /练习 1/ })
    .click();
  await expect(page).toHaveURL(childItemPage(LOGIC_BOOK.id, LOGIC_ITEMS.dynamicLogicPractice));
  await expectLessonStarted(page);
  await expect(page.locator('.lg-nl')).toBeVisible();
  await expectZeroScrollbars(page);

  // Part (a): interactive `number-line` multi-point answering in reverse order (`3`, `-1`).
  const axisControls = page.locator('.lg-nl-btn-row');
  await axisControls.getByRole('button', { name: '3', exact: true }).click();
  await axisControls.getByRole('button', { name: '-1', exact: true }).click();
  await submitPracticePart(page, 'right');

  // Parts (b)-(d): `geo-motion`, `flow-chart`, and `relation-table` (intentionally wrong to test purple reveal).
  await answerChipPartWithVisual(page, '.lg-gm', '24', 'right');
  await answerChipPartWithVisual(page, '.lg-fc', '8', 'right');
  await answerChipPartWithVisual(page, '.lg-rt', '18', 'wrong');

  await finishPracticeAndReturn(page, {
    cardTitle: '2-1 动态思维综合练习',
    statuses: ['(a)，做对了', '(b)，做对了', '(c)，做对了', '(d)，做错了'],
    expectReveal: true,
    unitHeading: LOGIC_UNITS.unit2,
    scorePattern: /练习 1.*3\/4/,
  });
}

/** Verifies a visual diagram renders cleanly (accessible, zero scrollbars), clicks an option id, and submits. */
async function answerChipOptionWithVisual(
  page: Page,
  visualSelector: string,
  optionId: string,
  expectedResult: 'right' | 'wrong',
): Promise<void> {
  await expect(page.locator(visualSelector)).toBeVisible({ timeout: 10_000 });
  await expectZeroScrollbars(page);
  await expectAccessiblePage(page);
  await page.locator(`.lg-chip[data-opt="${optionId}"]`).click();
  await submitPracticePart(page, expectedResult);
}

/** Completes the Unit 3 practice covering `segment-board`, `angle-dial`, `ratio-model`, and `scale-area`. */
async function completeGeometryRatioPractice(page: Page): Promise<void> {
  await unitCard(page, LOGIC_UNITS.unit3)
    .getByRole('link', { name: /练习 1/ })
    .click();
  await expect(page).toHaveURL(childItemPage(LOGIC_BOOK.id, LOGIC_ITEMS.geometryRatioPractice));
  await expectLessonStarted(page);
  await expectZeroScrollbars(page);

  await answerChipOptionWithVisual(page, '.lg-sb', 'B', 'right');
  await answerChipOptionWithVisual(page, '.lg-ad', 'A', 'right');
  await answerChipOptionWithVisual(page, '.lg-rm', 'A', 'right');
  await answerChipOptionWithVisual(page, '.lg-sa', 'B', 'right');

  await finishPracticeAndReturn(page, {
    cardTitle: '3-1 图形与比例综合练习',
    statuses: ['(a)，做对了', '(b)，做对了', '(c)，做对了', '(d)，做对了'],
    unitHeading: LOGIC_UNITS.unit3,
    scorePattern: /练习 1.*4\/4/,
  });
}

/** Verifies a parent preview screen loaded with KaTeX rendered and zero scrollbars. */
async function expectLogicPreviewScreen(page: Page, expectedUrl: string): Promise<void> {
  await expect(page).toHaveURL(expectedUrl);
  await expectLessonStarted(page);
  await expect(page.getByText('预览', { exact: true })).toBeVisible();
  await expect(page.locator('.katex').first()).toBeVisible();
  await expectZeroScrollbars(page);
}

/** Verifies zero third-party/music requests, expected logic components loaded, and no page problems. */
function expectCleanLogicRun(run: {
  readonly childThirdParty: readonly string[];
  readonly childMusicRequests: readonly string[];
  readonly childComponents: readonly RecordedComponentResponse[];
  readonly childProblems: readonly string[];
}): void {
  expect(run.childThirdParty).toEqual([]);
  expect(run.childMusicRequests).toEqual([]);
  expectComponentsLoaded(run.childComponents, [
    '/base/katex/',
    '/logic/expr-canvas/',
    '/logic/place-blocks/',
    '/logic/logic-answer/',
    '/logic/number-line/',
    '/logic/geo-motion/',
    '/logic/flow-chart/',
    '/logic/relation-table/',
    '/logic/segment-board/',
    '/logic/angle-dial/',
    '/logic/ratio-model/',
    '/logic/scale-area/',
  ]);
  expect(run.childProblems).toEqual([]);
}

/** Previews Unit 1 and Unit 2 logic items as parent without triggering any API writes or DB records. */
async function verifyParentLogicPreview(admin: Page, childId: string): Promise<void> {
  const writes = trackApiWrites(admin);
  const thirdParty = trackThirdPartyRequests(admin, new URL(admin.url()).origin);
  const musicRequests = trackMusicAssetRequests(admin);
  const components = trackComponentResponses(admin);

  await admin.goto(bookPage(LOGIC_BOOK.id));
  await expect(readerRadio(admin, '小米')).toHaveAttribute('aria-checked', 'true');

  // Preview practice first: controls stay locked and 看答案 reveals the canonical set.
  await unitCard(admin, LOGIC_UNITS.unit1)
    .getByRole('link', { name: /练习 1/ })
    .click();
  await expectLogicPreviewScreen(
    admin,
    parentPreviewPage(LOGIC_BOOK.id, LOGIC_ITEMS.logicMixPractice),
  );
  await expect(admin.getByRole('button', { name: '+ 添加' })).toBeDisabled();

  await admin.getByRole('button', { name: '看答案' }).click();
  await expect(admin.locator('.lg-reveal-note')).toBeVisible();
  await expect(admin.getByRole('dialog', { name: '1-1 巧算与多解练习' })).toHaveCount(0);

  // Switch to logic lecture via question-menu and confirm KaTeX + zero scrollbars.
  await admin.getByRole('button', { name: '换一道题' }).click();
  await admin.getByRole('button', { name: /巧算乘方 讲题/ }).click();
  await expect(admin.getByRole('button', { name: '下一幕' })).toBeVisible({ timeout: 10_000 });
  await expectLogicPreviewScreen(admin, parentPreviewPage(LOGIC_BOOK.id, LOGIC_ITEMS.exprCalc));

  // Preview Unit 2 interactive number-line practice and confirm purple reveal bar renders.
  await admin.goto(parentPreviewPage(LOGIC_BOOK.id, LOGIC_ITEMS.dynamicLogicPractice));
  await expectLogicPreviewScreen(
    admin,
    parentPreviewPage(LOGIC_BOOK.id, LOGIC_ITEMS.dynamicLogicPractice),
  );
  await expect(admin.locator('.lg-nl')).toBeVisible();
  await admin.getByRole('button', { name: '看答案' }).click();
  await expect(admin.locator('.lg-nl-reveal-bar')).toBeVisible();

  await admin.getByRole('button', { name: '回到书本' }).click();
  await expect(admin).toHaveURL(bookPage(LOGIC_BOOK.id));
  await settle(admin);

  expect(writes).toEqual([]);
  expect(thirdParty).toEqual([]);
  expect(musicRequests).toEqual([]);
  expectComponentsLoaded(components, [
    '/base/katex/',
    '/logic/logic-answer/',
    '/logic/expr-canvas/',
    '/logic/number-line/',
  ]);
  await expectNoStudyRecords(childId, LOGIC_BOOK.id);
}

/** Verifies the locator renders `thinking-adventure-grade-6`'s real 600×800 WebP cover. */
async function expectFormalWebpCover(page: Page, cover: Locator): Promise<void> {
  await expect(cover).toHaveCount(1);
  await expectCoversLoaded(cover);
  const meta = await cover.first().evaluate((img: HTMLImageElement) => ({
    src: img.getAttribute('src') ?? '',
    width: img.naturalWidth,
    height: img.naturalHeight,
  }));
  expect(meta.width).toBe(600);
  expect(meta.height).toBe(800);
  expect(meta.src).toMatch(
    new RegExp(`^/api/books/${THINKING_ADVENTURE_BOOK.id}/cover\\?v=[0-9a-f]{64}$`),
  );
  const response = await page.request.get(meta.src);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toBe('image/webp');
}

/** Verifies subject filters omit legacy school subjects and `思维探险六级` appears with its formal cover. */
async function verifyLibraryListingAndCover(admin: Page): Promise<void> {
  await admin.goto('/');
  await expect(bookCards(admin)).toHaveCount(BATCH_SIZE);

  // Confirm only the four active platform subjects appear (no 语文, 数学, or 英语).
  await filterButton(admin, '学科').click();
  const subjects = admin.getByRole('dialog', { name: '学科' });
  await expect(subjects.getByRole('checkbox')).toHaveText(['逻辑思维', '音乐', '科学', '编程']);
  for (const removed of ['语文', '数学', '英语']) {
    await expect(subjects.getByRole('checkbox', { name: removed, exact: true })).toHaveCount(0);
  }
  await pageEscape(admin, subjects);

  // Public library shows 思维探险六级 with its formal 600×800 WebP cover.
  const publicCard = bookCard(admin, THINKING_ADVENTURE_BOOK.title);
  await expect(publicCard).toBeVisible();
  await expectFormalWebpCover(admin, coversOf(publicCard));

  // Filtering by 逻辑思维 also lists 思维探险六级 with the same formal cover.
  await pickFilter(admin, '学科', ['逻辑思维']);
  const filteredCard = bookCard(admin, THINKING_ADVENTURE_BOOK.title);
  await expect(filteredCard).toBeVisible();
  await expectFormalWebpCover(admin, coversOf(filteredCard));
}

/** Presses Escape and waits for a dialog to close. */
async function pageEscape(page: Page, dialog: Locator): Promise<void> {
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
}

/** Acquires `思维探险六级` on its book page, checks intro + trial banner, and assigns `小米`. */
async function acquireAndAssignLaunchBook(admin: Page): Promise<void> {
  await bookCard(admin, THINKING_ADVENTURE_BOOK.title)
    .getByRole('link', { name: THINKING_ADVENTURE_BOOK.title })
    .click();
  await expect(admin).toHaveURL(bookPage(THINKING_ADVENTURE_BOOK.id));
  await expect(admin.getByText(THINKING_ADVENTURE_BOOK.intro)).toBeVisible();
  await expectFormalWebpCover(admin, admin.locator('app-book-object img'));

  await admin.getByRole('button', { name: '获取', exact: true }).click();
  await expect(admin.getByText('已获取')).toBeVisible();

  const banner = admin.getByRole('region', { name: '试学与解锁说明' });
  await expect(banner).toBeVisible();
  await expect(banner.getByText('前 2 个单元免费试学')).toBeVisible();
  await expect(banner.getByRole('link', { name: '输入解锁码' })).toHaveAttribute('href', '/unlock');

  await assignChildOnBookPage(admin, THINKING_ADVENTURE_BOOK.title, '小米');
  await expectAccessiblePage(admin);
}

/** Verifies parent free-unit previews, locked unit 3 tile, and direct 403 `unit_locked` API before unlock. */
async function verifyParentLockedState(admin: Page, familyId: string): Promise<void> {
  for (const [heading, itemName] of [
    [LOGIC_UNITS.unit1, LOGIC_ITEMS.exprCalc],
    [LOGIC_UNITS.unit2, LOGIC_ITEMS.axisDeduce],
  ] as const) {
    await unitCard(admin, heading).getByRole('link', { name: '讲题', exact: true }).click();
    await expectLogicPreviewScreen(admin, parentPreviewPage(THINKING_ADVENTURE_BOOK.id, itemName));
    await admin.getByRole('button', { name: '回到书本' }).click();
    await expect(admin).toHaveURL(bookPage(THINKING_ADVENTURE_BOOK.id));
  }

  const lockedUnit = unitCard(admin, LOGIC_UNITS.unit3);
  await expect(lockedUnit.getByText('需解锁', { exact: true })).toBeVisible();
  await expect(lockedUnit.getByRole('link')).toHaveCount(0);

  const apiResponse = await admin.request.get(
    `/api/families/${familyId}/books/${THINKING_ADVENTURE_BOOK.id}/items/${LOGIC_ITEMS.segmentKeypadDeduce}`,
  );
  await expectUnitLockedResponse(apiResponse);
}

/** Verifies child free units, locked unit 3 on contents & question-menu, and direct 403 `unit_locked` API. */
async function verifyChildLockedState(page: Page): Promise<void> {
  await page.goto(childBookPage(THINKING_ADVENTURE_BOOK.id));
  await expect(
    unitCard(page, LOGIC_UNITS.unit1).getByRole('link', { name: '讲题', exact: true }),
  ).toBeVisible();
  await expect(
    unitCard(page, LOGIC_UNITS.unit2).getByRole('link', { name: '讲题', exact: true }),
  ).toBeVisible();

  const lockedUnit = unitCard(page, LOGIC_UNITS.unit3);
  await expect(lockedUnit.getByText('需家长解锁', { exact: true })).toBeVisible();
  await expect(lockedUnit.getByRole('link')).toHaveCount(0);
  await expectAccessiblePage(page);

  const apiResponse = await page.request.get(
    `/api/child/books/${THINKING_ADVENTURE_BOOK.id}/items/${LOGIC_ITEMS.segmentKeypadDeduce}`,
  );
  await expectUnitLockedResponse(apiResponse);

  // Verify unit 2 free lecture opens normally, then enter unit 1 and inspect question-menu lock state.
  await unitCard(page, LOGIC_UNITS.unit2).getByRole('link', { name: '讲题', exact: true }).click();
  await expect(page).toHaveURL(childItemPage(THINKING_ADVENTURE_BOOK.id, LOGIC_ITEMS.axisDeduce));
  await expectLessonStarted(page);
  await page.getByRole('button', { name: '回到书本' }).click();
  await expect(page).toHaveURL(childBookPage(THINKING_ADVENTURE_BOOK.id));

  await unitCard(page, LOGIC_UNITS.unit1).getByRole('link', { name: '讲题', exact: true }).click();
  await expect(page).toHaveURL(childItemPage(THINKING_ADVENTURE_BOOK.id, LOGIC_ITEMS.exprCalc));
  await expectLessonStarted(page);

  await page.getByRole('button', { name: '换一道题' }).click();
  const lockedMenuUnit = page.locator('.st-qm-unit.st-qm-locked');
  await expect(lockedMenuUnit).toHaveCount(1);
  await expect(lockedMenuUnit.getByText('需解锁', { exact: true })).toBeVisible();
  await expect(lockedMenuUnit.locator('.st-qm-head')).toHaveAttribute('aria-expanded', 'false');
  await lockedMenuUnit.locator('.st-qm-head').click();
  await expect(page.getByRole('button', { name: '线段比例推演 讲题，需解锁' })).toBeDisabled();
  await expect(page.getByRole('button', { name: '线段比例推演 练习 1，需解锁' })).toBeDisabled();
  await page.getByRole('button', { name: '关上' }).click();
  await page.getByRole('button', { name: '回到书本' }).click();
  await expect(page).toHaveURL(childBookPage(THINKING_ADVENTURE_BOOK.id));
}

/** Redeems a single-use ops key via `/unlock/:code` and verifies unlocked parent preview & child study. */
async function redeemKeyAndVerifyUnlocked(
  admin: Page,
  childPage: Page,
  request: APIRequestContext,
): Promise<void> {
  const batch = await opsBatchUnlockKeys(request, {
    bookId: THINKING_ADVENTURE_BOOK.id,
    count: 1,
    batchId: `e2e-logic-launch-${randomUUID().slice(0, 8)}`,
  });
  const generated = batch.keys[0];
  expect(generated).toBeDefined();

  await admin.goto(`/unlock/${generated.code}`);
  await expect(
    admin.getByRole('heading', { level: 1, name: `《${THINKING_ADVENTURE_BOOK.title}》` }),
  ).toBeVisible();
  await expect(admin.getByText(/含 3 个单元，解锁后对绑定的单个家庭永久有效/)).toBeVisible();
  await confirmPermanentUnlock(admin);

  await admin.getByRole('button', { name: `打开《${THINKING_ADVENTURE_BOOK.title}》` }).click();
  await expect(admin).toHaveURL(bookPage(THINKING_ADVENTURE_BOOK.id));
  await expect(admin.getByText('已永久解锁全部单元')).toBeVisible();
  await expect(admin.getByRole('region', { name: '试学与解锁说明' })).toHaveCount(0);

  const parentUnit3 = unitCard(admin, LOGIC_UNITS.unit3);
  await expect(parentUnit3.getByText('需解锁')).toHaveCount(0);
  await parentUnit3.getByRole('link', { name: '讲题', exact: true }).click();
  await expectLogicPreviewScreen(
    admin,
    parentPreviewPage(THINKING_ADVENTURE_BOOK.id, LOGIC_ITEMS.segmentKeypadDeduce),
  );
  await admin.getByRole('button', { name: '回到书本' }).click();
  await expect(admin).toHaveURL(bookPage(THINKING_ADVENTURE_BOOK.id));

  // Child contents and question-menu both show unit 3 unlocked and playable.
  await childPage.goto(childBookPage(THINKING_ADVENTURE_BOOK.id));
  const childUnit3 = unitCard(childPage, LOGIC_UNITS.unit3);
  await expect(childUnit3.getByText('需家长解锁')).toHaveCount(0);
  await expect(childUnit3.getByRole('link', { name: '讲题', exact: true })).toBeVisible();
  await expect(childUnit3.getByRole('link', { name: /练习 1/ })).toBeVisible();

  await unitCard(childPage, LOGIC_UNITS.unit1)
    .getByRole('link', { name: '讲题', exact: true })
    .click();
  await expectLessonStarted(childPage);
  await childPage.getByRole('button', { name: '换一道题' }).click();
  await expect(childPage.locator('.st-qm-unit.st-qm-locked')).toHaveCount(0);
  await childPage.locator('.st-qm-head', { hasText: '线段比例推演' }).click();
  await childPage.getByRole('button', { name: '线段比例推演 讲题' }).click();
  await expect(childPage).toHaveURL(
    childItemPage(THINKING_ADVENTURE_BOOK.id, LOGIC_ITEMS.segmentKeypadDeduce),
  );
  await expectLessonStarted(childPage);
  await childPage.getByRole('button', { name: '回到书本' }).click();
  await expect(childPage).toHaveURL(childBookPage(THINKING_ADVENTURE_BOOK.id));

  await childUnit3.getByRole('link', { name: /练习 1/ }).click();
  await expect(childPage).toHaveURL(
    childItemPage(THINKING_ADVENTURE_BOOK.id, LOGIC_ITEMS.geometryRatioPractice),
  );
  await expectLessonStarted(childPage);
}

// End-to-end verification for logic-thinking launch (#46) and lesson playback:
// - legacy subjects (`语文`, `数学`, `英语`) never appear in the library filter;
// - `思维探险六级` appears in the public library and `逻辑思维` filter with its
//   formal 600×800 WebP cover, 24-topic compliant intro, 2 free units, unit 3
//   unlock gate (UI + 403 `unit_locked` APIs + question-menu), and full unlock
//   after redeeming a single-use key on `/unlock/:code`;
// - logic lectures and practices run purely on `base/katex` + `logic/*` with
//   zero third-party or music/piano/abcjs requests, zero scrollbars on desktop
//   and phone viewports, unordered multi-solution set scoring through the real
//   API, and write-free parent preview.
test.describe('logic thinking lessons', () => {
  test.slow();

  test('launches 思维探险六级 with its formal WebP cover, enforces 2-free-unit gating, and permanently unlocks unit 3 via /unlock/:code', async ({
    page,
    openParentPage,
    request,
  }) => {
    const linyue = await familyWithXiaomiWithPassword(openParentPage, request);
    const { admin, family } = linyue;
    const parentProblems = await collectPageProblems(admin);

    await verifyLibraryListingAndCover(admin);
    await acquireAndAssignLaunchBook(admin);
    await verifyParentLockedState(admin, family.id);

    const childProblems = await collectPageProblems(page);
    await xiaomiSignsIn(page, linyue);
    await verifyChildLockedState(page);

    await redeemKeyAndVerifyUnlocked(admin, page, request);

    expect(parentProblems).toEqual([]);
    expect(childProblems).toEqual([]);
  });

  test.describe('on desktop viewport', () => {
    test.use({ viewport: SIDEBAR_SCREEN });

    test('parent previews without writes, child completes logic lecture and reverse-ordered set practice with zero music or third-party requests', async ({
      page,
      openParentPage,
      request,
    }) => {
      const { admin, child, childProblems, childThirdParty, childMusicRequests, childComponents } =
        await setupAssignedLogicBook(page, openParentPage, request);

      // Parent previews both practice and lecture first and creates zero study records.
      const parentProblems = await collectPageProblems(admin);
      await verifyParentLogicPreview(admin, child.id);

      // Child opens the logic book, completes Units 1–3 lectures and practices.
      await page.goto(childBookPage(LOGIC_BOOK.id));
      await expect(page.getByRole('heading', { level: 3, name: LOGIC_UNITS.unit1 })).toBeVisible();
      await expect(page.getByRole('heading', { level: 3, name: LOGIC_UNITS.unit2 })).toBeVisible();
      await expect(page.getByRole('heading', { level: 3, name: LOGIC_UNITS.unit3 })).toBeVisible();

      await playLogicLectureToWatched(page);
      await completeLogicPracticeWithUnorderedSet(page);
      await playAxisDeduceLectureToWatched(page);
      await completeDynamicLogicPractice(page);
      await playSegmentKeypadLectureToWatched(page);
      await completeGeometryRatioPractice(page);

      // Parent sees the child's watched lectures and practice scores on the book page.
      await admin.goto(bookPage(LOGIC_BOOK.id));
      await expect(readerRadio(admin, '小米')).toHaveAttribute('aria-checked', 'true');
      const parentU1 = unitCard(admin, LOGIC_UNITS.unit1);
      await expect(parentU1.getByRole('link', { name: WATCHED_LECTURE })).toBeVisible();
      await expect(parentU1.getByRole('link', { name: /练习 1.*2\/2/ })).toBeVisible();
      const parentU2 = unitCard(admin, LOGIC_UNITS.unit2);
      await expect(parentU2.getByRole('link', { name: WATCHED_LECTURE })).toBeVisible();
      await expect(parentU2.getByRole('link', { name: /练习 1.*3\/4/ })).toBeVisible();
      const parentU3 = unitCard(admin, LOGIC_UNITS.unit3);
      await expect(parentU3.getByRole('link', { name: WATCHED_LECTURE })).toBeVisible();
      await expect(parentU3.getByRole('link', { name: /练习 1.*4\/4/ })).toBeVisible();
      await expectAccessiblePage(admin);

      expectCleanLogicRun({
        childThirdParty,
        childMusicRequests,
        childComponents,
        childProblems,
      });
      expect(parentProblems).toEqual([]);
    });
  });

  test.describe('on phone viewport', () => {
    test.use({ viewport: PHONE_SCREEN });

    test('plays logic lecture and scores reverse-ordered set practice with zero scrollbars and zero music requests', async ({
      page,
      openParentPage,
      request,
    }) => {
      const run = await setupAssignedLogicBook(page, openParentPage, request);

      await page.goto(childBookPage(LOGIC_BOOK.id));
      await playLogicLectureToWatched(page);
      await completeLogicPracticeWithUnorderedSet(page);
      await playAxisDeduceLectureToWatched(page);
      await completeDynamicLogicPractice(page);
      await playSegmentKeypadLectureToWatched(page);
      await completeGeometryRatioPractice(page);

      expectCleanLogicRun(run);
    });
  });
});
