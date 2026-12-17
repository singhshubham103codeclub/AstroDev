import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type ConsultationFormat } from '@prisma/client';
import type { AstrologerEarningsSummary } from '@astrodev/types';
import { transferReferenceSchema } from '@astrodev/validations';
import { z } from 'zod';
import type { PrismaService } from '../../database/prisma.service';

type Tx = Prisma.TransactionClient;

export async function lockAstrologer(tx: Tx, id: string) {
  const [owner] = await tx.$queryRaw<{ userId: string }[]>`
    SELECT user_id AS "userId" FROM astrologers WHERE id = ${id} FOR UPDATE`;
  if (!owner) throw new NotFoundException('Astrologer not found');
  return owner.userId;
}

// Aggregate in PostgreSQL so lifetime earnings require at most eight buckets per format.
// The candidate is only used to preview a deduction, including the new per-session rounding.
export async function earnings(
  tx: Tx,
  astrologerId: string,
  candidate?: { sessionId: string; amountPaise: number },
): Promise<AstrologerEarningsSummary> {
  const groups = await tx.$queryRaw<
    { format: ConsultationFormat; daysAgo: number; revenue: bigint; commission: bigint }[]
  >`
    WITH adjusted AS (
      SELECT c.format, c.commission_percent,
        (timezone('Asia/Kolkata', now())::date - (c.ended_at + interval '330 minutes')::date) AS age,
        c.total_charged_paise - COALESCE((
          SELECT SUM(a.amount_paise) FROM consultation_adjustments a
          WHERE a.session_id = c.id AND a.status = 'APPLIED'
        ),0) - CASE WHEN c.id = ${candidate?.sessionId ?? null} THEN ${candidate?.amountPaise ?? 0} ELSE 0 END AS revenue
      FROM matched_consultation_charges c
      WHERE c.astrologer_id = ${astrologerId} AND c.commission_percent IS NOT NULL
    )
    SELECT format, CASE WHEN age BETWEEN 0 AND 6 THEN age ELSE 7 END AS "daysAgo",
      SUM(revenue)::bigint AS revenue, SUM((revenue * commission_percent + 50) / 100)::bigint AS commission
    FROM adjusted GROUP BY 1,2`;
  const formatRevenue = { CHAT: 0, AUDIO: 0, VIDEO: 0 };
  const dailyRevenue = Array.from({ length: 7 }, (_, i) => ({
    date: new Date(Date.now() + 330 * 60000 - (6 - i) * 86400000).toISOString().slice(0, 10),
    amountPaise: 0,
  }));
  let totalEarnedPaise = 0,
    platformCommissionPaise = 0;
  for (const group of groups) {
    totalEarnedPaise += Number(group.revenue);
    platformCommissionPaise += Number(group.commission);
    formatRevenue[group.format] += Number(group.revenue);
    const day = dailyRevenue[6 - group.daysAgo];
    if (day) day.amountPaise += Number(group.revenue);
  }
  const totals = await tx.astrologerPayout.groupBy({
    by: ['status'],
    where: { astrologerId },
    _sum: { netAmountPaise: true },
  });
  const amounts = { PROCESSING: 0, SETTLED: 0, REJECTED: 0 };
  for (const row of totals) amounts[row.status] = row._sum.netAmountPaise ?? 0;
  const totalRequestedOrSettledPaise = amounts.PROCESSING + amounts.SETTLED;
  const netEarningsPaise = totalEarnedPaise - platformCommissionPaise;
  const pending = await tx.consultationAdjustment.findFirst({
    where: { session: { astrologerId }, status: 'PENDING' },
    select: { id: true },
  });
  const reconciliationPending = !!pending || netEarningsPaise < totalRequestedOrSettledPaise;
  return {
    totalEarnedPaise,
    platformCommissionPaise,
    netEarningsPaise,
    totalRequestedOrSettledPaise,
    availableForPayoutPaise: reconciliationPending
      ? 0
      : netEarningsPaise - totalRequestedOrSettledPaise,
    processingPaise: amounts.PROCESSING,
    settledPaise: amounts.SETTLED,
    rejectedPaise: amounts.REJECTED,
    reconciliationPending,
    formatRevenue,
    dailyRevenue,
  };
}

const adjustmentSchema = z
  .object({
    operatorId: z.string().min(1),
    sessionId: z.string().min(1),
    evidenceReference: transferReferenceSchema,
    amountPaise: z.number().int().positive().max(2147483647),
  })
  .strict();

export async function reconcile(db: PrismaService, input: unknown, dryRun = true) {
  const data = adjustmentSchema.parse(input);
  return db.$transaction(async (tx) => {
    const operator = await tx.user.findFirst({
      where: { id: data.operatorId, role: { code: 'ADMIN' }, isActive: true, deletedAt: null },
    });
    if (!operator) throw new ForbiddenException('Active admin required');
    const { astrologerId } = await tx.consultationSession.findUniqueOrThrow({
      where: { id: data.sessionId },
    });
    if ((await lockAstrologer(tx, astrologerId)) === operator.id)
      throw new ForbiddenException('Cannot adjust own earnings');
    const previous = await tx.consultationAdjustment.findUnique({
      where: { evidenceReference: data.evidenceReference },
    });
    if (previous) {
      if (previous.sessionId !== data.sessionId || previous.amountPaise !== data.amountPaise)
        throw new ConflictException('Conflicting evidence');
      if (previous.status === 'APPLIED') return { status: previous.status, dryRun };
    }
    const [charge] = await tx.$queryRaw<{ remaining: bigint }[]>`
      SELECT total_charged_paise - COALESCE((SELECT SUM(amount_paise) FROM consultation_adjustments
        WHERE session_id=c.id AND evidence_reference <> ${data.evidenceReference}),0) AS remaining
      FROM matched_consultation_charges c WHERE id=${data.sessionId} AND commission_percent IS NOT NULL`;
    if (!charge || charge.remaining < data.amountPaise)
      throw new BadRequestException('No matching charge or deduction exceeds charge');
    const preview = await earnings(tx, astrologerId, data);
    const status =
      preview.netEarningsPaise < preview.totalRequestedOrSettledPaise ? 'PENDING' : 'APPLIED';
    if (!dryRun && previous?.status !== status) {
      const adjustment = previous
        ? await tx.consultationAdjustment.update({
            where: { id: previous.id },
            data: { status, appliedAt: new Date() },
          })
        : await tx.consultationAdjustment.create({
            data: { ...data, status, appliedAt: status === 'APPLIED' ? new Date() : null },
          });
      await tx.adminAuditLog.create({
        data: {
          actorId: operator.id,
          action: 'CONSULTATION_ADJUSTMENT',
          entityType: 'ConsultationAdjustment',
          entityId: adjustment.id,
          afterJson: { status, amountPaise: data.amountPaise, sessionId: data.sessionId },
        },
      });
    }
    return { status, dryRun };
  });
}
