import { test, expect } from '@playwright/test';

test.describe('AstroDev Customer Sanctuary Smoke Tests', () => {
  test('landing page renders Acharya hero and primary CTAs', async ({ page }) => {
    await page.route('**/api/v1/platform/config', (route) => route.fulfill({
      json: { success: true, data: { maintenanceMode: false, maintenanceBanner: '',
        freeTrialEnabled: true, minRechargeInr: 199, activePromos: [], rechargePacks: [] } },
    }));
    await page.goto('/');
    await expect(page.getByText('Acharya Dev Sharma is Online Now')).toBeVisible();
    await expect(page.getByRole('link', { name: /Start Free Consultation/i })).toBeVisible();
  });

  test('free kundli page computes chart coordinates', async ({ page }) => {
    await page.goto('/free-kundli');
    await expect(page.getByRole('heading', { name: 'Get Your Free Kundli' })).toBeVisible();
    await page.getByRole('button', { name: 'Calculate Kundli' }).click();
    await expect(page.getByText('Lagna Kundli')).toBeVisible();
  });

  test('panchang and kundli matching pages render', async ({ page }) => {
    await page.goto('/panchang');
    await expect(page.getByText('Daily Panchang Elements')).toBeVisible();

    await page.goto('/kundli-matching');
    await expect(page.getByText('Ashtakoot 8-Row Breakdown')).toBeVisible();
  });
});
