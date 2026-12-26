import type { Page } from '@playwright/test';
import { expectAccessiblePage } from '../support/accessibility.ts';
import { createFamily } from '../support/families.ts';
import { expect, test } from '../support/fixtures.ts';
import { collectPageProblems, settle } from '../support/page-problems.ts';
import { newUser, signIn } from '../support/sign-in.ts';

interface LegalPageSpec {
  readonly route: string;
  readonly tab: string;
  readonly title: string;
  readonly heading: string;
}

const LEGAL_PAGES: readonly LegalPageSpec[] = [
  {
    route: '/legal/terms',
    tab: '用户协议',
    title: '用户协议 - 好奇星球',
    heading: '好奇星球用户协议',
  },
  {
    route: '/legal/privacy',
    tab: '隐私政策',
    title: '隐私政策 - 好奇星球',
    heading: '好奇星球隐私政策',
  },
  {
    route: '/legal/children-privacy',
    tab: '儿童个人信息保护规则',
    title: '儿童个人信息保护规则 - 好奇星球',
    heading: '好奇星球儿童个人信息保护规则',
  },
];

/** Checks that the currently open legal page matches the given document spec and passes axe. */
async function expectLegalDocument(page: Page, doc: LegalPageSpec): Promise<void> {
  await expect(page).toHaveURL(doc.route);
  await expect(page).toHaveTitle(doc.title);
  await expect(page.getByRole('heading', { level: 1, name: doc.heading })).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: '协议文档切换' }).getByRole('link', { name: doc.tab }),
  ).toHaveAttribute('aria-current', 'page');
  await expectAccessiblePage(page);
}

// Public legal documents (.docs/design/rules.md, 协议同意与法律协议页):
// read-only @smoke @production-safe checks open each legal page directly
// without login, and full E2E flows cover visitor footer/tab navigation and
// signed-in parent access from /profile.
test.describe('public legal pages on a deployed site', () => {
  for (const doc of LEGAL_PAGES) {
    test(
      `opens ${doc.route} without login showing ${doc.heading}, without errors, CSP violations or WCAG 2.1 AA violations`,
      { tag: ['@smoke', '@production-safe'] },
      async ({ page }) => {
        const problems = await collectPageProblems(page);

        const response = await page.goto(doc.route);

        expect(response?.ok()).toBe(true);
        await expectLegalDocument(page, doc);
        await settle(page);
        expect(problems).toEqual([]);
      },
    );
  }
});

test.describe('legal pages flow', () => {
  test('a visitor opens 用户协议 from the footer, switches across all three tabs and returns home', async ({
    page,
  }) => {
    const [terms, privacy, childrenPrivacy] = LEGAL_PAGES;
    const problems = await collectPageProblems(page);

    await page.goto('/');
    await page
      .getByRole('contentinfo')
      .getByRole('navigation', { name: '法律协议' })
      .getByRole('link', { name: terms.tab })
      .click();
    await expectLegalDocument(page, terms);

    const tabs = page.getByRole('navigation', { name: '协议文档切换' });
    await tabs.getByRole('link', { name: privacy.tab }).click();
    await expectLegalDocument(page, privacy);

    await tabs.getByRole('link', { name: childrenPrivacy.tab }).click();
    await expectLegalDocument(page, childrenPrivacy);

    await page.getByRole('link', { name: '返回首页' }).click();
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('link', { name: '家长登录 / 注册' })).toBeVisible();
    await settle(page);
    expect(problems).toEqual([]);
  });

  test('a signed-in parent opens a legal page from /profile and returns without losing the session', async ({
    page,
  }) => {
    const [, privacy] = LEGAL_PAGES;
    await signIn(page, newUser('林悦'));
    await createFamily(page, '林悦的家');

    const problems = await collectPageProblems(page);
    await page.goto('/profile');

    const legalNav = page.getByRole('navigation', { name: '法律协议' });
    for (const doc of LEGAL_PAGES) {
      await expect(legalNav.getByRole('link', { name: doc.tab })).toHaveAttribute(
        'href',
        doc.route,
      );
    }

    await legalNav.getByRole('link', { name: privacy.tab }).click();
    await expectLegalDocument(page, privacy);

    await page.getByRole('link', { name: '返回首页' }).click();
    await expect(page).toHaveURL('/');
    await expect(page.getByText('欢迎回来，林悦')).toBeVisible();
    expect((await page.request.get('/api/me')).status()).toBe(200);
    await settle(page);
    expect(problems).toEqual([]);
  });
});
