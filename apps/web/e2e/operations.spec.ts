import { test, expect, type Page, type Route } from '@playwright/test';

const meta = { page: 1, totalPages: 1, total: 1, limit: 5 };
const ok = (route: Route, data: unknown, pagination?: unknown) =>
  route.fulfill({
    json: { success: true, data, meta: pagination, timestamp: new Date().toISOString() },
  });
const fail = (route: Route) =>
  route.fulfill({
    status: 409,
    json: { success: false, error: { message: 'Review required', code: 'CONFLICT' } },
  });
async function signIn(page: Page, role = 'ASTROLOGER') {
  await page.addInitScript((role) => {
    sessionStorage.setItem(
      role === 'ADMIN' ? 'astrodev_admin_token' : 'astrodev_web_access_token',
      'test-session',
    );
    localStorage.setItem(
      'astrodev_astrologer_payout_requests',
      JSON.stringify([{ bankLabel: 'Legacy bank' }]),
    );
    localStorage.setItem(
      'astrodev_mock_astrologer_profile',
      JSON.stringify({ displayName: 'Legacy profile' }),
    );
  }, role);
  await page.route('**/api/v1/auth/me', (route) =>
    ok(route, { id: 'test-user', fullName: 'Test User', role }),
  );
}
const astrologer = {
  id: 'owner',
  displayName: 'Live profile',
  title: 'Teacher',
  bio: 'Long biography',
  lineage: 'Lineage',
  experienceYears: 11,
  languages: ['Hindi'],
  specializations: ['Vedic'],
  chatRatePaisePerMin: 1051,
  audioRatePaisePerMin: 3100,
  videoRatePaisePerMin: 4100,
  ratingAvg: 4,
  totalConsultations: 1,
  isOnline: true,
};
const row = {
  id: 'pay1',
  payoutCode: 'REF1',
  createdAt: new Date().toISOString(),
  status: 'PROCESSING',
  netAmountPaise: 50000,
  bankLabel: 'Bank ****1234',
  astrologer,
};
test('panel uses server pages and contracted rates, saved notifications and safe payout retries', async ({
  page,
}) => {
  await signIn(page);
  let query = new URLSearchParams(),
    status = 'CONFIRMED',
    saved: unknown;
  const keys: string[] = [];
  await page.route('**/api/v1/users/me/notifications', (r) =>
    ok(r, [{ id: 'n', title: 'Saved notice', readAt: new Date().toISOString() }]),
  );
  await page.route('**/api/v1/astrologer-panel/overview', (r) =>
    ok(r, {
      astrologer,
      canManage: true,
      availability: [],
      completedSessions: 1,
      liveOrUpcomingCount: 1,
    }),
  );
  await page.route('**/api/v1/astrologer-panel/bookings?*', (r) => {
    query = new URL(r.request().url()).searchParams;
    return ok(
      r,
      [
        {
          id: 'booking',
          bookingCode: 'Q123',
          status,
          format: 'CHAT',
          user: { id: 'c', fullName: 'API seeker' },
          service: { name: 'Chat' },
          scheduledStartAt: new Date().toISOString(),
          session: { id: 'session', totalChargedPaise: 0 },
        },
      ],
      { ...meta, totalPages: 2, total: 7, page: Number(query.get('page')) },
    );
  });
  await page.route('**/api/v1/astrologer-panel/bookings/booking/status', (r) => {
    status = r.request().postDataJSON().status;
    return ok(r, { status });
  });
  await page.route('**/api/v1/astrologer-panel/profile', (r) => {
    saved = r.request().postDataJSON();
    return ok(r, saved);
  });
  await page.route('**/api/v1/astrologer-panel/payouts**', (r) => {
    if (r.request().method() === 'POST') {
      keys.push(r.request().postDataJSON().idempotencyKey);
      return keys.length === 1 ? fail(r) : ok(r, row);
    }
    return ok(
      r,
      {
        items: keys.length > 1 ? [row] : [],
        summary: {
          totalEarnedPaise: 100000,
          netEarningsPaise: 80000,
          platformCommissionPaise: 20000,
          availableForPayoutPaise: 80000,
          settledPaise: 0,
          rejectedPaise: 0,
          processingPaise: 0,
          formatRevenue: { CHAT: 100000, AUDIO: 0, VIDEO: 0 },
          dailyRevenue: [{ date: '2026-12-17', amountPaise: 100000 }],
        },
      },
      meta,
    );
  });
  await page.goto('/astrologer-panel', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Q123')).toBeVisible();
  await expect(page.getByText('Saved notice')).toBeVisible();
  await expect(page.getByText('New', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/Legacy bank|Legacy profile/)).toHaveCount(0);
  await expect(page.locator('a[href="/consultation/session"]')).toHaveCount(1);
  await page.locator('#consultations').getByRole('button', { name: /Next/ }).click();
  await expect.poll(() => query.get('page')).toBe('2');
  await page.getByRole('button', { name: 'CHAT', exact: true }).click();
  await expect.poll(() => query.get('format')).toBe('CHAT');
  expect(query.get('page')).toBe('1');
  await page.getByRole('button', { name: 'Start session' }).click();
  await expect(page.getByRole('button', { name: 'Complete session' })).toBeVisible();
  await page.getByLabel('Display Name').fill('Updated name');
  await page.getByRole('button', { name: /Save Profile/ }).click();
  await expect
    .poll(() => saved)
    .toMatchObject({ displayName: 'Updated name', chatRatePaisePerMin: 1051 });
  await page.getByRole('button', { name: /Request Payout Settlement/ }).click();
  await page.getByLabel('Withdrawal Amount', { exact: false }).fill('500');
  await page.getByLabel(/Masked bank label/).fill(row.bankLabel);
  const submit = page.getByRole('button', { name: 'Submit Payout Request' });
  await submit.click();
  await expect(page.getByText('Review required')).toBeVisible();
  await submit.click();
  await expect(page.getByText('REF1')).toBeVisible();
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  expect(
    await page.evaluate(() => localStorage.getItem('astrodev_astrologer_payout_requests')),
  ).toBe(JSON.stringify([{ bankLabel: 'Legacy bank' }]));
});

test('a failed overview never opens a demo console', async ({ page }) => {
  await signIn(page);
  await page.route('**/api/v1/astrologer-panel/overview', fail);
  await page.goto('/astrologer-panel', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Review required')).toBeVisible();
  await expect(page.getByText(/Request Payout Settlement|Legacy profile/)).toHaveCount(0);
});

test('admin filters, confirms attestation and records rejection', async ({ page }) => {
  await signIn(page, 'ADMIN');
  const sent: unknown[] = [];
  let filter: string | null = null;
  await page.route('**/api/v1/admin/payouts**', (r) => {
    if (r.request().method() === 'PATCH') {
      const body = r.request().postDataJSON();
      sent.push(body);
      return ok(r, { ...row, ...body });
    }
    filter = new URL(r.request().url()).searchParams.get('status');
    return ok(r, [{ ...row, id: 'pay' + sent.length }], meta);
  });
  await page.goto('http://127.0.0.1:3001/payouts', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Payout status').selectOption('PROCESSING');
  await expect.poll(() => filter).toBe('PROCESSING');
  await page.getByRole('button', { name: 'Record settlement' }).click();
  await page.getByLabel('Bank transfer reference').fill('UTR123');
  await page.getByRole('button', { name: 'Confirm settlement' }).click();
  expect(sent).toHaveLength(0);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Confirm settlement' }).click();
  await expect
    .poll(() => sent[0])
    .toEqual({ status: 'SETTLED', gatewayReference: 'UTR123', transferVerified: true });
  await page.getByRole('button', { name: 'Reject', exact: true }).click();
  await page.getByLabel('Reason for rejection').fill('Details mismatch');
  await page.getByRole('button', { name: 'Confirm rejection' }).click();
  await expect
    .poll(() => sent[1])
    .toEqual({ status: 'REJECTED', failureReason: 'Details mismatch' });
});
