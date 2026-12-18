import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PromoBonusType, type PublicPromoSummary } from '@astrodev/types';

type Db = Prisma.TransactionClient;

export function unavailable() {
  return new ServiceUnavailableException({
    code: 'PLATFORM_CONFIG_UNAVAILABLE',
    message: 'Platform settings are temporarily unavailable.',
  });
}

// Only initialization and configuration reads may create a missing singleton.
// Financial writes must never substitute defaults when the row cannot be read.
export async function initializeSettings(db: Db) {
  await db.platformSetting.createMany({ data: [{ id: 'global' }], skipDuplicates: true });
}

export async function readSettings(db: Db, lock = false) {
  try {
    if (lock) await db.$executeRaw`SELECT id FROM platform_settings WHERE id = 'global' FOR SHARE`;
    const settings = await db.platformSetting.findUnique({ where: { id: 'global' } });
    if (settings) return settings;
  } catch {
    throw unavailable();
  }
  throw unavailable();
}

// Call only for a NEW commitment, after checking for an owned idempotent replay.
export async function requireOpenPlatform(db: Db, lock = false, rechargeInr?: number) {
  const settings = await readSettings(db, lock);
  if (settings.maintenanceMode) {
    throw new ServiceUnavailableException({
      code: 'MAINTENANCE_MODE',
      message: 'New orders are temporarily paused for maintenance.',
    });
  }
  if (rechargeInr !== undefined && rechargeInr < settings.minRechargeInr) {
    throw new BadRequestException({
      code: 'RECHARGE_BELOW_MINIMUM',
      message: `Minimum recharge amount is ₹${settings.minRechargeInr}.`,
    });
  }
  return settings;
}

export async function publicPromotions(db: Db) {
  const rows = await db.promoCode.findMany({
    where: { isActive: true, OR: [{ validUntil: null }, { validUntil: { gt: new Date() } }] },
    orderBy: { minAmountPaise: 'asc' },
  });
  const activePromos: PublicPromoSummary[] = rows.map((p) => ({
    code: p.code,
    minAmountPaise: p.minAmountPaise,
    bonusType: p.bonusType as PromoBonusType,
    bonusValue: p.bonusValue,
    maxBonusPaise: p.maxBonusPaise,
    description: p.description,
  }));
  const expiresAt = Math.min(
    Date.now() + 60000,
    ...rows.map((p) => p.validUntil?.getTime() ?? Infinity),
  );
  return { activePromos, expiresAt };
}
