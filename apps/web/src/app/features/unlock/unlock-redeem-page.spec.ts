import { screen, within } from '@testing-library/angular';
import type {
  FamilyDetail,
  UnlockKeyPreviewResponse,
  UnlockRedeemResponse,
} from '@thinklet/contracts';
import { http, HttpResponse } from 'msw';
import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../testing/accessibility';
import { renderApp } from '../../../testing/app';
import { settled } from '../../../testing/books';
import { stubChildShelf } from '../../../testing/child-books';
import { stubChildSignedIn } from '../../../testing/child-login';
import { browserIn } from '../../../testing/families';
import { ABRSM_BOOK_ID, stubLibrary } from '../../../testing/library';
import { worker } from '../../../testing/network';
import { moveMouseOffPage } from '../../../testing/pointer';
import {
  ERROR_NUMBER,
  GRANDMA_FAMILY_ID,
  LINYUE,
  LINYUE_FAMILY_ID,
  LINYUE_WITHOUT_FAMILY,
  errorBody,
  stubError,
  stubSignedIn,
  stubVisitor,
} from '../../../testing/sample-data';
import { expectScreenshotsAtEverySize } from '../../../testing/screenshots';

const SAMPLE_CODE = '7KQ4M2NP9X8RV5TZ';
const FORMATTED_CODE = '7KQ4-M2NP-9X8R-V5TZ';
const MESSAGE_ID = 'd4e5f6a7-b8c9-4d0e-8f1a-2b3c4d5e6f70';
const CREATED_FAMILY_ID = 'c4d5e6f7-a8b9-4c0d-8e1f-2a3b4c5d6e77';

const VISITOR_PREVIEW: UnlockKeyPreviewResponse = {
  status: 'available',
  bookId: ABRSM_BOOK_ID,
  bookTitle: '英皇乐理五级精讲',
  totalUnits: 24,
  freeUnits: 2,
  durationDays: null,
};

const LINYUE_OPTION = {
  id: LINYUE_FAMILY_ID,
  name: '林悦的家',
  adminName: '林悦',
  children: ['小米', '豆豆', '阿乐'],
  alreadyUnlocked: false,
};

const GRANDMA_OPTION = {
  id: GRANDMA_FAMILY_ID,
  name: '外婆家',
  adminName: '周秀英',
  children: ['小满'],
  alreadyUnlocked: false,
};

const MULTI_FAMILY_PREVIEW: UnlockKeyPreviewResponse = {
  ...VISITOR_PREVIEW,
  coverUrl: `/api/books/${ABRSM_BOOK_ID}/cover?v=6c1f33`,
  families: [LINYUE_OPTION, GRANDMA_OPTION],
};

const NO_FAMILY_PREVIEW: UnlockKeyPreviewResponse = {
  ...VISITOR_PREVIEW,
  coverUrl: `/api/books/${ABRSM_BOOK_ID}/cover?v=6c1f33`,
  families: [],
};

const REDEEM_SUCCESS: UnlockRedeemResponse = {
  bookId: ABRSM_BOOK_ID,
  bookTitle: '英皇乐理五级精讲',
  familyId: LINYUE_FAMILY_ID,
  familyName: '林悦的家',
  autoAcquired: true,
  expiresAt: null,
};

function stubLookup(response: UnlockKeyPreviewResponse): void {
  worker.use(http.post('/api/unlock-keys/lookup', () => HttpResponse.json(response)));
}

function familyRadio(name: string): HTMLElement {
  const group = screen.getByRole('radiogroup', { name: '选择要永久解锁的家庭' });
  return within(group).getByRole('radio', { name: new RegExp(name) });
}

function expectUsedScreen(linkName: string, href: string): void {
  expect(screen.getByRole('heading', { level: 1, name: '这个解锁码已被使用' })).toBeTruthy();
  expect(screen.getByRole('link', { name: linkName }).getAttribute('href')).toBe(href);
}

async function toggleConfirm(): Promise<void> {
  await userEvent.click(screen.getByText(/我已核对目标家庭/));
}

describe('UnlockRedeemPage', () => {
  beforeEach(() => {
    stubLibrary();
  });

  describe('visitor direct-unlock landing', () => {
    beforeEach(() => {
      stubVisitor();
    });

    it('renders the visitor landing page with platform strip, no cover fetch, and login returnTo link', async () => {
      const coverRequests: string[] = [];
      worker.use(
        http.get('/api/books/:bookId/cover', ({ request }) => {
          coverRequests.push(request.url);
          return HttpResponse.json(errorBody('unauthenticated'), { status: 401 });
        }),
      );
      stubLookup(VISITOR_PREVIEW);

      await renderApp(`/unlock/${FORMATTED_CODE}`);

      expect(document.title).toBe('解锁书本 - 好奇星球');
      expect(screen.queryByRole('navigation', { name: '主菜单' })).toBeNull();
      expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('英皇乐理五级精讲');
      expect(screen.getByText('共 24 个单元，前 2 个单元免费试学')).toBeTruthy();
      expect(screen.getByText('永久有效 · 不限孩子数')).toBeTruthy();
      expect(screen.getByRole('link', { name: '登录 / 注册并领取' }).getAttribute('href')).toBe(
        `/api/auth/login?returnTo=${encodeURIComponent(`/unlock/${FORMATTED_CODE}`)}`,
      );
      const platforms = screen.getByRole('list', { name: '支持平台' });
      expect(platforms.textContent).toContain('网页版');
      expect(platforms.textContent).toContain('iOS');
      expect(platforms.textContent).toContain('Android');
      expect(coverRequests).toEqual([]);
      await moveMouseOffPage();
      await expectNoAxeViolations();
      await expectScreenshotsAtEverySize('unlock-visitor');
    });

    it('redirects to / when only a child is signed in', async () => {
      const library = stubLibrary();
      stubChildShelf(library);
      stubChildSignedIn();

      const { router } = await renderApp(`/unlock/${FORMATTED_CODE}`);

      expect(router.url).toBe('/');
    });

    it('shows the unavailable card inside the public layout when a visitor opens a used code', async () => {
      stubLookup({ ...VISITOR_PREVIEW, status: 'claimed' });

      await renderApp(`/unlock/${FORMATTED_CODE}`);

      expectUsedScreen('回到首页', '/');
      await expectNoAxeViolations();
    });
  });

  describe('signed-in parent without a family', () => {
    it('shows the inline create-family form and transitions straight to confirmation once created', async () => {
      stubSignedIn(LINYUE_WITHOUT_FAMILY, []);
      let created = false;
      worker.use(
        http.post('/api/unlock-keys/lookup', () =>
          HttpResponse.json(
            created
              ? {
                  ...NO_FAMILY_PREVIEW,
                  families: [
                    {
                      id: CREATED_FAMILY_ID,
                      name: '林悦的家',
                      adminName: '林悦',
                      children: [],
                      alreadyUnlocked: false,
                    },
                  ],
                }
              : NO_FAMILY_PREVIEW,
          ),
        ),
        http.post('/api/families', async ({ request }) => {
          const body = (await request.json()) as { name: string; timezone: string };
          created = true;
          return HttpResponse.json(
            {
              id: CREATED_FAMILY_ID,
              name: body.name,
              timezone: body.timezone,
              code: 'H8P2RW',
              role: 'admin',
              members: [],
            } satisfies FamilyDetail,
            { status: 201 },
          );
        }),
      );

      await renderApp(`/unlock/${FORMATTED_CODE}`, { providers: [browserIn('Asia/Shanghai')] });

      expect(screen.getByRole('heading', { level: 2, name: '先创建你的家庭' })).toBeTruthy();
      expect(screen.getByRole<HTMLInputElement>('textbox', { name: '家庭名称' }).value).toBe(
        '林悦的家',
      );
      expect(screen.getByRole('button', { name: /^时区/ }).textContent).toContain(
        'Asia/Shanghai（UTC+08:00）',
      );
      await moveMouseOffPage();
      await expectNoAxeViolations();
      await expectScreenshotsAtEverySize('unlock-no-family');

      await userEvent.click(screen.getByRole('button', { name: '创建家庭并继续领取' }));
      await settled();

      expect(screen.getByRole('heading', { level: 2, name: '核对要永久解锁的家庭' })).toBeTruthy();
      expect(familyRadio('林悦的家').getAttribute('aria-checked')).toBe('true');
      expect(screen.getByText('还没有孩子')).toBeTruthy();
    });
  });

  describe('signed-in parent confirmation, redemption and error states', () => {
    beforeEach(() => {
      stubSignedIn(LINYUE);
    });

    it('never pre-selects when the parent has multiple families, updates checkbox dynamically, and redeems', async () => {
      stubLookup(MULTI_FAMILY_PREVIEW);
      const redeemBodies: unknown[] = [];
      let meCalls = 0;
      worker.use(
        http.get('/api/me', () => {
          meCalls += 1;
          return HttpResponse.json({ ...LINYUE, unreadMessages: meCalls > 1 ? 1 : 0 });
        }),
        http.post('/api/unlock-keys/redeem', async ({ request }) => {
          redeemBodies.push(await request.json());
          return HttpResponse.json({
            ...REDEEM_SUCCESS,
            familyId: GRANDMA_FAMILY_ID,
            familyName: '外婆家',
          } satisfies UnlockRedeemResponse);
        }),
      );

      await renderApp(`/unlock/${FORMATTED_CODE}`);

      expect(screen.getByRole('heading', { level: 2, name: '选择要永久解锁的家庭' })).toBeTruthy();
      expect(familyRadio('林悦的家').getAttribute('aria-checked')).toBe('false');
      expect(familyRadio('外婆家').getAttribute('aria-checked')).toBe('false');
      expect(screen.getByText('管理员：林悦')).toBeTruthy();
      expect(screen.getByText('管理员：周秀英')).toBeTruthy();
      expect(document.body.textContent).not.toContain('不是你管理的家庭');
      expect(screen.getByRole<HTMLButtonElement>('button', { name: '确认永久解锁' }).disabled).toBe(
        true,
      );
      await moveMouseOffPage();
      await expectNoAxeViolations();
      await expectScreenshotsAtEverySize('unlock-confirm-unselected');

      await userEvent.click(familyRadio('外婆家'));
      expect(familyRadio('外婆家').getAttribute('aria-checked')).toBe('true');
      const checkbox = screen.getByRole<HTMLInputElement>('checkbox', {
        name: /我已核对目标家庭为「外婆家」（管理员：周秀英）.*仅供你自己的家庭使用，不可用于商业用途/,
      });
      expect(checkbox.checked).toBe(false);
      expect(screen.getByRole<HTMLButtonElement>('button', { name: '确认永久解锁' }).disabled).toBe(
        true,
      );

      await toggleConfirm();
      expect(screen.getByRole<HTMLButtonElement>('button', { name: '确认永久解锁' }).disabled).toBe(
        false,
      );
      await moveMouseOffPage();
      await expectNoAxeViolations();
      await expectScreenshotsAtEverySize('unlock-confirm-multi');

      await userEvent.click(screen.getByRole('button', { name: '确认永久解锁' }));
      await settled();

      expect(redeemBodies).toEqual([
        { code: SAMPLE_CODE, familyId: GRANDMA_FAMILY_ID, confirmed: true },
      ]);
      expect(localStorage.getItem('thinklet.currentFamilyId')).toBe(GRANDMA_FAMILY_ID);
      expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('已永久解锁');
    });

    it('renders the success screen, switches to the unlocked family, and opens the book', async () => {
      stubLookup({
        ...MULTI_FAMILY_PREVIEW,
        families: [LINYUE_OPTION],
      });
      worker.use(http.post('/api/unlock-keys/redeem', () => HttpResponse.json(REDEEM_SUCCESS)));

      const { router } = await renderApp(`/unlock/${FORMATTED_CODE}`);
      expect(familyRadio('林悦的家').getAttribute('aria-checked')).toBe('true');

      await toggleConfirm();
      await userEvent.click(screen.getByRole('button', { name: '确认永久解锁' }));
      await settled();

      expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(
        '《英皇乐理五级精讲》已永久解锁！',
      );
      expect(screen.getByText(/已绑定到「林悦的家」并自动加入家庭书架/)).toBeTruthy();
      await moveMouseOffPage();
      await expectNoAxeViolations();
      await expectScreenshotsAtEverySize('unlock-success');

      await userEvent.click(screen.getByRole('button', { name: '打开《英皇乐理五级精讲》' }));
      await settled();
      expect(router.url).toBe(`/books/${ABRSM_BOOK_ID}`);
    });

    it('shows the used state when the key was already claimed', async () => {
      stubLookup({ ...MULTI_FAMILY_PREVIEW, status: 'claimed' });

      await renderApp(`/unlock/${FORMATTED_CODE}`);

      expectUsedScreen('换一个解锁码', '/unlock');
      expect(screen.getByRole('link', { name: '回到书库' }).getAttribute('href')).toBe('/');
      await moveMouseOffPage();
      await expectNoAxeViolations();
      await expectScreenshotsAtEverySize('unlock-used');
    });

    it('disables families that already unlocked the book and handles 409 book_already_unlocked', async () => {
      stubLookup({
        ...MULTI_FAMILY_PREVIEW,
        families: [{ ...LINYUE_OPTION, alreadyUnlocked: true }, GRANDMA_OPTION],
      });
      stubError('post /api/unlock-keys/redeem', 409, 'book_already_unlocked');

      await renderApp(`/unlock/${FORMATTED_CODE}`);

      expect(familyRadio('林悦的家').hasAttribute('disabled')).toBe(true);
      expect(screen.getByText('已永久解锁')).toBeTruthy();

      await userEvent.click(familyRadio('外婆家'));
      await toggleConfirm();
      await userEvent.click(screen.getByRole('button', { name: '确认永久解锁' }));

      expect(
        await screen.findByText('「外婆家」已经解锁《英皇乐理五级精讲》了，这把钥匙未被使用'),
      ).toBeTruthy();
      expect(familyRadio('外婆家').hasAttribute('disabled')).toBe(true);
    });

    it('supports keyboard arrow navigation across enabled family options and resets confirmation on switch', async () => {
      stubLookup(MULTI_FAMILY_PREVIEW);
      await renderApp(`/unlock/${FORMATTED_CODE}`);

      familyRadio('林悦的家').focus();
      await userEvent.keyboard('{ArrowDown}');
      expect(familyRadio('外婆家').getAttribute('aria-checked')).toBe('true');

      const checkbox = screen.getByRole<HTMLInputElement>('checkbox');
      await toggleConfirm();
      expect(checkbox.checked).toBe(true);

      familyRadio('外婆家').focus();
      await userEvent.keyboard('{ArrowUp}');
      expect(familyRadio('林悦的家').getAttribute('aria-checked')).toBe('true');
      expect(checkbox.checked).toBe(false);
    });

    it('claims an inbox-delivered unlock key at /unlock/message/:messageId', async () => {
      const claimBodies: unknown[] = [];
      worker.use(
        http.get(`/api/inbox/messages/${MESSAGE_ID}/key-preview`, () =>
          HttpResponse.json(MULTI_FAMILY_PREVIEW),
        ),
        http.post(`/api/inbox/messages/${MESSAGE_ID}/claim`, async ({ request }) => {
          claimBodies.push(await request.json());
          return HttpResponse.json(REDEEM_SUCCESS);
        }),
      );

      await renderApp(`/unlock/message/${MESSAGE_ID}`);

      expect(screen.getByRole('link', { name: '取消' }).getAttribute('href')).toBe('/messages');
      await userEvent.click(familyRadio('林悦的家'));
      await toggleConfirm();
      await userEvent.click(screen.getByRole('button', { name: '确认永久解锁' }));
      await settled();

      expect(claimBodies).toEqual([{ familyId: LINYUE_FAMILY_ID, confirmed: true }]);
      expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('已永久解锁');
    });

    it('shows PageProblem on unexpected server error and retries cleanly', async () => {
      worker.use(
        http.post(
          '/api/unlock-keys/lookup',
          () => HttpResponse.json(errorBody('internal'), { status: 500 }),
          { once: true },
        ),
      );
      await renderApp(`/unlock/${FORMATTED_CODE}`);

      expect(screen.getByRole('heading', { name: '页面没能打开' })).toBeTruthy();
      expect(screen.getByText(`错误编号 ${ERROR_NUMBER}`)).toBeTruthy();

      stubLookup(MULTI_FAMILY_PREVIEW);
      await userEvent.click(screen.getByRole('button', { name: '重试' }));
      await settled();

      expect(screen.getByRole('heading', { level: 2, name: '选择要永久解锁的家庭' })).toBeTruthy();
    });

    it('refreshes session instead of showing create-family when a signed-in lookup receives a visitor preview', async () => {
      let meCalls = 0;
      worker.use(
        http.get('/api/me', () => {
          meCalls += 1;
          return meCalls === 1
            ? HttpResponse.json(LINYUE)
            : HttpResponse.json(errorBody('unauthenticated'), { status: 401 });
        }),
        http.get('/api/child/me', () =>
          HttpResponse.json(errorBody('unauthenticated'), { status: 401 }),
        ),
      );
      stubLookup(VISITOR_PREVIEW);

      const { router } = await renderApp(`/unlock/${FORMATTED_CODE}`);
      await settled();

      expect(screen.queryByRole('heading', { level: 2, name: '先创建你的家庭' })).toBeNull();
      expect(router.url).toBe(`/?returnTo=${encodeURIComponent(`/unlock/${FORMATTED_CODE}`)}`);
    });

    it('discards a stale in-flight redeem response if the user navigates to another unlock code', async () => {
      const OTHER_CODE = '8KR5-N3PQ-2Y9S-W6UA';
      let resolveRedeem!: (response: Response) => void;
      const redeemPending = new Promise<Response>((resolve) => {
        resolveRedeem = resolve;
      });
      worker.use(
        http.post('/api/unlock-keys/lookup', async ({ request }) => {
          const body = (await request.json()) as { code: string };
          return HttpResponse.json(
            body.code === SAMPLE_CODE
              ? { ...MULTI_FAMILY_PREVIEW, families: [LINYUE_OPTION] }
              : {
                  ...MULTI_FAMILY_PREVIEW,
                  bookTitle: '思维探险六级',
                  families: [GRANDMA_OPTION],
                },
          );
        }),
        http.post('/api/unlock-keys/redeem', () => redeemPending),
      );

      localStorage.setItem('thinklet.currentFamilyId', GRANDMA_FAMILY_ID);
      const { router } = await renderApp(`/unlock/${FORMATTED_CODE}`);
      await toggleConfirm();
      await userEvent.click(screen.getByRole('button', { name: '确认永久解锁' }));

      // Navigate to a different code while the first redeem is still in flight.
      try {
        await router.navigate(['/unlock', OTHER_CODE]);
        await vi.waitFor(() => {
          expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('思维探险六级');
        });
      } finally {
        // Now the stale redeem resolves — it must NOT overwrite the new page or switch currentFamily.
        resolveRedeem(HttpResponse.json(REDEEM_SUCCESS));
      }
      await settled();

      expect(screen.queryByRole('heading', { level: 1, name: /已永久解锁/ })).toBeNull();
      expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('思维探险六级');
      expect(localStorage.getItem('thinklet.currentFamilyId')).toBe(GRANDMA_FAMILY_ID);
    });

    it('renders families with duplicate child nicknames without duplicate tracking errors', async () => {
      stubLookup({
        ...MULTI_FAMILY_PREVIEW,
        families: [{ ...LINYUE_OPTION, children: ['小米', '小米'] }],
      });

      await renderApp(`/unlock/${FORMATTED_CODE}`);

      const radio = familyRadio('林悦的家');
      expect(within(radio).getAllByText('小米')).toHaveLength(2);
    });
  });
});
