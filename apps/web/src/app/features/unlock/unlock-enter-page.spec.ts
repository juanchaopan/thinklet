import { screen } from '@testing-library/angular';
import type { UnlockKeyPreviewResponse } from '@thinklet/contracts';
import { http, HttpResponse } from 'msw';
import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../testing/accessibility';
import { renderApp } from '../../../testing/app';
import { settled } from '../../../testing/books';
import { expectToast } from '../../../testing/family-page';
import { ABRSM_BOOK_ID, stubLibrary } from '../../../testing/library';
import { worker } from '../../../testing/network';
import { moveMouseOffPage } from '../../../testing/pointer';
import {
  GRANDMA_FAMILY_ID,
  LINYUE,
  LINYUE_FAMILY_ID,
  errorBody,
  stubError,
  stubSignedIn,
  stubVisitor,
} from '../../../testing/sample-data';
import { expectScreenshotsAtEverySize } from '../../../testing/screenshots';
import { filterUnlockCodeInput } from './unlock-api';

const SAMPLE_CODE = '7KQ4M2NP9X8RV5TZ';
const FORMATTED_CODE = '7KQ4-M2NP-9X8R-V5TZ';

const AVAILABLE_PREVIEW: UnlockKeyPreviewResponse = {
  status: 'available',
  bookId: ABRSM_BOOK_ID,
  bookTitle: '英皇乐理五级精讲',
  totalUnits: 24,
  freeUnits: 2,
  durationDays: null,
  coverUrl: `/api/books/${ABRSM_BOOK_ID}/cover?v=6c1f33`,
  families: [
    {
      id: LINYUE_FAMILY_ID,
      name: '林悦的家',
      adminName: '林悦',
      children: ['小米', '豆豆', '阿乐'],
      alreadyUnlocked: false,
    },
    {
      id: GRANDMA_FAMILY_ID,
      name: '外婆家',
      adminName: '周秀英',
      children: ['小满'],
      alreadyUnlocked: false,
    },
  ],
};

function codeBox(): HTMLInputElement {
  return screen.getByRole<HTMLInputElement>('textbox', { name: '16 位解锁码' });
}

describe('filterUnlockCodeInput', () => {
  it('uppercases, drops ambiguous/invalid characters, caps to 16 and formats in groups of 4', () => {
    expect(filterUnlockCodeInput('7kq4 m2np-9x8r_v5tz')).toBe('7KQ4-M2NP-9X8R-V5TZ');
    expect(filterUnlockCodeInput('0O1IL23456789ABCDEFGH')).toBe('2345-6789-ABCD-EFGH');
  });

  it('extracts the unlock code from a pasted direct-unlock URL', () => {
    expect(filterUnlockCodeInput('https://thinklet.example/unlock/7kq4-m2np-9x8r-v5tz?ref=1')).toBe(
      '7KQ4-M2NP-9X8R-V5TZ',
    );
    expect(filterUnlockCodeInput('/unlock/7kq4m2np9x8rv5tz')).toBe('7KQ4-M2NP-9X8R-V5TZ');
  });
});

describe('UnlockEnterPage', () => {
  beforeEach(() => {
    stubSignedIn(LINYUE);
    stubLibrary();
  });

  it('shows the code entry form and matches the confirmed design', async () => {
    await renderApp('/unlock');

    expect(document.title).toBe('解锁书本 - 好奇星球');
    expect(screen.getByRole('heading', { level: 1, name: '输入解锁码' })).toBeTruthy();
    expect(screen.getByText('例如：7KQ4-M2NP-9X8R-V5TZ')).toBeTruthy();
    expect(screen.getByRole('link', { name: '输入解锁码' }).getAttribute('aria-current')).toBe(
      'page',
    );
    await moveMouseOffPage();
    await expectNoAxeViolations();
    await expectScreenshotsAtEverySize('unlock-enter');
  });

  it('formats pasted URLs and navigates to /unlock/:code on a valid lookup', async () => {
    const lookedUp: unknown[] = [];
    worker.use(
      http.post('/api/unlock-keys/lookup', async ({ request }) => {
        lookedUp.push(await request.json());
        return HttpResponse.json(AVAILABLE_PREVIEW);
      }),
    );

    const { router } = await renderApp('/unlock');
    await userEvent.fill(codeBox(), 'https://thinklet.example/unlock/7kq4-m2np-9x8r-v5tz');
    expect(codeBox().value).toBe(FORMATTED_CODE);

    await userEvent.click(screen.getByRole('button', { name: '查询解锁码' }));
    await settled();

    expect(lookedUp).toEqual([{ code: SAMPLE_CODE }]);
    expect(router.url).toBe(`/unlock/${FORMATTED_CODE}`);
    expect(screen.getByRole('heading', { level: 2, name: '选择要永久解锁的家庭' })).toBeTruthy();
  });

  it('validates empty and incomplete codes inline before calling the API', async () => {
    await renderApp('/unlock');

    await userEvent.click(screen.getByRole('button', { name: '查询解锁码' }));
    expect(screen.getByText('请填解锁码')).toBeTruthy();

    await userEvent.fill(codeBox(), '7KQ4M2NP');
    await userEvent.click(screen.getByRole('button', { name: '查询解锁码' }));
    expect(screen.getByText('请输入 16 位解锁码')).toBeTruthy();
  });

  it('shows an inline error when the code does not exist or is voided', async () => {
    stubError('post /api/unlock-keys/lookup', 404, 'key_not_found');
    await renderApp('/unlock');

    await userEvent.fill(codeBox(), FORMATTED_CODE);
    await userEvent.click(screen.getByRole('button', { name: '查询解锁码' }));

    expect(await screen.findByText('这个解锁码不存在或已失效')).toBeTruthy();
    expect(codeBox().getAttribute('aria-invalid')).toBe('true');
    await moveMouseOffPage();
    await expectNoAxeViolations();
    await expectScreenshotsAtEverySize('unlock-enter-error');
  });

  it('shows the rate-limit wait time inline on 429 rate_limited', async () => {
    worker.use(
      http.post('/api/unlock-keys/lookup', () =>
        HttpResponse.json(errorBody('rate_limited', { retryAfterSeconds: 185 }), { status: 429 }),
      ),
    );
    await renderApp('/unlock');

    await userEvent.fill(codeBox(), FORMATTED_CODE);
    await userEvent.click(screen.getByRole('button', { name: '查询解锁码' }));

    expect(await screen.findByText('试得太多了，请 4 分钟后再试')).toBeTruthy();
  });

  it('shows a toast on unexpected server error', async () => {
    stubError('post /api/unlock-keys/lookup', 500, 'internal');
    await renderApp('/unlock');

    await userEvent.fill(codeBox(), FORMATTED_CODE);
    await userEvent.click(screen.getByRole('button', { name: '查询解锁码' }));

    await expectToast('出了点问题，请稍后再试');
  });

  it('redirects a visitor to / with returnTo=/unlock', async () => {
    stubVisitor();
    const { router } = await renderApp('/unlock');

    expect(router.url).toBe('/?returnTo=%2Funlock');
  });
});
