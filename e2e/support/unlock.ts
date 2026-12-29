import { expect, type APIResponse, type Page } from '@playwright/test';
import { errorResponseSchema } from '@thinklet/contracts';

/** Checks the non-commercial confirmation checkbox and submits `确认永久解锁`. */
export async function confirmPermanentUnlock(page: Page): Promise<void> {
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

/** Verifies an API response is `403` JSON with error code `unit_locked`. */
export async function expectUnitLockedResponse(response: APIResponse): Promise<void> {
  expect(response.status()).toBe(403);
  expect(response.headers()['content-type']).toMatch(/^application\/json/);
  expect(errorResponseSchema.parse(await response.json()).error.code).toBe('unit_locked');
}
