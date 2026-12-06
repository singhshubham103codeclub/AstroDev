import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PaymentStatus, ServiceCategory, UserRole, WalletTransactionType } from '@astrodev/types';
import { normalizePagination } from '@astrodev/utils';
import { CurrentUser, JwtUserPayload, Roles } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../database/prisma.service';

@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('analytics')
  async getAnalytics() {
    const [totalUsers, totalBookings, capturedPayments, totalRefunds, recentLogs] =
      await Promise.all([
        this.prisma.user.count({ where: { deletedAt: null } }),
        this.prisma.booking.count({ where: { deletedAt: null } }),
        this.prisma.payment.aggregate({
          where: { status: PaymentStatus.CAPTURED },
          _sum: { amountPaise: true },
          _count: { id: true },
        }),
        this.prisma.refund.aggregate({
          _sum: { amountPaise: true },
          _count: { id: true },
        }),
        this.prisma.adminAuditLog.findMany({
          include: { actor: { select: { fullName: true, email: true } } },
          orderBy: { createdAt: 'desc' },
          take: 25,
        }),
      ]);

    return {
      metrics: {
        totalUsers,
        totalBookings,
        grossRevenuePaise: capturedPayments._sum.amountPaise ?? 0,
        capturedPaymentCount: capturedPayments._count.id,
        totalRefundedPaise: totalRefunds._sum.amountPaise ?? 0,
        refundCount: totalRefunds._count.id,
      },
      recentLogs,
    };
  }

  @Get('customers')
  async listCustomers(@Query('page') page?: string, @Query('limit') limit?: string) {
    const pg = normalizePagination(page ? Number(page) : 1, limit ? Number(limit) : 20);
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where: { deletedAt: null },
        include: { role: true, wallet: true },
        orderBy: { createdAt: 'desc' },
        skip: pg.skip,
        take: pg.limit,
      }),
      this.prisma.user.count({ where: { deletedAt: null } }),
    ]);

    return {
      items: items.map(({ passwordHash: _pw, ...safe }) => safe),
      meta: {
        page: pg.page,
        limit: pg.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / pg.limit)),
      },
    };
  }

  @Get('bookings')
  async listBookings() {
    return this.prisma.booking.findMany({
      where: { deletedAt: null },
      include: {
        user: { select: { id: true, fullName: true, phone: true } },
        service: true,
        astrologer: true,
        session: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  @Get('payments')
  async listPayments() {
    return this.prisma.payment.findMany({
      include: { user: { select: { id: true, fullName: true, email: true } }, refunds: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  @Post('refunds')
  async processRefund(
    @CurrentUser() admin: JwtUserPayload,
    @Body() body: { paymentId: string; amountPaise: number; reason: string },
  ) {
    if (!body.paymentId || body.amountPaise <= 0 || !body.reason) {
      throw new BadRequestException({ code: 'INVALID_REFUND', message: 'Payment ID, amount, and reason required' });
    }

    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({ where: { id: body.paymentId } });
      if (!payment) {
        throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment not found' });
      }
      if (body.amountPaise > payment.amountPaise) {
        throw new BadRequestException({ code: 'REFUND_EXCEEDS_PAYMENT', message: 'Refund exceeds payment amount' });
      }

      const refund = await tx.refund.create({
        data: {
          paymentId: payment.id,
          userId: payment.userId,
          amountPaise: body.amountPaise,
          reason: body.reason,
          processedBy: admin.sub,
        },
      });

      const wallet = await tx.wallet.upsert({
        where: { userId: payment.userId },
        update: { balancePaise: { increment: body.amountPaise } },
        create: { userId: payment.userId, balancePaise: body.amountPaise },
      });

      await tx.walletTransaction.create({
        data: {
          walletId: wallet.id,
          userId: payment.userId,
          type: WalletTransactionType.REFUND_CREDIT,
          amountPaise: body.amountPaise,
          balanceAfterPaise: wallet.balancePaise,
          referenceType: 'REFUND',
          referenceId: refund.id,
          description: `Sansthan Refund: ${body.reason}`,
          idempotencyKey: `refund_${refund.id}`,
        },
      });

      await tx.payment.update({
        where: { id: payment.id },
        data: {
          status:
            body.amountPaise === payment.amountPaise
              ? PaymentStatus.REFUNDED
              : PaymentStatus.PARTIALLY_REFUNDED,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorId: admin.sub,
          action: 'REFUND_ISSUED',
          entityType: 'PAYMENT',
          entityId: payment.id,
          afterJson: refund as object,
        },
      });

      return refund;
    });
  }

  @Post('services')
  async upsertService(
    @CurrentUser() admin: JwtUserPayload,
    @Body()
    body: {
      slug: string;
      name: string;
      category: ServiceCategory;
      description: string;
      durationMinutes: number;
      pricePaise: number;
    },
  ) {
    const service = await this.prisma.service.upsert({
      where: { slug: body.slug },
      update: { ...body, isActive: true, deletedAt: null },
      create: body,
    });

    await this.prisma.adminAuditLog.create({
      data: {
        actorId: admin.sub,
        action: 'SERVICE_UPSERTED',
        entityType: 'SERVICE',
        entityId: service.id,
        afterJson: service as object,
      },
    });

    return service;
  }

  @Patch('services/:id/toggle')
  async toggleService(@CurrentUser() admin: JwtUserPayload, @Param('id') id: string) {
    const current = await this.prisma.service.findUnique({ where: { id } });
    if (!current) throw new NotFoundException({ code: 'SERVICE_NOT_FOUND', message: 'Service not found' });

    const updated = await this.prisma.service.update({
      where: { id },
      data: { isActive: !current.isActive },
    });

    await this.prisma.adminAuditLog.create({
      data: {
        actorId: admin.sub,
        action: 'SERVICE_TOGGLED',
        entityType: 'SERVICE',
        entityId: id,
        beforeJson: { isActive: current.isActive },
        afterJson: { isActive: updated.isActive },
      },
    });

    return updated;
  }
}

@Module({
  controllers: [AdminController],
})
export class AdminModule {}
