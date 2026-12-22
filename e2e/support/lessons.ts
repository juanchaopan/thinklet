import { expect, type Locator, type Page } from '@playwright/test';

// Reusable helpers for the lesson contents pages, child player, and parent
// preview in end-to-end tests: fixture item names, loading screen hand-off,
// fill keypad input, same-origin request auditing, API write tracking, and
// verifying that fixed stage layers have no CSS-transformed ancestor.

/** Fixed lesson items uploaded from `apps/api/test/fixtures/lesson-content/`. */
export const LESSON_ITEMS = {
  rhythmIntro: 'rhythm-intro',
  rhythmPractice1: 'rhythm-practice-1',
  rhythmPractice2: 'rhythm-practice-2',
  pitchIntro: 'pitch-intro',
  pitchPractice1: 'pitch-practice-1',
} as const;

/** Fixed unit headings imported for `abrsm-theory-grade-5`. */
export const LESSON_UNITS = {
  unit1: '第 1 单元 · 基础节拍',
  unit2: '第 2 单元 · 基础音高',
} as const;

/** Mutating HTTP methods tracked on `/api/` endpoints. */
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Schemes permitted alongside the site's own origin for player resources. */
const LOCAL_SCHEMES = new Set(['blob:', 'data:', 'about:']);

/** One write request observed on `/api/`. */
export interface RecordedWrite {
  readonly method: string;
  readonly pathname: string;
}

/** The child's book contents route. */
export function childBookPage(bookId: string): string {
  return `/child/books/${bookId}`;
}

/** The child's lesson player route for one item. */
export function childItemPage(bookId: string, itemName: string): string {
  return `/child/books/${bookId}/items/${itemName}`;
}

/** The parent's read-only preview route for one item. */
export function parentPreviewPage(bookId: string, itemName: string): string {
  return `/books/${bookId}/items/${itemName}`;
}

/** One unit card inside the `目录` region of a parent or child book page. */
export function unitCard(page: Page, unitHeading: string): Locator {
  return page
    .getByRole('region', { name: '目录' })
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { level: 3, name: unitHeading }) });
}

/**
 * Records any browser request sent to an origin other than `allowedOrigin`
 * (allowing `blob:`, `data:`, and `about:`). Call before opening a player
 * page and assert the returned array stays empty.
 */
export function trackThirdPartyRequests(page: Page, allowedOrigin: string): string[] {
  const external: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (LOCAL_SCHEMES.has(url.protocol)) {
      return;
    }
    if (url.origin !== allowedOrigin) {
      external.push(request.url());
    }
  });
  return external;
}

/** Records every mutating `/api/` request initiated from `page`. */
export function trackApiWrites(page: Page): RecordedWrite[] {
  const writes: RecordedWrite[] = [];
  page.on('request', (request) => {
    const method = request.method();
    if (!WRITE_METHODS.has(method)) {
      return;
    }
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/')) {
      writes.push({ method, pathname });
    }
  });
  return writes;
}

/**
 * Waits for the loading screen's progress bar and `开始` button, verifies
 * the loading screen reached ready state, clicks `开始`, and waits for the
 * curtain to fade away.
 */
export async function startLesson(page: Page): Promise<void> {
  const dialog = page.getByRole('dialog', { name: '正在准备' });
  await expect(dialog.getByRole('progressbar', { name: '准备的进度' })).toBeAttached();
  const start = dialog.getByRole('button', { name: '开始' });
  await expect(start).toBeVisible({ timeout: 20_000 });
  await start.click();
  await expect(dialog).toBeHidden();
}

/** Presses one button on the fill component's on-screen keypad (`0`–`9`, `退格`, `下一格`). */
export async function pressFillKey(page: Page, label: string): Promise<void> {
  await page
    .getByRole('group', { name: '键' })
    .getByRole('button', { name: label, exact: true })
    .click();
}

/**
 * Verifies that every element matching `selectors` exists in the DOM and has
 * no ancestor with a CSS `transform` other than `none`, so `position: fixed`
 * layers (`part-card`, `question-menu`, `question-title` panel) anchor to
 * the viewport.
 */
export async function expectNoTransformedAncestors(
  page: Page,
  selectors: readonly string[],
): Promise<void> {
  const violations = await page.evaluate((list) => {
    const found: string[] = [];
    for (const selector of list) {
      const target = document.querySelector<HTMLElement>(selector);
      if (target === null) {
        found.push(`missing selector: ${selector}`);
        continue;
      }
      for (let node = target.parentElement; node !== null; node = node.parentElement) {
        const transform = getComputedStyle(node).transform;
        if (transform !== 'none') {
          found.push(
            `${selector} has transformed ancestor <${node.tagName.toLowerCase()}> (${transform})`,
          );
        }
      }
    }
    return found;
  }, selectors);
  expect(violations).toEqual([]);
}
