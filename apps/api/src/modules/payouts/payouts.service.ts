import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type AstrologerPayout } from '@prisma/client';
import type {
  AstrologerPayoutQueryInput,
  CreatePayoutRequestInput,
  UpdatePayoutStatusInput,
} from '@astrodev/validations';
import { createPayoutRequestSchema } from '@astrodev/validations';
import { PrismaService } from '../../database/prisma.service';
import { pageMeta } from '../reviews/eligibility';
import { earnings, lockAstrologer } from './earnings';

function present<T extends AstrologerPayout>({ idempotencyKey, ...row }: T) {
  // Never expose unvalidated legacy banking details.
  return {
    ...row,
    bankLabel: createPayoutRequestSchema.shape.bankLabel.safeParse(row.bankLabel).success
      ? row.bankLabel
      : 'Destination unavailable',
  };
}
async function checkBalance(tx: Prisma.TransactionClient, id: string) {
  const balance = await earnings(tx, id);
  if (balance.reconciliationPending)
    throw new ConflictException({
      code: 'RECONCILIATION_PENDING',
      message: 'Earnings require reconciliation.',
    });
  return balance.availableForPayoutPaise;
}

@Injectable()
export class PayoutsService {
  constructor(private readonly db: PrismaService) {}

  list({ page, limit, status }: AstrologerPayoutQueryInput, astrologerId?: string) {
    return this.db.$transaction(
      async (tx) => {
        const where = { status, astrologerId };
        const total = await tx.astrologerPayout.count({ where });
        const rows = await tx.astrologerPayout.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * limit,
          take: limit,
          include: { astrologer: { select: { id: true, displayName: true } } },
        });
        const items = rows.map(present);
        const meta = pageMeta(page, limit, total);
        if (!astrologerId) return { items, meta };
        // Keep the summary alongside items inside data, with envelope pagination metadata.
        return { items: { summary: await earnings(tx, astrologerId), items }, meta };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async request(astrologerId: string, userId: string, input: CreatePayoutRequestInput) {
    try {
      return await this.db.$transaction(async (tx) => {
        if ((await lockAstrologer(tx, astrologerId)) !== userId) throw new ForbiddenException();
        const prior = await tx.astrologerPayout.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
        });
        if (prior) {
          if (
            prior.astrologerId !== astrologerId ||
            prior.amountPaise !== input.amountPaise ||
            prior.bankLabel !== input.bankLabel
          )
            throw new ConflictException('Idempotency key already used for a different request');
          return present(prior);
        }
        if (input.amountPaise > (await checkBalance(tx, astrologerId)))
          throw new BadRequestException({
            code: 'INSUFFICIENT_EARNINGS_BALANCE',
            message: 'Insufficient available earnings.',
          });
        const payout = await tx.astrologerPayout.create({
          data: { ...input, astrologerId, netAmountPaise: input.amountPaise },
        });
        const admins = await tx.user.findMany({
          where: { role: { code: 'ADMIN' }, deletedAt: null, isActive: true },
          select: { id: true },
        });
        await tx.notification.createMany({
          data: admins.map(({ id }) => ({
            userId: id,
            title: 'Payout requested',
            body: `Review payout ${payout.payoutCode} in the manual payout queue.`,
          })),
        });
        return present(payout);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException('Idempotency key in use');
      throw error;
    }
  }

  async decide(actorId: string, id: string, input: UpdatePayoutStatusInput) {
    try {
      return await this.db.$transaction(async (tx) => {
        const target = await tx.astrologerPayout.findUnique({
          where: { id },
          select: { astrologerId: true },
        });
        if (!target) throw new NotFoundException('Payout not found');
        const owner = await lockAstrologer(tx, target.astrologerId);
        if (owner === actorId) throw new ForbiddenException('You cannot decide your own payout.');
        const current = await tx.astrologerPayout.findUniqueOrThrow({ where: { id } });
        const settled = input.status === 'SETTLED';
        const gatewayReference = settled ? input.gatewayReference : null;
        const failureReason = settled ? null : input.failureReason;
        if (current.status !== 'PROCESSING') {
          if (
            current.status === input.status &&
            current.processedBy === actorId &&
            current.gatewayReference === gatewayReference &&
            current.failureReason === failureReason
          )
            return present(current);
          throw new ConflictException('Payout already processed');
        }
        if (settled) await checkBalance(tx, current.astrologerId);
        const saved = await tx.astrologerPayout.update({
          where: { id, status: 'PROCESSING' },
          data: {
            status: input.status,
            gatewayReference,
            failureReason,
            processedBy: actorId,
            processedAt: new Date(),
          },
        });
        await tx.adminAuditLog.create({
          data: {
            actorId,
            action: 'ASTROLOGER_PAYOUT_UPDATED',
            entityType: 'AstrologerPayout',
            entityId: id,
            beforeJson: { status: current.status },
            afterJson: {
              status: saved.status,
              netAmountPaise: saved.netAmountPaise,
              transferVerified: settled && input.transferVerified,
            },
          },
        });
        await tx.notification.create({
          data: {
            userId: owner,
            title: settled ? 'Payout settlement recorded' : 'Payout rejected',
            body: `Payout ${saved.payoutCode}: ${failureReason ?? 'Manual transfer verified against bank records.'}`,
          },
        });
        return present(saved);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException('Transfer reference already recorded');
      throw error;
    }
  }
}
