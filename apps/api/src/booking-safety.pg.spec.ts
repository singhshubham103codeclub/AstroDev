import 'reflect-metadata';
import { ConflictException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import {
  AstrologerVerificationStatus,
  BookingStatus,
  ConsultationFormat,
  ServiceCategory,
  UserRole,
  WalletTransactionType,
} from '@astrodev/types';
import { randomUUID } from 'crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from './database/prisma.service';
import { HmacPaymentGatewayAdapter } from './integrations/adapters/default-providers.adapter';
import type { JobsService } from './jobs/jobs.module';
import { BookingsService } from './modules/bookings/bookings.service';
import { AvailabilityService } from './modules/services/availability.service';
import { WalletService } from './modules/wallet/wallet.service';

const mockJobs = {
  enqueueNotification: async () => undefined,
  enqueuePaymentReconciliation: async () => undefined,
} as unknown as JobsService;

describe('Phase 2B.1 Real PostgreSQL Booking Ownership, Availability & Double-Booking Suite', () => {
  const prisma = new PrismaClient();
  const prismaService = prisma as unknown as PrismaService;
  const runTag = `bk2b1_${Date.now()}_${randomUUID().slice(0, 8)}`;

  let availabilityService: AvailabilityService;
  let walletService: WalletService;
  let bookingsService: BookingsService;

  let customerAId = '';
  let customerBId = '';
  let astroUserId = '';
  let astrologerId = '';
  let consultationServiceId = '';
  let customerABpId = '';
  let customerBBpId = '';

  beforeAll(async () => {
    if (process.env.SKIP_DB_CONNECT === 'true' || !process.env.DATABASE_URL) {
      throw new Error(
        'Real PostgreSQL booking tests require SKIP_DB_CONNECT !== "true" and DATABASE_URL.',
      );
    }
    await prisma.$queryRaw`SELECT 1`;

    availabilityService = new AvailabilityService(prismaService);
    walletService = new WalletService(prismaService, mockJobs, new HmacPaymentGatewayAdapter());
    bookingsService = new BookingsService(prismaService, mockJobs, walletService, availabilityService);

    const customerRole = await prisma.role.findUniqueOrThrow({ where: { code: UserRole.CUSTOMER } });
    const astroRole = await prisma.role.findUniqueOrThrow({ where: { code: UserRole.ASTROLOGER } });

    const service = await prisma.service.findFirstOrThrow({
      where: { category: ServiceCategory.CONSULTATION, isActive: true, deletedAt: null },
    });
    consultationServiceId = service.id;

    const custA = await prisma.user.create({
      data: {
        roleId: customerRole.id,
        fullName: `${runTag} Seeker A`,
        email: `${runTag}_cust_a@test.astrodev.in`,
        wallet: { create: { balancePaise: 100000, lockedPaise: 0 } },
      },
    });
    customerAId = custA.id;

    const custB = await prisma.user.create({
      data: {
        roleId: customerRole.id,
        fullName: `${runTag} Seeker B`,
        email: `${runTag}_cust_b@test.astrodev.in`,
        wallet: { create: { balancePaise: 100000, lockedPaise: 0 } },
      },
    });
    customerBId = custB.id;

    const astUser = await prisma.user.create({
      data: {
        roleId: astroRole.id,
        fullName: `${runTag} Acharya`,
        email: `${runTag}_astro@test.astrodev.in`,
      },
    });
    astroUserId = astUser.id;

    const astro = await prisma.astrologer.create({
      data: {
        userId: astroUserId,
        displayName: `${runTag} Acharya`,
        slug: `${runTag}-acharya`,
        title: 'Jyotish Acharya',
        lineage: 'Kashi Parampara',
        bio: 'Dedicated live PG integration test astrologer profile.',
        experienceYears: 12,
        specializations: ['Kundli'],
        chatRatePaisePerMin: 2100,
        audioRatePaisePerMin: 3100,
        videoRatePaisePerMin: 4100,
        isOnline: true,
        verifiedStatus: AstrologerVerificationStatus.VERIFIED,
      },
    });
    astrologerId = astro.id;

    // Configure Sunday disabled (day=0), Tuesday/Wednesday active multi-shift
    await prisma.astrologerAvailability.createMany({
      data: [
        {
          astrologerId,
          dayOfWeek: 0,
          startTimeIst: '09:00',
          endTimeIst: '18:00',
          slotMinutes: 30,
          isActive: false,
        },
        {
          astrologerId,
          dayOfWeek: 2,
          startTimeIst: '09:00',
          endTimeIst: '13:00',
          slotMinutes: 30,
          isActive: true,
        },
        {
          astrologerId,
          dayOfWeek: 2,
          startTimeIst: '16:00',
          endTimeIst: '21:00',
          slotMinutes: 30,
          isActive: true,
        },
        {
          astrologerId,
          dayOfWeek: 3,
          startTimeIst: '09:00',
          endTimeIst: '21:00',
          slotMinutes: 30,
          isActive: true,
        },
      ],
    });

    const bpA = await prisma.birthProfile.create({
      data: {
        userId: customerAId,
        fullName: 'Cust A Birth Chart',
        birthDate: '1994-08-14',
        birthTime: '16:25',
        birthPlace: 'Varanasi, India',
        latitude: 25.3176,
        longitude: 82.9739,
      },
    });
    customerABpId = bpA.id;

    const bpB = await prisma.birthProfile.create({
      data: {
        userId: customerBId,
        fullName: 'Cust B Confidential Chart',
        birthDate: '1992-01-20',
        birthTime: '06:00',
        birthPlace: 'Delhi, India',
        latitude: 28.6139,
        longitude: 77.209,
      },
    });
    customerBBpId = bpB.id;
  });

  afterAll(async () => {
    const userIds = [customerAId, customerBId, astroUserId].filter(Boolean);
    if (astrologerId) {
      await prisma.consultationSession.deleteMany({ where: { astrologerId } }).catch(() => undefined);
      await prisma.bookingStatusHistory
        .deleteMany({ where: { booking: { astrologerId } } })
        .catch(() => undefined);
      await prisma.bookingSlot.deleteMany({ where: { astrologerId } }).catch(() => undefined);
      await prisma.booking.deleteMany({ where: { astrologerId } }).catch(() => undefined);
      await prisma.astrologerAvailability
        .deleteMany({ where: { astrologerId } })
        .catch(() => undefined);
      await prisma.astrologer.delete({ where: { id: astrologerId } }).catch(() => undefined);
    }
    if (userIds.length > 0) {
      await prisma.notification.deleteMany({ where: { userId: { in: userIds } } }).catch(() => undefined);
      await prisma.walletTransaction.deleteMany({ where: { userId: { in: userIds } } }).catch(() => undefined);
      await prisma.wallet.deleteMany({ where: { userId: { in: userIds } } }).catch(() => undefined);
      await prisma.birthProfile.deleteMany({ where: { userId: { in: userIds } } }).catch(() => undefined);
      await prisma.user.deleteMany({ where: { id: { in: userIds } } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  });

  it('prevents real PostgreSQL concurrent double-booking overlap via 23P01 translation & rolls back loser cleanly', async () => {
    // 2030-06-04 is a Tuesday (day=2, active shifts 09:00-13:00 & 16:00-21:00 IST)
    const slotA = new Date('2030-06-04T10:00:00+05:30').toISOString();
    const slotBOverlap = new Date('2030-06-04T10:15:00+05:30').toISOString();

    const results = await Promise.allSettled([
      bookingsService.createBooking(customerAId, {
        serviceId: consultationServiceId,
        astrologerId,
        format: ConsultationFormat.CHAT,
        topic: 'Live PG concurrency A',
        isInstant: false,
        slotStartIso: slotA,
        birthProfileId: customerABpId,
      }),
      bookingsService.createBooking(customerBId, {
        serviceId: consultationServiceId,
        astrologerId,
        format: ConsultationFormat.CHAT,
        topic: 'Live PG concurrency B',
        isInstant: false,
        slotStartIso: slotBOverlap,
        birthProfileId: customerBBpId,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toBeInstanceOf(ConflictException);
    expect(rejected[0]!.reason.getResponse()).toMatchObject({ code: 'SLOT_ALREADY_BOOKED' });

    const bookingsForAstro = await prisma.booking.findMany({ where: { astrologerId } });
    expect(bookingsForAstro).toHaveLength(1);

    // Winner holds 10500, loser wallet lockedPaise was rolled back completely to 0!
    const winnerId = bookingsForAstro[0]!.userId;
    const loserId = winnerId === customerAId ? customerBId : customerAId;
    const [winnerWallet, loserWallet] = await Promise.all([
      prisma.wallet.findUniqueOrThrow({ where: { userId: winnerId } }),
      prisma.wallet.findUniqueOrThrow({ where: { userId: loserId } }),
    ]);
    expect(winnerWallet.lockedPaise).toBe(10500);
    expect(loserWallet.lockedPaise).toBe(0);
  });

  it('enforces birthProfile IDOR, disabled days, and real PostgreSQL concurrent rescheduling rollback', async () => {
    // 2030-06-05 is a Wednesday (day=3, active 09:00-21:00 IST)
    // 2030-06-09 is a Sunday (day=0, disabled)
    const sundayRes = await availabilityService.listAvailableSlots(astrologerId, '2030-06-09');
    expect(sundayRes.slots).toEqual([]);

    // Customer A cannot use Customer B's birth profile in PostgreSQL
    await expect(
      bookingsService.createBooking(customerAId, {
        serviceId: consultationServiceId,
        astrologerId,
        format: ConsultationFormat.CHAT,
        topic: 'PG IDOR check',
        isInstant: false,
        slotStartIso: new Date('2030-06-05T09:30:00+05:30').toISOString(),
        birthProfileId: customerBBpId,
      }),
    ).rejects.toThrow(/permission/);

    const bkA = await bookingsService.createBooking(customerAId, {
      serviceId: consultationServiceId,
      astrologerId,
      format: ConsultationFormat.CHAT,
      topic: 'Concurrent resched A',
      isInstant: false,
      slotStartIso: new Date('2030-06-05T10:00:00+05:30').toISOString(),
    });
    const bkB = await bookingsService.createBooking(customerBId, {
      serviceId: consultationServiceId,
      astrologerId,
      format: ConsultationFormat.CHAT,
      topic: 'Concurrent resched B',
      isInstant: false,
      slotStartIso: new Date('2030-06-05T11:00:00+05:30').toISOString(),
    });

    const targetStartA = new Date('2030-06-05T14:00:00+05:30').toISOString();
    const targetStartBOverlap = new Date('2030-06-05T14:15:00+05:30').toISOString();

    const reschedResults = await Promise.allSettled([
      bookingsService.rescheduleBooking(customerAId, bkA.id, targetStartA),
      bookingsService.rescheduleBooking(customerBId, bkB.id, targetStartBOverlap),
    ]);

    const winners = reschedResults.filter((r) => r.status === 'fulfilled');
    const losers = reschedResults.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(1);
    expect(losers[0]!.reason).toBeInstanceOf(ConflictException);

    // Loser's original slot MUST remain reserved cleanly in PostgreSQL after transaction rollback!
    const [freshA, freshB] = await Promise.all([
      prisma.booking.findUniqueOrThrow({ where: { id: bkA.id }, include: { slot: true } }),
      prisma.booking.findUniqueOrThrow({ where: { id: bkB.id }, include: { slot: true } }),
    ]);

    if (winners[0]!.value.id === bkA.id) {
      expect(freshA.status).toBe(BookingStatus.RESCHEDULED);
      expect(freshA.slot?.isReserved).toBe(true);
      expect(freshB.status).toBe(BookingStatus.CONFIRMED);
      expect(freshB.scheduledStartAt.toISOString()).toBe(new Date('2030-06-05T11:00:00+05:30').toISOString());
      expect(freshB.slot?.isReserved).toBe(true);
    } else {
      expect(freshB.status).toBe(BookingStatus.RESCHEDULED);
      expect(freshB.slot?.isReserved).toBe(true);
      expect(freshA.status).toBe(BookingStatus.CONFIRMED);
      expect(freshA.scheduledStartAt.toISOString()).toBe(new Date('2030-06-05T10:00:00+05:30').toISOString());
      expect(freshA.slot?.isReserved).toBe(true);
    }
  });

  it('persists Booking.holdPaise, releases exact hold with BOOKING_RELEASE after rate changes, and guards duplicate cancel', async () => {
    const slotStart = new Date('2030-06-05T17:00:00+05:30').toISOString();
    const created = await bookingsService.createBooking(customerAId, {
      serviceId: consultationServiceId,
      astrologerId,
      format: ConsultationFormat.VIDEO,
      topic: 'Persisted hold release check',
      isInstant: false,
      slotStartIso: slotStart,
    });
    expect(created.holdPaise).toBe(4100 * 5); // 20500

    const beforeCancelWallet = await prisma.wallet.findUniqueOrThrow({ where: { userId: customerAId } });

    // Mutate astrologer video rate upward in DB before cancellation
    await prisma.astrologer.update({
      where: { id: astrologerId },
      data: { videoRatePaisePerMin: 9500 },
    });

    const cancelled = await bookingsService.cancelBooking(customerAId, created.id, 'User requested cancel');
    expect(cancelled.status).toBe(BookingStatus.CANCELLED);

    const afterCancelWallet = await prisma.wallet.findUniqueOrThrow({ where: { userId: customerAId } });
    expect(beforeCancelWallet.lockedPaise - afterCancelWallet.lockedPaise).toBe(20500);
    expect(afterCancelWallet.balancePaise).toBe(beforeCancelWallet.balancePaise);

    const releaseLedger = await prisma.walletTransaction.findUniqueOrThrow({
      where: { idempotencyKey: `booking_release_${created.id}` },
    });
    expect(releaseLedger.type).toBe(WalletTransactionType.BOOKING_RELEASE);

    // Duplicate cancel rejected
    await expect(
      bookingsService.cancelBooking(customerAId, created.id, 'Repeat cancel'),
    ).rejects.toThrow();
  });
});
