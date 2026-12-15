import { PromoBonusType, type PublicPromoSummary, type WalletPolicySummary } from '@astrodev/types';

export interface InitiatedPaymentMetadata {
  checkoutConfig?: {
    keyId?: string;
    mode?: string;
    sandboxMode?: boolean;
    receipt?: string;
    devSignatureHint?: string;
    sampleGatewayPaymentId?: string;
  };
}

export const FALLBACK_WALLET_POLICY: WalletPolicySummary = {
  minRechargeInr: 199,
  activePromos: [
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
  ],
};

export function computePromoBonusPreviewPaise(
  amountInr: number,
  promoCode: string | undefined,
  promos: PublicPromoSummary[],
): number {
  const code = promoCode?.trim().toUpperCase();
  if (!code || !Number.isFinite(amountInr) || amountInr <= 0) return 0;
  const matched = promos.find((p) => p.code.toUpperCase() === code);
  if (!matched) return 0;

  const amountPaise = Math.floor(amountInr) * 100;
  if (amountPaise < matched.minAmountPaise) return 0;

  const bonusType = matched.bonusType ?? PromoBonusType.FLAT;
  const bonusValue = matched.bonusValue ?? 0;
  const raw =
    bonusType === PromoBonusType.FLAT
      ? bonusValue
      : Math.floor((amountPaise * bonusValue) / 100);
  if (matched.maxBonusPaise !== null && matched.maxBonusPaise !== undefined) {
    return Math.max(0, Math.min(raw, matched.maxBonusPaise));
  }
  return Math.max(0, raw);
}

export function isSandboxCheckoutOrder(metadata?: InitiatedPaymentMetadata): boolean {
  const cfg = metadata?.checkoutConfig;
  return Boolean(cfg?.sandboxMode === true || cfg?.mode === 'development');
}
