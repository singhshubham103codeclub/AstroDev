import { expect, test } from '@playwright/test';

const directory = 'http://127.0.0.1:3001/customers';

test('live status changes require confirmation, handle failure and update the directory and details', async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('astrodev_admin_token', 'test-admin');
    localStorage.setItem('astrodev_admin_customer_status_overrides', '{"cust-1":false}');
  });
  const admin = { id: 'admin', role: 'ADMIN', fullName: 'Administrator' };
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({ json: { success: true, data: admin } }),
  );
  const customer = {
    id: 'cust-1',
    role: { code: 'CUSTOMER', name: 'Customer' },
    fullName: 'Directory Customer',
    email: null,
    phone: null,
    wallet: null,
    isActive: true,
    createdAt: '2026-12-01T00:00:00Z',
  };
  let reads = 0;
  await page.route('**/api/v1/admin/customers?*', (route) => {
    reads++;
    return route.fulfill({
      json: {
        success: true,
        data: [customer, { ...customer, ...admin, role: { code: 'ADMIN' } }],
        meta: { total: 2, page: 1, limit: 20, totalPages: 1 },
      },
    });
  });
  const sent: unknown[] = [];
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.route('**/api/v1/admin/customers/cust-1/status', async (route) => {
    expect(route.request().method()).toBe('PATCH');
    const body = route.request().postDataJSON();
    sent.push(body);
    if (sent.length === 1) {
      return route.fulfill({
        status: 403,
        json: { success: false, error: { code: 'FORBIDDEN_ROLE', message: 'Update denied' } },
      });
    }
    if (sent.length === 2) await pending;
    customer.isActive = body.isActive;
    return route.fulfill({ json: { success: true, data: customer } });
  });
  await page.goto(directory, { waitUntil: 'domcontentloaded' });
  const row = page.getByRole('row').filter({ hasText: customer.fullName });
  const dialog = page.getByRole('dialog');
  const confirm = dialog.getByRole('button', { name: 'Confirm' });
  const reason = dialog.getByLabel('Reason (optional)');
  await expect(
    page
      .getByRole('row')
      .filter({ hasText: admin.fullName })
      .getByRole('button', { name: 'Suspend' }),
  ).toBeDisabled();
  await row.getByRole('button', { name: 'Suspend' }).click();
  await reason.fill('ab');
  await confirm.click();
  await expect(dialog.getByRole('alert')).toContainText('3–300');
  expect(sent).toEqual([]);
  await reason.fill('  Policy review  ');
  await confirm.click();
  await expect(dialog.getByRole('alert')).toHaveText('Update denied');
  await expect(row).toContainText('ACTIVE');
  await confirm.evaluate((button) => {
    (button as HTMLElement).click();
    (button as HTMLElement).click();
  });
  await expect(confirm).toBeDisabled();
  await expect(reason).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect.poll(() => sent.length).toBe(2);
  finish();
  await expect(page.getByText('Customer account suspended.')).toBeVisible();
  await expect.poll(() => reads).toBeGreaterThan(1);
  await row.getByRole('button', { name: 'Inspect' }).click();
  await expect(dialog).toContainText('SUSPENDED');
  await page.keyboard.press('Escape');
  await row.getByRole('button', { name: 'Activate' }).click();
  await expect(reason).toHaveValue('');
  await confirm.click();
  await expect(page.getByText('Customer account reactivated.')).toBeVisible();
  await expect(row).toContainText('ACTIVE');
  expect(sent).toEqual([
    { isActive: false, reason: 'Policy review' },
    { isActive: false, reason: 'Policy review' },
    { isActive: true },
  ]);
  expect(await page.evaluate(() => localStorage.getItem('astrodev_admin_local_logs'))).toBeNull();
  expect(
    await page.evaluate(() => localStorage.getItem('astrodev_admin_customer_status_overrides')),
  ).toBe('{"cust-1":false}');
});

test('unavailable live directory never falls back to preview data', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('astrodev_admin_token', 'test-admin'));
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({ json: { success: true, data: { id: 'admin', role: 'ADMIN' } } }),
  );
  await page.route('**/api/v1/admin/customers?*', (route) =>
    route.fulfill({ status: 503, json: { success: false } }),
  );
  await page.goto(directory, { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Unable to load customers')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Suspend' })).toHaveCount(0);
});

test('explicit preview retains local customer controls without a live request', async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem('astrodev_admin_preview', 'true'));
  const requests: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('/api/v1/admin/customers')) requests.push(req.method());
  });
  await page.goto(directory, { waitUntil: 'domcontentloaded' });
  const row = page.getByRole('row').filter({ hasText: 'Aarav Kulkarni' });
  await row.getByRole('button', { name: 'Suspend' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
  await expect(row).toContainText('SUSPENDED');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(row).toContainText('SUSPENDED');
  expect(requests).toEqual([]);
});
