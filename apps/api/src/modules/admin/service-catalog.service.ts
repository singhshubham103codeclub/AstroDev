import { ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ServiceCategory } from '@astrodev/types';
import { normalizePagination } from '@astrodev/utils';
import type { AdminServicesQueryInput, UpsertServiceInput } from '@astrodev/validations';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';

export const serviceSelect = {
  id: true,
  slug: true,
  name: true,
  category: true,
  description: true,
  durationMinutes: true,
  pricePaise: true,
  ratePerMinPaise: true,
  isActive: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ServiceSelect;

type ServiceRow = Prisma.ServiceGetPayload<{ select: typeof serviceSelect }>;

const EDITABLE_SERVICE_FIELDS = [
  'name',
  'category',
  'description',
  'durationMinutes',
  'pricePaise',
  'ratePerMinPaise',
] as const;

type EditableServiceField = (typeof EDITABLE_SERVICE_FIELDS)[number];

export interface AdminServiceSummary {
  id: string;
  slug: string;
  name: string;
  category: ServiceCategory;
  description: string;
  durationMinutes: number;
  pricePaise: number;
  ratePerMinPaise: number | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export function serviceSummary(row: ServiceRow): AdminServiceSummary {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category as ServiceCategory,
    description: row.description,
    durationMinutes: row.durationMinutes,
    pricePaise: row.pricePaise,
    ratePerMinPaise: row.ratePerMinPaise,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

export function serviceCacheKeysForCategories(
  ...categories: Array<string | ServiceCategory | null | undefined>
): string[] {
  const keys = new Set<string>(['services:list:all']);
  for (const cat of categories) {
    if (cat) {
      keys.add(`services:list:${cat}`);
    }
  }
  return [...keys];
}

@Injectable()
export class ServiceCatalogService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  private async invalidateCatalogCaches(
    ...categories: Array<string | ServiceCategory | null | undefined>
  ): Promise<void> {
    if (!this.redis) return;
    const keys = serviceCacheKeysForCategories(...categories);
    await this.redis.del(...keys);
  }

  async listServices(query: AdminServicesQueryInput) {
    const pg = normalizePagination(query.page, query.limit);
    const where: Prisma.ServiceWhereInput = { deletedAt: null };

    if (query.category !== undefined) {
      where.category = query.category;
    }
    if (query.isActive !== undefined) {
      where.isActive = query.isActive;
    }
    if (query.search) {
      const search = query.search.trim();
      if (search.length > 0) {
        where.OR = [
          { name: { contains: search, mode: 'insensitive' } },
          { slug: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } },
        ];
      }
    }

    const [items, total] = await Promise.all([
      this.prisma.service.findMany({
        where,
        select: serviceSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: pg.skip,
        take: pg.limit,
      }),
      this.prisma.service.count({ where }),
    ]);

    return {
      items: items.map(serviceSummary),
      meta: {
        page: pg.page,
        limit: pg.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / pg.limit)),
      },
    };
  }

  async upsertService(
    actorId: string,
    body: UpsertServiceInput,
    ipAddress: string | null,
  ): Promise<AdminServiceSummary> {
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM services WHERE slug = ${body.slug} FOR UPDATE
        `;
        const lockedId = lockedRows[0]?.id;

        if (!lockedId) {
          const createData: Prisma.ServiceCreateInput = {
            slug: body.slug,
            name: body.name,
            category: body.category,
            description: body.description,
            durationMinutes: body.durationMinutes,
            pricePaise: body.pricePaise,
            ratePerMinPaise: body.ratePerMinPaise ?? null,
            isActive: true,
          };
          const created = await tx.service.create({
            data: createData,
            select: serviceSelect,
          });
          const summary = serviceSummary(created);
          const changedFields: string[] = [
            'slug',
            ...EDITABLE_SERVICE_FIELDS,
            'isActive',
          ];

          await tx.adminAuditLog.create({
            data: {
              actorId,
              action: 'SERVICE_UPSERTED',
              entityType: 'SERVICE',
              entityId: created.id,
              beforeJson: undefined,
              afterJson: {
                slug: summary.slug,
                name: summary.name,
                category: summary.category,
                description: summary.description,
                durationMinutes: summary.durationMinutes,
                pricePaise: summary.pricePaise,
                ratePerMinPaise: summary.ratePerMinPaise,
                isActive: summary.isActive,
                changedFields,
              } as Prisma.InputJsonValue,
              ipAddress: ipAddress ?? null,
              createdAt: created.updatedAt,
            },
          });

          return {
            service: summary,
            changed: true as const,
            prevCategory: null as string | null,
            nextCategory: created.category,
          };
        }

        const current = await tx.service.findUnique({
          where: { id: lockedId },
          select: serviceSelect,
        });
        if (!current) {
          throw new NotFoundException({
            code: 'SERVICE_NOT_FOUND',
            message: 'Service not found.',
          });
        }
        if (current.deletedAt !== null) {
          throw new ConflictException({
            code: 'SERVICE_SLUG_CONFLICT',
            message: 'A deleted service already uses this slug.',
          });
        }

        const updateData: Record<string, unknown> = {};
        const beforeDiff: Record<string, unknown> = {};
        const afterDiff: Record<string, unknown> = {};
        const changedFields: EditableServiceField[] = [];

        for (const field of EDITABLE_SERVICE_FIELDS) {
          const nextValue = body[field];
          if (nextValue === undefined) continue;
          const prevValue = current[field];
          if (prevValue !== nextValue) {
            updateData[field] = nextValue;
            beforeDiff[field] = prevValue;
            afterDiff[field] = nextValue;
            changedFields.push(field);
          }
        }

        if (changedFields.length === 0) {
          return {
            service: serviceSummary(current),
            changed: false as const,
            prevCategory: current.category,
            nextCategory: current.category,
          };
        }

        // Preserve existing isActive flag and deletedAt during edits (never auto-reactivate).
        const updated = await tx.service.update({
          where: { id: current.id },
          data: updateData as Prisma.ServiceUpdateInput,
          select: serviceSelect,
        });

        await tx.adminAuditLog.create({
          data: {
            actorId,
            action: 'SERVICE_UPSERTED',
            entityType: 'SERVICE',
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
          service: serviceSummary(updated),
          changed: true as const,
          prevCategory: current.category,
          nextCategory: updated.category,
        };
      });

      if (result.changed) {
        await this.invalidateCatalogCaches(result.prevCategory, result.nextCategory);
      }

      return result.service;
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw new ConflictException({
          code: 'SERVICE_SLUG_CONFLICT',
          message: 'A service with this slug already exists. Please retry or choose another slug.',
        });
      }
      throw err;
    }
  }

  async toggleService(
    actorId: string,
    id: string,
    ipAddress: string | null,
  ): Promise<AdminServiceSummary> {
    const result = await this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM services WHERE id = ${id} FOR UPDATE
      `;
      const lockedId = lockedRows[0]?.id;
      if (!lockedId) {
        throw new NotFoundException({
          code: 'SERVICE_NOT_FOUND',
          message: 'Service not found.',
        });
      }

      const current = await tx.service.findUnique({
        where: { id: lockedId },
        select: serviceSelect,
      });
      if (!current || current.deletedAt !== null) {
        throw new NotFoundException({
          code: 'SERVICE_NOT_FOUND',
          message: 'Service not found.',
        });
      }

      const nextActive = !current.isActive;
      const updated = await tx.service.update({
        where: { id: current.id },
        data: { isActive: nextActive },
        select: serviceSelect,
      });

      await tx.adminAuditLog.create({
        data: {
          actorId,
          action: 'SERVICE_TOGGLED',
          entityType: 'SERVICE',
          entityId: updated.id,
          beforeJson: { isActive: current.isActive },
          afterJson: { isActive: updated.isActive, changedFields: ['isActive'] },
          ipAddress: ipAddress ?? null,
          createdAt: updated.updatedAt,
        },
      });

      return {
        service: serviceSummary(updated),
        category: updated.category,
      };
    });

    await this.invalidateCatalogCaches(result.category);
    return result.service;
  }
}
