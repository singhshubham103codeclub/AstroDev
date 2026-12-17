import { PayoutsService } from './modules/payouts/payouts.service';
import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import {
  AstrologerVerificationStatus,
  BookingStatus,
  ConsultationFormat,
  ConsultationStatus,
  ServiceCategory,
  UserRole,
} from '@astrodev/types';
import { randomUUID } from 'crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from './database/prisma.service';
import { RedisService } from './database/redis.service';
import { HmacPaymentGatewayAdapter, RtcMediaAdapter } from './integrations/adapters/default-providers.adapter';
import type { JobsService } from './jobs/jobs.module';
import { AstrologerPanelController } from './modules/astrologer-panel/astrologer-panel.module';
import { BookingsService } from './modules/bookings/bookings.service';
import { AvailabilityService } from './modules/services/availability.service';
import { ConsultationBillingTickerService } from './modules/consultations/billing-ticker.service';
import { ConsultationsService } from './modules/consultations/consultations.service';
import { WalletService } from './modules/wallet/wallet.service';

const mockJobs = {
  enqueueNotification: async () => undefined,
  enqueuePaymentReconciliation: async () => undefined,
} as unknown as JobsService;

describe('Phase 2B.3 Live PostgreSQL + Redis Consultation Lifecycle & Billing Suite', () => {
  const prisma = new PrismaClient();
  const prismaService = prisma as unknown as PrismaService;
  const redisService = new RedisService();
  const runTag = `cpg_${Date.now()}_${randomUUID().slice(0, 8)}`;

  let walletService: WalletService;
  let availabilityService: AvailabilityService;
  let bookingsService: BookingsService;
  let consultationsA: ConsultationsService;
  let consultationsB: ConsultationsService;
  let tickerA: ConsultationBillingTickerService;
  let tickerB: ConsultationBillingTickerService;
  let panelController: AstrologerPanelController;

  const createdUserIds: string[] = [];
  const createdAstroIds: string[] = [];
  const createdServiceIds: string[] = [];
  const createdBookingIds: string[] = [];

  let customerUserId = '';
  let trialUserId = '';
  let astro1UserId = '';
  let astro2UserId = '';
  let astro1Id = '';
  let astro2Id = '';
  let chatServiceSlug = '';

  beforeAll(async () => {
    if (process.env.SKIP_DB_CONNECT === 'true' || !process.env.DATABASE_URL) {
      throw new Error(
        'Real PostgreSQL consultation tests require SKIP_DB_CONNECT !== "true" and DATABASE_URL.',
      );
    }
    if (process.env.SKIP_REDIS_CONNECT === 'true') {
      throw new Error(
        'Real Redis consultation tests require SKIP_REDIS_CONNECT !== "true" and reachable REDIS_URL.',
      );
    }

    await prisma.$queryRaw`SELECT 1`;
    if (!redisService.isAvailable()) {
      throw new Error('RedisService client was not initialized for Phase 2B.3 PG+Redis tests');
    }

    const gateway = new HmacPaymentGatewayAdapter();
    walletService = new WalletService(prismaService, mockJobs, gateway);
    availabilityService = new AvailabilityService(prismaService);
    bookingsService = new BookingsService(prismaService, mockJobs, walletService, availabilityService);
    consultationsA = new ConsultationsService(prismaService, walletService, new RtcMediaAdapter());
    consultationsB = new ConsultationsService(prismaService, walletService, new RtcMediaAdapter());
    tickerA = new ConsultationBillingTickerService(prismaService, redisService, consultationsA);
    tickerB = new ConsultationBillingTickerService(prismaService, redisService, consultationsB);
    panelController = new AstrologerPanelController(prismaService, availabilityService, consultationsA, new PayoutsService(prismaService), redisService);

    const custRole = await prisma.role.findUniqueOrThrow({ where: { code: UserRole.CUSTOMER } });
    const astroRole = await prisma.role.findUniqueOrThrow({ where: { code: UserRole.ASTROLOGER } });

    const cust = await prisma.user.create({
      data: {
        roleId: custRole.id,
        fullName: 'PG Consultation Customer',
        email: `${runTag}_cust@astrodev.in`,
        phone: `+9194${Math.floor(10000000 + Math.random() * 89999999)}`,
        isFirstChatFreeUsed: true,
      },
    });
    customerUserId = cust.id;
    createdUserIds.push(cust.id);
    await prisma.wallet.create({
      data: { userId: cust.id, balancePaise: 50000, lockedPaise: 0, currency: 'INR' },
    });

    const trialUser = await prisma.user.create({
      data: {
        roleId: custRole.id,
        fullName: 'PG Trial Seeker',
        email: `${runTag}_trial@astrodev.in`,
        phone: `+9195${Math.floor(10000000 + Math.random() * 89999999)}`,
        isFirstChatFreeUsed: false,
      },
    });
    trialUserId = trialUser.id;
    createdUserIds.push(trialUser.id);
    await prisma.wallet.create({
      data: { userId: trialUser.id, balancePaise: 10000, lockedPaise: 0, currency: 'INR' },
    });

    const a1User = await prisma.user.create({
      data: {
        roleId: astroRole.id,
        fullName: 'PG Acharya One',
        email: `${runTag}_a1@astrodev.in`,
        phone: `+9196${Math.floor(10000000 + Math.random() * 89999999)}`,
      },
    });
    astro1UserId = a1User.id;
    createdUserIds.push(a1User.id);

    const a2User = await prisma.user.create({
      data: {
        roleId: astroRole.id,
        fullName: 'PG Acharya Two',
        email: `${runTag}_a2@astrodev.in`,
        phone: `+9197${Math.floor(10000000 + Math.random() * 89999999)}`,
      },
    });
    astro2UserId = a2User.id;
    createdUserIds.push(a2User.id);

    const ast1 = await prisma.astrologer.create({
      data: {
        userId: a1User.id,
        slug: `${runTag}-acharya-1`,
        displayName: 'PG Acharya One',
        title: 'Jyotish Acharya',
        lineage: 'Kashi Parampara',
        bio: 'PG Phase 2B.3 test astrologer profile 1.',
        experienceYears: 10,
        languages: ['English', 'Hindi'],
        specializations: ['Vedic'],
        chatRatePaisePerMin: 2100,
        audioRatePaisePerMin: 3100,
        videoRatePaisePerMin: 4100,
        isOnline: true,
        verifiedStatus: AstrologerVerificationStatus.VERIFIED,
      },
    });
    astro1Id = ast1.id;
    createdAstroIds.push(ast1.id);

    const ast2 = await prisma.astrologer.create({
      data: {
        userId: a2User.id,
        slug: `${runTag}-acharya-2`,
        displayName: 'PG Acharya Two',
        title: 'Tarot Acharya',
        lineage: 'Nava Jyotish',
        bio: 'PG Phase 2B.3 test astrologer profile 2.',
        experienceYears: 8,
        languages: ['English'],
        specializations: ['Tarot'],
        chatRatePaisePerMin: 2500,
        audioRatePaisePerMin: 3500,
        videoRatePaisePerMin: 4500,
        isOnline: true,
        verifiedStatus: AstrologerVerificationStatus.VERIFIED,
      },
    });
    astro2Id = ast2.id;
    createdAstroIds.push(ast2.id);

    const svc = await prisma.service.create({
      data: {
        slug: `${runTag}-chat`,
        name: 'PG Live Chat',
        description: 'PG Phase 2B.3 consultation test service.',
        category: ServiceCategory.CONSULTATION,
        durationMinutes: 30,
        pricePaise: 2100,
        isActive: true,
      },
    });
    chatServiceSlug = svc.slug;
    createdServiceIds.push(svc.id);
  });

  afterAll(async () => {
    await prisma.consultationMessage.deleteMany({
      where: { session: { bookingId: { in: createdBookingIds } } },
    });
    await prisma.consultationSession.deleteMany({
      where: { bookingId: { in: createdBookingIds } },
    });
    await prisma.bookingStatusHistory.deleteMany({
      where: { bookingId: { in: createdBookingIds } },
    });
    await prisma.bookingSlot.deleteMany({
      where: { bookingId: { in: createdBookingIds } },
    });
    await prisma.walletTransaction.deleteMany({
      where: { wallet: { userId: { in: createdUserIds } } },
    });
    await prisma.booking.deleteMany({
      where: { id: { in: createdBookingIds } },
    });
    await prisma.wallet.deleteMany({
      where: { userId: { in: createdUserIds } },
    });
    await prisma.astrologer.deleteMany({
      where: { id: { in: createdAstroIds } },
    });
    await prisma.service.deleteMany({
      where: { id: { in: createdServiceIds } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: createdUserIds } },
    });
    await redisService.onModuleDestroy();
    await prisma.$disconnect();
  });

  it('settles concurrent endSession calls once, excludes pause intervals, and increments totalConsultations once in PostgreSQL', async () => {
    const booking = await bookingsService.createBooking(customerUserId, {
      serviceId: chatServiceSlug,
      astrologerId: astro1Id,
      format: ConsultationFormat.CHAT,
      topic: 'PG Pause + Concurrent End',
      isInstant: true,
    });
    createdBookingIds.push(booking.id);

    const session = await consultationsA.startSession(booking.id, customerUserId, UserRole.CUSTOMER);

    // Simulate active run with paused intervals in PG: 95s elapsed, 45s paused => ~50s billed => 1 min (2100p)
    await consultationsA.pauseSession(session.id, customerUserId, UserRole.CUSTOMER, 'Pause check');
    await prisma.consultationSession.update({
      where: { id: session.id },
      data: {
        startedAt: new Date(Date.now() - 95_000),
        pausedAt: new Date(Date.now() - 10_000),
        totalPausedSeconds: 35,
      },
    });

    const [res1, res2] = await Promise.all([
      consultationsA.endSession(session.id, customerUserId, UserRole.CUSTOMER, 'Customer finished'),
      consultationsB.endSession(session.id, astro1UserId, UserRole.ASTROLOGER, 'Astro finished'),
    ]);

    expect(res1.status).toBe(ConsultationStatus.COMPLETED);
    expect(res2.status).toBe(ConsultationStatus.COMPLETED);
    expect(res1.totalChargedPaise).toBe(2100);

    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId: customerUserId } });
    expect(wallet.lockedPaise).toBe(0);
    expect(wallet.balancePaise).toBe(47900);

    const astroAfter = await prisma.astrologer.findUniqueOrThrow({ where: { id: astro1Id } });
    expect(astroAfter.totalConsultations).toBe(1);

    const updatedBooking = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(updatedBooking.status).toBe(BookingStatus.COMPLETED);

    // Cross-astrologer remedies update is rejected with 403
    await expect(
      panelController.prescribeRemedies(
        { sub: astro2UserId, role: UserRole.ASTROLOGER, sessionId: 'pg-s' },
        session.id,
        { remedies: ['Should Fail'] },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('deduplicates concurrent clientMessageId saves in PG and executes only one Redis-locked tick across dual instances', async () => {
    const booking = await bookingsService.createBooking(customerUserId, {
      serviceId: chatServiceSlug,
      astrologerId: astro1Id,
      format: ConsultationFormat.CHAT,
      topic: 'PG Redis lock & chat dedup',
      isInstant: true,
    });
    createdBookingIds.push(booking.id);

    const session = await consultationsA.startSession(booking.id, customerUserId, UserRole.CUSTOMER);

    const clientMsgId = `pg_cmid_${randomUUID().slice(0, 8)}`;
    const [m1, m2] = await Promise.all([
      consultationsA.saveMessage(session.id, customerUserId, UserRole.CUSTOMER, 'Hello DB', 'TEXT', clientMsgId),
      consultationsB.saveMessage(session.id, customerUserId, UserRole.CUSTOMER, 'Hello DB', 'TEXT', clientMsgId),
    ]);
    expect(m1.id).toBe(m2.id);
    const count = await prisma.consultationMessage.count({ where: { sessionId: session.id } });
    expect(count).toBe(1);

    // Dual-instance Redis lock contention test: hold lock manually on Redis to prove busy tick is skipped
    const tickEmitsA: unknown[] = [];
    consultationsA.registerRoomEmitter((_sid, ev, payload) => {
      if (ev === 'session:tick') tickEmitsA.push(payload);
    });
    const busyLockStatus = await redisService.tryAcquireLock(
      `consult:tick:lock:${session.id}`,
      'simulated-other-instance',
      5000,
    );
    expect(busyLockStatus).toBe('acquired');

    const skipRes = await tickerA.processActiveSessionsTick();
    expect(tickEmitsA).toHaveLength(0);
    await redisService.releaseLock(`consult:tick:lock:${session.id}`, 'simulated-other-instance');
    void skipRes;

    // Now two instances run uncontested tick synchronously -> at least one succeeds cleanly & emits tick
    const activeTick = await tickerB.processActiveSessionsTick();
    expect(activeTick.processedSessions).toBeGreaterThanOrEqual(1);

    await consultationsA.endSession(session.id, customerUserId, UserRole.CUSTOMER);
  });

  it('enforces real PostgreSQL 300s free trial settlement when paid continuation is authorized at 301s', async () => {
    const trialBooking = await bookingsService.createBooking(trialUserId, {
      serviceId: chatServiceSlug,
      astrologerId: astro1Id,
      format: ConsultationFormat.CHAT,
      topic: 'PG 300s free trial settlement',
      isInstant: true,
    });
    createdBookingIds.push(trialBooking.id);
    expect(trialBooking.holdPaise).toBe(0);

    const session = await consultationsA.startSession(trialBooking.id, trialUserId, UserRole.CUSTOMER);
    await consultationsA.authorizePaidContinuation(session.id, trialUserId, UserRole.CUSTOMER);
    await prisma.consultationSession.update({
      where: { id: session.id },
      data: { startedAt: new Date(Date.now() - 301_000) },
    });

    const settled = await consultationsA.endSession(session.id, trialUserId, UserRole.CUSTOMER);
    expect(settled.totalChargedPaise).toBe(2100);
    const walletAfter = await prisma.wallet.findUniqueOrThrow({ where: { userId: trialUserId } });
    expect(walletAfter.balancePaise).toBe(7900);
  });
});
