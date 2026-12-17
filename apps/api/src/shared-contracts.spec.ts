import fs from 'fs';
import path from 'path';
import { BadRequestException } from '@nestjs/common';
import * as PrismaEnums from '@prisma/client';
import * as SharedTypes from '@astrodev/types';
import {
  adminWalletAdjustSchema,
  autoRechargeConfigSchema,
  createBroadcastSchema,
  createDossierOrderSchema,
  createPayoutRequestSchema,
  createSupportTicketSchema,
  exportReportQuerySchema,
  paginationSchema,
  poojaOrderSchema,
  prescribeRemediesSchema,
  processRefundSchema,
  updateAstrologerProfileSchema,
  updateAvailabilitySchema,
  updatePlatformSettingsSchema,
  updatePoojaOrderSchema,
  updateSupportTicketSchema,
} from '@astrodev/validations';
import { lastValueFrom, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response.interceptor';
import { ZodValidationPipe } from './common/pipes/zod-validation.pipe';

const SCHEMA_PATH = path.resolve(__dirname, '../prisma/schema.prisma');

const ENUM_PAIRS = [
  ['UserRole', PrismaEnums.UserRole, SharedTypes.UserRole],
  ['ConsultationFormat', PrismaEnums.ConsultationFormat, SharedTypes.ConsultationFormat],
  ['BookingStatus', PrismaEnums.BookingStatus, SharedTypes.BookingStatus],
  ['ConsultationStatus', PrismaEnums.ConsultationStatus, SharedTypes.ConsultationStatus],
  ['WalletTransactionType', PrismaEnums.WalletTransactionType, SharedTypes.WalletTransactionType],
  ['PaymentStatus', PrismaEnums.PaymentStatus, SharedTypes.PaymentStatus],
  ['ServiceCategory', PrismaEnums.ServiceCategory, SharedTypes.ServiceCategory],
  [
    'AstrologerVerificationStatus',
    PrismaEnums.AstrologerVerificationStatus,
    SharedTypes.AstrologerVerificationStatus,
  ],
  ['TicketStatus', PrismaEnums.TicketStatus, SharedTypes.TicketStatus],
  ['PayoutStatus', PrismaEnums.PayoutStatus, SharedTypes.PayoutStatus],
  ['AdjustmentStatus', PrismaEnums.AdjustmentStatus, SharedTypes.AdjustmentStatus],
  ['DossierOrderStatus', PrismaEnums.DossierOrderStatus, SharedTypes.DossierOrderStatus],
  ['BroadcastAudience', PrismaEnums.BroadcastAudience, SharedTypes.BroadcastAudience],
  ['BroadcastChannel', PrismaEnums.BroadcastChannel, SharedTypes.BroadcastChannel],
  ['BroadcastStatus', PrismaEnums.BroadcastStatus, SharedTypes.BroadcastStatus],
  ['PromoBonusType', PrismaEnums.PromoBonusType, SharedTypes.PromoBonusType],
  ['RefundTarget', PrismaEnums.RefundTarget, SharedTypes.RefundTarget],
  ['ReviewModerationStatus', PrismaEnums.ReviewModerationStatus, SharedTypes.ReviewModerationStatus],
] as const;

describe('Phase 2A.2 Shared Contracts & Prisma Parity', () => {
  it('exports all 18 Prisma enums in @astrodev/types with exact value parity', () => {
    const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
    const prismaEnumNames = [...schema.matchAll(/^enum\s+([A-Za-z0-9_]+)\s+\{/gm)].map((m) => m[1]);

    expect(prismaEnumNames).toHaveLength(18);
    expect(ENUM_PAIRS).toHaveLength(prismaEnumNames.length);

    for (const [name, prismaEnum, sharedEnum] of ENUM_PAIRS) {
      expect(prismaEnumNames).toContain(name);
      expect(sharedEnum).toEqual(prismaEnum);
    }
  });

  it('integrates new and hardened schemas cleanly with NestJS ZodValidationPipe', () => {
    const pipes = [
      new ZodValidationPipe(paginationSchema),
      new ZodValidationPipe(autoRechargeConfigSchema),
      new ZodValidationPipe(createSupportTicketSchema),
      new ZodValidationPipe(createDossierOrderSchema),
      new ZodValidationPipe(poojaOrderSchema),
      new ZodValidationPipe(processRefundSchema),
      new ZodValidationPipe(updateAstrologerProfileSchema),
      new ZodValidationPipe(updateAvailabilitySchema),
      new ZodValidationPipe(prescribeRemediesSchema),
      new ZodValidationPipe(createPayoutRequestSchema),
      new ZodValidationPipe(adminWalletAdjustSchema),
      new ZodValidationPipe(createBroadcastSchema),
      new ZodValidationPipe(updatePlatformSettingsSchema),
      new ZodValidationPipe(updateSupportTicketSchema),
      new ZodValidationPipe(exportReportQuerySchema),
      new ZodValidationPipe(updatePoojaOrderSchema),
    ];

    expect(pipes).toHaveLength(16);

    const paginationPipe = new ZodValidationPipe(paginationSchema);
    expect(paginationPipe.transform({ page: '2', limit: '25' })).toEqual({ page: 2, limit: 25 });

    const ticketPipe = new ZodValidationPipe(createSupportTicketSchema);
    expect(() => ticketPipe.transform({ fullName: 'A', mobile: 'bad', message: 'short' })).toThrow(
      BadRequestException,
    );
  });

  it('keeps public response contracts free of sensitive credential keys', () => {
    const typesSource = fs.readFileSync(
      path.resolve(__dirname, '../../../packages/types/src/index.ts'),
      'utf8',
    );
    const sensitiveFieldPattern =
      /\b(passwordHash|codeHash|refreshTokenHash|accessToken|refreshToken|gatewaySignature|privateKey|secretKey)\b/;
    expect(sensitiveFieldPattern.test(typesSource)).toBe(false);
  });

  it('matches ResponseEnvelopeInterceptor output to ApiSuccessResponse and ApiPaginatedResponse', async () => {
    const interceptor = new ResponseEnvelopeInterceptor();
    const paged: SharedTypes.PaginatedResponse<SharedTypes.NotificationItem> = {
      items: [
        {
          id: 'notif_1',
          userId: 'user_1',
          broadcastId: null,
          title: 'Booking Confirmed',
          body: 'Your session is confirmed.',
          channel: SharedTypes.BroadcastChannel.IN_APP,
          readAt: null,
          isRead: false,
          createdAt: '2026-12-14T10:00:00.000Z',
        },
      ],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    };

    const wrapped = (await lastValueFrom(
      interceptor.intercept({} as never, { handle: () => of(paged) }),
    )) as SharedTypes.ApiPaginatedResponse<SharedTypes.NotificationItem>;

    expect(wrapped.success).toBe(true);
    expect(wrapped.data).toHaveLength(1);
    expect(wrapped.meta).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });
    expect(typeof wrapped.timestamp).toBe('string');
  });
});
