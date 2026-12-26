import { screen, within } from '@testing-library/angular';

/** Asserts that the three public legal links render inside `<nav aria-label="法律协议">`. */
export function expectLegalLinks(): void {
  const nav = screen.getByRole('navigation', { name: '法律协议' });
  expect(within(nav).getByRole('link', { name: '用户协议' }).getAttribute('href')).toBe(
    '/legal/terms',
  );
  expect(within(nav).getByRole('link', { name: '隐私政策' }).getAttribute('href')).toBe(
    '/legal/privacy',
  );
  expect(within(nav).getByRole('link', { name: '儿童个人信息保护规则' }).getAttribute('href')).toBe(
    '/legal/children-privacy',
  );
}

/** Asserts that the public footer renders legal links and copyright, with no filing links. */
export function expectFooterWithoutFiling(): void {
  expectLegalLinks();
  expect(screen.getByText('© 2026 好奇星球')).toBeTruthy();
  expect(screen.queryByRole('link', { name: /ICP/ })).toBeNull();
  expect(screen.queryByRole('link', { name: /公网安备/ })).toBeNull();
}

/** Asserts that the footer renders external ICP and public security filing links. */
export function expectFilingLinks(): void {
  const icp = screen.getByRole('link', { name: '沪ICP备2026000001号-1' });
  expect(icp.getAttribute('href')).toBe('https://beian.miit.gov.cn/');
  expect(icp.getAttribute('target')).toBe('_blank');
  expect(icp.getAttribute('rel')).toBe('noopener noreferrer');

  const ps = screen.getByRole('link', { name: '沪公网安备31011502000001号' });
  expect(ps.getAttribute('href')).toBe(
    'https://beian.mps.gov.cn/#/query/webSearch?code=31011502000001',
  );
  expect(ps.getAttribute('target')).toBe('_blank');
  expect(ps.getAttribute('rel')).toBe('noopener noreferrer');
  expect(ps.querySelector('svg')).toBeTruthy();
}
