import { test, expect, type Route } from '@playwright/test';

const config = {
  maintenanceMode: true,
  maintenanceBanner: 'Scheduled maintenance until 16:00 IST',
  freeTrialEnabled: false,
  minRechargeInr: 833,
  rechargePacks: [{ amountInr: 999, bonusPaise: 0, tag: 'Extended reading', featured: false }],
  activePromos: [],
};
const ok = (route: Route, data: unknown) => route.fulfill({ json: { success: true, data } });

test('the shared policy pauses new orders and removes unavailable trial offers', async ({
  page,
}) => {
  let reads = 0;
  await page.route('**/api/v1/platform/config', (route) => {
    reads++;
    return ok(route, config);
  });
  await page.goto('/wallet', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText(config.maintenanceBanner)).toBeVisible();
  await expect(page.getByText('Min recharge: ₹833')).toBeVisible();
  await page.getByRole('button', { name: /Extended reading/ }).click();
  await expect(page.getByRole('button', { name: /Proceed to Pay ₹999/ })).toBeDisabled();
  expect(reads).toBe(1);
  await page.goto('/book?format=CHAT&instant=true', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText(config.maintenanceBanner)).toBeVisible();
  await expect(page.getByRole('button', { name: /Sign In to Confirm Booking/ })).toBeDisabled();
  await expect(page.getByText(/First (Chat|5m) FREE/)).toHaveCount(0);
  await page.goto('/pooja', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: /Confirm & Pay/ })).toBeDisabled();
});

test('admin settings load asynchronously, reject stale edits and save only changed fields', async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('astrodev_admin_token', 'test-session');
    localStorage.setItem('astrodev_admin_platform_settings', '{"minRechargeInr":99}');
  });
  await page.route('**/api/v1/auth/me', (route) =>
    ok(route, { id: 'admin', role: 'ADMIN', fullName: 'Admin' }),
  );
  await page.route('**/api/v1/health', (route) => ok(route, { status: 'ok' }));
  const settings = {
    id: 'global',
    platformCommissionPercent: 20,
    gstPercent: 18,
    minRechargeInr: 833,
    freeTrialEnabled: false,
    maintenanceMode: true,
    maintenanceBanner: 'Maintenance',
    updatedAt: '2026-12-17T12:00:00.000Z',
  };
  const sent: unknown[] = [];
  await page.route('**/api/v1/admin/settings', (route) => {
    if (route.request().method() === 'PATCH') {
      sent.push(route.request().postDataJSON());
      if (sent.length === 1) {
        settings.minRechargeInr = 725;
        settings.updatedAt = '2026-12-17T12:01:00.000Z';
        return route.fulfill({
          status: 409,
          json: {
            success: false,
            error: { code: 'SETTINGS_CONFLICT', message: 'Reload settings' },
          },
        });
      }
      settings.maintenanceMode = false;
      settings.updatedAt = '2026-12-17T12:02:00.000Z';
    }
    return ok(route, settings);
  });
  await page.goto('http://127.0.0.1:3001/settings', { waitUntil: 'domcontentloaded' });
  const min = page.getByLabel('Min Wallet Recharge (INR)');
  const submit = page.getByRole('button', { name: /Save Configuration/ });
  await expect(min).toHaveValue('833');
  await min.fill('49');
  await submit.click();
  expect(sent).toHaveLength(0);
  await min.fill('750');
  await submit.click();
  await expect(page.locator('form').getByRole('alert')).toContainText('Reload settings');
  await expect(min).toHaveValue('750');
  await page.getByRole('button', { name: 'Discard edits and reload' }).click();
  await expect(min).toHaveValue('725');
  await page.getByLabel('Maintenance Window Status').selectOption('NORMAL');
  await submit.click();
  await expect(page.getByText('Platform configuration saved.')).toBeVisible();
  await expect(submit).toBeDisabled();
  expect(sent).toEqual([
    { expectedUpdatedAt: '2026-12-17T12:00:00.000Z', minRechargeInr: 750 },
    { expectedUpdatedAt: '2026-12-17T12:01:00.000Z', maintenanceMode: false },
  ]);
  expect(await page.evaluate(() => localStorage.getItem('astrodev_admin_platform_settings'))).toBe(
    '{"minRechargeInr":99}',
  );
});
