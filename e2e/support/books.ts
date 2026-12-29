import { expect, type Locator, type Page } from '@playwright/test';
import { bookDetailSchema, type BookDetail } from '@thinklet/contracts';
import { query } from '../../apps/api/test/support/database.ts';
import { sentFrom } from './children.ts';

// The library, the book pages and the books of a family in the end-to-end
// tests: the books the migrations write, the cards, filters and dialogs as
// a parent finds them, books acquired and assigned straight through the
// api where a test is not about doing it, and what the site no longer lets
// a family do, written into the database.

/** How many books the library shows at a time (rules.md, 加载更多). */
export const BATCH_SIZE = 12;

/**
 * The music book with lessons, 英皇乐理五级精讲. The test environment uploads
 * its fixed lesson fixtures (2 units, 5 items) without a cover image, so its
 * card shows the default cover.
 */
export const LESSON_BOOK = { id: 'abrsm-theory-grade-5', title: '英皇乐理五级精讲' };

/** How many active sample books the library has, each with its sample cover. */
export const SAMPLE_BOOK_COUNT = 30;

/**
 * How many active books are in the library: the active sample books plus the
 * two official books (`英皇乐理五级精讲` and `思维探险六级`).
 */
export const ACTIVE_BOOK_COUNT = SAMPLE_BOOK_COUNT + 2;

/**
 * How many active books have uploaded covers in the E2E environment: the
 * active sample books plus `思维探险六级` (`英皇乐理五级精讲` uses the default cover).
 */
export const COVERED_BOOK_COUNT = SAMPLE_BOOK_COUNT + 1;

/** The newest (`思维探险六级`) and the oldest active books, which open and end the library. */
export const NEWEST_TITLE = '思维探险六级';
export const OLDEST_TITLE = '成语小故事';

/** An active sample book of 一年级 · 逻辑思维. */
export const CARROT = { id: 'carrot-counting', title: '胡萝卜数数大冒险' };

/** The inactive sample book of 一年级 · 逻辑思维, which `CARROT` replaces. */
export const BUNNY = { id: 'bunny-counts', title: '小兔数萝卜' };

/** What the library says under its last book. */
export const ALL_SHOWN = '全部的书都在这里了';

/** The book page of a book. */
export function bookPage(bookId: string): string {
  return `/books/${bookId}`;
}

/** The api of a family's book. */
function bookApi(familyId: string, bookId: string): string {
  return `/api/families/${familyId}/books/${bookId}`;
}

/** The book cards of the page, in the order it shows them. */
export function bookCards(page: Page): Locator {
  return page.getByRole('main').getByRole('article');
}

/** The card of the book with this title. */
export function bookCard(page: Page, title: string): Locator {
  return bookCards(page).filter({ has: page.getByRole('heading', { name: title, exact: true }) });
}

/** The titles of the cards the page shows, in order. */
export function cardTitles(page: Page): Locator {
  return bookCards(page).getByRole('heading', { level: 3 });
}

/** The cover images the cards hold; a card with the default cover holds none. */
export function coversOf(cards: Locator): Locator {
  return cards.locator('app-book-cover img');
}

/** The cover images the page's cards show; a card with the default cover shows none. */
export function cardCovers(page: Page): Locator {
  return coversOf(bookCards(page));
}

/** The button of a library card that opens 谁能读, with the readers' avatars or the dashed plus. */
export function readersOnCard(card: Locator, title: string): Locator {
  return card.getByRole('button', { name: `管理谁能读《${title}》` });
}

/** The library's 谁能读 dialog of the book with this title. */
export function readersDialog(page: Page, title: string): Locator {
  return page.getByRole('dialog', { name: `谁能读《${title}》` });
}

/** The book page's 让谁读 dialog of the book with this title. */
export function addReadersDialog(page: Page, title: string): Locator {
  return page.getByRole('dialog', { name: `让谁读《${title}》` });
}

/** One reading child's radio pill in the book page's 在读的孩子 radio group. */
export function readerRadio(page: Page, nickname: string): Locator {
  return page
    .getByRole('radiogroup', { name: '在读的孩子' })
    .getByRole('radio', { name: nickname });
}

/** The question asked before the book with this title leaves the family's books. */
export function removeDialog(page: Page, title: string): Locator {
  return page.getByRole('dialog', { name: `从我家的书里移除《${title}》？` });
}

/** The child's row in a 谁能读 or 让谁读 dialog, which ticks or unticks the child. */
export function readerRow(dialog: Locator, nickname: string): Locator {
  return dialog.getByRole('checkbox', { name: nickname });
}

/** The button of the library's 年级 or 学科 filter, which says what it lets through. */
export function filterButton(page: Page, filter: '年级' | '学科'): Locator {
  return page.getByRole('button', { name: new RegExp(`^${filter}：`) });
}

/** The button of the library's scope filter, which screen readers hear as 范围：<scope>. */
export function scopeButton(page: Page): Locator {
  return page.getByRole('button', { name: /^范围：/ });
}

/** Ticks these grades or subjects in the filter's options, one after another, then 完成. */
export async function pickFilter(
  page: Page,
  filter: '年级' | '学科',
  names: readonly string[],
): Promise<void> {
  await filterButton(page, filter).click();
  const options = page.getByRole('dialog', { name: filter });
  for (const name of names) {
    await options.getByRole('checkbox', { name, exact: true }).click();
  }
  await options.getByRole('button', { name: '完成' }).click();
  await expect(options).toHaveCount(0);
}

/** Chooses the scope with this name: 书库, 我家的书 or a child's nickname. */
export async function pickScope(page: Page, name: string): Promise<void> {
  await scopeButton(page).click();
  await page.getByRole('dialog', { name: '范围' }).getByRole('radio', { name }).click();
  await expect(scopeButton(page)).toHaveAccessibleName(`范围：${name}`);
}

/** Checks that at least one cover is present and every cover the locator holds has loaded. */
export async function expectCoversLoaded(covers: Locator): Promise<void> {
  await expect
    .poll(() =>
      covers.evaluateAll(
        (images) =>
          images.length > 0 &&
          images.every(
            (image) =>
              image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0,
          ),
      ),
    )
    .toBe(true);
}

/** Assigns one child on a book page through `选择谁能读` and confirms the reader radio pill. */
export async function assignChildOnBookPage(
  page: Page,
  title: string,
  nickname: string,
): Promise<void> {
  await page.getByRole('button', { name: '选择谁能读' }).click();
  const dialog = addReadersDialog(page, title);
  await readerRow(dialog, nickname).click();
  await dialog.getByRole('button', { name: '确定' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(readerRadio(page, nickname)).toHaveAttribute('aria-checked', 'true');
}

/** Acquires the book for the family through the api, as 获取 does. */
export async function acquireBook(page: Page, familyId: string, bookId: string): Promise<void> {
  const response = await page.request.put(`${bookApi(familyId, bookId)}/acquisition`, {
    headers: sentFrom(page),
  });
  expect(response.status()).toBe(200);
}

/** Sets who reads the family's book through the api, as 谁能读's 确定 does. */
export async function setReaders(
  page: Page,
  familyId: string,
  bookId: string,
  childIds: readonly string[],
): Promise<BookDetail> {
  const response = await page.request.put(`${bookApi(familyId, bookId)}/readers`, {
    data: { childIds },
    headers: sentFrom(page),
  });
  expect(response.status()).toBe(200);
  return bookDetailSchema.parse(await response.json());
}

/** The database of the environment `task test-e2e` started. */
function databaseUrl(): string {
  const url = process.env['TEST_DATABASE_URL'];
  if (!url) {
    throw new Error('Set TEST_DATABASE_URL to the database of the site (task test-e2e sets it)');
  }
  return url;
}

/**
 * Records in the database that the family acquired the book and gave it to
 * these children, as it could while the book was in the library. The site
 * refuses both for an inactive book, so this is how a test gets a family
 * that acquired a book before it left the library.
 */
export async function acquiredBeforeItLeft(
  familyId: string,
  bookId: string,
  childIds: readonly string[],
): Promise<void> {
  const url = databaseUrl();
  await query(url, 'insert into family_books (family_id, book_id) values ($1, $2)', [
    familyId,
    bookId,
  ]);
  for (const childId of childIds) {
    await query(
      url,
      'insert into book_assignments (child_id, family_id, book_id) values ($1, $2, $3)',
      [childId, familyId, bookId],
    );
  }
}
