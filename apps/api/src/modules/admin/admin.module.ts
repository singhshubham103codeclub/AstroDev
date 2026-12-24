import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Inject,
  Module,
  NotFoundException,
  Optional,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { PaymentStatus, RefundTarget, UserRole, WalletTransactionType } from '@astrodev/types';
import { normalizePagination } from '@astrodev/utils';
import {
  adminRefundsQuerySchema,
  adminTicketFilterSchema,
  processRefundSchema,
  updateSupportTicketSchema,
  upsertServiceSchema,
  type AdminRefundsQueryInput,
  type AdminTicketFilterInput,
  type ProcessRefundInput,
  type UpdateSupportTicketInput,
  type UpsertServiceInput,
} from '@astrodev/validations';
import { CurrentUser, JwtUserPayload, Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../database/prisma.service';
import { HmacPaymentGatewayAdapter } from '../../integrations/adapters/default-providers.adapter';
import {
  PAYMENT_GATEWAY_PROVIDER,
  PaymentGatewayProvider,
} from '../../integrations/interfaces/providers.interface';
import { AuthModule } from '../auth/auth.module';
import { AdminCustomersController } from './admin-customers.controller';
import { CustomerGovernanceService, customerSelect, customerSummary } from './customer-governance.service';
import { AdminAstrologersController } from './admin-astrologers.controller';
import { AstrologerGovernanceService } from './astrologer-governance.service';
import { ReviewsModule } from '../reviews/reviews.module';
import { AdminReviewsController } from './admin-reviews.controller';
import { SupportModule } from '../support/support.module';
import { SupportService } from '../support/support.service';

function isPrismaUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

@ApiTags('Admin')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin')
export class AdminController {
  private readonly gateway: PaymentGatewayProvider;
  private readonly supportService: SupportService;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(PAYMENT_GATEWAY_PROVIDER) gateway?: PaymentGatewayProvider,
    @Optional() supportService?: SupportService,
  ) {
    this.gateway = gateway ?? new HmacPaymentGatewayAdapter();
    this.supportService = supportService ?? new SupportService(prisma);
  }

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
        select: customerSelect,
        orderBy: { createdAt: 'desc' },
        skip: pg.skip,
        take: pg.limit,
      }),
      this.prisma.user.count({ where: { deletedAt: null } }),
    ]);

    return {
      items: items.map(customerSummary),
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

  @Get('refunds')
  async listRefunds(
    @Query(new ZodValidationPipe(adminRefundsQuerySchema)) query: AdminRefundsQueryInput,
  ) {
    const pg = normalizePagination(query.page, query.limit);
    const where: Prisma.RefundWhereInput = {};
    if (query.status) {
      where.status = query.status.trim().toUpperCase();
    }
    if (query.paymentId) {
      where.paymentId = query.paymentId;
    }
    if (query.refundTarget) {
      where.refundTarget = query.refundTarget;
    }

    const [items, total] = await Promise.all([
      this.prisma.refund.findMany({
        where,
        include: {
          payment: { select: { id: true, gatewayOrderId: true, amountPaise: true } },
          user: { select: { id: true, fullName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: pg.skip,
        take: pg.limit,
      }),
      this.prisma.refund.count({ where }),
    ]);

    return {
      items,
      meta: {
        page: pg.page,
        limit: pg.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / pg.limit)),
      },
    };
  }

  @Post('refunds')
  async processRefund(
    @CurrentUser() admin: JwtUserPayload,
    @Body(new ZodValidationPipe(processRefundSchema)) body: ProcessRefundInput,
  ) {
    const target = body.refundTarget ?? RefundTarget.WALLET;

    const assertIdempotentMatch = (existing: {
      paymentId: string | null;
      amountPaise: number;
      refundTarget: RefundTarget | string;
    }) => {
      if (
        existing.paymentId !== body.paymentId ||
        existing.amountPaise !== body.amountPaise ||
        existing.refundTarget !== target
      ) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_KEY_CONFLICT',
          message: 'Refund idempotency key already used with different parameters.',
        });
      }
    };

    if (target === RefundTarget.WALLET) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          if (body.idempotencyKey) {
            const byKey = await tx.refund.findUnique({
              where: { idempotencyKey: body.idempotencyKey },
            });
            if (byKey) {
              assertIdempotentMatch(byKey);
              return byKey;
            }
            const existingTx = await tx.walletTransaction.findUnique({
              where: { idempotencyKey: `refund_idem_${body.idempotencyKey}` },
            });
            if (existingTx?.referenceId) {
              const existingRefund = await tx.refund.findUnique({
                where: { id: existingTx.referenceId },
              });
              if (existingRefund) {
                assertIdempotentMatch(existingRefund);
                return existingRefund;
              }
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
            where: {
              paymentId: payment.id,
              status: { in: ['PENDING', 'PROCESSED'] },
            },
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
              status: 'PROCESSED',
              refundTarget: RefundTarget.WALLET,
              idempotencyKey: body.idempotencyKey ?? null,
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

          const processedTotals = await tx.refund.aggregate({
            where: { paymentId: payment.id, status: 'PROCESSED' },
            _sum: { amountPaise: true },
          });
          const newTotalRefunded = processedTotals._sum.amountPaise ?? body.amountPaise;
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
              beforeJson: { status: payment.status, alreadyRefundedPaise } as Prisma.InputJsonValue,
              afterJson: refund as unknown as Prisma.InputJsonValue,
            },
          });

          return refund;
        });
      } catch (err) {
        if (body.idempotencyKey && isPrismaUniqueConstraintError(err)) {
          const existing = await this.prisma.refund.findUnique({
            where: { idempotencyKey: body.idempotencyKey },
          });
          if (existing) {
            assertIdempotentMatch(existing);
            return existing;
          }
        }
        throw err;
      }
    }

    // RefundTarget.SOURCE_GATEWAY: persist PENDING before gateway dispatch, reconcile without internal wallet credit.
    let pendingReservation: {
      refundId: string;
      paymentId: string;
      paymentStatus: PaymentStatus | string;
      gatewayPaymentId: string;
      alreadyRefundedPaise: number;
      replayedRefund?: unknown;
    };

    try {
      pendingReservation = await this.prisma.$transaction(async (tx) => {
        if (body.idempotencyKey) {
          const existing = await tx.refund.findUnique({
            where: { idempotencyKey: body.idempotencyKey },
          });
          if (existing) {
            assertIdempotentMatch(existing);
            return {
              refundId: existing.id,
              paymentId: existing.paymentId ?? body.paymentId,
              paymentStatus: PaymentStatus.CAPTURED,
              gatewayPaymentId: '',
              alreadyRefundedPaise: 0,
              replayedRefund: existing,
            };
          }
        }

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
        if (!payment.gatewayPaymentId) {
          throw new BadRequestException({
            code: 'GATEWAY_PAYMENT_ID_MISSING',
            message: 'Cannot issue a source-gateway refund without a captured gateway payment ID.',
          });
        }

        const refundTotals = await tx.refund.aggregate({
          where: {
            paymentId: payment.id,
            status: { in: ['PENDING', 'PROCESSED'] },
          },
          _sum: { amountPaise: true },
        });
        const alreadyRefundedPaise = refundTotals._sum.amountPaise ?? 0;

        if (alreadyRefundedPaise + body.amountPaise > payment.amountPaise) {
          throw new BadRequestException({
            code: 'REFUND_EXCEEDS_PAYMENT',
            message: `Refund exceeds remaining refundable amount (remaining: ${payment.amountPaise - alreadyRefundedPaise} paise).`,
          });
        }

        const pendingRefund = await tx.refund.create({
          data: {
            paymentId: payment.id,
            userId: payment.userId,
            amountPaise: body.amountPaise,
            reason: body.reason,
            status: 'PENDING',
            refundTarget: RefundTarget.SOURCE_GATEWAY,
            idempotencyKey: body.idempotencyKey ?? null,
            processedBy: admin.sub,
          },
        });

        return {
          refundId: pendingRefund.id,
          paymentId: payment.id,
          paymentStatus: payment.status,
          gatewayPaymentId: payment.gatewayPaymentId,
          alreadyRefundedPaise,
        };
      });
    } catch (err) {
      if (body.idempotencyKey && isPrismaUniqueConstraintError(err)) {
        const existing = await this.prisma.refund.findUnique({
          where: { idempotencyKey: body.idempotencyKey },
        });
        if (existing) {
          assertIdempotentMatch(existing);
          return existing;
        }
      }
      throw err;
    }

    if (pendingReservation.replayedRefund) {
      return pendingReservation.replayedRefund;
    }

    try {
      const gatewayResult = await this.gateway.createRefund({
        gatewayPaymentId: pendingReservation.gatewayPaymentId,
        amountPaise: body.amountPaise,
        reason: body.reason,
        idempotencyKey: body.idempotencyKey ?? pendingReservation.refundId,
      });

      return await this.prisma.$transaction(async (tx) => {
        if (gatewayResult.status === 'failed') {
          const failedRefund = await tx.refund.update({
            where: { id: pendingReservation.refundId },
            data: {
              status: 'FAILED',
              gatewayRefundId: gatewayResult.gatewayRefundId,
            },
          });
          await tx.adminAuditLog.create({
            data: {
              actorId: admin.sub,
              action: 'REFUND_GATEWAY_FAILED',
              entityType: 'PAYMENT',
              entityId: pendingReservation.paymentId,
              beforeJson: { status: pendingReservation.paymentStatus } as Prisma.InputJsonValue,
              afterJson: failedRefund as unknown as Prisma.InputJsonValue,
            },
          });
          throw new BadRequestException({
            code: 'REFUND_GATEWAY_FAILED',
            message: 'Payment gateway reported refund failure.',
          });
        }

        const nextRefundStatus = gatewayResult.status === 'processed' ? 'PROCESSED' : 'PENDING';
        const updatedRefund = await tx.refund.update({
          where: { id: pendingReservation.refundId },
          data: {
            status: nextRefundStatus,
            gatewayRefundId: gatewayResult.gatewayRefundId,
          },
        });

        if (nextRefundStatus === 'PROCESSED') {
          const processedTotals = await tx.refund.aggregate({
            where: { paymentId: pendingReservation.paymentId, status: 'PROCESSED' },
            _sum: { amountPaise: true },
          });
          const payment = await tx.payment.findUniqueOrThrow({
            where: { id: pendingReservation.paymentId },
          });
          const processedSum = processedTotals._sum.amountPaise ?? body.amountPaise;
          await tx.payment.update({
            where: { id: payment.id },
            data: {
              status:
                processedSum >= payment.amountPaise
                  ? PaymentStatus.REFUNDED
                  : PaymentStatus.PARTIALLY_REFUNDED,
            },
          });
        }

        await tx.adminAuditLog.create({
          data: {
            actorId: admin.sub,
            action:
              nextRefundStatus === 'PROCESSED'
                ? 'REFUND_ISSUED_GATEWAY'
                : 'REFUND_PENDING_GATEWAY',
            entityType: 'PAYMENT',
            entityId: pendingReservation.paymentId,
            beforeJson: {
              status: pendingReservation.paymentStatus,
              alreadyRefundedPaise: pendingReservation.alreadyRefundedPaise,
            } as Prisma.InputJsonValue,
            afterJson: updatedRefund as unknown as Prisma.InputJsonValue,
          },
        });

        return updatedRefund;
      });
    } catch (err) {
      if (err instanceof BadRequestException && (err.getResponse() as { code?: string })?.code === 'REFUND_GATEWAY_FAILED') {
        throw err;
      }
      const errCode =
        err instanceof BadRequestException || err instanceof NotFoundException
          ? (err.getResponse() as { code?: string })?.code
          : err instanceof Error
            ? err.name
            : '';

      // Definitive gateway rejections or unconfigured errors release the pending slot as FAILED.
      // Network timeouts with an idempotency key stay PENDING so retries cannot issue a second gateway refund.
      if (errCode !== 'GatewayTimeoutException' && errCode !== 'REFUND_GATEWAY_TIMEOUT') {
        await this.prisma.refund
          .updateMany({
            where: { id: pendingReservation.refundId, status: 'PENDING' },
            data: { status: 'FAILED' },
          })
          .catch(() => undefined);
      }
      throw err;
    }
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

  @Get('tickets')
  listTickets(
    @Query(new ZodValidationPipe(adminTicketFilterSchema)) query: AdminTicketFilterInput,
  ) {
    return this.supportService.listAdminTickets(query);
  }

  @Patch('tickets/:id')
  updateTicket(
    @CurrentUser() admin: JwtUserPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateSupportTicketSchema)) body: UpdateSupportTicketInput,
    @Req() req: { ip?: string },
  ) {
    return this.supportService.updateAdminTicket(admin.sub, id, body, req?.ip ?? null);
  }
}

@Module({
  imports: [SupportModule, ReviewsModule, AuthModule],
  controllers: [
    AdminController,
    AdminReviewsController,
    AdminCustomersController,
    AdminAstrologersController,
  ],
  providers: [CustomerGovernanceService, AstrologerGovernanceService],
})
export class AdminModule {}
