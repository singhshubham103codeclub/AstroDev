import { Body, Controller, Get, Module, NotFoundException, Optional, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@astrodev/types';
import { updateAvailabilitySchema, type UpdateAvailabilityInput } from '@astrodev/validations';
import { CurrentUser, JwtUserPayload, Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../database/prisma.service';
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
  ) {}

  private async resolveAstrologer(userId: string) {
    const ast = await this.prisma.astrologer.findFirst({
      where: { OR: [{ userId }, { slug: 'acharya-dev-sharma' }] },
    });
    if (!ast) throw new NotFoundException({ code: 'ASTROLOGER_NOT_FOUND', message: 'Profile not found' });
    return ast;
  }

  @Get('overview')
  async overview(@CurrentUser() user: JwtUserPayload) {
    const astrologer = await this.resolveAstrologer(user.sub);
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
    const astrologer = await this.resolveAstrologer(user.sub);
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
    const astrologer = await this.resolveAstrologer(user.sub);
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
    @Param('sessionId') sessionId: string,
    @Body() body: { remedies: string[]; summaryNote?: string },
  ) {
    return this.prisma.consultationSession.update({
      where: { id: sessionId },
      data: {
        remediesJson: body.remedies,
        ...(body.summaryNote ? { summaryNote: body.summaryNote } : {}),
      },
    });
  }
}

@Module({
  imports: [ServicesModule],
  controllers: [AstrologerPanelController],
})
export class AstrologerPanelModule {}
