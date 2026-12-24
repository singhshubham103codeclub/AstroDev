import { expect, test } from '@playwright/test';

const url = 'http://127.0.0.1:3001/astrologers';

const initialAstrologer = () => ({
  id: 'ast_live_1',
  slug: 'acharya-dev-sharma',
  displayName: 'Acharya Live Sharma',
  title: 'Jyotish Acharya • Kashi Lineage',
  lineage: 'Parashari Jyotish Parampara',
  bio: 'Classical Vedic astrologer guiding seekers with precision and grace.',
  experienceYears: 19,
  languages: ['English', 'Hindi'],
  specializations: ['Vedic Jyotish', 'Kundli Matching'],
  chatRatePaisePerMin: 2150,
  audioRatePaisePerMin: 3175,
  videoRatePaisePerMin: 4125,
  ratingAvg: 4.9,
  totalConsultations: 540,
  isOnline: true,
  verifiedStatus: 'VERIFIED',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
});

test('live governance edits profile, fractional prices, verification and presence with persistence', async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('astrodev_admin_token', 'test-admin');
    localStorage.setItem(
      'astrodev_admin_astrologer_override',
      JSON.stringify({ displayName: 'STALE LOCAL OVERRIDE', isOnline: false }),
    );
  });

  let state = initialAstrologer();
  const patchCalls: Array<Record<string, unknown>> = [];
  let releasePending!: () => void;
  const pendingGate = new Promise<void>((resolve) => {
    releasePending = resolve;
  });

  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      json: { success: true, data: { id: 'admin', role: 'ADMIN', fullName: 'Administrator' } },
    }),
  );

  await page.route('**/api/v1/astrologers/primary', (route) =>
    route.fulfill({ json: { success: true, data: state } }),
  );

  await page.route('**/api/v1/admin/astrologers/*', async (route) => {
    expect(route.request().method()).toBe('PATCH');
    const body = route.request().postDataJSON() as Record<string, unknown>;
    patchCalls.push(body);

    if (patchCalls.length === 2) {
      await pendingGate;
    }

    if (patchCalls.length === 4) {
      return route.fulfill({
        status: 500,
        json: { success: false, error: { code: 'INTERNAL_ERROR', message: 'Verification failed' } },
      });
    }

    state = {
      ...state,
      ...body,
      updatedAt: new Date(Date.parse(state.updatedAt) + 1000).toISOString(),
    };
    return route.fulfill({ json: { success: true, data: state } });
  });

  await page.goto(url, { waitUntil: 'domcontentloaded' });

  // Form initializes from live API (ignoring stale localStorage override) and preserves fractional INR
  const nameInput = page.getByLabel('Astrologer Display Name');
  const chatInput = page.getByLabel('Chat Rate (₹ / min)');
  await expect(nameInput).toHaveValue('Acharya Live Sharma');
  await expect(chatInput).toHaveValue('21.50');
  await expect(page.getByLabel('Audio Rate (₹ / min)')).toHaveValue('31.75');
  await expect(page.getByLabel('Video Rate (₹ / min)')).toHaveValue('41.25');

  // Dirty state & discard protection
  await nameInput.fill('Temporary Edit');
  await expect(page.getByText('Unsaved Changes')).toBeVisible();
  await page.getByRole('button', { name: 'Discard Changes' }).click();
  await expect(nameInput).toHaveValue('Acharya Live Sharma');

  // 1. Text-only profile update saves directly without ConfirmDialog
  await nameInput.fill('Acharya Live Updated');
  await page.getByRole('button', { name: 'Save Astrologer Governance Settings' }).click();
  await expect(page.getByText('Astrologer profile updated.')).toBeVisible();
  expect(patchCalls[0]).toEqual({ displayName: 'Acharya Live Updated' });

  // 2. Fractional pricing change opens ConfirmDialog, prevents duplicate submit, shows success after response
  await chatInput.fill('25.75');
  await page.getByRole('button', { name: 'Save Astrologer Governance Settings' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('₹21.50 → ₹25.75');
  const confirmBtn = dialog.getByRole('button', { name: 'Confirm Update' });
  await confirmBtn.evaluate((el) => {
    (el as HTMLElement).click();
    (el as HTMLElement).click();
  });
  await expect.poll(() => patchCalls.length).toBe(2);
  await expect(confirmBtn).toBeDisabled();
  await expect(page.getByText('Astrologer configuration and pricing updated.')).toHaveCount(0);
  releasePending();
  await expect(page.getByText('Astrologer configuration and pricing updated.')).toBeVisible();
  expect(patchCalls[1]).toEqual({ chatRatePaisePerMin: 2575 });

  // 3. Toggle online/offline with confirmation
  await page.getByRole('button', { name: 'Set Offline' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Set Offline' }).click();
  await expect(page.getByText('Astrologer presence set to Offline.')).toBeVisible();
  expect(patchCalls[2]).toEqual({ isOnline: false });

  // 4. Failed verification change keeps prior state and displays error alert
  await page.getByLabel('Verification Status').selectOption('REVIEW');
  await page.getByRole('dialog').getByRole('button', { name: 'Move to Review' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('Verification failed');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByLabel('Verification Status')).toHaveValue('VERIFIED');

  // 5. Successful verification change + refresh persistence
  await page.getByLabel('Verification Status').selectOption('REVIEW');
  await page.getByRole('dialog').getByRole('button', { name: 'Move to Review' }).click();
  await expect(page.getByText('Astrologer verification status set to REVIEW.')).toBeVisible();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(nameInput).toHaveValue('Acharya Live Updated');
  await expect(chatInput).toHaveValue('25.75');
  await expect(page.getByLabel('Verification Status')).toHaveValue('REVIEW');
  await expect(page.getByRole('button', { name: 'Set Online' })).toBeVisible();

  // No local audit log written in live mode
  expect(await page.evaluate(() => localStorage.getItem('astrodev_admin_local_logs'))).toBeNull();
});

test('unavailable live API shows error and retry without seed fallback', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('astrodev_admin_token', 'test-admin'));
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({ json: { success: true, data: { id: 'admin', role: 'ADMIN' } } }),
  );
  let fail = true;
  await page.route('**/api/v1/astrologers/primary', (route) =>
    fail
      ? route.fulfill({ status: 503, json: { success: false } })
      : route.fulfill({ json: { success: true, data: initialAstrologer() } }),
  );

  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Unable to load astrologer profile')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByLabel('Astrologer Display Name')).toHaveCount(0);

  fail = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByLabel('Astrologer Display Name')).toHaveValue('Acharya Live Sharma');
});

test('explicit preview mode isolates local overrides without live PATCH requests', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('astrodev_admin_preview', 'true'));
  const patchRequests: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('/api/v1/admin/astrologers')) patchRequests.push(req.method());
  });

  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Preview Mode', { exact: true })).toBeVisible();
  await page.getByLabel('Astrologer Display Name').fill('Preview Acharya');
  await page.getByRole('button', { name: 'Save Astrologer Governance Settings' }).click();
  await expect(page.getByText('Astrologer profile updated. (preview mode)')).toBeVisible();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByLabel('Astrologer Display Name')).toHaveValue('Preview Acharya');
  expect(patchRequests).toEqual([]);
});
