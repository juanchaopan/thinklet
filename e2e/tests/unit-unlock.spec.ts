import { randomUUID } from 'node:crypto';
import type { Locator, Page } from '@playwright/test';
import { meResponseSchema } from '@thinklet/contracts';
import { expectAccessiblePage } from '../support/accessibility.ts';
import { acquireBook, bookPage, setReaders } from '../support/books.ts';
import { familyWithXiaomiWithPassword, xiaomiSignsIn } from '../support/children.ts';
import { bringToFront, familyOfLinyue } from '../support/families.ts';
import { expect, test } from '../support/fixtures.ts';
import { GATED_BOOK, GATED_ITEMS, GATED_UNITS } from '../support/gated-book.ts';
import {
  childBookPage,
  childItemPage,
  expectLessonStarted,
  parentPreviewPage,
  unitCard,
} from '../support/lessons.ts';
import { opsBatchUnlockKeys, opsDeliverKey, opsSendNotice } from '../support/ops.ts';
import { collectPageProblems } from '../support/page-problems.ts';
import { newUser, signInAtProvider } from '../support/sign-in.ts';

/** Verifies the 3-pill platform availability bar on visitor home and unlock landing. */
async function expectPlatformStrip(page: Page): Promise<void> {
  const strip = page.getByRole('list', { name: '支持平台' });
  await expect(strip).toBeVisible();
  const pills = strip.getByRole('listitem');
  await expect(pills).toHaveCount(3);
  await expect(pills.nth(0)).toContainText('网页版');
  await expect(pills.nth(0)).toContainText('当前');
  await expect(pills.nth(1)).toContainText('iOS');
  await expect(pills.nth(1)).toContainText('即将推出');
  await expect(pills.nth(2)).toContainText('Android');
  await expect(pills.nth(2)).toContainText('即将推出');
}

/** Accessible name pattern for the parent nav entry to `/messages` with optional unread badge. */
function messagesEntryPattern(unread: number): RegExp {
  return unread > 0 ? new RegExp(`^消息\\s*，${String(unread)} 条未读消息$`) : /^消息$/;
}

/** Minimum viewport width (`lg` breakpoint) where the desktop sidebar is shown. */
const SIDEBAR_MIN_WIDTH = 1024;

/**
 * Verifies the unread badge on the parent's `消息` navigation entry (desktop
 * sidebar or mobile avatar menu) and returns the locator to open `/messages`.
 */
async function messagesNavEntry(
  page: Page,
  parentName: string,
  expectedUnread: number,
): Promise<Locator> {
  if ((page.viewportSize()?.width ?? SIDEBAR_MIN_WIDTH) >= SIDEBAR_MIN_WIDTH) {
    const sidebar = page.getByRole('navigation', { name: parentName });
    const link = sidebar.getByRole('link', { name: messagesEntryPattern(expectedUnread) });
    await expect(link).toBeVisible();
    return link;
  }
  const avatarPattern =
    expectedUnread > 0
      ? new RegExp(`^${parentName}\\s*的菜单\\s*，${String(expectedUnread)} 条未读消息$`)
      : new RegExp(`^${parentName}\\s*的菜单$`);
  const trigger = page.getByRole('button', { name: avatarPattern });
  await expect(trigger).toBeVisible();
  await trigger.click();
  const item = page.getByRole('menuitem', { name: messagesEntryPattern(expectedUnread) });
  await expect(item).toBeVisible();
  return item;
}

/** Checks the non-commercial confirmation checkbox and submits `确认永久解锁`. */
async function confirmPermanentUnlock(page: Page): Promise<void> {
  const confirmation = /仅供你自己的家庭使用，不可用于商业用途/;
  const checkbox = page.getByRole('checkbox', { name: confirmation });
  await expect(checkbox).not.toBeChecked();
  await page.getByText(confirmation).click();
  await expect(checkbox).toBeChecked();
  const submit = page.getByRole('button', { name: '确认永久解锁' });
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByRole('heading', { level: 1, name: /已永久解锁/ })).toBeVisible();
}

/** Drops expected browser console entries produced when testing 403 `unit_locked` routes. */
function unexpectedProblems(problems: readonly string[]): string[] {
  return problems.filter(
    (entry) =>
      !entry.includes('Failed to load resource: the server responded with a status of 403'),
  );
}

// End-to-end journeys for issue #31 (unit unlock, visitor platform strip,
// locked unit gating, direct unlock links, and parent inbox messages).
test.describe('unit unlock and parent inbox', () => {
  test.slow();

  test(
    'visitor home / displays the 3-pill platform strip',
    { tag: ['@smoke', '@production-safe'] },
    async ({ page }) => {
      await page.goto('/');
      await expectPlatformStrip(page);
      await expectAccessiblePage(page);
    },
  );

  test('locked units gate parent and child book pages, block direct player URLs, and show disabled pills in question-menu while free units open normally', async ({
    page,
    openParentPage,
    request,
  }) => {
    const linyue = await familyWithXiaomiWithPassword(openParentPage, request);
    const { admin, family, child } = linyue;
    await acquireBook(admin, family.id, GATED_BOOK.id);
    await setReaders(admin, family.id, GATED_BOOK.id, [child.id]);

    const parentProblems = await collectPageProblems(admin);
    await admin.goto(bookPage(GATED_BOOK.id));

    // Parent book page shows the trial banner, interactive free unit, and locked unit with 需解锁.
    const banner = admin.getByRole('region', { name: '试学与解锁说明' });
    await expect(banner).toBeVisible();
    await expect(banner.getByText('前 1 个单元免费试学')).toBeVisible();
    await expect(banner.getByRole('link', { name: '输入解锁码' })).toHaveAttribute(
      'href',
      '/unlock',
    );
    await expect(admin.getByText('已永久解锁全部单元')).toHaveCount(0);

    const parentFree = unitCard(admin, GATED_UNITS.free);
    await expect(parentFree.getByRole('link', { name: '讲题', exact: true })).toBeVisible();
    const parentLocked = unitCard(admin, GATED_UNITS.locked);
    await expect(parentLocked.getByText('需解锁', { exact: true })).toBeVisible();
    await expect(parentLocked.getByRole('link')).toHaveCount(0);
    await expectAccessiblePage(admin);

    // Direct parent navigation to the locked unit shows 这部分还没解锁 and returns to book page.
    await admin.goto(parentPreviewPage(GATED_BOOK.id, GATED_ITEMS.lockedLecture));
    const parentLockedDialog = admin.getByRole('dialog', { name: '这部分还没解锁' });
    await expect(parentLockedDialog).toBeVisible();
    await parentLockedDialog.getByRole('button', { name: '知道了' }).click();
    await expect(admin).toHaveURL(bookPage(GATED_BOOK.id));

    // Child book page shows 需家长解锁 with zero price, purchase, or unlock-code wording.
    const childProblems = await collectPageProblems(page);
    await xiaomiSignsIn(page, linyue);
    await page.goto(childBookPage(GATED_BOOK.id));

    const childFree = unitCard(page, GATED_UNITS.free);
    await expect(childFree.getByRole('link', { name: '讲题', exact: true })).toBeVisible();
    const childLocked = unitCard(page, GATED_UNITS.locked);
    await expect(childLocked.getByText('需家长解锁', { exact: true })).toBeVisible();
    await expect(childLocked.getByRole('link')).toHaveCount(0);
    const childMainText = (await page.getByRole('main').textContent()) ?? '';
    expect(childMainText).not.toMatch(/解锁码|价格|购买|付费|\d+\s*元|¥|￥/);
    await expectAccessiblePage(page);

    // Direct child navigation to the locked item shows 这部分还没解锁 and returns to contents page.
    await page.goto(childItemPage(GATED_BOOK.id, GATED_ITEMS.lockedLecture));
    const childLockedDialog = page.getByRole('dialog', { name: '这部分还没解锁' });
    await expect(childLockedDialog).toBeVisible();
    await childLockedDialog.getByRole('button', { name: '知道了' }).click();
    await expect(page).toHaveURL(childBookPage(GATED_BOOK.id));

    // Free unit opens normally and question-menu marks the locked unit disabled with 需解锁.
    await unitCard(page, GATED_UNITS.free).getByRole('link', { name: '讲题', exact: true }).click();
    await expect(page).toHaveURL(childItemPage(GATED_BOOK.id, GATED_ITEMS.freeLecture));
    await expectLessonStarted(page);

    await page.getByRole('button', { name: '换一道题' }).click();
    const lockedMenuUnit = page.locator('.st-qm-unit.st-qm-locked');
    await expect(lockedMenuUnit.getByText('需解锁', { exact: true })).toBeVisible();
    await lockedMenuUnit.locator('.st-qm-head').click();
    await expect(page.getByRole('button', { name: '基础音高 讲题，需解锁' })).toBeDisabled();

    expect(unexpectedProblems(parentProblems)).toEqual([]);
    expect(unexpectedProblems(childProblems)).toEqual([]);
  });

  test('direct unlock URL /unlock/:code takes a visitor through login, inline family creation, permanent unlock, unlocked preview, and inbox receipt', async ({
    page,
    request,
  }) => {
    const batch = await opsBatchUnlockKeys(request, {
      bookId: GATED_BOOK.id,
      count: 1,
      batchId: `e2e-direct-${randomUUID().slice(0, 8)}`,
    });
    const generated = batch.keys[0];
    expect(generated).toBeDefined();

    const coverRequests: string[] = [];
    page.on('request', (req) => {
      if (new URL(req.url()).pathname.includes(`/api/books/${GATED_BOOK.id}/cover`)) {
        coverRequests.push(req.url());
      }
    });
    const problems = await collectPageProblems(page);

    // Unauthenticated visitor landing: book summary, 3 steps, platform strip, zero cover requests.
    const unlockPath = `/unlock/${generated.code}`;
    await page.goto(unlockPath);
    await expect(
      page.getByRole('heading', { level: 1, name: `《${GATED_BOOK.title}》` }),
    ).toBeVisible();
    await expect(page.getByText('待领取永久解锁钥匙')).toBeVisible();
    await expect(page.getByText('共 2 个单元，前 1 个单元免费试学')).toBeVisible();
    await expect(page.getByText('登录或注册')).toBeVisible();
    await expect(page.getByText('创建或选择家庭')).toBeVisible();
    await expect(page.getByText('永久解锁并学习')).toBeVisible();
    await expectPlatformStrip(page);
    await expectAccessiblePage(page);
    expect(coverRequests).toEqual([]);

    // Sign in via mock OIDC and return directly to /unlock/:code.
    await page.getByRole('link', { name: '登录 / 注册并领取' }).click();
    await signInAtProvider(page, newUser('林悦'));
    await expect(page).toHaveURL(unlockPath);

    // New parent has 0 families: create family inline on the unlock page.
    await expect(page.getByRole('heading', { level: 2, name: '先创建你的家庭' })).toBeVisible();
    const familyName = page.getByRole('textbox', { name: '家庭名称' });
    await expect(familyName).toHaveValue('林悦的家');
    await page.getByRole('button', { name: '创建家庭并继续领取' }).click();

    // Confirm single-family permanent unlock with non-commercial checkbox.
    await expect(
      page.getByRole('heading', { level: 2, name: '核对要永久解锁的家庭' }),
    ).toBeVisible();
    await expect(page.getByRole('radio', { name: /林悦的家/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await confirmPermanentUnlock(page);
    await expect(page.getByText(/已绑定到「林悦的家」并自动加入家庭书架/)).toBeVisible();
    await expectAccessiblePage(page);

    // Open book page: permanent unlock badge shown, trial banner gone, unit 2 unlocked & previewable.
    await page.getByRole('button', { name: `打开《${GATED_BOOK.title}》` }).click();
    await expect(page).toHaveURL(bookPage(GATED_BOOK.id));
    await expect(page.getByText('已永久解锁全部单元')).toBeVisible();
    await expect(page.getByRole('region', { name: '试学与解锁说明' })).toHaveCount(0);
    const unlockedUnit = unitCard(page, GATED_UNITS.locked);
    await expect(unlockedUnit.getByText('需解锁')).toHaveCount(0);
    await unlockedUnit.getByRole('link', { name: '讲题', exact: true }).click();
    await expect(page).toHaveURL(parentPreviewPage(GATED_BOOK.id, GATED_ITEMS.lockedLecture));
    await expectLessonStarted(page);
    await expect(page.getByText('预览', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '回到书本' }).click();
    await expect(page).toHaveURL(bookPage(GATED_BOOK.id));

    // Open /messages via nav unread badge, verify unlock receipt, click to read and clear badge.
    const messagesLink = await messagesNavEntry(page, '林悦', 1);
    await messagesLink.click();
    await expect(page).toHaveURL('/messages');
    const receiptButton = page.getByRole('button', {
      name: new RegExp(`^已解锁《${GATED_BOOK.title}》\\s*，未读，点击标为已读$`),
    });
    await expect(receiptButton).toBeVisible();
    await expect(
      page.getByText(new RegExp(`「林悦的家」已永久解锁《${GATED_BOOK.title}》的全部单元`)),
    ).toBeVisible();
    await expectAccessiblePage(page);

    await receiptButton.click();
    await expect(receiptButton).toHaveCount(0);
    await expect(page.getByRole('button', { name: '全部标为已读' })).toHaveCount(0);
    await messagesNavEntry(page, '林悦', 0);

    expect(problems).toEqual([]);
  });

  test('ops warning notice and inbox-delivered unlock key flow from unread badge to claimed unlock', async ({
    openParentPage,
    request,
  }) => {
    const { admin } = await familyOfLinyue(openParentPage);
    const problems = await collectPageProblems(admin);

    const meResponse = await admin.request.get('/api/me');
    expect(meResponse.status()).toBe(200);
    const me = meResponseSchema.parse(await meResponse.json());

    await opsSendNotice(request, {
      parentId: me.id,
      kind: 'warning',
      template: 'slot_rental_warning',
      bookId: GATED_BOOK.id,
    });
    const delivered = await opsDeliverKey(request, {
      parentId: me.id,
      bookId: GATED_BOOK.id,
      batchId: `e2e-inbox-${randomUUID().slice(0, 8)}`,
    });

    await admin.goto('/');
    await bringToFront(admin);
    const messagesLink = await messagesNavEntry(admin, '林悦', 2);
    await messagesLink.click();
    await expect(admin).toHaveURL('/messages');

    // Warning card and available unlock key card are both displayed.
    const warningCard = admin.locator('article', { hasText: '书本授权使用提醒' });
    await expect(warningCard).toBeVisible();
    await expect(warningCard.getByText('使用警告', { exact: true })).toBeVisible();

    const keyCard = admin.locator('article', {
      hasText: `收到《${GATED_BOOK.title}》解锁钥匙`,
    });
    await expect(keyCard).toBeVisible();
    await expect(keyCard.getByText('待领取', { exact: true })).toBeVisible();
    await expectAccessiblePage(admin);

    // Click 去领取 -> claim on /unlock/message/:id -> return to /messages seeing 已领取.
    await keyCard.getByRole('link', { name: '去领取' }).click();
    await expect(admin).toHaveURL(`/unlock/message/${delivered.messageId}`);
    await confirmPermanentUnlock(admin);

    await admin.goto('/messages');
    const claimedCard = admin.locator('article', {
      hasText: `收到《${GATED_BOOK.title}》解锁钥匙`,
    });
    await expect(claimedCard.getByText('已领取', { exact: true })).toBeVisible();
    await expect(claimedCard.getByText('这把解锁钥匙已绑定到「林悦的家」。')).toBeVisible();
    await expect(claimedCard.getByRole('link', { name: '去领取' })).toHaveCount(0);

    // Book page confirms permanent unlock and unlocked unit 2 for 林悦的家.
    await admin.goto(bookPage(GATED_BOOK.id));
    await expect(admin.getByText('已永久解锁全部单元')).toBeVisible();
    await expect(
      unitCard(admin, GATED_UNITS.locked).getByRole('link', { name: '讲题', exact: true }),
    ).toBeVisible();

    expect(problems).toEqual([]);
  });
});
