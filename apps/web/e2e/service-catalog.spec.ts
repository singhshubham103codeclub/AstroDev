import { expect, test } from '@playwright/test';

const url = 'http://127.0.0.1:3001/services';

interface MockSvc {
  id: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  durationMinutes: number;
  pricePaise: number;
  ratePerMinPaise: number | null;
  isActive: boolean;
}

const seedList = (): MockSvc[] => [
  {
    id: 'svc_1',
    slug: 'kashi-rudrabhishek',
    name: 'Kashi Rudrabhishek',
    category: 'POOJA',
    description: 'Traditional Varanasi ceremony.',
    durationMinutes: 60,
    pricePaise: 215075,
    ratePerMinPaise: null,
    isActive: true,
  },
  {
    id: 'svc_2',
    slug: 'chat-consultation',
    name: '1-on-1 Live Chat',
    category: 'CONSULTATION',
    description: 'Private encrypted chat consultation.',
    durationMinutes: 15,
    pricePaise: 31500,
    ratePerMinPaise: 2100,
    isActive: true,
  },
];

test('live catalog supports create, edit, pricing confirm, toggle persistence, filters, and search', async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('astrodev_admin_token', 'test-admin');
    localStorage.setItem(
      'astrodev_admin_services_cache',
      JSON.stringify([{ id: 'stale', slug: 'stale-seed', name: 'STALE LOCAL SEED', category: 'POOJA', description: 'Stale', durationMinutes: 30, pricePaise: 99900, ratePerMinPaise: null, isActive: true }]),
    );
  });

  let db = seedList();
  const listUrls: string[] = [];
  const postCalls: Array<Record<string, unknown>> = [];
  let releasePending!: () => void;
  const pendingGate = new Promise<void>((resolve) => {
    releasePending = resolve;
  });

  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      json: { success: true, data: { id: 'admin', role: 'ADMIN', fullName: 'Administrator' } },
    }),
  );

  await page.route('**/api/v1/admin/services?*', (route) => {
    const reqUrl = new URL(route.request().url());
    listUrls.push(reqUrl.search);
    const category = reqUrl.searchParams.get('category');
    const isActive = reqUrl.searchParams.get('isActive');
    const search = reqUrl.searchParams.get('search')?.toLowerCase();

    const filtered = db.filter((s) => {
      if (category && s.category !== category) return false;
      if (isActive === 'true' && !s.isActive) return false;
      if (isActive === 'false' && s.isActive) return false;
      if (search && !`${s.name} ${s.slug} ${s.description}`.toLowerCase().includes(search)) return false;
      return true;
    });

    return route.fulfill({
      json: {
        success: true,
        data: filtered,
        meta: { page: 1, limit: 20, total: filtered.length, totalPages: 1 },
      },
    });
  });

  await page.route('**/api/v1/admin/services', async (route) => {
    expect(route.request().method()).toBe('POST');
    const body = route.request().postDataJSON() as Record<string, unknown>;
    postCalls.push(body);
    if (postCalls.length === 2) {
      await pendingGate;
    }
    const existing = db.find((s) => s.slug === body.slug);
    if (existing) {
      Object.assign(existing, body);
      return route.fulfill({ json: { success: true, data: existing } });
    }
    const created: MockSvc = {
      id: `svc_${db.length + 1}`,
      slug: String(body.slug),
      name: String(body.name),
      category: String(body.category),
      description: String(body.description),
      durationMinutes: Number(body.durationMinutes),
      pricePaise: Number(body.pricePaise),
      ratePerMinPaise: (body.ratePerMinPaise as number | null | undefined) ?? null,
      isActive: true,
    };
    db = [created, ...db];
    return route.fulfill({ status: 201, json: { success: true, data: created } });
  });

  await page.route('**/api/v1/admin/services/*/toggle', (route) => {
    const id = route.request().url().split('/').slice(-2)[0]!;
    const found = db.find((s) => s.id === id);
    if (!found) return route.fulfill({ status: 404, json: { success: false } });
    found.isActive = !found.isActive;
    return route.fulfill({ json: { success: true, data: found } });
  });

  await page.goto(url, { waitUntil: 'domcontentloaded' });

  // Ignores stale localStorage seed and displays exact fractional INR price
  await expect(page.getByText('Kashi Rudrabhishek')).toBeVisible();
  await expect(page.getByText('STALE LOCAL SEED')).toHaveCount(0);
  await expect(page.getByText('₹2,150.75')).toBeVisible();

  // 1. Create service
  await page.getByRole('button', { name: 'New Service' }).click();
  const createModal = page.getByRole('dialog', { name: 'Create Catalog Service' });
  await createModal.getByLabel('Unique Slug (kebab-case)').fill('navagraha-hawan');
  await createModal.getByLabel('Category', { exact: true }).selectOption('POOJA');
  await createModal.getByLabel('Service Title').fill('Navagraha Shanti Hawan');
  await createModal.getByLabel('Description').fill('Nine planet peace ritual performed in Kashi.');
  await createModal.getByLabel('Duration (Minutes)').fill('90');
  await createModal.getByLabel('Total Price (INR)').fill('3100.50');
  await createModal.getByRole('button', { name: 'Save Service' }).click();
  await expect(page.getByText('Service saved to Sansthan catalog.')).toBeVisible();
  expect(postCalls[0]).toMatchObject({ slug: 'navagraha-hawan', pricePaise: 310050 });
  await expect(page.getByText('Navagraha Shanti Hawan')).toBeVisible();

  // 2. Edit price (slug locked, ConfirmDialog required, duplicate submit blocked, success after commit)
  const poojaRow = page.getByRole('row').filter({ hasText: 'Kashi Rudrabhishek' });
  await poojaRow.getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByLabel('Unique Slug (kebab-case)')).toBeDisabled();
  await expect(page.getByLabel('Total Price (INR)')).toHaveValue('2150.75');
  await page.getByLabel('Total Price (INR)').fill('2500.25');
  await page.getByRole('button', { name: 'Save Service' }).click();

  const dialog = page.getByRole('dialog', { name: 'Confirm Service Pricing Update?' });
  await expect(dialog).toContainText('₹2,150.75 → ₹2,500.25');
  const confirmBtn = dialog.getByRole('button', { name: 'Confirm Update' });
  await confirmBtn.evaluate((el) => {
    (el as HTMLElement).click();
    (el as HTMLElement).click();
  });
  await expect.poll(() => postCalls.length).toBe(2);
  await expect(confirmBtn).toBeDisabled();
  releasePending();
  await expect(page.getByText('₹2,500.25')).toBeVisible();
  expect(postCalls[1]).toMatchObject({ slug: 'kashi-rudrabhishek', pricePaise: 250025 });

  // 3. Deactivate with confirmation, persists visibly after reload, then reactivate
  await poojaRow.getByRole('button', { name: 'Disable' }).click();
  await page.getByRole('dialog', { name: 'Disable Catalog Service?' }).getByRole('button', { name: 'Disable Service' }).click();
  await expect(page.getByText('Service disabled in catalog.')).toBeVisible();

  await page.reload({ waitUntil: 'domcontentloaded' });
  const reloadedRow = page.getByRole('row').filter({ hasText: 'Kashi Rudrabhishek' });
  await expect(reloadedRow).toContainText('DISABLED');

  // Filter Disabled tab + category + search
  await page.getByRole('tab', { name: 'Disabled' }).click();
  await expect.poll(() => listUrls.some((q) => q.includes('isActive=false'))).toBe(true);
  await expect(reloadedRow).toBeVisible();
  await page.getByLabel('Filter by category').selectOption('POOJA');
  await expect.poll(() => listUrls.some((q) => q.includes('category=POOJA'))).toBe(true);
  await page.getByLabel('Search services').fill('nonexistent-xyz');
  await expect(page.getByText('No matching services found')).toBeVisible();
  await page.getByLabel('Search services').fill('');

  // Reactivate
  await page.getByRole('row').filter({ hasText: 'Kashi Rudrabhishek' }).getByRole('button', { name: 'Enable' }).click();
  await page.getByRole('dialog', { name: 'Activate Catalog Service?' }).getByRole('button', { name: 'Activate Service' }).click();
  await expect(page.getByText('Service activated in catalog.')).toBeVisible();

  expect(await page.evaluate(() => localStorage.getItem('astrodev_admin_local_logs'))).toBeNull();
});

test('unavailable live catalog shows error and retry without seed fallback', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('astrodev_admin_token', 'test-admin'));
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({ json: { success: true, data: { id: 'admin', role: 'ADMIN' } } }),
  );
  let fail = true;
  await page.route('**/api/v1/admin/services?*', (route) =>
    fail
      ? route.fulfill({ status: 503, json: { success: false } })
      : route.fulfill({
          json: {
            success: true,
            data: seedList(),
            meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
          },
        }),
  );

  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Unable to load service catalog')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Kashi Rudrabhishek')).toHaveCount(0);

  fail = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText('Kashi Rudrabhishek')).toBeVisible();
});

test('explicit preview mode stays isolated with zero live admin requests', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('astrodev_admin_preview', 'true'));
  const liveCalls: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('/api/v1/admin/services')) liveCalls.push(req.method());
  });

  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('banner').getByText('Preview Mode', { exact: true })).toBeVisible();
  const row = page.getByRole('row').filter({ hasText: '1-on-1 Live Chat Consultation' });
  await row.getByRole('button', { name: 'Disable' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Disable Service' }).click();
  await expect(row).toContainText('DISABLED');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('row').filter({ hasText: '1-on-1 Live Chat Consultation' })).toContainText('DISABLED');
  expect(liveCalls).toEqual([]);
});
