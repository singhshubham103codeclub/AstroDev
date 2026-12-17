import { test, expect, type Page, type Route } from '@playwright/test';

const example = {
  id: 'review-id',
  rating: 4,
  topic: 'Career',
  comment: 'Detailed feedback from the API.',
  format: 'CHAT',
  isVerified: true,
  createdAt: '2026-12-17T08:00:00.000Z',
};
const summary = {
  totalCount: 12,
  averageRating: 4.25,
  verifiedCount: 11,
  ratingHistogram: [5, 4, 3, 2, 1].map((stars, i) => ({
    stars,
    count: [6, 3, 3, 0, 0][i],
    percentage: [50, 25, 25, 0, 0][i],
  })),
};
const meta = { page: 1, limit: 9, totalPages: 2, total: 12, summary };
const ok = (route: Route, data: unknown, metadata?: unknown) =>
  route.fulfill({
    json: { success: true, data, meta: metadata, timestamp: new Date().toISOString() },
  });

async function signIn(page: Page, role = 'CUSTOMER') {
  await page.addInitScript((role) => {
    sessionStorage.setItem(
      role === 'ADMIN' ? 'astrodev_admin_token' : 'astrodev_web_access_token',
      'test-session',
    );
  }, role);
  await page.route('**/api/v1/auth/me', (route) =>
    ok(route, { id: 'test-user', fullName: 'Test User', role }),
  );
}

test('renders live summary and resets server pagination on every filter change', async ({
  page,
}) => {
  await signIn(page);
  let params = new URLSearchParams();
  await page.route('**/api/v1/bookings?*', (route) => ok(route, [], meta));
  let unlock!: () => void;
  const wait = new Promise<void>((resolve) => {
    unlock = resolve;
  });
  await page.route('**/api/v1/reviews?*', async (route) => {
    params = new URL(route.request().url()).searchParams;
    await wait;
    const rows = params.has('rating') ? [] : [example];
    await ok(route, rows, { ...meta, page: Number(params.get('page')) });
  });
  await page.goto('/reviews', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Loading reviews…')).toBeVisible();
  unlock();
  await expect(page.getByText('12 published reviews', { exact: false })).toBeVisible();
  await expect(page.getByText('50% (6)')).toBeVisible();
  await expect(page.getByText(/Detailed feedback from the API/)).toBeVisible();
  await page.getByRole('button', { name: /Next/ }).click();
  await expect.poll(() => params.get('page')).toBe('2');
  await page.getByLabel('Rating filter').selectOption('3');
  await expect(page.getByText('No matching reviews.')).toBeVisible();
  expect(params.get('page')).toBe('1');
  await page.getByLabel('Format filter').selectOption('CHAT');
  await page.getByLabel('Topic filter').fill('Career');
  await page.getByLabel('Sort reviews').selectOption('highest');
  await expect
    .poll(() => Object.fromEntries(params))
    .toMatchObject({ page: '1', rating: '3', format: 'CHAT', topic: 'Career', sort: 'highest' });
  await expect(page.getByText(/01:42/)).toHaveCount(0);
});

test('submits the selected consultation and confirms moderation, without optimistic publication', async ({
  page,
}) => {
  await signIn(page);
  let sent: unknown;
  await page.route('**/api/v1/bookings?*', (route) => {
    expect(new URL(route.request().url()).searchParams.get('reviewEligible')).toBe('true');
    return ok(
      route,
      sent ? [] : [{ id: 'bk1', bookingCode: 'CODE1', format: 'CHAT', endedAt: example.createdAt }],
      { ...meta, totalPages: 1 },
    );
  });
  await page.route('**/api/v1/reviews**', (route) => {
    if (route.request().method() === 'POST') {
      sent = route.request().postDataJSON();
      return ok(route, { id: 'r1', moderationStatus: 'FLAGGED', isPublished: false });
    }
    return ok(route, [], {
      ...meta,
      total: 0,
      totalPages: 1,
      summary: {
        ...summary,
        totalCount: 0,
        averageRating: null,
        verifiedCount: 0,
        ratingHistogram: [],
      },
    });
  });
  await page.goto('/reviews', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('No published reviews yet.')).toBeVisible();
  await page.getByLabel('Completed consultation').selectOption('bk1');
  await page.getByLabel('Consultation Topic').fill('Career');
  await page.getByLabel('Your Experience').fill(example.comment);
  await page.getByRole('button', { name: 'Rate 4 stars' }).click();
  await page.getByRole('button', { name: /Submit Review/ }).click();
  await expect(page.getByText(/submitted for moderation/)).toBeVisible();
  expect(sent).toEqual({ bookingId: 'bk1', rating: 4, topic: 'Career', comment: example.comment });
  await expect(page.getByText(/No completed consultations/)).toBeVisible();
});

test('admin queue ignores local overrides, preserves failed actions and refetches after success', async ({
  page,
}) => {
  await signIn(page, 'ADMIN');
  const oldKey = 'astrodev_admin_review_moderation';
  await page.addInitScript((key) => localStorage.setItem(key, '{"review-id":"HIDDEN"}'), oldKey);
  let approved = false;
  let attempt = 0;
  let params = new URLSearchParams();
  await page.route('**/api/v1/admin/reviews**', (route) => {
    if (route.request().method() === 'PATCH') {
      expect(route.request().postDataJSON()).toEqual({
        moderationStatus: 'VISIBLE',
        expectedModeratedAt: null,
      });
      if (++attempt === 1)
        return route.fulfill({
          status: 500,
          json: { success: false, error: { code: 'FAILED', message: 'Moderation failed' } },
        });
      approved = true;
      return ok(route, { ...example, moderationStatus: 'VISIBLE' });
    }
    params = new URL(route.request().url()).searchParams;
    return ok(
      route,
      [{ ...example, moderationStatus: approved ? 'VISIBLE' : 'FLAGGED', moderatedAt: null }],
      {
        ...meta,
        page: Number(params.get('page')),
        summary: { totalCount: 30, visibleCount: 23, flaggedOrHiddenCount: 7, averageRating: 3.6 },
      },
    );
  });
  await page.goto('http://127.0.0.1:3001/reviews', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('3.60 ★')).toBeVisible();
  await page.getByRole('button', { name: /Next/ }).click();
  await expect.poll(() => params.get('page')).toBe('2');
  await page.getByLabel('Filter by Star Rating').selectOption('4');
  await expect.poll(() => params.get('page')).toBe('1');
  await page.getByLabel('Moderation status').selectOption('FLAGGED');
  await expect.poll(() => params.get('moderationStatus')).toBe('FLAGGED');
  await page.getByLabel('Moderation status').selectOption('');
  const approve = page.getByRole('button', { name: 'Approve' });
  await approve.click();
  await expect(page.getByText('Moderation failed')).toBeVisible();
  await expect(
    page
      .locator('span')
      .filter({ hasText: /^FLAGGED$/ })
      .first(),
  ).toBeVisible();
  await approve.click();
  await expect(
    page
      .locator('span')
      .filter({ hasText: /^VISIBLE$/ })
      .first(),
  ).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), oldKey)).toBe(
    '{"review-id":"HIDDEN"}',
  );
});

test('session feedback uses its booking and explains duplicate submissions', async ({ page }) => {
  await signIn(page);
  await page.route('**/api/v1/consultations/session1', (route) =>
    ok(route, {
      id: 'session1',
      status: 'COMPLETED',
      startedAt: '2026-12-17T07:58:00Z',
      endedAt: example.createdAt,
      astrologerId: 'astro',
      billedSeconds: 120,
      totalChargedPaise: 0,
      booking: {
        id: 'bk2',
        bookingCode: 'CODE2',
        status: 'COMPLETED',
        astrologerId: 'astro',
        topic: 'Private topic',
        service: { name: 'Chat' },
      },
    }),
  );
  await page.route('**/api/v1/reviews', (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      bookingId: 'bk2',
      topic: 'Public topic',
      comment: example.comment,
    });
    return route.fulfill({
      status: 409,
      json: { success: false, error: { code: 'REVIEW_ALREADY_EXISTS', message: 'Duplicate' } },
    });
  });
  await page.goto('/consultation/session1/completed', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Public review topic').fill('Public topic');
  await page.getByLabel('Feedback for Acharya Dev Sharma').fill(example.comment);
  await page.getByRole('button', { name: 'Submit Review' }).click();
  await expect(page.getByText(/already reviewed this consultation/)).toBeVisible();
  await expect(page.getByText(/submitted for moderation/)).toHaveCount(0);
});
