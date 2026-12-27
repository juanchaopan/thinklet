import { screen, within } from '@testing-library/angular';
import type { InboxMessage, InboxMessagesResponse } from '@thinklet/contracts';
import { http, HttpResponse } from 'msw';
import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../testing/accessibility';
import { renderApp } from '../../../testing/app';
import { settled } from '../../../testing/books';
import { browserIn } from '../../../testing/families';
import { expectToast } from '../../../testing/family-page';
import { ABRSM_BOOK_ID } from '../../../testing/library';
import { worker } from '../../../testing/network';
import { moveMouseOffPage } from '../../../testing/pointer';
import {
  ERROR_NUMBER,
  LINYUE,
  errorBody,
  stubError,
  stubSignedIn,
  stubVisitor,
} from '../../../testing/sample-data';
import { expectScreenshotsAtEverySize } from '../../../testing/screenshots';

const MSG_KEY_AVAILABLE: InboxMessage = {
  id: '11111111-1111-4111-8111-111111111111',
  kind: 'unlock_key',
  title: '收到《思维探险六级》解锁钥匙',
  body: '客服为你投递了一把一次性永久解锁钥匙。点击下方按钮选择家庭并确认领取，领取后此卡片会变为「已领取」。',
  bookId: 'thinking-adventure-grade-6',
  bookTitle: '思维探险六级',
  keyStatus: 'available',
  claimedFamilyName: null,
  readAt: null,
  createdAt: '2026-12-25T02:30:00.000Z',
};

const MSG_NOTICE_RECEIPT: InboxMessage = {
  id: '22222222-2222-4222-8222-222222222222',
  kind: 'notice',
  title: '《英皇乐理五级精讲》已永久解锁',
  body: '已为「林悦的家」永久解锁《英皇乐理五级精讲》（全部 24 个单元），并已自动加入家庭书架。',
  bookId: ABRSM_BOOK_ID,
  bookTitle: '英皇乐理五级精讲',
  keyStatus: null,
  claimedFamilyName: null,
  readAt: null,
  createdAt: '2026-12-24T11:15:00.000Z',
};

const MSG_KEY_CLAIMED: InboxMessage = {
  id: '33333333-3333-4333-8333-333333333333',
  kind: 'unlock_key',
  title: '收到《让小机器人走出迷宫》解锁钥匙',
  body: '客服为你投递了一把一次性永久解锁钥匙。',
  bookId: 'robot-maze',
  bookTitle: '让小机器人走出迷宫',
  keyStatus: 'claimed',
  claimedFamilyName: '林悦的家',
  readAt: '2026-12-20T06:10:00.000Z',
  createdAt: '2026-12-20T06:05:00.000Z',
};

const MSG_WARNING: InboxMessage = {
  id: '44444444-4444-4444-8444-444444444444',
  kind: 'warning',
  title: '书本授权使用提醒',
  body: '系统检测到「林悦的家」在《英皇乐理五级精讲》上存在较多孩子轮换或设备变更。单份永久解锁授权仅供你自己的家庭使用，不可用于商业用途，请勿将账号或家庭码共享给家庭以外人员，否则将按用户协议收回授权。',
  bookId: ABRSM_BOOK_ID,
  bookTitle: '英皇乐理五级精讲',
  keyStatus: null,
  claimedFamilyName: null,
  readAt: '2026-12-18T01:05:00.000Z',
  createdAt: '2026-12-18T01:00:00.000Z',
};

const MSG_KEY_VOIDED: InboxMessage = {
  id: '55555555-5555-4555-8555-555555555555',
  kind: 'unlock_key',
  title: '收到《天平上的小秘密》解锁钥匙',
  body: '客服为你投递了一把一次性永久解锁钥匙。',
  bookId: 'logic-scales',
  bookTitle: '天平上的小秘密',
  keyStatus: 'voided',
  claimedFamilyName: null,
  readAt: '2026-12-15T01:00:00.000Z',
  createdAt: '2026-12-15T01:00:00.000Z',
};

const SAMPLE_INBOX: InboxMessagesResponse = {
  messages: [MSG_KEY_AVAILABLE, MSG_NOTICE_RECEIPT, MSG_KEY_CLAIMED, MSG_WARNING],
  unreadCount: 2,
  nextCursor: null,
};

function stubMessages(response: InboxMessagesResponse): void {
  worker.use(http.get('/api/inbox/messages', () => HttpResponse.json(response)));
}

describe('MessagesPage', () => {
  beforeEach(() => {
    stubSignedIn({ ...LINYUE, unreadMessages: 2 });
  });

  it('renders unlock_key, notice and warning cards matching the confirmed design', async () => {
    stubMessages(SAMPLE_INBOX);

    await renderApp('/messages', { providers: [browserIn('Asia/Shanghai')] });

    expect(document.title).toBe('消息 - 好奇星球');
    expect(screen.getByRole('heading', { level: 1, name: '消息' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '全部标为已读' })).toBeTruthy();
    expect(screen.getByText('待领取')).toBeTruthy();
    expect(screen.getByText('已领取')).toBeTruthy();
    expect(screen.getByText('使用警告')).toBeTruthy();
    expect(screen.getByText('这把解锁钥匙已绑定到「林悦的家」。')).toBeTruthy();
    expect(screen.getByRole('link', { name: '去领取' }).getAttribute('href')).toBe(
      `/unlock/message/${MSG_KEY_AVAILABLE.id}`,
    );
    expect(screen.getByText('12月25日 10:30')).toBeTruthy();
    expect(screen.getByText('12月24日 19:15')).toBeTruthy();
    expect(screen.getByText('12月20日 14:05')).toBeTruthy();
    expect(screen.getByText('12月18日 09:00')).toBeTruthy();
    await moveMouseOffPage();
    await expectNoAxeViolations();
    await expectScreenshotsAtEverySize('messages');
  });

  it('shows the empty state when there are no messages', async () => {
    stubSignedIn({ ...LINYUE, unreadMessages: 0 });
    stubMessages({ messages: [], unreadCount: 0, nextCursor: null });

    await renderApp('/messages', { providers: [browserIn('Asia/Shanghai')] });

    expect(screen.getByRole('heading', { level: 2, name: '还没有消息' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '全部标为已读' })).toBeNull();
    await moveMouseOffPage();
    await expectNoAxeViolations();
    await expectScreenshotsAtEverySize('messages-empty');
  });

  it('marks a single unread message read on click and updates unread count', async () => {
    stubMessages(SAMPLE_INBOX);
    const readIds: string[] = [];
    worker.use(
      http.post('/api/inbox/messages/:id/read', ({ params }) => {
        readIds.push(String(params['id']));
        return new HttpResponse(null, { status: 204 });
      }),
      http.get('/api/me', () => HttpResponse.json({ ...LINYUE, unreadMessages: 1 })),
    );

    await renderApp('/messages', { providers: [browserIn('Asia/Shanghai')] });

    await userEvent.click(screen.getByRole('button', { name: /《英皇乐理五级精讲》已永久解锁/ }));
    await settled();

    expect(readIds).toEqual([MSG_NOTICE_RECEIPT.id]);
    expect(screen.queryByRole('button', { name: /《英皇乐理五级精讲》已永久解锁/ })).toBeNull();
    const sidebar = screen.getByRole('navigation', { name: '林悦' });
    expect(within(sidebar).getByRole('link', { name: /^消息\s*，1 条未读消息$/ })).toBeTruthy();
  });

  it('marks all messages read, clears the nav badge, and shows a toast', async () => {
    stubMessages(SAMPLE_INBOX);
    let readAllCalls = 0;
    worker.use(
      http.post('/api/inbox/messages/read-all', () => {
        readAllCalls += 1;
        return new HttpResponse(null, { status: 204 });
      }),
      http.get('/api/me', () =>
        HttpResponse.json({ ...LINYUE, unreadMessages: readAllCalls > 0 ? 0 : 2 }),
      ),
    );

    await renderApp('/messages', { providers: [browserIn('Asia/Shanghai')] });

    await userEvent.click(screen.getByRole('button', { name: '全部标为已读' }));
    await expectToast('已全部标为已读');

    expect(readAllCalls).toBe(1);
    expect(screen.queryByRole('button', { name: '全部标为已读' })).toBeNull();
    const sidebar = screen.getByRole('navigation', { name: '林悦' });
    expect(
      within(sidebar).getByRole('link', { name: '消息' }).querySelector('[appBadge]'),
    ).toBeNull();
  });

  it('loads the next page with cursor pagination and renders voided key cards', async () => {
    const cursors: Array<string | null> = [];
    worker.use(
      http.get('/api/inbox/messages', ({ request }) => {
        const cursor = new URL(request.url).searchParams.get('cursor');
        cursors.push(cursor);
        if (cursor === 'page-2') {
          return HttpResponse.json({
            messages: [MSG_KEY_VOIDED],
            unreadCount: 2,
            nextCursor: null,
          } satisfies InboxMessagesResponse);
        }
        return HttpResponse.json({
          ...SAMPLE_INBOX,
          nextCursor: 'page-2',
        } satisfies InboxMessagesResponse);
      }),
    );

    await renderApp('/messages', { providers: [browserIn('Asia/Shanghai')] });

    const loadMore = screen.getByRole('button', { name: '加载更多' });
    await userEvent.click(loadMore);
    await settled();

    expect(cursors).toEqual([null, 'page-2']);
    expect(screen.getByText('已失效')).toBeTruthy();
    expect(screen.getByText('这把解锁钥匙已失效，无法再领取。')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '加载更多' })).toBeNull();
  });

  function stubPendingPage2(page1Response: () => InboxMessagesResponse): {
    resolvePage2: () => void;
  } {
    let resolvePending!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      resolvePending = resolve;
    });
    worker.use(
      http.get('/api/inbox/messages', ({ request }) =>
        new URL(request.url).searchParams.get('cursor') === 'page-2'
          ? pending
          : HttpResponse.json(page1Response()),
      ),
    );
    return {
      resolvePage2: () => {
        resolvePending(
          HttpResponse.json({
            messages: [MSG_KEY_VOIDED],
            unreadCount: 2,
            nextCursor: null,
          } satisfies InboxMessagesResponse),
        );
      },
    };
  }

  it('discards an in-flight loadMore response when markAllRead runs before it resolves', async () => {
    let readAllDone = false;
    const { resolvePage2 } = stubPendingPage2(() => ({ ...SAMPLE_INBOX, nextCursor: 'page-2' }));
    worker.use(
      http.post('/api/inbox/messages/read-all', () => {
        readAllDone = true;
        return new HttpResponse(null, { status: 204 });
      }),
      http.get('/api/me', () =>
        HttpResponse.json({ ...LINYUE, unreadMessages: readAllDone ? 0 : 2 }),
      ),
    );

    await renderApp('/messages', { providers: [browserIn('Asia/Shanghai')] });

    await userEvent.click(screen.getByRole('button', { name: '加载更多' }));
    await userEvent.click(screen.getByRole('button', { name: '全部标为已读' }));
    await expectToast('已全部标为已读');

    // Stale page-2 arrives carrying the pre-markAllRead unreadCount=2 and MSG_KEY_VOIDED.
    resolvePage2();
    await settled();

    expect(screen.queryByText('已失效')).toBeNull();
    expect(screen.queryByRole('button', { name: '全部标为已读' })).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '加载更多' }).disabled).toBe(
      false,
    );
  });

  it('discards an in-flight loadMore response when a fresh load runs before it resolves', async () => {
    let rootLoads = 0;
    const { resolvePage2 } = stubPendingPage2(() => {
      rootLoads += 1;
      return {
        messages: rootLoads === 1 ? SAMPLE_INBOX.messages : [MSG_WARNING],
        unreadCount: rootLoads === 1 ? 2 : 0,
        nextCursor: rootLoads === 1 ? 'page-2' : null,
      };
    });

    await renderApp('/messages', { providers: [browserIn('Asia/Shanghai')] });
    await userEvent.click(screen.getByRole('button', { name: '加载更多' }));

    // Trigger whenBackInFront -> load() while page-2 is still in flight.
    document.dispatchEvent(new Event('visibilitychange'));
    try {
      await vi.waitFor(() => {
        expect(rootLoads).toBe(2);
        expect(screen.queryByRole('button', { name: '加载更多' })).toBeNull();
      });
    } finally {
      resolvePage2();
    }
    await settled();

    expect(screen.queryByText('已失效')).toBeNull();
    expect(screen.getByText('书本授权使用提醒')).toBeTruthy();
  });

  it('shows PageProblem when loading fails and retries cleanly', async () => {
    worker.use(
      http.get(
        '/api/inbox/messages',
        () => HttpResponse.json(errorBody('internal'), { status: 500 }),
        { once: true },
      ),
    );

    await renderApp('/messages', { providers: [browserIn('Asia/Shanghai')] });

    expect(screen.getByRole('heading', { name: '页面没能打开' })).toBeTruthy();
    expect(screen.getByText(`错误编号 ${ERROR_NUMBER}`)).toBeTruthy();

    stubMessages(SAMPLE_INBOX);
    await userEvent.click(screen.getByRole('button', { name: '重试' }));
    await settled();

    expect(screen.getByText('书本授权使用提醒')).toBeTruthy();
  });

  it('redirects visitors to / with returnTo=/messages', async () => {
    stubVisitor();
    stubError('get /api/inbox/messages', 401, 'unauthenticated');

    const { router } = await renderApp('/messages');

    expect(router.url).toBe('/?returnTo=%2Fmessages');
  });
});
