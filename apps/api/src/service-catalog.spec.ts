import 'reflect-metadata';
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ServiceCategory, UserRole } from '@astrodev/types';
import { adminServicesQuerySchema, upsertServiceSchema } from '@astrodev/validations';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response.interceptor';
import { PrismaService } from './database/prisma.service';
import { RedisService } from './database/redis.service';
import { AuthSessionValidatorService } from './modules/auth/session-security.service';

interface MockServiceRow {
  id: string;
  slug: string;
  name: string;
  category: ServiceCategory;
  description: string;
  durationMinutes: number;
  pricePaise: number;
  ratePerMinPaise: number | null;
  isActive: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

describe('Admin service catalog contract', () => {
  let app: INestApplication;
  let seq = 1;
  let rows: MockServiceRow[] = [];
  let forceDuplicateCreate = false;

  const auditCreate = vi.fn(async () => ({ id: 'audit_1' }));
  const redisDel = vi.fn(async () => undefined);

  const seedRows = (): MockServiceRow[] => [
    {
      id: 'svc_active_pooja',
      slug: 'kashi-rudrabhishek',
      name: 'Kashi Rudrabhishek',
      category: ServiceCategory.POOJA,
      description: 'Traditional Rudrabhishek ceremony in Varanasi.',
      durationMinutes: 60,
      pricePaise: 210050,
      ratePerMinPaise: null,
      isActive: true,
      deletedAt: null,
      createdAt: new Date('2026-12-03T10:00:00.000Z'),
      updatedAt: new Date('2026-12-03T10:00:00.000Z'),
    },
    {
      id: 'svc_disabled_dossier',
      slug: 'archived-dossier',
      name: 'Archived Varshaphala Dossier',
      category: ServiceCategory.DOSSIER,
      description: 'Temporarily disabled yearly Vedic dossier.',
      durationMinutes: 45,
      pricePaise: 49900,
      ratePerMinPaise: null,
      isActive: false,
      deletedAt: null,
      createdAt: new Date('2026-12-02T10:00:00.000Z'),
      updatedAt: new Date('2026-12-02T10:00:00.000Z'),
    },
    {
      id: 'svc_active_consult',
      slug: 'chat-guidance',
      name: 'Chat Guidance',
      category: ServiceCategory.CONSULTATION,
      description: '1-on-1 live chat guidance consultation.',
      durationMinutes: 15,
      pricePaise: 31500,
      ratePerMinPaise: 2100,
      isActive: true,
      deletedAt: null,
      createdAt: new Date('2026-12-02T10:00:00.000Z'),
      updatedAt: new Date('2026-12-02T10:00:00.000Z'),
    },
    {
      id: 'svc_deleted',
      slug: 'deleted-offering',
      name: 'Soft Deleted Service',
      category: ServiceCategory.TAROT,
      description: 'Should never appear in admin list or toggle.',
      durationMinutes: 20,
      pricePaise: 15000,
      ratePerMinPaise: null,
      isActive: false,
      deletedAt: new Date('2026-12-01T10:00:00.000Z'),
      createdAt: new Date('2026-12-01T10:00:00.000Z'),
      updatedAt: new Date('2026-12-01T10:00:00.000Z'),
    },
  ];

  const filterRows = (where: Record<string, unknown>) =>
    rows
      .filter((r) => {
        if ('deletedAt' in where && where.deletedAt === null && r.deletedAt !== null) return false;
        if (where.category && r.category !== where.category) return false;
        if (where.isActive !== undefined && r.isActive !== where.isActive) return false;
        if (Array.isArray(where.OR)) {
          const matched = where.OR.some((clause: Record<string, { contains?: string }>) => {
            for (const [k, v] of Object.entries(clause)) {
              const needle = v.contains?.toLowerCase() ?? '';
              const hay = String(r[k as keyof MockServiceRow] ?? '').toLowerCase();
              if (hay.includes(needle)) return true;
            }
            return false;
          });
          if (!matched) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const diff = b.createdAt.getTime() - a.createdAt.getTime();
        if (diff !== 0) return diff;
        return b.id.localeCompare(a.id);
      });

  const tx = {
    $queryRaw: vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join(' ');
      const target = String(values[0] ?? '');
      const found = sql.includes('WHERE slug =')
        ? rows.find((r) => r.slug === target)
        : rows.find((r) => r.id === target);
      return found ? [{ id: found.id }] : [];
    }),
    service: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const found = rows.find((r) => r.id === where.id);
        return found ? { ...found } : null;
      }),
      create: vi.fn(async ({ data }: { data: Omit<MockServiceRow, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> }) => {
        if (forceDuplicateCreate) {
          throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
        }
        const now = new Date('2026-12-04T10:00:00.000Z');
        const created: MockServiceRow = {
          id: `svc_new_${seq++}`,
          deletedAt: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        rows.push(created);
        return { ...created };
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<MockServiceRow> }) => {
        const idx = rows.findIndex((r) => r.id === where.id);
        const existing = rows[idx]!;
        const updated: MockServiceRow = {
          ...existing,
          ...data,
          updatedAt: new Date(existing.updatedAt.getTime() + 1000),
        };
        rows[idx] = updated;
        return { ...updated };
      }),
    },
    adminAuditLog: { create: auditCreate },
  };

  const prismaMock = {
    $transaction: (fn: (client: typeof tx) => unknown) => fn(tx),
    service: {
      findMany: vi.fn(
        async ({
          where,
          skip = 0,
          take = 20,
        }: {
          where: Record<string, unknown>;
          skip?: number;
          take?: number;
        }) => filterRows(where).slice(skip, skip + take).map((r) => ({ ...r })),
      ),
      count: vi.fn(async ({ where }: { where: Record<string, unknown> }) => filterRows(where).length),
    },
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(RedisService)
      .useValue({
        getString: vi.fn(async () => null),
        setString: vi.fn(async () => true),
        getJson: vi.fn(async () => null),
        setJson: vi.fn(async () => undefined),
        del: redisDel,
        evalScript: vi.fn(async () => ({ ok: false, error: 'disabled' })),
        checkHealth: vi.fn(async () => ({ status: 'up' })),
      })
      .overrideProvider(AuthSessionValidatorService)
      .useValue({
        registerSuspensionHandler: vi.fn(),
        accountStatusChanged: vi.fn(),
        validateAccessToken: async (sub: string) => ({
          sub,
          role:
            sub === 'admin'
              ? UserRole.ADMIN
              : sub === 'astrologer'
                ? UserRole.ASTROLOGER
                : UserRole.CUSTOMER,
        }),
      })
      .compile();

    app = mod.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1', prefix: 'api/v' });
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());
    await app.init();
  });

  beforeEach(() => {
    rows = seedRows();
    forceDuplicateCreate = false;
    auditCreate.mockClear();
    redisDel.mockClear();
    tx.service.update.mockClear();
    tx.service.create.mockClear();
  });

  afterAll(async () => {
    await app.close();
  });

  it('parses isActive=false and allows nullable ratePerMinPaise while rejecting invalid inputs', () => {
    expect(adminServicesQuerySchema.parse({ isActive: 'false', category: 'POOJA', page: '2', limit: '5' })).toEqual({
      page: 2,
      limit: 5,
      isActive: false,
      category: ServiceCategory.POOJA,
    });

    expect(
      upsertServiceSchema.parse({
        slug: 'fixed-ritual',
        name: 'Fixed Ritual',
        category: ServiceCategory.POOJA,
        description: 'Fixed price sacred Vedic ceremony.',
        durationMinutes: 60,
        pricePaise: 210050,
        ratePerMinPaise: null,
      }).ratePerMinPaise,
    ).toBeNull();

    for (const bad of [
      { slug: 'Bad Slug', name: 'Valid Name', category: 'POOJA', description: 'Valid desc', durationMinutes: 30, pricePaise: 100 },
      { slug: 'valid-slug', name: 'A', category: 'POOJA', description: 'Valid desc', durationMinutes: 30, pricePaise: 100 },
      { slug: 'valid-slug', name: 'Valid Name', category: 'INVALID', description: 'Valid desc', durationMinutes: 30, pricePaise: 100 },
      { slug: 'valid-slug', name: 'Valid Name', category: 'POOJA', description: 'Valid desc', durationMinutes: 4, pricePaise: 100 },
      { slug: 'valid-slug', name: 'Valid Name', category: 'POOJA', description: 'Valid desc', durationMinutes: 30, pricePaise: -10 },
      { slug: 'valid-slug', name: 'Valid Name', category: 'POOJA', description: 'Valid desc', durationMinutes: 30, pricePaise: 10.5 },
      { slug: 'valid-slug', name: 'Valid Name', category: 'POOJA', description: 'Valid desc', durationMinutes: 30, pricePaise: 100, isActive: true },
    ]) {
      expect(upsertServiceSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('enforces auth, RBAC, filters, search, pagination and deterministic sorting on GET /admin/services', async () => {
    await request(app.getHttpServer()).get('/api/v1/admin/services').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/admin/services')
      .auth('customer', { type: 'bearer' })
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/admin/services')
      .auth('astrologer', { type: 'bearer' })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/admin/services?isActive=maybe')
      .auth('admin', { type: 'bearer' })
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/admin/services?category=UNKNOWN')
      .auth('admin', { type: 'bearer' })
      .expect(400);

    // Default lists both active and inactive, excludes soft-deleted, sorted by createdAt DESC then id DESC
    const allRes = await request(app.getHttpServer())
      .get('/api/v1/admin/services?page=1&limit=20')
      .auth('admin', { type: 'bearer' })
      .expect(200);
    expect(allRes.body.data.map((r: MockServiceRow) => r.id)).toEqual([
      'svc_active_pooja',
      'svc_disabled_dossier',
      'svc_active_consult',
    ]);
    expect(allRes.body.meta).toEqual({ page: 1, limit: 20, total: 3, totalPages: 1 });

    const disabledRes = await request(app.getHttpServer())
      .get('/api/v1/admin/services?isActive=false')
      .auth('admin', { type: 'bearer' })
      .expect(200);
    expect(disabledRes.body.data.map((r: MockServiceRow) => r.id)).toEqual(['svc_disabled_dossier']);

    const catSearchRes = await request(app.getHttpServer())
      .get('/api/v1/admin/services?category=POOJA&search=rudra&page=1&limit=1')
      .auth('admin', { type: 'bearer' })
      .expect(200);
    expect(catSearchRes.body.data).toHaveLength(1);
    expect(catSearchRes.body.data[0].slug).toBe('kashi-rudrabhishek');
  });

  it('handles create, edit without reactivation, no-op idempotency, conflicts, and toggle', async () => {
    // 1. Create
    const created = await request(app.getHttpServer())
      .post('/api/v1/admin/services')
      .auth('admin', { type: 'bearer' })
      .send({
        slug: 'navagraha-hawan',
        name: 'Navagraha Hawan',
        category: ServiceCategory.POOJA,
        description: 'Sacred nine-planet Vedic hawan in Varanasi.',
        durationMinutes: 90,
        pricePaise: 310025,
      })
      .expect(201);
    expect(created.body.data.isActive).toBe(true);
    expect(created.body.data.pricePaise).toBe(310025);
    expect(auditCreate).toHaveBeenCalledTimes(1);
    expect(redisDel).toHaveBeenLastCalledWith('services:list:all', 'services:list:POOJA');

    // 2. Edit disabled service preserves isActive: false and invalidates both categories on move
    const edited = await request(app.getHttpServer())
      .post('/api/v1/admin/services')
      .auth('admin', { type: 'bearer' })
      .send({
        slug: 'archived-dossier',
        name: 'Archived Varshaphala Dossier v2',
        category: ServiceCategory.TAROT,
        description: 'Updated description for disabled offering.',
        durationMinutes: 45,
        pricePaise: 59900,
      })
      .expect(201);
    expect(edited.body.data.isActive).toBe(false);
    expect(redisDel).toHaveBeenLastCalledWith(
      'services:list:all',
      'services:list:DOSSIER',
      'services:list:TAROT',
    );

    // 3. Repeat identical update is idempotent (no new audit log or Redis del)
    auditCreate.mockClear();
    redisDel.mockClear();
    await request(app.getHttpServer())
      .post('/api/v1/admin/services')
      .auth('admin', { type: 'bearer' })
      .send({
        slug: 'archived-dossier',
        name: 'Archived Varshaphala Dossier v2',
        category: ServiceCategory.TAROT,
        description: 'Updated description for disabled offering.',
        durationMinutes: 45,
        pricePaise: 59900,
      })
      .expect(201);
    expect(auditCreate).not.toHaveBeenCalled();
    expect(redisDel).not.toHaveBeenCalled();

    // 4. Soft-deleted slug collision returns 409
    const delConflict = await request(app.getHttpServer())
      .post('/api/v1/admin/services')
      .auth('admin', { type: 'bearer' })
      .send({
        slug: 'deleted-offering',
        name: 'Try Resurrect',
        category: ServiceCategory.TAROT,
        description: 'Should be rejected with conflict.',
        durationMinutes: 30,
        pricePaise: 10000,
      })
      .expect(409);
    expect(delConflict.body.error.code).toBe('SERVICE_SLUG_CONFLICT');

    // 5. Concurrent duplicate insert P2002 returns 409
    forceDuplicateCreate = true;
    const raceConflict = await request(app.getHttpServer())
      .post('/api/v1/admin/services')
      .auth('admin', { type: 'bearer' })
      .send({
        slug: 'race-slug',
        name: 'Race Service',
        category: ServiceCategory.POOJA,
        description: 'Concurrent duplicate slug creation.',
        durationMinutes: 30,
        pricePaise: 10000,
      })
      .expect(409);
    expect(raceConflict.body.error.code).toBe('SERVICE_SLUG_CONFLICT');
    forceDuplicateCreate = false;

    // 6. Toggle off & on, reject missing/soft-deleted/invalid ID
    await request(app.getHttpServer())
      .patch('/api/v1/admin/services/bad!id/toggle')
      .auth('admin', { type: 'bearer' })
      .expect(400);
    await request(app.getHttpServer())
      .patch('/api/v1/admin/services/svc_deleted/toggle')
      .auth('admin', { type: 'bearer' })
      .expect(404);
    await request(app.getHttpServer())
      .patch('/api/v1/admin/services/missing_svc/toggle')
      .auth('admin', { type: 'bearer' })
      .expect(404);

    const toggledOff = await request(app.getHttpServer())
      .patch('/api/v1/admin/services/svc_active_pooja/toggle')
      .auth('admin', { type: 'bearer' })
      .expect(200);
    expect(toggledOff.body.data.isActive).toBe(false);
    expect(redisDel).toHaveBeenLastCalledWith('services:list:all', 'services:list:POOJA');

    const toggledOn = await request(app.getHttpServer())
      .patch('/api/v1/admin/services/svc_active_pooja/toggle')
      .auth('admin', { type: 'bearer' })
      .expect(200);
    expect(toggledOn.body.data.isActive).toBe(true);
  });
});
