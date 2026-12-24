import { Injectable, NotFoundException } from '@nestjs/common';
import {
  AstrologerVerificationStatus,
  type AdminAstrologerUpdateRequest,
  type AstrologerProfileSummary,
} from '@astrodev/types';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';

export const PRIMARY_ASTROLOGER_SLUG = 'acharya-dev-sharma';

export const astrologerSelect = {
  id: true,
  userId: true,
  slug: true,
  displayName: true,
  title: true,
  lineage: true,
  bio: true,
  experienceYears: true,
  languages: true,
  specializations: true,
  chatRatePaisePerMin: true,
  audioRatePaisePerMin: true,
  videoRatePaisePerMin: true,
  ratingAvg: true,
  totalConsultations: true,
  isOnline: true,
  verifiedStatus: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.AstrologerSelect;

type AstrologerRow = Prisma.AstrologerGetPayload<{ select: typeof astrologerSelect }>;

const GOVERNED_FIELDS = [
  'displayName',
  'title',
  'lineage',
  'bio',
  'experienceYears',
  'languages',
  'specializations',
  'chatRatePaisePerMin',
  'audioRatePaisePerMin',
  'videoRatePaisePerMin',
  'isOnline',
  'verifiedStatus',
] as const;

type GovernedField = (typeof GOVERNED_FIELDS)[number];

export function astrologerSummary(row: AstrologerRow): AstrologerProfileSummary {
  return {
    ...row,
    verifiedStatus: row.verifiedStatus as AstrologerVerificationStatus,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function areFieldValuesEqual(before: unknown, after: unknown): boolean {
  if (Array.isArray(before) && Array.isArray(after)) {
    return before.length === after.length && before.every((item, idx) => item === after[idx]);
  }
  return before === after;
}

function diffAstrologerUpdate(
  current: AstrologerRow,
  patch: AdminAstrologerUpdateRequest,
): {
  updateData: Prisma.AstrologerUpdateInput;
  beforeDiff: Record<string, unknown>;
  afterDiff: Record<string, unknown>;
  changedFields: GovernedField[];
} {
  const updateData: Record<string, unknown> = {};
  const beforeDiff: Record<string, unknown> = {};
  const afterDiff: Record<string, unknown> = {};
  const changedFields: GovernedField[] = [];

  for (const field of GOVERNED_FIELDS) {
    const nextValue = patch[field];
    if (nextValue === undefined) continue;
    const prevValue = current[field];
    if (!areFieldValuesEqual(prevValue, nextValue)) {
      updateData[field] = nextValue;
      beforeDiff[field] = prevValue;
      afterDiff[field] = nextValue;
      changedFields.push(field);
    }
  }

  return {
    updateData: updateData as Prisma.AstrologerUpdateInput,
    beforeDiff,
    afterDiff,
    changedFields,
  };
}

@Injectable()
export class AstrologerGovernanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async updateAstrologer(
    actorId: string,
    identifier: string,
    patch: AdminAstrologerUpdateRequest,
    ipAddress: string | null,
  ): Promise<AstrologerProfileSummary> {
    const result = await this.prisma.$transaction(async (tx) => {
      // Serialize concurrent admin updates and booking FOR SHARE locks on the same row.
      const lockedRows =
        identifier === 'primary'
          ? await tx.$queryRaw<Array<{ id: string }>>`
              SELECT id FROM astrologers WHERE slug = ${PRIMARY_ASTROLOGER_SLUG} FOR UPDATE
            `
          : await tx.$queryRaw<Array<{ id: string }>>`
              SELECT id FROM astrologers
              WHERE id = ${identifier} OR slug = ${identifier}
              ORDER BY CASE WHEN id = ${identifier} THEN 0 ELSE 1 END
              LIMIT 1
              FOR UPDATE
            `;

      const lockedId = lockedRows[0]?.id;
      if (!lockedId) {
        throw new NotFoundException({
          code: 'ASTROLOGER_NOT_FOUND',
          message: 'Astrologer not found.',
        });
      }

      const current = await tx.astrologer.findUnique({
        where: { id: lockedId },
        select: astrologerSelect,
      });
      if (!current) {
        throw new NotFoundException({
          code: 'ASTROLOGER_NOT_FOUND',
          message: 'Astrologer not found.',
        });
      }

      const { updateData, beforeDiff, afterDiff, changedFields } = diffAstrologerUpdate(
        current,
        patch,
      );

      if (changedFields.length === 0) {
        return {
          astrologer: astrologerSummary(current),
          slug: current.slug,
          changed: false as const,
        };
      }

      const updated = await tx.astrologer.update({
        where: { id: lockedId },
        data: updateData,
        select: astrologerSelect,
      });

      await tx.adminAuditLog.create({
        data: {
          actorId,
          action: 'ASTROLOGER_UPDATED',
          entityType: 'ASTROLOGER',
          entityId: updated.id,
          beforeJson: beforeDiff as Prisma.InputJsonValue,
          afterJson: {
            ...afterDiff,
            changedFields,
          } as Prisma.InputJsonValue,
          ipAddress: ipAddress ?? null,
          createdAt: updated.updatedAt,
        },
      });

      return {
        astrologer: astrologerSummary(updated),
        slug: updated.slug,
        changed: true as const,
      };
    });

    if (result.changed && result.slug === PRIMARY_ASTROLOGER_SLUG) {
      await this.redis.del('astrologer:primary', 'services:list:all', 'services:list:CONSULTATION');
    }

    return result.astrologer;
  }
}
