import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Module,
  NotFoundException,
  Optional,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@astrodev/types';
import {
  prescribeRemediesSchema,
  updateAvailabilitySchema,
  type PrescribeRemediesInput,
  type UpdateAvailabilityInput,
} from '@astrodev/validations';
import { CurrentUser, JwtUserPayload, Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../database/prisma.service';
import { ConsultationsModule } from '../consultations/consultations.module';
import { ConsultationsService } from '../consultations/consultations.service';
import { AvailabilityService } from '../services/availability.service';
import { ServicesModule } from '../services/services.module';

@ApiTags('Astrologer Panel')
@ApiBearerAuth()
@Roles(UserRole.ASTROLOGER, UserRole.ADMIN)
@Controller('astrologer-panel')
export class AstrologerPanelController {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly availabilityService?: AvailabilityService,
    @Optional() private readonly consultationsService?: ConsultationsService,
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

    throw new NotFoundException({ code: 'ASTROLOGER_NOT_FOUND', message: 'Astrologer profile not found' });
  }

  @Get('overview')
  async overview(@CurrentUser() user: JwtUserPayload) {
    const astrologer = await this.resolveAstrologer(user.sub, user.role);
    const [bookings, sessions, availability] = await Promise.all([
      this.prisma.booking.findMany({
        where: { astrologerId: astrologer.id, deletedAt: null },
        include: {
          user: { select: { id: true, fullName: true, phone: true } },
          service: true,
          birthProfile: true,
          session: true,
        },
        orderBy: { scheduledStartAt: 'desc' },
        take: 30,
      }),
      this.prisma.consultationSession.aggregate({
        where: { astrologerId: astrologer.id, status: 'COMPLETED' },
        _sum: { totalChargedPaise: true, billedSeconds: true },
        _count: { id: true },
      }),
      this.prisma.astrologerAvailability.findMany({
        where: { astrologerId: astrologer.id },
        orderBy: { dayOfWeek: 'asc' },
      }),
    ]);

    return {
      astrologer,
      earningsPaise: sessions._sum.totalChargedPaise ?? 0,
      completedSessions: sessions._count.id,
      totalBilledMinutes: Math.round((sessions._sum.billedSeconds ?? 0) / 60),
      bookings,
      availability,
    };
  }

  @Patch('status')
  async toggleOnline(@CurrentUser() user: JwtUserPayload, @Body('isOnline') isOnline: boolean) {
    const astrologer = await this.resolveAstrologer(user.sub, user.role);
    return this.prisma.astrologer.update({
      where: { id: astrologer.id },
      data: { isOnline: Boolean(isOnline) },
    });
  }

  @Patch('availability')
  async updateAvailability(
    @CurrentUser() user: JwtUserPayload,
    @Body(new ZodValidationPipe(updateAvailabilitySchema)) body: UpdateAvailabilityInput,
  ) {
    const astrologer = await this.resolveAstrologer(user.sub, user.role);
    const existingRules = await this.prisma.astrologerAvailability.findMany({
      where: { astrologerId: astrologer.id, dayOfWeek: body.dayOfWeek },
    });
    const checker = this.availabilityService ?? new AvailabilityService(this.prisma);
    checker.assertNoRuleOverlapForUpdate(existingRules, {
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

    if (user.role !== UserRole.ADMIN) {
      const astrologer = await this.resolveAstrologer(user.sub, user.role);
      if (session.astrologerId !== astrologer.id) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Not assigned to prescribe remedies for this consultation session',
        });
      }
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

    this.consultationsService?.emitToRoom(session.id, 'session:remedies', {
      sessionId: session.id,
      bookingId: session.bookingId,
      remediesJson: updated.remediesJson,
      summaryNote: updated.summaryNote,
      updatedAt: updated.updatedAt.toISOString(),
    });

    return updated;
  }
}

@Module({
  imports: [ServicesModule, ConsultationsModule],
  controllers: [AstrologerPanelController],
})
export class AstrologerPanelModule {}
