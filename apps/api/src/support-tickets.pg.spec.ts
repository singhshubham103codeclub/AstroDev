import 'reflect-metadata';
import { PrismaClient } from '@prisma/client';
import {
  AstrologerVerificationStatus,
  BookingStatus,
  ConsultationFormat,
  ServiceCategory,
  TicketStatus,
  UserRole,
} from '@astrodev/types';
import { randomUUID } from 'crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from './database/prisma.service';
import { SupportService } from './modules/support/support.service';

describe('Phase 2C.1 Live PostgreSQL Support Ticket Ownership, Concurrency & Audit Suite', () => {
  const prisma = new PrismaClient();
  const prismaService = prisma as unknown as PrismaService;
  const runTag = `tktpg_${Date.now()}_${randomUUID().slice(0, 8)}`;

  let supportService: SupportService;

  const createdUserIds: string[] = [];
  const createdBookingIds: string[] = [];
  const createdTicketIds: string[] = [];
  const createdAstroIds: string[] = [];
  const createdServiceIds: string[] = [];

  let custAId = '';
  let custBId = '';
  let adminId = '';
  let bookingACode = '';
  let bookingBCode = '';

  beforeAll(async () => {
    if (process.env.SKIP_DB_CONNECT === 'true' || !process.env.DATABASE_URL) {
      throw new Error(
        'Real PostgreSQL support ticket tests require SKIP_DB_CONNECT !== "true" and DATABASE_URL.',
      );
    }
    await prisma.$queryRaw`SELECT 1`;
    supportService = new SupportService(prismaService);

    const custRole = await prisma.role.findUniqueOrThrow({ where: { code: UserRole.CUSTOMER } });
    const astroRole = await prisma.role.findUniqueOrThrow({ where: { code: UserRole.ASTROLOGER } });
    const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: UserRole.ADMIN } });

    const custA = await prisma.user.create({
      data: {
        roleId: custRole.id,
        fullName: 'PG Support Seeker A',
        email: `${runTag}_cust_a@astrodev.in`,
        phone: `+9191${Math.floor(10000000 + Math.random() * 89999999)}`,
      },
    });
    custAId = custA.id;
    createdUserIds.push(custA.id);

    const custB = await prisma.user.create({
      data: {
        roleId: custRole.id,
        fullName: 'PG Support Seeker B',
        email: `${runTag}_cust_b@astrodev.in`,
        phone: `+9192${Math.floor(10000000 + Math.random() * 89999999)}`,
      },
    });
    custBId = custB.id;
    createdUserIds.push(custB.id);

    const astUser = await prisma.user.create({
      data: {
        roleId: astroRole.id,
        fullName: 'PG Support Acharya',
        email: `${runTag}_ast@astrodev.in`,
        phone: `+9193${Math.floor(10000000 + Math.random() * 89999999)}`,
      },
    });
    createdUserIds.push(astUser.id);

    const admin = await prisma.user.create({
      data: {
        roleId: adminRole.id,
        fullName: 'PG Support Admin',
        email: `${runTag}_admin@astrodev.in`,
        phone: `+9194${Math.floor(10000000 + Math.random() * 89999999)}`,
      },
    });
    adminId = admin.id;
    createdUserIds.push(admin.id);

    const astro = await prisma.astrologer.create({
      data: {
        userId: astUser.id,
        slug: `${runTag}-acharya`,
        displayName: 'PG Support Acharya',
        title: 'Acharya',
        lineage: 'Kashi',
        bio: 'Support PG test astrologer.',
        experienceYears: 5,
        languages: ['English'],
        specializations: ['Kundli'],
        chatRatePaisePerMin: 2100,
        audioRatePaisePerMin: 3100,
        videoRatePaisePerMin: 4100,
        isOnline: true,
        verifiedStatus: AstrologerVerificationStatus.VERIFIED,
      },
    });
    createdAstroIds.push(astro.id);

    const svc = await prisma.service.create({
      data: {
        slug: `${runTag}-chat`,
        name: 'PG Support Chat Service',
        description: 'Support PG test service.',
        category: ServiceCategory.CONSULTATION,
        durationMinutes: 30,
        pricePaise: 2100,
        isActive: true,
      },
    });
    createdServiceIds.push(svc.id);

    const slotA = new Date(Date.now() + 86_400_000);
    const slotB = new Date(Date.now() + 2 * 86_400_000);

    const bkA = await prisma.booking.create({
      data: {
        bookingCode: `PG-A-${randomUUID().slice(0, 6).toUpperCase()}`,
        userId: custAId,
        astrologerId: astro.id,
        serviceId: svc.id,
        format: ConsultationFormat.CHAT,
        topic: 'Seeker A booking',
        status: BookingStatus.CONFIRMED,
        estimatedPaise: 10500,
        scheduledStartAt: slotA,
        scheduledEndAt: new Date(slotA.getTime() + 1_800_000),
      },
    });
    bookingACode = bkA.bookingCode;
    createdBookingIds.push(bkA.id);

    const bkB = await prisma.booking.create({
      data: {
        bookingCode: `PG-B-${randomUUID().slice(0, 6).toUpperCase()}`,
        userId: custBId,
        astrologerId: astro.id,
        serviceId: svc.id,
        format: ConsultationFormat.CHAT,
        topic: 'Seeker B booking',
        status: BookingStatus.CONFIRMED,
        estimatedPaise: 10500,
        scheduledStartAt: slotB,
        scheduledEndAt: new Date(slotB.getTime() + 1_800_000),
      },
    });
    bookingBCode = bkB.bookingCode;
    createdBookingIds.push(bkB.id);
  });

  afterAll(async () => {
    await prisma.notification.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.adminAuditLog.deleteMany({
      where: { entityType: 'SUPPORT_TICKET', entityId: { in: createdTicketIds } },
    });
    await prisma.supportTicket.deleteMany({ where: { id: { in: createdTicketIds } } });
    await prisma.booking.deleteMany({ where: { id: { in: createdBookingIds } } });
    await prisma.service.deleteMany({ where: { id: { in: createdServiceIds } } });
    await prisma.astrologer.deleteMany({ where: { id: { in: createdAstroIds } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    await prisma.$disconnect();
  });

  it('persists tickets, links owned bookings, blocks foreign booking references, and filters admin queries in PostgreSQL', async () => {
    await expect(
      supportService.createTicket(custAId, {
        fullName: 'PG Support Seeker A',
        mobile: '+919876543210',
        category: 'Booking & Slots',
        bookingRef: bookingBCode,
        message: 'Attempting to attach Customer B booking reference.',
      }),
    ).rejects.toThrow();

    const createdA = await supportService.createTicket(custAId, {
      fullName: 'PG Support Seeker A',
      mobile: '+919876543210',
      category: 'Booking & Slots',
      bookingRef: bookingACode,
      message: 'Please verify my confirmed slot timing.',
    });
    createdTicketIds.push(createdA.id);
    expect(createdA.bookingRef).toBe(bookingACode);
    expect(createdA.bookingId).toBe(createdBookingIds[0]);

    const listA = await supportService.listCustomerTickets(custAId, { page: 1, limit: 10 });
    expect(listA.items.some((t) => t.id === createdA.id)).toBe(true);

    const listB = await supportService.listCustomerTickets(custBId, { page: 1, limit: 10 });
    expect(listB.items.some((t) => t.id === createdA.id)).toBe(false);

    const adminSearch = await supportService.listAdminTickets({
      page: 1,
      limit: 10,
      search: createdA.ticketCode.toLowerCase(),
    });
    expect(adminSearch.items.some((t) => t.id === createdA.id)).toBe(true);
  });

  it('handles simultaneous conflicting admin updates safely and avoids duplicate notifications on idempotent retry', async () => {
    const tkt = await supportService.createTicket(custAId, {
      fullName: 'PG Support Seeker A',
      mobile: '+919876543210',
      category: 'Wallet & Refunds',
      message: 'Concurrent update verification ticket.',
    });
    createdTicketIds.push(tkt.id);

    const [r1, r2] = await Promise.allSettled([
      supportService.updateAdminTicket(adminId, tkt.id, {
        status: TicketStatus.RESOLVED,
        adminReply: 'Resolution A committed.',
      }, '127.0.0.1'),
      supportService.updateAdminTicket(adminId, tkt.id, {
        status: TicketStatus.RESOLVED,
        adminReply: 'Resolution B conflicting.',
      }, '127.0.0.2'),
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const winningReply = (fulfilled[0] as PromiseFulfilledResult<any>).value.adminReply;

    // Repeating identical update succeeds idempotently without extra audit logs/notifications
    const retry = await supportService.updateAdminTicket(adminId, tkt.id, {
      status: TicketStatus.RESOLVED,
      adminReply: winningReply,
    });
    expect(retry.status).toBe(TicketStatus.RESOLVED);

    const auditCount = await prisma.adminAuditLog.count({
      where: { entityType: 'SUPPORT_TICKET', entityId: tkt.id },
    });
    expect(auditCount).toBe(1);

    const notifCount = await prisma.notification.count({
      where: { userId: custAId, title: { contains: tkt.ticketCode } },
    });
    expect(notifCount).toBe(1);
  });
});
