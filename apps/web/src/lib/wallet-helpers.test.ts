import { describe, expect, it } from 'vitest';
import { PromoBonusType } from '@astrodev/types';
import { FALLBACK_SERVICES } from '@/services/astrology.service';
import { computePromoBonusPreviewPaise, isSandboxCheckoutOrder } from './wallet-helpers';

describe('Wallet & Pooja Frontend Helpers (Phase 2B.2)', () => {
  it('computes dynamic promo bonus previews matching DB promo rules', () => {
    const promos = [
      {
        code: 'WELCOME100',
        minAmountPaise: 20000,
        bonusType: PromoBonusType.PERCENT,
        bonusValue: 100,
        maxBonusPaise: 20000,
        description: '100% Extra Credits up to ₹200',
      },
      {
        code: 'VEDIC150',
        minAmountPaise: 49900,
        bonusType: PromoBonusType.FLAT,
        bonusValue: 15000,
        maxBonusPaise: 15000,
        description: 'Flat +₹150 on ₹499+',
      },
    ];

    expect(computePromoBonusPreviewPaise(499, 'VEDIC150', promos)).toBe(15000);
    expect(computePromoBonusPreviewPaise(300, 'VEDIC150', promos)).toBe(0);
    expect(computePromoBonusPreviewPaise(200, 'welcome100', promos)).toBe(20000);
    expect(computePromoBonusPreviewPaise(1000, 'WELCOME100', promos)).toBe(20000);
    expect(
      computePromoBonusPreviewPaise(500, 'PCT10', [
        {
          code: 'PCT10',
          minAmountPaise: 20000,
          bonusType: PromoBonusType.PERCENT,
          bonusValue: 10,
          maxBonusPaise: 10000,
          description: '10% up to ₹100',
        },
      ]),
    ).toBe(5000);
    expect(computePromoBonusPreviewPaise(499, 'UNKNOWN', promos)).toBe(0);
  });

  it('distinguishes sandbox orders from real Razorpay checkout orders and matches Pooja catalog pricing', () => {
    expect(
      isSandboxCheckoutOrder({ checkoutConfig: { sandboxMode: true, mode: 'development' } }),
    ).toBe(true);
    expect(
      isSandboxCheckoutOrder({
        checkoutConfig: { keyId: 'rzp_live_123', sandboxMode: false, mode: 'real' },
      }),
    ).toBe(false);

    const navagraha = FALLBACK_SERVICES.find((s) => s.slug === 'navagraha-shanti-pooja');
    expect(navagraha?.pricePaise).toBe(310000);
  });
});
