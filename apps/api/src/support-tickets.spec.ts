import 'reflect-metadata';
import { INestApplication, VersioningType } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { TicketStatus, UserRole } from '@astrodev/types';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response.interceptor';
import { SupportService } from './modules/support/support.service';
import { getJwtAccessSecret } from './config/env';
import { PrismaService } from './database/prisma.service';
import { RedisService } from './database/redis.service';

function createSupportSimInfra() {
  const roles = new Map([
    ['CUSTOMER', { id: 'role_cust', code: UserRole.CUSTOMER, name: 'Customer' }],
    ['ASTROLOGER', { id: 'role_ast', code: UserRole.ASTROLOGER, name: 'Astrologer' }],
    ['ADMIN', { id: 'role_admin', code: UserRole.ADMIN, name: 'Administrator' }],
  ]);

  const users = new Map<string, any>();
  const userSessions = new Map<string, any>();
  const bookings = new Map<string, any>();
  const poojaOrders = new Map<string, any>();
  const supportTickets = new Map<string, any>();
  const adminAuditLogs: any[] = [];
  const notifications: any[] = [];
  const kvStore = new Map<string, { value: string; expiresAtMs: number }>();

  let seq = 0;
  let clockOffsetMs = 0;
  const nextId = (prefix: string) => `${prefix}_${++seq}`;
  let simulateConcurrentCasLoss = false;

  const findRoleById = (roleId: string) =>
    [...roles.values()].find((r) => r.id === roleId) ?? {
      id: roleId,
      code: UserRole.CUSTOMER,
      name: 'Customer',
    };

  const matchContains = (haystack: unknown, needle: string) =>
    typeof haystack === 'string' && haystack.toLowerCase().includes(needle.toLowerCase());

  const matchesWhere = (row: any, where: any): boolean => {
    if (!where) return true;
    if (where.userId !== undefined && row.userId !== where.userId) return false;
    if (where.status !== undefined && row.status !== where.status) return false;
    if (where.category?.equals !== undefined) {
      if ((row.category ?? '').toLowerCase() !== String(where.category.equals).toLowerCase()) {
        return false;
      }
    }
    if (Array.isArray(where.OR)) {
      const linkedUser = row.userId ? users.get(row.userId) : null;
      const matched = where.OR.some((clause: any) => {
        if (clause.ticketCode?.contains) return matchContains(row.ticketCode, clause.ticketCode.contains);
        if (clause.category?.contains) return matchContains(row.category, clause.category.contains);
        if (clause.fullName?.contains) return matchContains(row.fullName, clause.fullName.contains);
        if (clause.mobile?.contains) return matchContains(row.mobile, clause.mobile.contains);
        if (clause.bookingRef?.contains) return matchContains(row.bookingRef, clause.bookingRef.contains);
        if (clause.user?.is?.email?.contains) return matchContains(linkedUser?.email, clause.user.is.email.contains);
        if (clause.user?.is?.fullName?.contains) {
          return matchContains(linkedUser?.fullName, clause.user.is.fullName.contains);
        }
        return false;
      });
      if (!matched) return false;
    }
    return true;
  };

  const client: any = {
    $transaction: async <T>(fn: (tx: any) => Promise<T>): Promise<T> => fn(client),
    userSession: {
      findUnique: async ({ where }: any) => {
        const s = userSessions.get(where.id);
        if (!s) return null;
        const u = users.get(s.userId);
        return {
          ...s,
          user: u ? { ...u, role: findRoleById(u.roleId) } : null,
        };
      },
    },
    user: {
      findUnique: async ({ where }: any) => users.get(where.id) ?? null,
    },
    booking: {
      findFirst: async ({ where }: any) => {
        for (const b of bookings.values()) {
          if (where.deletedAt === null && b.deletedAt !== null) continue;
          if (where.OR?.some((c: any) => (c.id && b.id === c.id) || (c.bookingCode && b.bookingCode === c.bookingCode))) {
            return { ...b };
          }
        }
        return null;
      },
    },
    poojaOrder: {
      findFirst: async ({ where }: any) => {
        for (const p of poojaOrders.values()) {
          if (where.OR?.some((c: any) => (c.id && p.id === c.id) || (c.orderCode && p.orderCode === c.orderCode))) {
            return { ...p };
          }
        }
        return null;
      },
    },
    supportTicket: {
      create: async ({ data }: any) => {
        if ([...supportTickets.values()].some((t) => t.ticketCode === data.ticketCode)) {
          throw Object.assign(new Error('Duplicate ticketCode'), { code: 'P2002' });
        }
        const now = new Date(Date.now() + clockOffsetMs);
        clockOffsetMs += 5;
        const rec = {
          id: nextId('tkt'),
          adminReply: null,
          resolvedBy: null,
          resolvedAt: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        supportTickets.set(rec.id, rec);
        return { ...rec };
      },
      findUnique: async ({ where, include }: any) => {
        const row = supportTickets.get(where.id);
        if (!row) return null;
        return {
          ...row,
          ...(include?.user && row.userId ? { user: users.get(row.userId) ?? null } : { user: null }),
        };
      },
      findUniqueOrThrow: async ({ where, include }: any) => {
        const row = supportTickets.get(where.id);
        if (!row) throw new Error('Ticket not found');
        return {
          ...row,
          ...(include?.user && row.userId ? { user: users.get(row.userId) ?? null } : { user: null }),
        };
      },
      findMany: async ({ where, include, skip = 0, take = 20 }: any) => {
        const filtered = [...supportTickets.values()]
          .filter((row) => matchesWhere(row, where))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return filtered.slice(skip, skip + take).map((row) => ({
          ...row,
          ...(include?.user ? { user: row.userId ? (users.get(row.userId) ?? null) : null } : {}),
        }));
      },
      count: async ({ where }: any) =>
        [...supportTickets.values()].filter((row) => matchesWhere(row, where)).length,
      updateMany: async ({ where, data }: any) => {
        if (simulateConcurrentCasLoss) {
          simulateConcurrentCasLoss = false;
          const t = supportTickets.get(where.id);
          if (t) {
            t.status = TicketStatus.IN_PROGRESS;
            t.adminReply = 'Claimed by concurrent admin';
            t.updatedAt = new Date(t.updatedAt.getTime() + 100);
          }
          return { count: 0 };
        }
        const t = supportTickets.get(where.id);
        if (!t) return { count: 0 };
        if (where.status && t.status !== where.status) return { count: 0 };
        if (where.updatedAt && t.updatedAt.getTime() !== where.updatedAt.getTime()) return { count: 0 };
        Object.assign(t, data, { updatedAt: new Date(Date.now() + clockOffsetMs) });
        clockOffsetMs += 5;
        return { count: 1 };
      },
    },
    adminAuditLog: {
      create: async ({ data }: any) => {
        const rec = { id: nextId('audit'), createdAt: new Date(), ...data };
        adminAuditLogs.push(rec);
        return rec;
      },
    },
    notification: {
      create: async ({ data }: any) => {
        const rec = { id: nextId('notif'), createdAt: new Date(), readAt: null, ...data };
        notifications.push(rec);
        return rec;
      },
    },
  };

  const redisMock: any = {
    isAvailable: () => true,
    getString: async (key: string) => {
      const entry = kvStore.get(key);
      if (!entry || entry.expiresAtMs <= Date.now()) {
        kvStore.delete(key);
        return null;
      }
      return entry.value;
    },
    setString: async (key: string, val: string, ttlSec = 60) => {
      kvStore.set(key, { value: val, expiresAtMs: Date.now() + ttlSec * 1000 });
    },
    del: async (key: string) => {
      kvStore.delete(key);
    },
    incrWithTtl: async () => 1,
    tryAcquireLock: async () => 'acquired',
    releaseLock: async () => undefined,
  };

  function seedScenario() {
    users.clear();
    userSessions.clear();
    bookings.clear();
    poojaOrders.clear();
    supportTickets.clear();
    adminAuditLogs.length = 0;
    notifications.length = 0;
    kvStore.clear();
    clockOffsetMs = 0;
    simulateConcurrentCasLoss = false;

    users.set('cust_1', {
      id: 'cust_1',
      roleId: 'role_cust',
      fullName: 'Rahul Verma',
      email: 'rahul@astrodev.in',
      phone: '+919876543210',
      isActive: true,
      deletedAt: null,
    });
    users.set('cust_2', {
      id: 'cust_2',
      roleId: 'role_cust',
      fullName: 'Priya Sharma',
      email: 'priya@astrodev.in',
      phone: '+919876543299',
      isActive: true,
      deletedAt: null,
    });
    users.set('astro_1', {
      id: 'astro_1',
      roleId: 'role_ast',
      fullName: 'Acharya Dev',
      email: 'acharya@astrodev.in',
      phone: '+919876500001',
      isActive: true,
      deletedAt: null,
    });
    users.set('admin_1', {
      id: 'admin_1',
      roleId: 'role_admin',
      fullName: 'Sansthan Admin',
      email: 'admin@astrodev.in',
      phone: '+919876599999',
      isActive: true,
      deletedAt: null,
    });

    for (const [sid, uid] of [
      ['sess_cust_1', 'cust_1'],
      ['sess_cust_2', 'cust_2'],
      ['sess_astro_1', 'astro_1'],
      ['sess_admin_1', 'admin_1'],
    ] as const) {
      userSessions.set(sid, {
        id: sid,
        userId: uid,
        expiresAt: new Date(Date.now() + 3600_000),
        revokedAt: null,
      });
    }

    bookings.set('bk_cust_1', {
      id: 'bk_cust_1',
      bookingCode: 'AST-2026-1001',
      userId: 'cust_1',
      deletedAt: null,
    });
    bookings.set('bk_cust_2', {
      id: 'bk_cust_2',
      bookingCode: 'AST-2026-2002',
      userId: 'cust_2',
      deletedAt: null,
    });
  }

  return {
    client,
    redisMock,
    supportTickets,
    adminAuditLogs,
    notifications,
    setConcurrentCasLoss: (flag: boolean) => {
      simulateConcurrentCasLoss = flag;
    },
    seedScenario,
  };
}

describe('Phase 2C.1 Customer Support Tickets & Admin Support Desk Suite', () => {
  const infra = createSupportSimInfra();
  let app: INestApplication;
  let jwtService: JwtService;

  let cust1Token = '';
  let cust2Token = '';
  let astroToken = '';
  let adminToken = '';

  beforeAll(async () => {
    process.env.SKIP_DB_CONNECT = 'true';
    process.env.SKIP_REDIS_CONNECT = 'true';

    const modRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(infra.client)
      .overrideProvider(RedisService)
      .useValue(infra.redisMock)
      .compile();

    app = modRef.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1', prefix: 'api/v' });
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());
    await app.init();

    jwtService = app.get(JwtService);
    const sign = (sub: string, role: UserRole, sessionId: string) =>
      jwtService.signAsync({ sub, role, sessionId }, { secret: getJwtAccessSecret() });

    cust1Token = await sign('cust_1', UserRole.CUSTOMER, 'sess_cust_1');
    cust2Token = await sign('cust_2', UserRole.CUSTOMER, 'sess_cust_2');
    astroToken = await sign('astro_1', UserRole.ASTROLOGER, 'sess_astro_1');
    adminToken = await sign('admin_1', UserRole.ADMIN, 'sess_admin_1');
  });

  beforeEach(() => {
    infra.seedScenario();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires customer authentication, validates & sanitizes payloads, and prevents cross-customer booking association', async () => {
    // Missing authentication rejected with 401 on POST and GET
    await request(app.getHttpServer())
      .post('/api/v1/support/tickets')
      .send({
        fullName: 'Guest',
        mobile: '+919876543210',
        category: 'Wallet & Refunds',
        message: 'Unauthenticated attempt',
      })
      .expect(401);

    await request(app.getHttpServer()).get('/api/v1/support/tickets').expect(401);

    // Invalid payload, unknown userId field, and HTML/script-only content rejected
    await request(app.getHttpServer())
      .post('/api/v1/support/tickets')
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({
        fullName: 'Rahul Verma',
        mobile: 'bad-phone',
        category: 'Wallet & Refunds',
        message: 'short',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/support/tickets')
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({
        userId: 'cust_2',
        fullName: 'Rahul Verma',
        mobile: '+919876543210',
        category: 'Wallet & Refunds',
        message: 'Attempted userId override must be rejected.',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/support/tickets')
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({
        fullName: 'Rahul Verma',
        mobile: '+919876543210',
        category: 'Wallet & Refunds',
        message: '<script>alert(1)</script>',
      })
      .expect(400);

    // Foreign bookingRef rejected with 403; nonexistent bookingRef rejected with 404
    const foreignBookingRes = await request(app.getHttpServer())
      .post('/api/v1/support/tickets')
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({
        fullName: 'Rahul Verma',
        mobile: '+919876543210',
        category: 'Booking & Slots',
        bookingRef: 'AST-2026-2002',
        message: 'Checking another customer booking reference.',
      })
      .expect(403);
    expect(foreignBookingRes.body.error.code).toBe('BOOKING_FORBIDDEN');

    await request(app.getHttpServer())
      .post('/api/v1/support/tickets')
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({
        fullName: 'Rahul Verma',
        mobile: '+919876543210',
        category: 'Booking & Slots',
        bookingRef: 'AST-UNKNOWN-999',
        message: 'Checking unrecognized booking reference.',
      })
      .expect(404);

    // Valid ticket with owned booking links bookingId cleanly & strips HTML tags
    const createdRes = await request(app.getHttpServer())
      .post('/api/v1/support/tickets')
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({
        fullName: 'Rahul Verma',
        mobile: '+919876543210',
        category: 'Booking & Slots',
        bookingRef: 'AST-2026-1001',
        message: 'Need <b>help</b> rescheduling tomorrow afternoon slot.',
      })
      .expect(201);

    expect(createdRes.body.data.ticketCode).toMatch(/^TKT-\d{4}-[A-F0-9]{8}$/);
    expect(createdRes.body.data.userId).toBe('cust_1');
    expect(createdRes.body.data.bookingId).toBe('bk_cust_1');
    expect(createdRes.body.data.bookingRef).toBe('AST-2026-1001');
    expect(createdRes.body.data.message).toBe('Need help rescheduling tomorrow afternoon slot.');
    expect(createdRes.body.data.status).toBe(TicketStatus.OPEN);
    expect(createdRes.body.data.resolvedBy).toBeNull();
  });

  it('enforces cross-customer ticket isolation, descending ordering, and pagination on GET /support/tickets', async () => {
    const t1 = await request(app.getHttpServer())
      .post('/api/v1/support/tickets')
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({
        fullName: 'Rahul Verma',
        mobile: '+919876543210',
        category: 'Wallet & Refunds',
        message: 'Customer 1 first ticket message.',
      })
      .expect(201);

    const t2 = await request(app.getHttpServer())
      .post('/api/v1/support/tickets')
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({
        fullName: 'Rahul Verma',
        mobile: '+919876543210',
        category: 'Pooja & Prasad',
        message: 'Customer 1 second ticket message.',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/support/tickets')
      .set('Authorization', `Bearer ${cust2Token}`)
      .send({
        fullName: 'Priya Sharma',
        mobile: '+919876543299',
        category: 'Kundli / Panchang',
        message: 'Customer 2 private ticket inquiry.',
      })
      .expect(201);

    // Customer 1 receives newest-first (t2, then t1), never sees Customer 2 ticket
    const cust1List = await request(app.getHttpServer())
      .get('/api/v1/support/tickets?page=1&limit=1')
      .set('Authorization', `Bearer ${cust1Token}`)
      .expect(200);
    expect(cust1List.body.meta).toMatchObject({ page: 1, limit: 1, total: 2, totalPages: 2 });
    expect(cust1List.body.data).toHaveLength(1);
    expect(cust1List.body.data[0].id).toBe(t2.body.data.id);

    // Admin resolves t1; Customer 1 sees status + reply but NEVER resolvedBy admin user ID
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/tickets/${t1.body.data.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: TicketStatus.RESOLVED,
        adminReply: 'Bonus has been credited to your wallet.',
      })
      .expect(200);

    const resolvedList = await request(app.getHttpServer())
      .get('/api/v1/support/tickets?status=RESOLVED')
      .set('Authorization', `Bearer ${cust1Token}`)
      .expect(200);
    expect(resolvedList.body.data).toHaveLength(1);
    expect(resolvedList.body.data[0].adminReply).toBe('Bonus has been credited to your wallet.');
    expect(resolvedList.body.data[0].resolvedBy).toBeNull();
  });

  it('enforces ADMIN RBAC, search/pagination, workflow transitions, reply validation, audit logs, notifications, idempotent retry, and 409 conflict protection', async () => {
    const createdTicket = await app.get(SupportService).createTicket('cust_1', {
      fullName: 'Rahul Verma',
      mobile: '+919876543210',
      category: 'Booking & Slots',
      bookingRef: 'AST-2026-1001',
      message: 'Please confirm slot availability for Kashi consultation.',
    });
    const ticketId = createdTicket.id;
    const ticketCode = createdTicket.ticketCode;

    // Non-admin roles blocked (403)
    await request(app.getHttpServer())
      .get('/api/v1/admin/tickets')
      .set('Authorization', `Bearer ${cust1Token}`)
      .expect(403);
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${astroToken}`)
      .send({ status: TicketStatus.IN_PROGRESS })
      .expect(403);

    // Resolution without reply rejected (400)
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: TicketStatus.RESOLVED })
      .expect(400);

    // Search by ticketCode / bookingRef / customer works cleanly
    const searchRes = await request(app.getHttpServer())
      .get(`/api/v1/admin/tickets?search=${encodeURIComponent(ticketCode)}&status=OPEN`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(searchRes.body.data).toHaveLength(1);
    expect(searchRes.body.data[0].user.email).toBe('rahul@astrodev.in');

    // Concurrent CAS conflict simulation -> 409 TICKET_UPDATE_CONFLICT
    infra.setConcurrentCasLoss(true);
    const conflictRes = await request(app.getHttpServer())
      .patch(`/api/v1/admin/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: TicketStatus.RESOLVED,
        adminReply: 'Trying to resolve stale view.',
      })
      .expect(409);
    expect(conflictRes.body.error.code).toBe('TICKET_UPDATE_CONFLICT');
    expect(infra.adminAuditLogs).toHaveLength(0);

    // Concurrent helper moved ticket to IN_PROGRESS; cannot revert backwards to OPEN
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: TicketStatus.OPEN })
      .expect(400);

    // Resolve properly -> records AdminAuditLog (with beforeJson/afterJson/ipAddress) and Notification
    const resolveRes = await request(app.getHttpServer())
      .patch(`/api/v1/admin/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: TicketStatus.RESOLVED,
        adminReply: 'Slot confirmed for 10:30 AM IST.',
      })
      .expect(200);
    expect(resolveRes.body.data.status).toBe(TicketStatus.RESOLVED);
    expect(resolveRes.body.data.resolvedBy).toBe('admin_1');
    expect(resolveRes.body.data.resolvedAt).toBeTruthy();

    expect(infra.adminAuditLogs).toHaveLength(1);
    expect(infra.adminAuditLogs[0].action).toBe('SUPPORT_TICKET_UPDATED');
    expect(infra.adminAuditLogs[0].beforeJson.status).toBe(TicketStatus.IN_PROGRESS);
    expect(infra.adminAuditLogs[0].afterJson.status).toBe(TicketStatus.RESOLVED);

    expect(infra.notifications).toHaveLength(1);
    expect(infra.notifications[0].userId).toBe('cust_1');
    expect(infra.notifications[0].body).not.toContain('rahul@astrodev.in');
    expect(infra.notifications[0].body).not.toContain('+919876543210');

    // Identical retry succeeds cleanly without duplicating audit log or notification
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: TicketStatus.RESOLVED,
        adminReply: 'Slot confirmed for 10:30 AM IST.',
      })
      .expect(200);
    expect(infra.adminAuditLogs).toHaveLength(1);
    expect(infra.notifications).toHaveLength(1);

    // Conflicting post-resolution overwrite rejected
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: TicketStatus.RESOLVED,
        adminReply: 'Different reply overwrite attempt.',
      })
      .expect(409);
  });
});
