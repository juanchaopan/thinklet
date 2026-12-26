import { screen, within } from '@testing-library/angular';
import { http, HttpResponse } from 'msw';
import type { MockInstance } from 'vitest';
import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations, heardText, seenText } from '../../../testing/accessibility';
import {
  OPEN,
  anyToast,
  cancel,
  childRow,
  confirmWithKeyboard,
  failNext,
  pageAtTop,
  renderAsLinyue,
  retryPageThatFailed,
  settled,
  spyOn,
} from '../../../testing/books';
import { ALE, DOUDOU, DOUDOU_ID, XIAOMI, XIAOMI_ID } from '../../../testing/children';
import { holdOverlaysAt } from '../../../testing/families';
import { backToFront, dialogGone, expectToast } from '../../../testing/family-page';
import { gradeHolder } from '../../../testing/grades';
import {
  clickEntryAndExpectBoot,
  expectFullscreenDegradesSilently,
  resetPlaybackBoot,
  stubRequestFullscreen,
} from '../../../testing/lesson-player';
import { ABRSM_BOOK_ID, bookPath, stubLibrary, type FakeLibrary } from '../../../testing/library';
import { worker } from '../../../testing/network';
import { moveMouseOffPage } from '../../../testing/pointer';
import { GRANDMA_FAMILY_ID, LINYUE, LINYUE_FAMILY_ID } from '../../../testing/sample-data';
import { expectScreenshotsAtEverySize } from '../../../testing/screenshots';

const ABRSM = '英皇乐理五级精讲';
const CARROTS = '胡萝卜数数大冒险';
const PIANO_CREDIT =
  '钢琴音色：FluidR3_GM（Frank Wen），由 gleitz/midi-js-soundfonts 转成 MP3，CC BY 3.0';

/** Opens the page of the book with the id as 林悦, with no requests waiting. */
function renderBook(bookId: string) {
  return renderAsLinyue(`/books/${bookId}`, LINYUE);
}

/** The book's title, the page's own heading. */
function heading(): HTMLElement {
  return screen.getByRole('heading', { level: 1 });
}

/** The pill above the title that gives the book's grades. */
function gradePill(): HTMLElement {
  return gradeHolder(screen.getByRole('main'));
}

/** The pictures of the page itself, leaving out the navigation's. */
function pagePictures(): HTMLImageElement[] {
  return Array.from(screen.getByRole('main').querySelectorAll('img'));
}

/** The notice of an inactive book. */
function retiredNote(): HTMLElement {
  const note = screen.getByText('这本书已下架。').closest('p');
  if (!note) {
    throw new Error('No notice of an inactive book');
  }
  return note;
}

/** The radio group of children reading the book. */
function readerGroup(): HTMLElement {
  return screen.getByRole('radiogroup', { name: '在读的孩子' });
}

/** One reading child's radio pill. */
function readerRadio(nickname: string): HTMLElement {
  return within(readerGroup()).getByRole('radio', { name: nickname });
}

/** The unit list region on the page. */
function contentsRegion(): HTMLElement {
  return screen.getByRole('region', { name: '目录' });
}

/** All links inside one unit card, found by its heading text. */
function unitLinks(unitHeading: string): HTMLElement[] {
  const card = within(contentsRegion())
    .getByRole('heading', { level: 3, name: unitHeading })
    .closest('li');
  if (!card) {
    throw new Error(`No unit card ${unitHeading}`);
  }
  return within(card).getAllByRole('link');
}

/** Verifies the controls shown when the family has the book and nobody reads it. */
function expectAcquiredUnassigned(): void {
  expect(screen.getByText('已获取')).toBeTruthy();
  expect(screen.getByRole('button', { name: '选择谁能读' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '从我家的书里移除' })).toBeTruthy();
}

/** Opens 让谁读《<title>》 from its trigger button. */
async function openAddReaders(
  title: string,
  buttonName = `让更多孩子读《${title}》`,
): Promise<HTMLElement> {
  await userEvent.click(screen.getByRole('button', { name: buttonName }));
  return screen.findByRole('dialog', { name: `让谁读《${title}》` });
}

/** Opens 让谁读, ticks one child and submits 确定; returns the dialog. */
async function addChildReader(
  title: string,
  nickname: string,
  buttonName = `让更多孩子读《${title}》`,
): Promise<HTMLElement> {
  const dialog = await openAddReaders(title, buttonName);
  await userEvent.click(childRow(dialog, nickname));
  await userEvent.click(within(dialog).getByRole('button', { name: '确定' }));
  return dialog;
}

/** Clicks 不让<nickname>读这本书 and returns the confirmation dialog for a child with records. */
async function askWithdraw(nickname: string, title: string): Promise<HTMLElement> {
  await userEvent.click(screen.getByRole('button', { name: `不让${nickname}读这本书` }));
  return screen.findByRole('dialog', { name: `不让${nickname}读《${title}》？` });
}

/** Asks to remove the book shown and returns the question. */
async function askToRemove(title: string): Promise<HTMLElement> {
  await userEvent.click(screen.getByRole('button', { name: '从我家的书里移除' }));
  return screen.findByRole('dialog', { name: `从我家的书里移除《${title}》？` });
}

/** Opens and confirms removal of the book with the title. */
async function confirmRemoval(title: string): Promise<void> {
  const dialog = await askToRemove(title);
  await userEvent.click(within(dialog).getByRole('button', { name: '移除' }));
}

/** Captures the page as it is now at every size, with nothing hovered. */
async function expectPageAtEverySize(name: string): Promise<void> {
  await moveMouseOffPage();
  await expectNoAxeViolations();
  await expectScreenshotsAtEverySize(name);
}

/** Makes the next change to the book find it gone, and the read after it too. */
function goneMeanwhile(bookId: string, method: 'put' | 'delete', suffix: string): void {
  failNext(method, bookPath(bookId, suffix), 404, 'book_not_found');
  failNext('get', bookPath(bookId), 404, 'book_not_found');
}

/** Waits for 找不到这本书 in place of the book, said without a toast. */
async function expectNotFoundWithoutAWord(): Promise<void> {
  expect(await screen.findByRole('heading', { level: 1, name: '找不到这本书' })).toBeTruthy();
  expect(anyToast()).toBe(false);
}

describe('BookPage', () => {
  let fake: FakeLibrary;
  let requestFullscreenSpy: MockInstance<() => Promise<void>>;

  beforeEach(() => {
    fake = stubLibrary();
    requestFullscreenSpy = stubRequestFullscreen();
  });

  afterEach(() => {
    requestFullscreenSpy.mockRestore();
    resetPlaybackBoot();
  });

  describe('what the page shows', () => {
    it('shows a book the family does not have, with 获取, locked units and credits', async () => {
      fake.owned.delete(ABRSM_BOOK_ID);
      await renderBook(ABRSM_BOOK_ID);

      expect(document.title).toBe(`${ABRSM} - 好奇星球`);
      expect(heading().textContent?.trim()).toBe(ABRSM);
      expect(seenText(gradePill())).toBe('四年级～初二');
      expect(screen.getByText('音乐')).toBeTruthy();
      expect(screen.queryByRole('heading', { name: '这本书讲什么' })).toBeNull();
      expect(screen.getByText(/把英皇五级乐理考试/)).toBeTruthy();
      expect(screen.getByRole('button', { name: '获取' })).toBeTruthy();
      expect(screen.queryByText('已获取')).toBeNull();
      expect(screen.queryByRole('button', { name: '从我家的书里移除' })).toBeNull();
      expect(screen.getByText('获取以后可以预览每一道题。')).toBeTruthy();
      expect(within(contentsRegion()).queryAllByRole('link')).toEqual([]);
      expect(within(contentsRegion()).queryAllByRole('button')).toEqual([]);
      expect(screen.getByRole('contentinfo').textContent).toContain(PIANO_CREDIT);
      expect(screen.getByRole('link', { name: '返回' }).getAttribute('href')).toBe('/');
      expect(screen.getByRole('link', { name: '书库' }).getAttribute('aria-current')).toBe('true');
      expect(pagePictures().map((picture) => picture.getAttribute('src'))).toEqual([
        `/api/books/${ABRSM_BOOK_ID}/cover?v=6c1f33`,
        `/api/books/${ABRSM_BOOK_ID}/cover?v=6c1f33`,
      ]);
      await expectPageAtEverySize('book');
    });

    it('has screen readers hear the range of grades with 到', async () => {
      await renderBook(ABRSM_BOOK_ID);

      expect(heardText(gradePill())).toBe('四年级到初二');
    });

    it('shows an acquired book with reader pills, progress for the first child, preview links and credits', async () => {
      await renderBook(ABRSM_BOOK_ID);

      expect(screen.getByText('已获取')).toBeTruthy();
      expect(readerRadio('小米').getAttribute('aria-checked')).toBe('true');
      expect(readerRadio('豆豆').getAttribute('aria-checked')).toBe('false');
      expect(screen.getByRole('button', { name: `让更多孩子读《${ABRSM}》` })).toBeTruthy();
      expect(screen.queryByRole('button', { name: '获取' })).toBeNull();
      expect(screen.queryByRole('button', { name: '从我家的书里移除' })).toBeNull();
      expect(screen.getByRole('button', { name: '不让小米读这本书' })).toBeTruthy();
      expect(screen.queryByText('获取以后可以预览每一道题。')).toBeNull();

      const links = unitLinks('第 1 单元 · 基础节拍');
      expect(links.map((el) => el.getAttribute('href'))).toEqual([
        `/books/${ABRSM_BOOK_ID}/items/rhythm-intro`,
        `/books/${ABRSM_BOOK_ID}/items/rhythm-practice-1`,
        `/books/${ABRSM_BOOK_ID}/items/rhythm-practice-2`,
        `/books/${ABRSM_BOOK_ID}/items/rhythm-practice-3`,
      ]);
      expect(links[1].textContent).toContain('3/3');
      expect(links[2].textContent).toContain('1/3');
      expect(links[3].textContent).toContain('0/3');
      expect(screen.getByRole('contentinfo').textContent).toContain(PIANO_CREDIT);
      await expectPageAtEverySize('book-acquired');
    });

    it('switches to another reading child, re-fetching contents and updating progress tiles', async () => {
      const requested: string[] = [];
      worker.use(
        http.get(bookPath(ABRSM_BOOK_ID, '/contents'), ({ request }) => {
          requested.push(new URL(request.url).searchParams.get('child') ?? '');
          return undefined;
        }),
      );
      await renderBook(ABRSM_BOOK_ID);
      expect(requested).toEqual([XIAOMI_ID]);

      await userEvent.click(readerRadio('豆豆'));
      await settled();

      expect(requested).toEqual([XIAOMI_ID, DOUDOU_ID]);
      expect(readerRadio('小米').getAttribute('aria-checked')).toBe('false');
      expect(readerRadio('豆豆').getAttribute('aria-checked')).toBe('true');
      expect(screen.getByRole('button', { name: '不让豆豆读这本书' })).toBeTruthy();
      const links = unitLinks('第 1 单元 · 基础节拍');
      expect(links[1].textContent).toContain('2/3');
      expect(links[2].textContent).toContain('0/3');
      await expectPageAtEverySize('book-acquired-child2');
    });

    it('switches reading child with keyboard arrow keys', async () => {
      await renderBook(ABRSM_BOOK_ID);

      readerRadio('小米').focus();
      await userEvent.keyboard('{ArrowRight}');
      await settled();

      expect(document.activeElement).toBe(readerRadio('豆豆'));
      expect(readerRadio('豆豆').getAttribute('aria-checked')).toBe('true');
      expect(screen.getByRole('button', { name: '不让豆豆读这本书' })).toBeTruthy();

      await userEvent.keyboard('{ArrowLeft}');
      await settled();

      expect(document.activeElement).toBe(readerRadio('小米'));
      expect(readerRadio('小米').getAttribute('aria-checked')).toBe('true');
    });

    it('offers 选择谁能读, empty unlocked units and 移除 when acquired with nobody reading', async () => {
      fake.owned.set(ABRSM_BOOK_ID, []);
      await renderBook(ABRSM_BOOK_ID);

      expectAcquiredUnassigned();
      const links = within(contentsRegion()).getAllByRole('link');
      expect(links.length).toBeGreaterThan(0);
      expect(links[1].textContent?.trim()).toBe('练习 1');
      await expectPageAtEverySize('book-acquired-unassigned');
    });

    it('offers to add a child while the family has none', async () => {
      fake = stubLibrary([]);
      fake.owned.set(ABRSM_BOOK_ID, []);
      await renderBook(ABRSM_BOOK_ID);

      expect(screen.getByText('还没有孩子')).toBeTruthy();
      expect(screen.getByRole('link', { name: '去添加孩子' }).getAttribute('href')).toBe(
        `/families/${LINYUE_FAMILY_ID}/children`,
      );
      expect(screen.queryByRole('button', { name: '选择谁能读' })).toBeNull();
      expect(screen.getByRole('button', { name: '从我家的书里移除' })).toBeTruthy();
      await expectPageAtEverySize('book-no-children');
    });

    it('says an inactive book has left the library, hides + and units, and links to its replacement', async () => {
      const { router } = await renderBook('bunny-counts');

      expect(screen.getByText('已下架')).toBeTruthy();
      expect(retiredNote().textContent?.trim()).toBe(`这本书已下架。可以换成《${CARROTS}》`);
      const replacement = within(retiredNote()).getByRole('link', { name: `《${CARROTS}》` });
      expect(replacement.getAttribute('href')).toBe('/books/carrot-counting');
      expect(readerRadio('小米').getAttribute('aria-checked')).toBe('true');
      expect(screen.queryByRole('button', { name: /让更多孩子读/ })).toBeNull();
      expect(screen.queryByRole('region', { name: '目录' })).toBeNull();
      expect(screen.queryByRole('contentinfo')).toBeNull();
      expect(screen.getByRole('button', { name: '不让小米读这本书' })).toBeTruthy();
      await expectPageAtEverySize('book-retired');

      await userEvent.click(replacement);
      await settled();

      expect(router.url).toBe('/books/carrot-counting');
      expect(heading().textContent?.trim()).toBe(CARROTS);
      expect(document.title).toBe(`${CARROTS} - 好奇星球`);
      expect(screen.queryByText('这本书已下架。')).toBeNull();
    });

    it('only says an inactive book has left the library when nothing replaces it', async () => {
      worker.use(
        http.get(bookPath('bunny-counts'), () =>
          HttpResponse.json({ ...fake.card('bunny-counts'), replacement: null }),
        ),
      );
      await renderBook('bunny-counts');

      expect(retiredNote().textContent?.trim()).toBe('这本书已下架。');
      expect(within(retiredNote()).queryByRole('link')).toBeNull();
    });

    it('navigates to the preview URL and unlocks audio and fullscreen synchronously when clicking a progress tile', async () => {
      const { router } = await renderBook(ABRSM_BOOK_ID);
      const navigateSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

      const lectureLink = within(contentsRegion()).getAllByRole('link')[0];
      await clickEntryAndExpectBoot(lectureLink, requestFullscreenSpy, 1);

      expect(navigateSpy).toHaveBeenCalled();
      expect(String(navigateSpy.mock.calls[0][0])).toBe(
        `/books/${ABRSM_BOOK_ID}/items/rhythm-intro`,
      );
    });

    it('degrades silently when requestFullscreen is unavailable or rejects on preview link click', async () => {
      const { router } = await renderBook(ABRSM_BOOK_ID);
      vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
      const lectureLink = within(contentsRegion()).getAllByRole('link')[0];

      requestFullscreenSpy = await expectFullscreenDegradesSilently(
        lectureLink,
        requestFullscreenSpy,
      );
    });

    it('shows the default cover for a book without one, and in the band the tint', async () => {
      await renderBook('hello-animals');

      expect(heading().textContent?.trim()).toBe('Hello，动物朋友');
      expect(pagePictures()).toEqual([]);
    });

    it('shows the default cover when the cover cannot be read', async () => {
      fake.coversMissing = true;
      await renderBook('carrot-counting');

      await vi.waitFor(() => {
        expect(pagePictures()).toEqual([]);
      });
    });

    it('says 找不到这本书 for a book that does not exist, and 回到书库 goes to the library', async () => {
      const { router } = await renderBook('no-such-book');

      expect(screen.getByRole('heading', { level: 1, name: '找不到这本书' })).toBeTruthy();
      expect(document.title).toBe('找不到这本书 - 好奇星球');
      await expectPageAtEverySize('book-not-found');

      await userEvent.click(screen.getByRole('button', { name: '回到书库' }));
      await settled();

      expect(router.url).toBe('/');
      expect(screen.getByRole('heading', { level: 1, name: '欢迎回来，林悦' })).toBeTruthy();
    });

    it('says 找不到这本书 for an inactive book the family does not have', async () => {
      fake.owned.delete('bunny-counts');
      await renderBook('bunny-counts');

      expect(screen.getByRole('heading', { level: 1, name: '找不到这本书' })).toBeTruthy();
    });

    it('says the page did not open when the server fails, and opens on 重试', async () => {
      failNext('get', bookPath('carrot-counting'), 500);
      await renderBook('carrot-counting');

      await retryPageThatFailed();

      expect(heading().textContent?.trim()).toBe(CARROTS);
    });

    it('says 找不到这个家庭 when the parent is no longer in the family', async () => {
      failNext('get', bookPath('carrot-counting'), 404, 'family_not_found');
      await renderBook('carrot-counting');

      expect(screen.getByRole('heading', { level: 1, name: '找不到这个家庭' })).toBeTruthy();
    });
  });

  describe('around the page', () => {
    it('goes back to the library with the filters it had', async () => {
      const { router } = await renderAsLinyue('/?grade=grade-1', LINYUE);

      await userEvent.click(screen.getByRole('link', { name: CARROTS }));
      await settled();
      expect(router.url).toBe('/books/carrot-counting');
      expect(heading().textContent?.trim()).toBe(CARROTS);

      await userEvent.click(screen.getByRole('link', { name: '返回' }));
      await settled();

      expect(router.url).toBe('/?grade=grade-1');
      expect(screen.getByRole('button', { name: /^年级：一年级/ })).toBeTruthy();
    });

    it('stays on the book when the parent switches family, showing what that family has done', async () => {
      worker.use(
        http.get(`/api/families/${GRANDMA_FAMILY_ID}/books/carrot-counting`, () =>
          HttpResponse.json({
            ...fake.card('carrot-counting'),
            acquired: false,
            readers: [],
            replacement: null,
          }),
        ),
      );
      const { router } = await renderBook('carrot-counting');
      expect(readerRadio('小米')).toBeTruthy();

      await userEvent.click(screen.getByRole('button', { name: /^林悦的家 切换家庭/ }));
      const menu = await screen.findByRole('menu', { name: '切换家庭' });
      await userEvent.click(within(menu).getByRole('menuitem', { name: /外婆家/ }));
      await vi.waitFor(() => {
        expect(screen.getByRole('button', { name: '获取' })).toBeTruthy();
      });
      await settled();

      expect(router.url).toBe('/books/carrot-counting');
      expect(heading().textContent?.trim()).toBe(CARROTS);
      expect(screen.queryByText('已获取')).toBeNull();
      expect(screen.getByRole('button', { name: /^外婆家 切换家庭/ })).toBeTruthy();
    });

    it('reads the book again when the window comes back to the front', async () => {
      await renderBook('garden-rhymes');
      fake.owned.set('garden-rhymes', [XIAOMI.id]);

      backToFront();

      await vi.waitFor(() => {
        expect(readerRadio('小米')).toBeTruthy();
      });
    });

    it('rolls back the selected child on server error and retries cleanly when clicked again', async () => {
      await renderBook(ABRSM_BOOK_ID);
      failNext('get', bookPath(ABRSM_BOOK_ID, '/contents'), 500);

      await userEvent.click(readerRadio('豆豆'));

      await expectToast('出了点问题，请稍后再试');
      expect(readerRadio('小米').getAttribute('aria-checked')).toBe('true');
      expect(readerRadio('豆豆').getAttribute('aria-checked')).toBe('false');

      // Clicking 豆豆 again retries and succeeds.
      await userEvent.click(readerRadio('豆豆'));
      await settled();

      expect(readerRadio('豆豆').getAttribute('aria-checked')).toBe('true');
      expect(unitLinks('第 1 单元 · 基础节拍')[1].textContent).toContain('2/3');
    });

    it('re-reads the book when the chosen child was withdrawn meanwhile', async () => {
      await renderBook(ABRSM_BOOK_ID);
      fake.owned.set(ABRSM_BOOK_ID, [XIAOMI_ID]);

      await userEvent.click(readerRadio('豆豆'));

      await vi.waitFor(() => {
        expect(within(readerGroup()).queryByRole('radio', { name: '豆豆' })).toBeNull();
      });
      expect(readerRadio('小米').getAttribute('aria-checked')).toBe('true');
    });
  });

  describe('acquiring', () => {
    it('takes the book into the family’s books without a word and unlocks its units', async () => {
      fake.owned.delete(ABRSM_BOOK_ID);
      await renderBook(ABRSM_BOOK_ID);
      const calls = spyOn('put', bookPath(ABRSM_BOOK_ID, '/acquisition'));

      await userEvent.click(screen.getByRole('button', { name: '获取' }));
      await settled();

      expect(calls).toHaveLength(1);
      expectAcquiredUnassigned();
      expect(screen.queryByText('获取以后可以预览每一道题。')).toBeNull();
      expect(within(contentsRegion()).getAllByRole('link').length).toBeGreaterThan(0);
      expect(anyToast()).toBe(false);
    });

    it('acquires with the keyboard alone', async () => {
      await renderBook('garden-rhymes');

      screen.getByRole('link', { name: '返回' }).focus();
      await userEvent.tab();
      expect(document.activeElement?.textContent?.trim()).toBe('获取');
      await userEvent.keyboard('{Enter}');
      await settled();

      expect(screen.getByText('已获取')).toBeTruthy();
    });

    it('says 这本书已下架 for a book taken off the library meanwhile, and reads it again', async () => {
      await renderBook('garden-rhymes');
      failNext('put', bookPath('garden-rhymes', '/acquisition'), 409, 'book_inactive');
      failNext('get', bookPath('garden-rhymes'), 404, 'book_not_found');

      await userEvent.click(screen.getByRole('button', { name: '获取' }));

      await expectToast('这本书已下架');
      expect(await screen.findByRole('heading', { level: 1, name: '找不到这本书' })).toBeTruthy();
    });

    it('says 找不到这本书 without a word for a book that is gone', async () => {
      await renderBook('garden-rhymes');
      goneMeanwhile('garden-rhymes', 'put', '/acquisition');

      await userEvent.click(screen.getByRole('button', { name: '获取' }));

      await expectNotFoundWithoutAWord();
    });

    it('says 出了点问题 and keeps 获取 when the server fails', async () => {
      await renderBook('garden-rhymes');
      failNext('put', bookPath('garden-rhymes', '/acquisition'), 500);

      await userEvent.click(screen.getByRole('button', { name: '获取' }));

      await expectToast('出了点问题，请稍后再试');
      expect(screen.getByRole('button', { name: '获取' })).toBeTruthy();
    });
  });

  describe('让谁读', () => {
    it('lists only children who do not read the book yet, adds ticked children, and hides + once all read', async () => {
      await renderBook(ABRSM_BOOK_ID);
      const calls = spyOn('put', bookPath(ABRSM_BOOK_ID, '/readers'));

      const dialog = await openAddReaders(ABRSM);
      expect(within(dialog).getAllByRole('checkbox')).toHaveLength(1);
      expect(within(dialog).queryByRole('button', { name: '确定' })).toBeNull();

      await userEvent.click(childRow(dialog, '阿乐'));
      expect(childRow(dialog, '阿乐').getAttribute('aria-checked')).toBe('true');
      expect(within(dialog).getByRole('button', { name: '确定' })).toBeTruthy();
      await holdOverlaysAt(OPEN);
      await expectNoAxeViolations();
      await expectScreenshotsAtEverySize('dialog-book-add-child', undefined, {
        prepare: pageAtTop,
      });

      await userEvent.click(within(dialog).getByRole('button', { name: '确定' }));
      await dialogGone(`让谁读《${ABRSM}》`);

      expect(calls).toEqual([{ childIds: [XIAOMI.id, DOUDOU.id, ALE.id] }]);
      expect(readerRadio('阿乐')).toBeTruthy();
      expect(screen.queryByRole('button', { name: `让更多孩子读《${ABRSM}》` })).toBeNull();
      expect(anyToast()).toBe(false);
    });

    it('changes nothing on 取消', async () => {
      await renderBook(ABRSM_BOOK_ID);
      const calls = spyOn('put', bookPath(ABRSM_BOOK_ID, '/readers'));

      const dialog = await openAddReaders(ABRSM);
      await userEvent.click(childRow(dialog, '阿乐'));
      await cancel(dialog, `让谁读《${ABRSM}》`);

      expect(calls).toEqual([]);
      expect(within(readerGroup()).queryByRole('radio', { name: '阿乐' })).toBeNull();
    });

    it('assigns from 选择谁能读 when nobody reads the book yet', async () => {
      await renderBook('moon-phases');

      const dialog = await openAddReaders('月亮为什么会变脸', '选择谁能读');
      expect(within(dialog).getAllByRole('checkbox')).toHaveLength(3);
      await userEvent.click(childRow(dialog, '小米'));
      await userEvent.click(within(dialog).getByRole('button', { name: '确定' }));
      await dialogGone('让谁读《月亮为什么会变脸》');

      expect(readerRadio('小米').getAttribute('aria-checked')).toBe('true');
      expect(screen.getByRole('button', { name: '不让小米读这本书' })).toBeTruthy();
    });

    it('commits the saved reader change and closes the dialog even when follow-up contents refresh fails', async () => {
      await renderBook(ABRSM_BOOK_ID);
      failNext('get', bookPath(ABRSM_BOOK_ID, '/contents'), 500);

      await addChildReader(ABRSM, '阿乐');
      await dialogGone(`让谁读《${ABRSM}》`);

      expect(readerRadio('阿乐')).toBeTruthy();
      await expectToast('出了点问题，请稍后再试');
    });

    it('says 这个孩子已经被删除了 for a child deleted meanwhile, and reads the book again', async () => {
      await renderBook('carrot-counting');
      fake.children = [DOUDOU, ALE];

      await addChildReader(CARROTS, '阿乐');

      await expectToast('这个孩子已经被删除了');
      await dialogGone(`让谁读《${CARROTS}》`);
      await vi.waitFor(() => {
        expect(within(readerGroup()).queryByRole('radio', { name: '小米' })).toBeNull();
        expect(readerRadio('豆豆')).toBeTruthy();
      });
    });

    it('says the book left the family’s books when another parent removed it meanwhile', async () => {
      await renderBook('moon-phases');
      fake.owned.delete('moon-phases');

      await addChildReader('月亮为什么会变脸', '小米', '选择谁能读');

      await expectToast('这本书已经不在我家的书里了');
      await vi.waitFor(() => {
        expect(screen.getByRole('button', { name: '获取' })).toBeTruthy();
      });
    });

    it('closes the choice and says 找不到这本书 without a word for a book that is gone', async () => {
      await renderBook('carrot-counting');
      goneMeanwhile('carrot-counting', 'put', '/readers');

      await addChildReader(CARROTS, '阿乐');

      await dialogGone(`让谁读《${CARROTS}》`);
      await expectNotFoundWithoutAWord();
    });

    it('keeps the choice open when the server fails', async () => {
      await renderBook('carrot-counting');
      failNext('put', bookPath('carrot-counting', '/readers'), 500);

      const dialog = await addChildReader(CARROTS, '阿乐');

      await expectToast('出了点问题，请稍后再试');
      expect(childRow(dialog, '阿乐').getAttribute('aria-checked')).toBe('true');
    });

    it('assigns with the keyboard alone', async () => {
      await renderBook('carrot-counting');

      screen.getByRole('button', { name: `让更多孩子读《${CARROTS}》` }).focus();
      await userEvent.keyboard('{Enter}');
      const dialog = await screen.findByRole('dialog', { name: `让谁读《${CARROTS}》` });
      await vi.waitFor(() => {
        expect(document.activeElement).toBe(childRow(dialog, '阿乐'));
      });
      await userEvent.keyboard(' ');
      await userEvent.keyboard('{Tab}{Tab}{Enter}');
      await dialogGone(`让谁读《${CARROTS}》`);

      expect(readerRadio('阿乐')).toBeTruthy();
    });
  });

  describe('不让读', () => {
    it('confirms when withdrawing a child with learning records, then selects the next reader', async () => {
      await renderBook(ABRSM_BOOK_ID);
      const calls = spyOn('put', bookPath(ABRSM_BOOK_ID, '/readers'));

      const dialog = await askWithdraw('小米', ABRSM);
      expect(
        within(dialog).getByText('小米在这本书上的学习记录会一起删掉，不能恢复。'),
      ).toBeTruthy();
      await holdOverlaysAt(OPEN);
      await expectNoAxeViolations();
      await expectScreenshotsAtEverySize('dialog-assign-records', undefined, {
        prepare: pageAtTop,
      });

      await userEvent.click(within(dialog).getByRole('button', { name: '不让读' }));
      await dialogGone(`不让小米读《${ABRSM}》？`);
      await settled();

      expect(calls).toEqual([{ childIds: [DOUDOU_ID] }]);
      expect(within(readerGroup()).queryByRole('radio', { name: '小米' })).toBeNull();
      expect(readerRadio('豆豆').getAttribute('aria-checked')).toBe('true');
      expect(screen.getByRole('button', { name: '不让豆豆读这本书' })).toBeTruthy();
      expect(anyToast()).toBe(false);
    });

    it('changes nothing when cancelling the withdrawal confirmation', async () => {
      await renderBook(ABRSM_BOOK_ID);
      const calls = spyOn('put', bookPath(ABRSM_BOOK_ID, '/readers'));

      await cancel(await askWithdraw('小米', ABRSM), `不让小米读《${ABRSM}》？`);

      expect(calls).toEqual([]);
      expect(readerRadio('小米').getAttribute('aria-checked')).toBe('true');
    });

    it('withdraws directly without confirmation when the child has no learning records', async () => {
      await renderBook('carrot-counting');
      const calls = spyOn('put', bookPath('carrot-counting', '/readers'));

      await userEvent.click(screen.getByRole('button', { name: '不让小米读这本书' }));
      await settled();

      expect(calls).toEqual([{ childIds: [DOUDOU_ID] }]);
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(readerRadio('豆豆').getAttribute('aria-checked')).toBe('true');
      expect(screen.getByRole('button', { name: '不让豆豆读这本书' })).toBeTruthy();

      await userEvent.click(screen.getByRole('button', { name: '不让豆豆读这本书' }));
      await settled();

      expect(screen.getByRole('button', { name: '选择谁能读' })).toBeTruthy();
      expect(screen.getByRole('button', { name: '从我家的书里移除' })).toBeTruthy();
    });
  });

  describe('removing', () => {
    it('asks first, removes the book and says so; the page goes back to 获取', async () => {
      fake.owned.set(ABRSM_BOOK_ID, []);
      const { router } = await renderBook(ABRSM_BOOK_ID);
      const calls = spyOn('delete', bookPath(ABRSM_BOOK_ID, '/acquisition'));

      const dialog = await askToRemove(ABRSM);
      expect(within(dialog).getByText('这本书还在书库里时，可以再获取。')).toBeTruthy();
      await holdOverlaysAt(OPEN);
      await expectNoAxeViolations();
      await expectScreenshotsAtEverySize('dialog-remove-book', undefined, { prepare: pageAtTop });
      await userEvent.click(within(dialog).getByRole('button', { name: '移除' }));

      await expectToast(`已移除《${ABRSM}》`);
      expect(calls).toHaveLength(1);
      await dialogGone(/从我家的书里移除/);
      expect(router.url).toBe(`/books/${ABRSM_BOOK_ID}`);
      expect(screen.getByRole('button', { name: '获取' })).toBeTruthy();
      expect(screen.getByText('获取以后可以预览每一道题。')).toBeTruthy();
      expect(screen.queryByRole('button', { name: '从我家的书里移除' })).toBeNull();
    });

    it('removes nothing on 取消', async () => {
      await renderBook('moon-phases');
      const calls = spyOn('delete', bookPath('moon-phases', '/acquisition'));

      await cancel(await askToRemove('月亮为什么会变脸'), /从我家的书里移除/);

      expect(calls).toEqual([]);
      expect(screen.getByText('已获取')).toBeTruthy();
    });

    it('says 找不到这本书 once an inactive book is removed', async () => {
      fake.owned.set('bunny-counts', []);
      await renderBook('bunny-counts');

      await confirmRemoval('小兔数萝卜');

      await expectToast('已移除《小兔数萝卜》');
      expect(screen.getByRole('heading', { level: 1, name: '找不到这本书' })).toBeTruthy();
    });

    it('refuses a book a child was given meanwhile, and shows who reads it now', async () => {
      await renderBook('moon-phases');
      fake.owned.set('moon-phases', [XIAOMI.id]);

      await confirmRemoval('月亮为什么会变脸');

      await expectToast('还有孩子在读这本书，先在「谁能读」里取消');
      await vi.waitFor(() => {
        expect(readerRadio('小米')).toBeTruthy();
      });
      expect(screen.queryByRole('button', { name: '从我家的书里移除' })).toBeNull();
    });

    it('closes the question and says 找不到这本书 without a word for a book that is gone', async () => {
      await renderBook('moon-phases');
      goneMeanwhile('moon-phases', 'delete', '/acquisition');

      await confirmRemoval('月亮为什么会变脸');

      await dialogGone(/从我家的书里移除/);
      await expectNotFoundWithoutAWord();
    });

    it('says 出了点问题 and keeps the book when the server fails', async () => {
      await renderBook('moon-phases');
      failNext('delete', bookPath('moon-phases', '/acquisition'), 500);

      await confirmRemoval('月亮为什么会变脸');

      await expectToast('出了点问题，请稍后再试');
      expect(screen.getByText('已获取')).toBeTruthy();
      expect(screen.getByRole('button', { name: '从我家的书里移除' })).toBeTruthy();
    });

    it('removes with the keyboard alone', async () => {
      await renderBook('moon-phases');

      screen.getByRole('button', { name: '选择谁能读' }).focus();
      await userEvent.tab();
      expect(document.activeElement?.textContent?.trim()).toBe('从我家的书里移除');
      await userEvent.keyboard('{Enter}');
      await confirmWithKeyboard(
        await screen.findByRole('dialog', { name: '从我家的书里移除《月亮为什么会变脸》？' }),
      );

      await expectToast('已移除《月亮为什么会变脸》');
      expect(fake.owned.has('moon-phases')).toBe(false);
    });
  });

  describe('trial and permanent unlock gating', () => {
    async function stubAbrsmUnlockState(unlocked: boolean): Promise<void> {
      const base = (await fake.contents(ABRSM_BOOK_ID, XIAOMI_ID).json()) as {
        unlocked: boolean;
        units: Array<{
          number: number;
          title: string;
          free: boolean;
          locked: boolean;
          items: unknown[];
        }>;
        components: string[];
      };
      const payload = {
        ...base,
        unlocked,
        units: base.units.map((unit) => ({
          ...unit,
          free: unit.number <= 2,
          locked: !unlocked && unit.number > 2,
        })),
      };
      worker.use(http.get(bookPath(ABRSM_BOOK_ID, '/contents'), () => HttpResponse.json(payload)));
    }

    it('shows the trial banner and locked units for an acquired book with locked units, and hides the unlocked badge', async () => {
      await stubAbrsmUnlockState(false);

      await renderBook(ABRSM_BOOK_ID);

      expect(screen.queryByText('已永久解锁全部单元')).toBeNull();
      const banner = screen.getByRole('region', { name: '试学与解锁说明' });
      expect(banner.textContent).toContain('前 2 个单元免费试学');
      expect(banner.textContent).toContain('其余 3 个单元需永久解锁');
      expect(within(banner).getByRole('link', { name: '输入解锁码' }).getAttribute('href')).toBe(
        '/unlock',
      );
      expect(unitLinks('第 1 单元 · 基础节拍')).toHaveLength(4);
      const lockedCard = within(contentsRegion())
        .getByRole('heading', { level: 3, name: '第 3 单元 · 数拍子和时值' })
        .closest('li');
      expect(lockedCard).not.toBeNull();
      if (lockedCard) {
        expect(within(lockedCard).getByText('需解锁')).toBeTruthy();
        expect(within(lockedCard).queryAllByRole('link')).toEqual([]);
      }
      await expectPageAtEverySize('book-acquired-trial');
    });

    it('shows the unlocked badge and no banner when a book with paid units is permanently unlocked', async () => {
      await stubAbrsmUnlockState(true);

      await renderBook(ABRSM_BOOK_ID);

      expect(screen.getByText('已永久解锁全部单元')).toBeTruthy();
      expect(screen.queryByRole('region', { name: '试学与解锁说明' })).toBeNull();
      expect(unitLinks('第 3 单元 · 数拍子和时值')).toHaveLength(4);
      await expectPageAtEverySize('book-acquired-unlocked');
    });

    it('shows neither banner nor unlock badge for a fully-free book', async () => {
      await renderBook(ABRSM_BOOK_ID);

      expect(screen.queryByText('已永久解锁全部单元')).toBeNull();
      expect(screen.queryByRole('region', { name: '试学与解锁说明' })).toBeNull();
    });
  });
});
