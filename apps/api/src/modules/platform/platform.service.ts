import { ConflictException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Prisma, type PlatformSetting } from '@prisma/client';
import {
  PromoBonusType,
  type PlatformConfigResponse,
  type PatchPlatformSettingsRequest,
} from '@astrodev/types';
import { z } from 'zod';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';
import { initializeSettings, publicPromotions, readSettings, unavailable } from './policy';

export const CONFIG_KEY = 'platform:config';
// There is no unconditional pack bonus. The gateway applies a validated promo separately.
const rechargePacks = [
  { amountInr: 199, tag: '10 mins chat', featured: false, bonusPaise: 0 },
  { amountInr: 499, tag: 'Most Popular', featured: true, bonusPaise: 0 },
  { amountInr: 999, tag: 'Extended reading', featured: false, bonusPaise: 0 },
  { amountInr: 1999, tag: 'Anushthan Ready', featured: false, bonusPaise: 0 },
  { amountInr: 4999, tag: 'Annual Sankalp', featured: false, bonusPaise: 0 },
];

const cacheSchema = z.object({
  version: z.string(),
  expiresAt: z.number(),
  activePromos: z.array(
    z.object({
      code: z.string(),
      minAmountPaise: z.number(),
      bonusType: z.nativeEnum(PromoBonusType),
      bonusValue: z.number(),
      maxBonusPaise: z.number().nullable(),
      description: z.string().nullable(),
    }),
  ),
});

function snapshot(row: PlatformSetting): Prisma.InputJsonObject {
  return { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}

@Injectable()
export class PlatformService implements OnModuleInit {
  constructor(
    private readonly db: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async onModuleInit() {
    if (process.env.SKIP_DB_CONNECT === 'true') return;
    try {
      await initializeSettings(this.db);
    } catch {
      new Logger(PlatformService.name).warn(
        'Settings initialization deferred until database recovery.',
      );
    }
  }

  async getSettings() {
    try {
      const existing = await this.db.platformSetting.findUnique({ where: { id: 'global' } });
      if (existing) return existing;
      await initializeSettings(this.db);
      return await readSettings(this.db);
    } catch {
      throw unavailable();
    }
  }

  async publicConfig(): Promise<PlatformConfigResponse> {
    // PostgreSQL validates every hit, including a late cache fill after a concurrent PATCH.
    const [row, raw] = await Promise.all([this.getSettings(), this.redis.getJson(CONFIG_KEY)]);
    const { maintenanceMode, maintenanceBanner, minRechargeInr, freeTrialEnabled } = row;
    const version = row.updatedAt.toISOString();
    const cached = cacheSchema.safeParse(raw);
    let promos;
    if (cached.success && cached.data.version === version && cached.data.expiresAt > Date.now()) {
      promos = cached.data;
    } else {
      promos = await publicPromotions(this.db);
      const ttl = Math.floor((promos.expiresAt - Date.now()) / 1000);
      if (ttl > 0)
        await this.redis.setJson(
          CONFIG_KEY,
          {
            version,
            ...promos,
            maintenanceMode,
            maintenanceBanner,
            minRechargeInr,
            freeTrialEnabled,
            rechargePacks,
          },
          ttl,
        );
    }
    return {
      maintenanceMode,
      maintenanceBanner,
      minRechargeInr,
      freeTrialEnabled,
      rechargePacks,
      activePromos: promos.activePromos,
    };
  }

  async update(actorId: string, { expectedUpdatedAt, ...changes }: PatchPlatformSettingsRequest) {
    const result = await this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM platform_settings WHERE id = 'global' FOR UPDATE`;
      const before = await readSettings(tx);
      const fields = Object.keys(changes) as (keyof typeof changes)[];
      if (fields.every((key) => before[key] === changes[key])) return before;
      if (before.updatedAt.getTime() !== Date.parse(expectedUpdatedAt)) {
        throw new ConflictException({
          code: 'SETTINGS_CONFLICT',
          message: 'Settings changed. Reload before saving.',
        });
      }
      const after = await tx.platformSetting.update({
        where: { id: 'global' },
        data: {
          ...changes,
          updatedBy: actorId,
          updatedAt: new Date(Math.max(Date.now(), before.updatedAt.getTime() + 1)),
        },
      });
      await tx.adminAuditLog.create({
        data: {
          actorId,
          action: 'PLATFORM_SETTINGS_UPDATED',
          entityType: 'SETTINGS',
          entityId: 'global',
          beforeJson: snapshot(before),
          afterJson: snapshot(after),
        },
      });
      return after;
    });
    await this.redis.del(CONFIG_KEY);
    return result;
  }
}
