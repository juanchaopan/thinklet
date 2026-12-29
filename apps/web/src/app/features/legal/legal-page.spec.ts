import { screen, within } from '@testing-library/angular';
import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../testing/accessibility';
import { renderApp } from '../../../testing/app';
import {
  SITE_CONFIG_WITH_FILING,
  stubError,
  stubSignedIn,
  stubSiteConfig,
  stubVisitor,
} from '../../../testing/sample-data';
import { expectScreenshotsAtEverySize } from '../../../testing/screenshots';
import { LEGAL_OPERATOR } from './legal-content';

const SUPPORT_EMAIL_ONLY = {
  icpFiling: null,
  publicSecurityFiling: null,
  supportEmail: 'support@thinklet.cn',
};

describe('LegalPage', () => {
  beforeEach(() => {
    stubVisitor();
  });

  it('shows the terms of service with filing notices and support email', async () => {
    stubSiteConfig(SITE_CONFIG_WITH_FILING);
    await renderApp('/legal/terms');

    expect(document.title).toBe('用户协议 - 好奇星球');
    expect(screen.getByRole('heading', { level: 1, name: '好奇星球用户协议' })).toBeTruthy();
    expect(screen.getByText('版本 2026-12-26')).toBeTruthy();
    expect(screen.getByText('生效日期 2026 年 12 月 26 日')).toBeTruthy();
    expect(screen.getByText(LEGAL_OPERATOR)).toBeTruthy();
    expect(document.body.textContent).not.toContain('个体工商户');
    expect(screen.getByText('support@thinklet.cn')).toBeTruthy();

    const tabs = screen.getByRole('navigation', { name: '协议文档切换' });
    expect(within(tabs).getByRole('link', { name: '用户协议' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(
      within(tabs).getByRole('link', { name: '隐私政策' }).getAttribute('aria-current'),
    ).toBeNull();
    expect(screen.getByRole('link', { name: '返回首页' }).getAttribute('href')).toBe('/');
    await expectNoAxeViolations();
    await expectScreenshotsAtEverySize('legal-terms');
  });

  it('shows the privacy policy and hides filing links when not configured', async () => {
    stubSiteConfig(SUPPORT_EMAIL_ONLY);
    await renderApp('/legal/privacy');

    expect(document.title).toBe('隐私政策 - 好奇星球');
    expect(screen.getByRole('heading', { level: 1, name: '好奇星球隐私政策' })).toBeTruthy();
    expect(screen.getByText('support@thinklet.cn')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /ICP/ })).toBeNull();

    const tabs = screen.getByRole('navigation', { name: '协议文档切换' });
    expect(within(tabs).getByRole('link', { name: '隐私政策' }).getAttribute('aria-current')).toBe(
      'page',
    );
    await expectNoAxeViolations();
    await expectScreenshotsAtEverySize('legal-privacy');
  });

  it('shows the children privacy protection rules', async () => {
    stubSiteConfig(SUPPORT_EMAIL_ONLY);
    await renderApp('/legal/children-privacy');

    expect(document.title).toBe('儿童个人信息保护规则 - 好奇星球');
    expect(
      screen.getByRole('heading', { level: 1, name: '好奇星球儿童个人信息保护规则' }),
    ).toBeTruthy();

    const tabs = screen.getByRole('navigation', { name: '协议文档切换' });
    expect(
      within(tabs).getByRole('link', { name: '儿童个人信息保护规则' }).getAttribute('aria-current'),
    ).toBe('page');
    await expectNoAxeViolations();
    await expectScreenshotsAtEverySize('legal-children-privacy');
  });

  it('hides the support email line when not configured', async () => {
    await renderApp('/legal/terms');

    expect(screen.getByText(LEGAL_OPERATOR)).toBeTruthy();
    expect(screen.queryByText(/联系邮箱/)).toBeNull();
  });

  it('renders cleanly without a toast when /api/site-config fails', async () => {
    stubError('get /api/site-config', 500, 'internal');
    await renderApp('/legal/terms');

    expect(screen.getByRole('heading', { level: 1, name: '好奇星球用户协议' })).toBeTruthy();
    expect(screen.queryByText(/联系邮箱/)).toBeNull();
    expect(screen.queryByRole('link', { name: /ICP/ })).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('switches between the three documents via the tabs and goes back to home', async () => {
    const { router, fixture } = await renderApp('/legal/terms');
    const tabs = () => screen.getByRole('navigation', { name: '协议文档切换' });

    await userEvent.click(within(tabs()).getByRole('link', { name: '隐私政策' }));
    await fixture.whenStable();
    expect(router.url).toBe('/legal/privacy');
    expect(screen.getByRole('heading', { level: 1, name: '好奇星球隐私政策' })).toBeTruthy();
    expect(
      within(tabs()).getByRole('link', { name: '隐私政策' }).getAttribute('aria-current'),
    ).toBe('page');

    await userEvent.click(within(tabs()).getByRole('link', { name: '儿童个人信息保护规则' }));
    await fixture.whenStable();
    expect(router.url).toBe('/legal/children-privacy');
    expect(
      screen.getByRole('heading', { level: 1, name: '好奇星球儿童个人信息保护规则' }),
    ).toBeTruthy();

    await userEvent.click(screen.getByRole('link', { name: '返回首页' }));
    await fixture.whenStable();
    expect(router.url).toBe('/');
  });

  it('is also directly reachable by a signed-in parent', async () => {
    stubSignedIn();
    const { router } = await renderApp('/legal/privacy');

    expect(router.url).toBe('/legal/privacy');
    expect(screen.getByRole('heading', { level: 1, name: '好奇星球隐私政策' })).toBeTruthy();
  });
});
