import { expect, test } from '@playwright/test';

const url = 'http://127.0.0.1:3001/consultations';

interface MockSession {
  id: string;
  bookingId: string;
  astrologerId: string;
  format: 'CHAT' | 'AUDIO' | 'VIDEO';
  status: string;
  ratePaisePerMin: number;
  startedAt: string | null;
  endedAt: string | null;
  pausedAt: string | null;
  totalPausedSeconds: number;
  freeTrialSeconds: number;
  billedSeconds: number;
  totalChargedPaise: number;
  endReason: string | null;
  isFlagged: boolean;
  moderatorNote: string | null;
  summaryNote: string | null;
  createdAt: string;
  updatedAt: string;
  booking: {
    id: string;
    bookingCode: string;
    topic: string;
    status: string;
    scheduledStartAt: string;
    scheduledEndAt: string;
    estimatedPaise: number;
    holdPaise: number;
    isFreeTrial: boolean;
    user: { id: string; fullName: string; phone: string | null };
  };
  astrologer: { id: string; displayName: string };
}

const seedSessions = (): MockSession[] => [
  {
    id: 'sess_active',
    bookingId: 'bk_1',
    astrologerId: 'ast_1',
    format: 'CHAT',
    status: 'ACTIVE',
    ratePaisePerMin: 2100,
    startedAt: new Date(Date.now() - 300_000).toISOString(),
    endedAt: null,
    pausedAt: null,
    totalPausedSeconds: 0,
    freeTrialSeconds: 0,
    billedSeconds: 300,
    totalChargedPaise: 0,
    endReason: null,
    isFlagged: false,
    moderatorNote: null,
    summaryNote: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    booking: {
      id: 'bk_1',
      bookingCode: 'AST-2026-7001',
      topic: 'Marriage Timing Check',
      status: 'IN_PROGRESS',
      scheduledStartAt: new Date(Date.now() - 300_000).toISOString(),
      scheduledEndAt: new Date(Date.now() + 600_000).toISOString(),
      estimatedPaise: 31500,
      holdPaise: 10500,
      isFreeTrial: false,
      user: { id: 'c1', fullName: 'Meera Krishnan', phone: '+919845122310' },
    },
    astrologer: { id: 'ast_1', displayName: 'Acharya Dev Sharma' },
  },
  {
    id: 'sess_waiting',
    bookingId: 'bk_2',
    astrologerId: 'ast_1',
    format: 'VIDEO',
    status: 'WAITING',
    ratePaisePerMin: 4100,
    startedAt: null,
    endedAt: null,
    pausedAt: null,
    totalPausedSeconds: 0,
    freeTrialSeconds: 0,
    billedSeconds: 0,
    totalChargedPaise: 0,
    endReason: null,
    isFlagged: false,
    moderatorNote: null,
    summaryNote: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    booking: {
      id: 'bk_2',
      bookingCode: 'AST-2026-7002',
      topic: 'Career Relocation Reading',
      status: 'CONFIRMED',
      scheduledStartAt: new Date(Date.now() + 600_000).toISOString(),
      scheduledEndAt: new Date(Date.now() + 1800_000).toISOString(),
      estimatedPaise: 61500,
      holdPaise: 20500,
      isFreeTrial: false,
      user: { id: 'c2', fullName: 'Aarav Kulkarni', phone: '+919820451209' },
    },
    astrologer: { id: 'ast_1', displayName: 'Acharya Dev Sharma' },
  },
];

test('live consultations monitor supports stats, filtering, moderation persistence, and force-end', async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('astrodev_admin_token', 'test-admin');
    localStorage.setItem(
      'astrodev_admin_session_monitor_overrides',
      JSON.stringify({ sess_active: { moderatorNote: 'STALE_LOCAL_OVERRIDE', isFlagged: true } }),
    );
  });

  const db = seedSessions();

  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      json: { success: true, data: { id: 'admin', role: 'ADMIN', fullName: 'Administrator' } },
    }),
  );

  await page.route('**/api/v1/admin/consultations?*', (route) => {
    const reqUrl = new URL(route.request().url());
    const status = reqUrl.searchParams.get('status');
    const flaggedOnly = reqUrl.searchParams.get('flaggedOnly') === 'true';
    const search = reqUrl.searchParams.get('search')?.toLowerCase();

    const filtered = db.filter((s) => {
      if (status && s.status !== status) return false;
      if (flaggedOnly && !s.isFlagged) return false;
      if (search && !`${s.booking.bookingCode} ${s.booking.user.fullName} ${s.booking.topic}`.toLowerCase().includes(search)) {
        return false;
      }
      return true;
    });

    return route.fulfill({
      json: {
        success: true,
        data: filtered,
        meta: {
          page: 1,
          limit: 12,
          total: filtered.length,
          totalPages: 1,
          stats: {
            activeCount: db.filter((s) => s.status === 'ACTIVE').length,
            waitingCount: db.filter((s) => s.status === 'WAITING').length,
            completedCount: db.filter((s) => s.status === 'COMPLETED').length,
            flaggedCount: db.filter((s) => s.isFlagged).length,
          },
        },
      },
    });
  });

  await page.route('**/api/v1/admin/consultations/*/moderation', (route) => {
    const id = route.request().url().split('/').slice(-2)[0]!;
    const body = route.request().postDataJSON() as { isFlagged: boolean; moderatorNote: string };
    const row = db.find((s) => s.id === id);
    if (!row) return route.fulfill({ status: 404, json: { success: false } });
    row.isFlagged = body.isFlagged;
    row.moderatorNote = body.moderatorNote.trim() || null;
    return route.fulfill({ json: { success: true, data: row } });
  });

  await page.route('**/api/v1/admin/consultations/*/force-end', (route) => {
    const id = route.request().url().split('/').slice(-2)[0]!;
    const row = db.find((s) => s.id === id);
    if (!row) return route.fulfill({ status: 404, json: { success: false } });
    row.status = 'COMPLETED';
    row.endedAt = new Date().toISOString();
    row.endReason = 'FORCE_ENDED_BY_ADMIN';
    row.totalChargedPaise = 10500;
    return route.fulfill({ json: { success: true, data: row } });
  });

  await page.goto(url);
  await expect(page.getByText('AST-2026-7001')).toBeVisible();
  // Local override must NOT appear in live mode
  await expect(page.getByText('STALE_LOCAL_OVERRIDE')).toHaveCount(0);

  // Flag & add moderator note
  await page.getByRole('button', { name: 'Moderate' }).first().click();
  await page.getByRole('checkbox').check();
  await page.locator('#consultation-moderator-note').fill('Investigating audio quality complaint');
  await page.getByRole('button', { name: 'Save Moderation' }).click();
  await expect(page.getByText('Moderation updated for AST-2026-7001.')).toBeVisible();

  // Filter by Flagged Only
  await page.getByRole('button', { name: 'Flagged Only' }).click();
  await expect(page.getByText('AST-2026-7001')).toBeVisible();
  await expect(page.getByText('AST-2026-7002')).toHaveCount(0);

  // Reload persistence
  await page.reload();
  await expect(page.getByText('Moderator Note: Investigating audio quality complaint')).toBeVisible();

  // Force-end with mandatory reason validation
  await page.getByRole('button', { name: 'Force End' }).first().click();
  await page.getByRole('button', { name: 'Force End & Settle' }).click();
  await expect(page.getByText('Force-end reason is required')).toBeVisible();
  await page.locator('#consultation-force-end-reason').fill('Escalated complaint confirmed');
  await page.getByRole('button', { name: 'Force End & Settle' }).click();
  await expect(page.getByText('Consultation AST-2026-7001 ended and settled.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Force End' })).toHaveCount(0);
});

test('live API failure displays error state and retry without seed fallback', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('astrodev_admin_token', 'test-admin'));
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      json: { success: true, data: { id: 'admin', role: 'ADMIN', fullName: 'Administrator' } },
    }),
  );
  await page.route('**/api/v1/admin/consultations?*', (route) =>
    route.fulfill({
      status: 503,
      json: { success: false, error: { message: 'Consultation monitor down' } },
    }),
  );

  await page.goto(url);
  await expect(page.getByText('Unable to load consultations')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  await expect(page.getByText('AST-2026-8841')).toHaveCount(0);
});

test('preview mode works isolated without calling backend consultation APIs', async ({ page }) => {
  let called = false;
  await page.route('**/api/v1/admin/consultations*', (route) => {
    called = true;
    return route.fulfill({ status: 500 });
  });
  await page.addInitScript(() => sessionStorage.setItem('astrodev_admin_preview', 'true'));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('banner').getByText('Preview Mode', { exact: true })).toBeVisible();
  await expect(page.getByText('AST-2026-8841')).toBeVisible();
  expect(called).toBe(false);
});
