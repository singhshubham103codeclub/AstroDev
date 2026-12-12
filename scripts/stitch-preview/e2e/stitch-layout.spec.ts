import { expect, test, type Page } from '@playwright/test';

const RESPONSIVE_VIEWPORTS = [375, 390, 768, 1024, 1280, 1440, 1649, 1920] as const;
const DESKTOP_CENTERED_VIEWPORTS = [1280, 1440, 1649, 1920] as const;

async function assertNoHorizontalOverflow(page: Page, viewportWidth: number) {
  const metrics = await page.evaluate(() => ({
    htmlScrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    htmlWidth: Math.round(document.documentElement.getBoundingClientRect().width),
    htmlOverflow: getComputedStyle(document.documentElement).overflow,
  }));

  expect(metrics.htmlOverflow).not.toBe('hidden');
  expect(metrics.htmlWidth).toBe(viewportWidth);
  expect(metrics.htmlScrollWidth).toBeLessThanOrEqual(viewportWidth);
  expect(metrics.bodyScrollWidth).toBeLessThanOrEqual(viewportWidth);
}

async function assertHeaderClearance(page: Page) {
  const clearance = await page.evaluate(() => {
    const fixedBar = document.querySelector('body > div.fixed');
    const container = document.querySelector('body > main .mx-auto');
    if (!fixedBar || !container) return null;
    return {
      fixedBottom: fixedBar.getBoundingClientRect().bottom,
      containerTop: container.getBoundingClientRect().top,
    };
  });
  expect(clearance).not.toBeNull();
  if (clearance) {
    expect(clearance.containerTop).toBeGreaterThanOrEqual(clearance.fixedBottom);
  }
}

test.describe('Stitch Preview Layout & Responsive Alignment', () => {
  test.describe('/book/ consultation layout', () => {
    for (const width of RESPONSIVE_VIEWPORTS) {
      test(`renders centered and unclipped at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 960 });
        const response = await page.goto('/book/', { waitUntil: 'networkidle' });
        expect(response?.status()).toBe(200);

        await assertNoHorizontalOverflow(page, width);
        await assertHeaderClearance(page);

        const main = page.locator('body > main').first();
        await expect(main).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Book Your Consultation' })).toBeVisible();

        const container = page.locator('body > main .max-w-\\[1280px\\]').first();
        const containerBox = await container.boundingBox();
        expect(containerBox).not.toBeNull();
        if (containerBox) {
          expect(containerBox.width).toBeLessThanOrEqual(1280);
          if (width >= 1280) {
            expect(Math.round(containerBox.width)).toBe(1280);
            const left = containerBox.x;
            const right = width - (containerBox.x + containerBox.width);
            expect(Math.abs(left - right)).toBeLessThanOrEqual(8);
          }
        }

        const progressBox = await page.locator('nav[aria-label="Booking Progress"]').boundingBox();
        const formBox = await page.locator('#service-format-selection').boundingBox();
        const summaryBox = await page.locator('body > main aside').boundingBox();
        expect(progressBox).not.toBeNull();
        expect(formBox).not.toBeNull();
        expect(summaryBox).not.toBeNull();

        if (progressBox && containerBox) {
          expect(
            Math.abs(
              progressBox.x -
                containerBox.x -
                (containerBox.x + containerBox.width - (progressBox.x + progressBox.width)),
            ),
          ).toBeLessThanOrEqual(8);
        }

        if (formBox && summaryBox) {
          if (width >= 1024) {
            expect(summaryBox.x).toBeGreaterThan(formBox.x + formBox.width);
          } else {
            expect(summaryBox.y).toBeGreaterThan(formBox.y + formBox.height);
          }
        }

        // Verify consultation format cards and radio/price controls stay inside viewport on mobile
        const formatCards = page.locator('#service-format-selection fieldset label');
        await expect(formatCards).toHaveCount(3);
        for (let i = 0; i < 3; i++) {
          const card = formatCards.nth(i);
          await expect(card).toBeVisible();
          const cardBox = await card.boundingBox();
          const radioBox = await card.locator('input[type="radio"]').boundingBox();
          expect(cardBox).not.toBeNull();
          expect(radioBox).not.toBeNull();
          if (cardBox && radioBox) {
            expect(cardBox.x).toBeGreaterThanOrEqual(0);
            expect(cardBox.x + cardBox.width).toBeLessThanOrEqual(width + 1);
            expect(radioBox.x + radioBox.width).toBeLessThanOrEqual(cardBox.x + cardBox.width + 1);
          }
        }

        const headerCta = page.locator('header a', { hasText: 'First Chat FREE' }).first();
        await expect(headerCta).toBeVisible();
        const headerCtaBox = await headerCta.boundingBox();
        expect(headerCtaBox).not.toBeNull();
        if (headerCtaBox) {
          expect(headerCtaBox.x + headerCtaBox.width).toBeLessThanOrEqual(width + 1);
        }

        const payBtn = page.getByRole('button', { name: /Pay ₹210 & Start Consultation/i });
        const startChatBtn = page.getByRole('button', { name: /Start Chat Now/i });
        await expect(payBtn).toBeVisible();
        await expect(startChatBtn).toBeVisible();
        const payBox = await payBtn.boundingBox();
        const chatBox = await startChatBtn.boundingBox();
        if (payBox && chatBox) {
          expect(payBox.x + payBox.width).toBeLessThanOrEqual(width + 1);
          expect(chatBox.x + chatBox.width).toBeLessThanOrEqual(width + 1);
        }
      });
    }
  });

  test.describe('/astrologer/ profile layout', () => {
    for (const width of RESPONSIVE_VIEWPORTS) {
      test(`renders centered and unclipped at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 960 });
        const response = await page.goto('/astrologer/', { waitUntil: 'networkidle' });
        expect(response?.status()).toBe(200);

        await assertNoHorizontalOverflow(page, width);
        await assertHeaderClearance(page);

        const main = page.locator('body > main').first();
        await expect(main).toBeVisible();
        await expect(
          page.getByRole('heading', { name: 'Talk to Acharya Dev Sharma' }),
        ).toBeVisible();

        const container = page.locator('body > main .max-w-\\[1240px\\]').first();
        const containerBox = await container.boundingBox();
        expect(containerBox).not.toBeNull();
        if (containerBox) {
          expect(containerBox.width).toBeLessThanOrEqual(1240);
          if (width >= 1280) {
            expect(Math.round(containerBox.width)).toBe(1240);
            const left = containerBox.x;
            const right = width - (containerBox.x + containerBox.width);
            expect(Math.abs(left - right)).toBeLessThanOrEqual(8);
          }
        }

        const hero = container.locator('> section').nth(0);
        const profileCard = container.locator('> section').nth(1);
        const formatsSection = container.locator('> section').nth(2);

        await expect(hero).toBeVisible();
        await expect(profileCard).toBeVisible();
        await expect(formatsSection).toBeVisible();

        const heroBox = await hero.boundingBox();
        const cardBox = await profileCard.boundingBox();
        const formatsBox = await formatsSection.boundingBox();
        expect(heroBox).not.toBeNull();
        expect(cardBox).not.toBeNull();
        expect(formatsBox).not.toBeNull();

        if (heroBox && cardBox && formatsBox) {
          expect(Math.round(heroBox.width)).toBe(Math.round(cardBox.width));
          expect(Math.round(cardBox.width)).toBe(Math.round(formatsBox.width));
          const left = cardBox.x;
          const right = width - (cardBox.x + cardBox.width);
          expect(Math.abs(left - right)).toBeLessThanOrEqual(8);
        }

        // Verify featured astrologer card contents and action buttons
        await expect(profileCard.locator('img[alt="Acharya Dev Sharma"]')).toBeVisible();
        await expect(profileCard.getByText('15+ Yrs Experience')).toBeVisible();
        await expect(profileCard.getByText('₹21', { exact: true })).toBeVisible();
        await expect(profileCard.getByText('₹31', { exact: true })).toBeVisible();
        await expect(profileCard.getByText('₹41', { exact: true })).toBeVisible();

        for (const pattern of [/Chat Now \(Free\)/i, /Call Now @ ₹31/i, /Book Video Slot/i]) {
          const actionBtn = profileCard.getByRole('button', { name: pattern });
          await expect(actionBtn).toBeVisible();
          const btnBox = await actionBtn.boundingBox();
          expect(btnBox).not.toBeNull();
          if (btnBox) {
            expect(btnBox.x).toBeGreaterThanOrEqual(0);
            expect(btnBox.x + btnBox.width).toBeLessThanOrEqual(width + 1);
          }
        }
      });
    }
  });

  test.describe('Other Stitch routes remain centered without regression', () => {
    const routes = [
      '/',
      '/services/',
      '/horoscope/',
      '/panchang/',
      '/free-kundli/',
      '/wallet/',
      '/reviews/',
      '/login/',
      '/dashboard/',
      '/about/',
    ];

    for (const route of routes) {
      test(`${route} returns 200 and renders cleanly at 1649px`, async ({ page }) => {
        await page.setViewportSize({ width: 1649, height: 960 });
        const response = await page.goto(route, { waitUntil: 'networkidle' });
        expect(response?.status()).toBe(200);
        await assertNoHorizontalOverflow(page, 1649);
        await expect(page.locator('main').first()).toBeVisible();
      });
    }

    for (const width of DESKTOP_CENTERED_VIEWPORTS) {
      test(`/about/ matches centered /astrologer/ layout at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 960 });
        const response = await page.goto('/about/', { waitUntil: 'networkidle' });
        expect(response?.status()).toBe(200);
        await assertNoHorizontalOverflow(page, width);
        const box = await page.locator('body > main .max-w-\\[1240px\\]').first().boundingBox();
        expect(box).not.toBeNull();
        if (box) {
          expect(Math.round(box.width)).toBe(1240);
          const left = box.x;
          const right = width - (box.x + box.width);
          expect(Math.abs(left - right)).toBeLessThanOrEqual(8);
        }
      });
    }
  });
});
