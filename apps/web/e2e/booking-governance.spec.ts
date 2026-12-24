import { expect, test } from '@playwright/test';

const url = 'http://127.0.0.1:3001/bookings';

interface MockBooking {
  id: string;
  bookingCode: string;
  format: 'CHAT' | 'AUDIO' | 'VIDEO';
  topic: string;
  status: string;
  scheduledStartAt: string;
  scheduledEndAt: string;
  estimatedPaise: number;
  holdPaise: number;
  isFreeTrial: boolean;
  user: { id: string; fullName: string; phone: string };
  service: { id: string; name: string; slug: string };
  astrologer: { id: string; displayName: string };
  session: {
    id: string;
    status: string;
    startedAt: string | null;
    billedSeconds: number;
    totalChargedPaise: number;
  } | null;
}

const seedDb = (): MockBooking[] => [
  {
    id: 'bk_future',
    bookingCode: 'AST-2026-5001',
    format: 'VIDEO',
    topic: 'Career Relocation Timing',
    status: 'CONFIRMED',
    scheduledStartAt: new Date(Date.now() + 3600_000).toISOString(),
    scheduledEndAt: new Date(Date.now() + 5400_000).toISOString(),
    estimatedPaise: 61500,
    holdPaise: 20500,
    isFreeTrial: false,
    user: { id: 'c1', fullName: 'Aarav Kulkarni', phone: '+919820451209' },
    service: { id: 's1', name: '1-on-1 Video Consultation', slug: 'video-consultation' },
    astrologer: { id: 'a1', displayName: 'Acharya Dev Sharma' },
    session: { id: 'sess_1', status: 'WAITING', startedAt: null, billedSeconds: 0, totalChargedPaise: 0 },
  },
  {
    id: 'bk_live',
    bookingCode: 'AST-2026-5002',
    format: 'CHAT',
    topic: 'Marriage Muhurta Analysis',
    status: 'IN_PROGRESS',
    scheduledStartAt: new Date(Date.now() - 600_000).toISOString(),
    scheduledEndAt: new Date(Date.now() + 600_000).toISOString(),
    estimatedPaise: 31500,
    holdPaise: 10500,
    isFreeTrial: false,
    user: { id: 'c2', fullName: 'Meera Krishnan', phone: '+919845122310' },
    service: { id: 's2', name: '1-on-1 Live Chat', slug: 'chat-consultation' },
    astrologer: { id: 'a1', displayName: 'Acharya Dev Sharma' },
    session: {
      id: 'sess_2',
      status: 'ACTIVE',
      startedAt: new Date(Date.now() - 480_000).toISOString(),
      billedSeconds: 480,
      totalChargedPaise: 0,
    },
  },
  {
    id: 'bk_expired',
    bookingCode: 'AST-2026-5003',
    format: 'AUDIO',
    topic: 'Business Dasha Consultation',
    status: 'CONFIRMED',
    scheduledStartAt: new Date(Date.now() - 7200_000).toISOString(),
    scheduledEndAt: new Date(Date.now() - 3600_000).toISOString(),
    estimatedPaise: 46500,
    holdPaise: 15500,
    isFreeTrial: false,
    user: { id: 'c3', fullName: 'Rohan Joshi', phone: '+919811478102' },
    service: { id: 's3', name: 'Private Audio Call', slug: 'audio-consultation' },
    astrologer: { id: 'a1', displayName: 'Acharya Dev Sharma' },
    session: { id: 'sess_3', status: 'SCHEDULED', startedAt: null, billedSeconds: 0, totalChargedPaise: 0 },
  },
];

test('live bookings support filtering, mandatory reason, lifecycle actions, and refresh persistence', async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('astrodev_admin_token', 'test-admin');
    localStorage.setItem(
      'astrodev_admin_booking_status_overrides',
      JSON.stringify({ bk_future: 'CANCELLED' }),
    );
  });

  const db = seedDb();
  const listQueries: string[] = [];
  const patchPayloads: Array<{ url: string; body: Record<string, unknown> }> = [];

  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      json: { success: true, data: { id: 'admin', role: 'ADMIN', fullName: 'Administrator' } },
    }),
  );

  await page.route('**/api/v1/admin/bookings?*', (route) => {
    const reqUrl = new URL(route.request().url());
    listQueries.push(reqUrl.search);
    const status = reqUrl.searchParams.get('status');
    const format = reqUrl.searchParams.get('format');
    const search = reqUrl.searchParams.get('search')?.toLowerCase();

    const filtered = db.filter((b) => {
      if (status && b.status !== status) return false;
      if (format && b.format !== format) return false;
      if (search && !`${b.bookingCode} ${b.user.fullName} ${b.topic}`.toLowerCase().includes(search)) {
        return false;
      }
      return true;
    });

    return route.fulfill({
      json: {
        success: true,
        data: filtered,
        meta: { page: 1, limit: 15, total: filtered.length, totalPages: 1 },
      },
    });
  });

  await page.route('**/api/v1/admin/bookings/*/status', (route) => {
    const id = route.request().url().split('/').slice(-2)[0]!;
    const body = route.request().postDataJSON() as Record<string, unknown>;
    patchPayloads.push({ url: route.request().url(), body });
    const row = db.find((b) => b.id === id);
    if (!row) return route.fulfill({ status: 404, json: { success: false } });
    row.status = String(body.status);
    if (body.status === 'CANCELLED' || body.status === 'NO_SHOW') {
      row.holdPaise = 0;
      if (row.session) row.session.status = 'CANCELLED';
    }
    if (body.status === 'COMPLETED' && row.session) {
      row.session.status = 'COMPLETED';
      row.session.totalChargedPaise = 16800;
    }
    return route.fulfill({ json: { success: true, data: row } });
  });

  await page.goto(url);
  await expect(page.getByText('AST-2026-5001')).toBeVisible();
  // Local override must NOT mask live backend status
  await expect(page.getByRole('row', { name: /AST-2026-5001/ })).toContainText('Confirmed');

  // Clicking Live tab queries IN_PROGRESS (never LIVE)
  await page.getByRole('tab', { name: 'Live', exact: true }).click();
  await expect(page.getByText('AST-2026-5002')).toBeVisible();
  expect(listQueries.some((q) => q.includes('status=IN_PROGRESS'))).toBe(true);
  expect(listQueries.some((q) => q.includes('status=LIVE'))).toBe(false);

  // IN_PROGRESS modal must NOT offer Cancel Booking
  await page.getByRole('row', { name: /AST-2026-5002/ }).getByRole('button', { name: 'Manage' }).click();
  const modal = page.getByRole('dialog');
  await expect(modal.getByRole('button', { name: 'Cancel Booking' })).toHaveCount(0);
  await modal.getByRole('button', { name: 'Complete & Settle' }).click();

  // Mandatory reason validation
  await page.getByRole('button', { name: 'Complete & Settle' }).last().click();
  await expect(page.getByText('Audit reason is required')).toBeVisible();
  await page.locator('#booking-status-reason').fill('Completed after audio check');
  await page.getByRole('button', { name: 'Complete & Settle' }).last().click();
  await expect(page.getByText('AST-2026-5002 updated to Completed.')).toBeVisible();

  // Expired unstarted booking supports No-Show
  await page.getByRole('tab', { name: 'All', exact: true }).click();
  await page.getByRole('row', { name: /AST-2026-5003/ }).getByRole('button', { name: 'Manage' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mark No-Show' }).click();
  await page.locator('#booking-status-reason').fill('Seeker did not join slot');
  await page.getByRole('button', { name: 'Mark No-Show' }).last().click();
  await expect(page.getByText('AST-2026-5003 updated to No Show.')).toBeVisible();

  // Future booking cancellation
  await page.getByRole('row', { name: /AST-2026-5001/ }).getByRole('button', { name: 'Manage' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel Booking' }).click();
  await page.locator('#booking-status-reason').fill('Admin cancelled upcoming slot');
  await page.getByRole('button', { name: 'Cancel Booking' }).last().click();
  await expect(page.getByText('AST-2026-5001 updated to Cancelled.')).toBeVisible();

  // Persists across reload
  await page.reload();
  await expect(page.getByRole('row', { name: /AST-2026-5001/ })).toContainText('Cancelled');
  await expect(page.getByRole('row', { name: /AST-2026-5002/ })).toContainText('Completed');
  await expect(page.getByRole('row', { name: /AST-2026-5003/ })).toContainText('No Show');
  expect(patchPayloads.every((p) => p.body.status !== 'LIVE')).toBe(true);
});

test('live API failure shows error state and retry without falling back to seed data', async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem('astrodev_admin_token', 'test-admin'));
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      json: { success: true, data: { id: 'admin', role: 'ADMIN', fullName: 'Administrator' } },
    }),
  );
  await page.route('**/api/v1/admin/bookings?*', (route) =>
    route.fulfill({
      status: 503,
      json: { success: false, error: { message: 'Bookings service unavailable' } },
    }),
  );

  await page.goto(url);
  await expect(page.getByText('Unable to load bookings')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  await expect(page.getByText('AST-2026-8841')).toHaveCount(0);
});

test('preview mode works isolated without calling backend bookings API', async ({ page }) => {
  let called = false;
  await page.route('**/api/v1/admin/bookings*', (route) => {
    called = true;
    return route.fulfill({ status: 500 });
  });
  await page.addInitScript(() => sessionStorage.setItem('astrodev_admin_preview', 'true'));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('banner').getByText('Preview Mode', { exact: true })).toBeVisible();
  await expect(page.getByText('AST-2026-8841')).toBeVisible();
  expect(called).toBe(false);
});
