import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  TicketStatus,
  type AdminSupportTicketItem,
  type ApiPaginationMeta,
  type SupportTicketItem,
} from '@astrodev/types';
import { normalizePagination } from '@astrodev/utils';
import type {
  AdminTicketFilterInput,
  CreateSupportTicketInput,
  SupportTicketQueryInput,
  UpdateSupportTicketInput,
} from '@astrodev/validations';
import * as crypto from 'crypto';
import { PrismaService } from '../../database/prisma.service';

const ALLOWED_STATUS_TRANSITIONS: Record<TicketStatus, TicketStatus[]> = {
  [TicketStatus.OPEN]: [TicketStatus.OPEN, TicketStatus.IN_PROGRESS, TicketStatus.RESOLVED],
  [TicketStatus.IN_PROGRESS]: [TicketStatus.IN_PROGRESS, TicketStatus.RESOLVED],
  [TicketStatus.RESOLVED]: [TicketStatus.RESOLVED],
};

function isPrismaUniqueError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

/**
 * Strip ASCII control bytes, script/style blocks, and HTML tags before storing or rendering ticket text.
 */
export function sanitizeSupportText(raw: string, multiline = false): string {
  const withoutControls = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]*>/g, '');

  if (multiline) {
    return withoutControls
      .split(/\r?\n/)
      .map((line) => line.replace(/[ \t]+/g, ' ').trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  return withoutControls.replace(/\s+/g, ' ').trim();
}

function generateTicketCode(): string {
  const year = new Date().getUTCFullYear();
  const token = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `TKT-${year}-${token}`;
}

function toIsoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toCustomerTicketDto(row: {
  id: string;
  ticketCode: string;
  userId: string | null;
  fullName: string;
  mobile: string;
  category: string;
  bookingRef: string | null;
  bookingId: string | null;
  message: string;
  status: string;
  adminReply: string | null;
  resolvedAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}): SupportTicketItem {
  return {
    id: row.id,
    ticketCode: row.ticketCode,
    userId: row.userId,
    fullName: row.fullName,
    mobile: row.mobile,
    category: row.category,
    bookingRef: row.bookingRef,
    bookingId: row.bookingId,
    message: row.message,
    status: row.status as TicketStatus,
    adminReply: row.adminReply,
    // Omit internal admin actor identifier from customer-facing responses.
    resolvedBy: null,
    resolvedAt: toIsoOrNull(row.resolvedAt),
    createdAt: toIsoOrNull(row.createdAt) ?? new Date().toISOString(),
    updatedAt: toIsoOrNull(row.updatedAt) ?? new Date().toISOString(),
  };
}

function toAdminTicketDto(row: {
  id: string;
  ticketCode: string;
  userId: string | null;
  fullName: string;
  mobile: string;
  category: string;
  bookingRef: string | null;
  bookingId: string | null;
  message: string;
  status: string;
  adminReply: string | null;
  resolvedBy: string | null;
  resolvedAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  user?: { id: string; fullName: string; email: string | null } | null;
}): AdminSupportTicketItem {
  return {
    ...toCustomerTicketDto(row),
    resolvedBy: row.resolvedBy,
    user: row.user
      ? { id: row.user.id, fullName: row.user.fullName, email: row.user.email }
      : null,
  };
}

@Injectable()
export class SupportService {
  constructor(private readonly prisma: PrismaService) {}

  async createTicket(userId: string, input: CreateSupportTicketInput): Promise<SupportTicketItem> {
    const cleanFullName = sanitizeSupportText(input.fullName);
    const cleanCategory = sanitizeSupportText(input.category);
    const cleanMessage = sanitizeSupportText(input.message, true);
    const cleanBookingRef = input.bookingRef ? sanitizeSupportText(input.bookingRef) : undefined;

    if (cleanFullName.length < 2 || cleanCategory.length < 2 || cleanMessage.length < 8) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Ticket fields contain insufficient valid content after sanitization.',
      });
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const created = await this.prisma.$transaction(async (tx) => {
          const customer = await tx.user.findUnique({
            where: { id: userId },
            select: { id: true, isActive: true, deletedAt: true },
          });
          if (!customer || !customer.isActive || customer.deletedAt) {
            throw new ForbiddenException({
              code: 'ACCOUNT_DISABLED',
              message: 'Active customer account is required to submit a support ticket.',
            });
          }

          let linkedBookingId: string | null = null;
          let storedBookingRef: string | null = null;

          if (cleanBookingRef) {
            const booking = await tx.booking.findFirst({
              where: {
                deletedAt: null,
                OR: [{ id: cleanBookingRef }, { bookingCode: cleanBookingRef }],
              },
              select: { id: true, userId: true, bookingCode: true },
            });

            if (booking) {
              if (booking.userId !== userId) {
                throw new ForbiddenException({
                  code: 'BOOKING_FORBIDDEN',
                  message: 'You cannot associate a support ticket with another customer booking.',
                });
              }
              linkedBookingId = booking.id;
              storedBookingRef = booking.bookingCode;
            } else {
              const poojaOrder = await tx.poojaOrder.findFirst({
                where: {
                  OR: [{ id: cleanBookingRef }, { orderCode: cleanBookingRef }],
                },
                select: { id: true, userId: true, orderCode: true },
              });
              if (poojaOrder) {
                if (poojaOrder.userId !== userId) {
                  throw new ForbiddenException({
                    code: 'BOOKING_FORBIDDEN',
                    message: 'You cannot associate a support ticket with another customer order.',
                  });
                }
                storedBookingRef = poojaOrder.orderCode;
              } else {
                throw new NotFoundException({
                  code: 'BOOKING_NOT_FOUND',
                  message: 'Referenced booking or order could not be found for your account.',
                });
              }
            }
          }

          return tx.supportTicket.create({
            data: {
              ticketCode: generateTicketCode(),
              userId,
              fullName: cleanFullName,
              mobile: input.mobile.trim(),
              category: cleanCategory,
              bookingRef: storedBookingRef,
              bookingId: linkedBookingId,
              message: cleanMessage,
              status: TicketStatus.OPEN,
            },
          });
        });

        return toCustomerTicketDto(created);
      } catch (err) {
        if (isPrismaUniqueError(err) && attempt < 2) {
          continue;
        }
        throw err;
      }
    }

    throw new ConflictException({
      code: 'TICKET_CODE_CONFLICT',
      message: 'Could not allocate unique ticket reference; please retry.',
    });
  }

  async listCustomerTickets(
    userId: string,
    query: SupportTicketQueryInput,
  ): Promise<{ items: SupportTicketItem[]; meta: ApiPaginationMeta }> {
    const pg = normalizePagination(query.page, query.limit);
    const where: Prisma.SupportTicketWhereInput = {
      userId,
      ...(query.status ? { status: query.status } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.supportTicket.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: pg.skip,
        take: pg.limit,
      }),
      this.prisma.supportTicket.count({ where }),
    ]);

    return {
      items: items.map(toCustomerTicketDto),
      meta: {
        page: pg.page,
        limit: pg.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / pg.limit)),
      },
    };
  }

  async listAdminTickets(
    query: AdminTicketFilterInput,
  ): Promise<{ items: AdminSupportTicketItem[]; meta: ApiPaginationMeta }> {
    const pg = normalizePagination(query.page, query.limit);
    const searchTerm = query.search ? sanitizeSupportText(query.search) : '';
    const categoryTerm = query.category ? sanitizeSupportText(query.category) : '';

    const where: Prisma.SupportTicketWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(categoryTerm
        ? { category: { equals: categoryTerm, mode: 'insensitive' } }
        : {}),
      ...(searchTerm
        ? {
            OR: [
              { ticketCode: { contains: searchTerm, mode: 'insensitive' } },
              { category: { contains: searchTerm, mode: 'insensitive' } },
              { fullName: { contains: searchTerm, mode: 'insensitive' } },
              { mobile: { contains: searchTerm, mode: 'insensitive' } },
              { bookingRef: { contains: searchTerm, mode: 'insensitive' } },
              { user: { is: { email: { contains: searchTerm, mode: 'insensitive' } } } },
              { user: { is: { fullName: { contains: searchTerm, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.supportTicket.findMany({
        where,
        include: {
          user: { select: { id: true, fullName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: pg.skip,
        take: pg.limit,
      }),
      this.prisma.supportTicket.count({ where }),
    ]);

    return {
      items: items.map(toAdminTicketDto),
      meta: {
        page: pg.page,
        limit: pg.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / pg.limit)),
      },
    };
  }

  async updateAdminTicket(
    adminUserId: string,
    ticketId: string,
    input: UpdateSupportTicketInput,
    ipAddress?: string | null,
  ): Promise<AdminSupportTicketItem> {
    const cleanReplyInput =
      input.adminReply !== undefined ? sanitizeSupportText(input.adminReply, true) : undefined;

    if (
      cleanReplyInput !== undefined &&
      input.adminReply &&
      input.adminReply.trim().length > 0 &&
      cleanReplyInput.length < 3
    ) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Admin reply must contain at least 3 valid characters after sanitization.',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const before = await tx.supportTicket.findUnique({
        where: { id: ticketId },
        include: {
          user: { select: { id: true, fullName: true, email: true } },
        },
      });
      if (!before) {
        throw new NotFoundException({
          code: 'TICKET_NOT_FOUND',
          message: 'Support ticket not found',
        });
      }

      const nextReply =
        cleanReplyInput !== undefined ? (cleanReplyInput.length > 0 ? cleanReplyInput : null) : before.adminReply;

      // Idempotent retry check before validating terminal transitions
      if (before.status === input.status && (before.adminReply ?? null) === (nextReply ?? null)) {
        return toAdminTicketDto(before);
      }

      const beforeStatus = before.status as TicketStatus;
      if (!ALLOWED_STATUS_TRANSITIONS[beforeStatus]?.includes(input.status)) {
        throw new BadRequestException({
          code: 'INVALID_TICKET_TRANSITION',
          message: `Cannot transition support ticket from ${beforeStatus} to ${input.status}.`,
        });
      }

      if (beforeStatus === TicketStatus.RESOLVED) {
        throw new ConflictException({
          code: 'TICKET_ALREADY_RESOLVED',
          message: 'Resolved support tickets cannot be overwritten after closure.',
        });
      }

      if (input.status === TicketStatus.RESOLVED && (!nextReply || nextReply.length < 3)) {
        throw new BadRequestException({
          code: 'RESOLUTION_REPLY_REQUIRED',
          message: 'A resolution reply (minimum 3 characters) is required when resolving a ticket.',
        });
      }

      const now = new Date();
      const nextResolvedBy =
        input.status === TicketStatus.RESOLVED ? adminUserId : before.resolvedBy;
      const nextResolvedAt =
        input.status === TicketStatus.RESOLVED ? (before.resolvedAt ?? now) : before.resolvedAt;

      const casResult = await tx.supportTicket.updateMany({
        where: {
          id: ticketId,
          status: before.status,
          updatedAt: before.updatedAt,
        },
        data: {
          status: input.status,
          adminReply: nextReply,
          resolvedBy: nextResolvedBy,
          resolvedAt: nextResolvedAt,
        },
      });

      if (casResult.count === 0) {
        const latest = await tx.supportTicket.findUnique({
          where: { id: ticketId },
          include: {
            user: { select: { id: true, fullName: true, email: true } },
          },
        });
        if (
          latest &&
          latest.status === input.status &&
          (latest.adminReply ?? null) === (nextReply ?? null)
        ) {
          return toAdminTicketDto(latest);
        }
        throw new ConflictException({
          code: 'TICKET_UPDATE_CONFLICT',
          message: 'Support ticket was modified concurrently by another administrator.',
        });
      }

      const updated = await tx.supportTicket.findUniqueOrThrow({
        where: { id: ticketId },
        include: {
          user: { select: { id: true, fullName: true, email: true } },
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorId: adminUserId,
          action: 'SUPPORT_TICKET_UPDATED',
          entityType: 'SUPPORT_TICKET',
          entityId: updated.id,
          ipAddress: ipAddress ?? null,
          beforeJson: {
            status: before.status,
            adminReply: before.adminReply,
            resolvedBy: before.resolvedBy,
            resolvedAt: toIsoOrNull(before.resolvedAt),
          } as Prisma.InputJsonValue,
          afterJson: {
            status: updated.status,
            adminReply: updated.adminReply,
            resolvedBy: updated.resolvedBy,
            resolvedAt: toIsoOrNull(updated.resolvedAt),
          } as Prisma.InputJsonValue,
        },
      });

      if (updated.userId) {
        const summaryBody = nextReply
          ? `Support desk update (${updated.ticketCode}): ${nextReply.slice(0, 220)}`
          : `Your support ticket ${updated.ticketCode} status was updated to ${updated.status}.`;
        await tx.notification.create({
          data: {
            userId: updated.userId,
            title: `Support Ticket ${updated.ticketCode} • ${updated.status}`,
            body: summaryBody,
            channel: 'IN_APP',
          },
        });
      }

      return toAdminTicketDto(updated);
    });
  }
}
