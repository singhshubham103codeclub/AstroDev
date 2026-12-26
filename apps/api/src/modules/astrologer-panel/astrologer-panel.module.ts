import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Module,
  NotFoundException,
  Query,
  BadRequestException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { PayoutsModule } from '../payouts/payouts.module';
import { PayoutsService } from '../payouts/payouts.service';
import { bookingFields, queue, upcoming } from './queue';
import { UserRole } from '@astrodev/types';
import {
  astrologerQueueQuerySchema,
  astrologerUpdateBookingStatusSchema,
  updateAstrologerProfileSchema,
  updateAstrologerStatusSchema,
  astrologerPayoutQuerySchema,
  createPayoutRequestSchema,
  type AstrologerQueueQueryInput,
  type AstrologerUpdateBookingStatusInput,
  type UpdateAstrologerProfileInput,
  type UpdateAstrologerStatusInput,
  type AstrologerPayoutQueryInput,
  type CreatePayoutRequestInput,
  prescribeRemediesSchema,
  updateAvailabilitySchema,
  type PrescribeRemediesInput,
  type UpdateAvailabilityInput,
} from '@astrodev/validations';
import { CurrentUser, JwtUserPayload, Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { RedisService } from '../../database/redis.service';
import { PrismaService } from '../../database/prisma.service';
import { ConsultationsModule } from '../consultations/consultations.module';
import { ConsultationsService } from '../consultations/consultations.service';
import { stripSessionModerationFields } from '../consultations/session-privacy';
import { AvailabilityService } from '../services/availability.service';
import { ServicesModule } from '../services/services.module';

@ApiTags('Astrologer Panel')
@ApiBearerAuth()
@Roles(UserRole.ASTROLOGER, UserRole.ADMIN)
@Controller('astrologer-panel')
export class AstrologerPanelController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly availabilityService: AvailabilityService,
    private readonly consultationsService: ConsultationsService,
    private readonly payouts: PayoutsService,
    private readonly redis: RedisService,
  ) {}

  async resolveAstrologer(userId: string, role?: UserRole) {
    const owned = await this.prisma.astrologer.findFirst({
      where: { userId },
    });
    if (owned) return owned;

    // Only platform ADMINs may fall back to inspecting the primary Acharya profile without direct ownership
    if (role === UserRole.ADMIN) {
      const primary = await this.prisma.astrologer.findFirst({
        where: { slug: 'acharya-dev-sharma' },
      });
      if (primary) return primary;
    }

    throw new NotFoundException({
      code: 'ASTROLOGER_NOT_FOUND',
      message: 'Astrologer profile not found',
    });
  }

  @Get('overview')
  async overview(@CurrentUser() user: JwtUserPayload) {
    const astrologer = await this.resolveAstrologer(user.sub, user.role);
    const where = { astrologerId: astrologer.id, deletedAt: null };
    const [completedSessions, liveOrUpcomingCount, availability] = await Promise.all([
      this.prisma.booking.count({ where: { ...where, status: 'COMPLETED' } }),
      this.prisma.booking.count({ where: { ...where, status: { in: [...upcoming] } } }),
      this.prisma.astrologerAvailability.findMany({
        where: { astrologerId: astrologer.id },
        orderBy: [{ dayOfWeek: 'asc' }, { startTimeIst: 'asc' }],
      }),
    ]);
    return {
      astrologer,
      canManage: astrologer.userId === user.sub,
      completedSessions,
      liveOrUpcomingCount,
      availability,
    };
  }

  @Get('bookings')
  @Throttle({ default: { limit: 120, ttl: 60000 } })
  async bookings(
    @CurrentUser() user: JwtUserPayload,
    @Query(new ZodValidationPipe(astrologerQueueQuerySchema)) query: AstrologerQueueQueryInput,
  ) {
    const astrologer = await this.resolveAstrologer(user.sub, user.role);
    return queue(this.prisma, astrologer.id, query);
  }

  @Patch('profile')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  async profile(
    @CurrentUser() user: JwtUserPayload,
    @Body(new ZodValidationPipe(updateAstrologerProfileSchema)) body: UpdateAstrologerProfileInput,
  ) {
    const { id } = await this.resolveAstrologer(user.sub);
    const updated = await this.prisma.astrologer.update({
      where: { id, userId: user.sub },
      data: body,
    });
    if (updated.slug === 'acharya-dev-sharma') {
      await this.redis.del('astrologer:primary', 'services:list:all', 'services:list:CONSULTATION');
    }
    return updated;
  }

  @Patch('bookings/:id/status')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  async transition(
    @CurrentUser() user: JwtUserPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(astrologerUpdateBookingStatusSchema))
    body: AstrologerUpdateBookingStatusInput,
  ) {
    const { id: astrologerId } = await this.resolveAstrologer(user.sub);
    const where = { id, astrologerId, deletedAt: null };
    const booking = await this.prisma.booking.findFirst({
      where,
      select: {
        status: true,
        session: { select: { id: true, status: true, startedAt: true, astrologerId: true } },
      },
    });
    if (!booking) throw new NotFoundException('Booking not found');
    const { session, status } = booking;
    if (!session || session.astrologerId !== astrologerId)
      throw new BadRequestException('Missing or inconsistent consultation');
    if (status !== body.status) {
      const scheduled = status === 'CONFIRMED' || status === 'RESCHEDULED';
      if (
        scheduled &&
        body.status === 'IN_PROGRESS' &&
        !session.startedAt &&
        (session.status === 'SCHEDULED' || session.status === 'WAITING')
      ) {
        await this.consultationsService.startSession(id, user.sub, user.role, true);
      } else if (
        status === 'IN_PROGRESS' &&
        body.status === 'COMPLETED' &&
        session.startedAt &&
        (session.status === 'ACTIVE' || session.status === 'PAUSED')
      ) {
        await this.consultationsService.endSession(
          session.id,
          user.sub,
          user.role,
          undefined,
          'COMPLETED_BY_ASTROLOGER',
        );
      } else if (scheduled && body.status === 'NO_SHOW') {
        await this.consultationsService.markNoShow(id, astrologerId, user.sub, body.reason);
      } else
        throw new BadRequestException({
          code: 'INVALID_STATUS_TRANSITION',
          message: 'Invalid booking transition',
        });
    }
    return this.prisma.booking.findUniqueOrThrow({ where, select: bookingFields });
  }

  @Get('payouts')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  async history(
    @CurrentUser() user: JwtUserPayload,
    @Query(new ZodValidationPipe(astrologerPayoutQuerySchema)) query: AstrologerPayoutQueryInput,
  ) {
    const { id } = await this.resolveAstrologer(user.sub);
    return this.payouts.list(query, id);
  }

  @Post('payouts')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async request(
    @CurrentUser() user: JwtUserPayload,
    @Body(new ZodValidationPipe(createPayoutRequestSchema)) body: CreatePayoutRequestInput,
  ) {
    const { id } = await this.resolveAstrologer(user.sub);
    return this.payouts.request(id, user.sub, body);
  }

  @Patch('status')
  async toggleOnline(
    @CurrentUser() user: JwtUserPayload,
    @Body(new ZodValidationPipe(updateAstrologerStatusSchema)) body: UpdateAstrologerStatusInput,
  ) {
    const astrologer = await this.resolveAstrologer(user.sub);
    return this.prisma.astrologer.update({
      where: { id: astrologer.id, userId: user.sub },
      data: body,
    });
  }

  @Patch('availability')
  async updateAvailability(
    @CurrentUser() user: JwtUserPayload,
    @Body(new ZodValidationPipe(updateAvailabilitySchema)) body: UpdateAvailabilityInput,
  ) {
    const astrologer = await this.resolveAstrologer(user.sub);
    const existingRules = await this.prisma.astrologerAvailability.findMany({
      where: { astrologerId: astrologer.id, dayOfWeek: body.dayOfWeek },
    });
    this.availabilityService.assertNoRuleOverlapForUpdate(existingRules, {
      dayOfWeek: body.dayOfWeek,
      startTimeIst: body.startTimeIst,
      endTimeIst: body.endTimeIst,
      slotMinutes: body.slotMinutes,
      isActive: body.isActive,
    });

    return this.prisma.astrologerAvailability.upsert({
      where: {
        astrologerId_dayOfWeek_startTimeIst: {
          astrologerId: astrologer.id,
          dayOfWeek: body.dayOfWeek,
          startTimeIst: body.startTimeIst,
        },
      },
      update: {
        endTimeIst: body.endTimeIst,
        slotMinutes: body.slotMinutes ?? 30,
        isActive: body.isActive ?? true,
      },
      create: {
        astrologerId: astrologer.id,
        dayOfWeek: body.dayOfWeek,
        startTimeIst: body.startTimeIst,
        endTimeIst: body.endTimeIst,
        slotMinutes: body.slotMinutes ?? 30,
        isActive: body.isActive ?? true,
      },
    });
  }

  @Post('sessions/:sessionId/remedies')
  async prescribeRemedies(
    @CurrentUser() user: JwtUserPayload,
    @Param('sessionId') sessionId: string,
    @Body(new ZodValidationPipe(prescribeRemediesSchema)) body: PrescribeRemediesInput,
  ) {
    const session = await this.prisma.consultationSession.findFirst({
      where: { OR: [{ id: sessionId }, { bookingId: sessionId }] },
      include: { booking: true, astrologer: true },
    });
    if (!session) {
      throw new NotFoundException({
        code: 'SESSION_NOT_FOUND',
        message: 'Consultation session not found',
      });
    }

    const astrologer = await this.resolveAstrologer(user.sub);
    if (session.astrologerId !== astrologer.id || session.booking.astrologerId !== astrologer.id) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Not assigned to prescribe remedies for this consultation session',
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.consultationSession.update({
        where: { id: session.id },
        data: {
          remediesJson: body.remedies,
          ...(body.summaryNote ? { summaryNote: body.summaryNote } : {}),
        },
      });

      await tx.notification.create({
        data: {
          userId: session.booking.userId,
          title: 'Vedic Remedies Prescribed',
          body: `${session.astrologer.displayName} saved ${body.remedies.length} remedy recommendation(s) to your consultation sanctuary.`,
        },
      });

      return saved;
    });

    await this.consultationsService.emitToRoom(session.id, 'session:remedies', {
      sessionId: session.id,
      bookingId: session.bookingId,
      remediesJson: updated.remediesJson,
      summaryNote: updated.summaryNote,
      updatedAt: updated.updatedAt.toISOString(),
    });

    return stripSessionModerationFields(updated);
  }
}

@Module({
  imports: [ServicesModule, ConsultationsModule, PayoutsModule],
  controllers: [AstrologerPanelController],
})
export class AstrologerPanelModule {}
