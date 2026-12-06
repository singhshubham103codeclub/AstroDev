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
import { Prisma } from '@prisma/client';
import { PaymentStatus, UserRole, WalletTransactionType } from '@astrodev/types';
import { normalizePagination } from '@astrodev/utils';
import {
  processRefundSchema,
  upsertServiceSchema,
  type ProcessRefundInput,
  type UpsertServiceInput,
} from '@astrodev/validations';
import { CurrentUser, JwtUserPayload, Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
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
    @Body(new ZodValidationPipe(processRefundSchema)) body: ProcessRefundInput,
  ) {
    return this.prisma.$transaction(async (tx) => {
      if (body.idempotencyKey) {
        const existingTx = await tx.walletTransaction.findUnique({
          where: { idempotencyKey: `refund_idem_${body.idempotencyKey}` },
        });
        if (existingTx?.referenceId) {
          const existingRefund = await tx.refund.findUnique({
            where: { id: existingTx.referenceId },
          });
          if (existingRefund) return existingRefund;
        }
      }

      // Row-lock payment and ensure it is in a refundable state
      const locked = await tx.$executeRaw`
        UPDATE payments
        SET updated_at = NOW()
        WHERE id = ${body.paymentId}
          AND status IN ('CAPTURED', 'PARTIALLY_REFUNDED')
      `;

      const payment = await tx.payment.findUnique({ where: { id: body.paymentId } });
      if (!payment) {
        throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment not found' });
      }
      if (locked === 0) {
        throw new BadRequestException({
          code: 'PAYMENT_NOT_REFUNDABLE',
          message: `Payment in status ${payment.status} cannot be refunded.`,
        });
      }

      const refundTotals = await tx.refund.aggregate({
        where: { paymentId: payment.id },
        _sum: { amountPaise: true },
      });
      const alreadyRefundedPaise = refundTotals._sum.amountPaise ?? 0;

      if (alreadyRefundedPaise + body.amountPaise > payment.amountPaise) {
        throw new BadRequestException({
          code: 'REFUND_EXCEEDS_PAYMENT',
          message: `Refund exceeds remaining refundable amount (remaining: ${payment.amountPaise - alreadyRefundedPaise} paise).`,
        });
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
          idempotencyKey: body.idempotencyKey
            ? `refund_idem_${body.idempotencyKey}`
            : `refund_${refund.id}`,
        },
      });

      const newTotalRefunded = alreadyRefundedPaise + body.amountPaise;
      await tx.payment.update({
        where: { id: payment.id },
        data: {
          status:
            newTotalRefunded >= payment.amountPaise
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
          afterJson: refund as unknown as Prisma.InputJsonValue,
        },
      });

      return refund;
    });
  }

  @Post('services')
  async upsertService(
    @CurrentUser() admin: JwtUserPayload,
    @Body(new ZodValidationPipe(upsertServiceSchema)) body: UpsertServiceInput,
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
        afterJson: service as unknown as Prisma.InputJsonValue,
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
