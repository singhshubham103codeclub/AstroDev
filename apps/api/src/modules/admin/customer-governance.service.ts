import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  UserRole,
  type AdminCustomerStatusUpdateRequest,
  type AdminCustomerSummary,
} from '@astrodev/types';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuthSessionValidatorService } from '../auth/session-security.service';

export const customerSelect = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  preferredLanguage: true,
  isPhoneVerified: true,
  isEmailVerified: true,
  isFirstChatFreeUsed: true,
  isActive: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
  role: { select: { code: true, name: true } },
  wallet: { select: { id: true, balancePaise: true, lockedPaise: true } },
} satisfies Prisma.UserSelect;

type Customer = Prisma.UserGetPayload<{ select: typeof customerSelect }>;

export function customerSummary(user: Customer): AdminCustomerSummary {
  return {
    ...user,
    role: { code: user.role.code as UserRole, name: user.role.name },
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
    deletedAt: user.deletedAt?.toISOString() ?? null,
  };
}

@Injectable()
export class CustomerGovernanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly security: AuthSessionValidatorService,
  ) {}

  async updateStatus(
    actorId: string,
    id: string,
    { isActive, reason }: AdminCustomerStatusUpdateRequest,
    ipAddress: string | null,
  ): Promise<AdminCustomerSummary> {
    if (!isActive && actorId === id) {
      throw new BadRequestException({
        code: 'CANNOT_SUSPEND_SELF',
        message: 'You cannot suspend your own account.',
      });
    }

    const result = await this.prisma.$transaction(async (tx) => {
      // Session issuance and rotation take a shared lock on this same row.
      await tx.$executeRaw`SELECT id FROM users WHERE id = ${id} FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id }, select: customerSelect });
      if (!user || user.deletedAt) {
        throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Customer not found.' });
      }
      if (user.role.code !== UserRole.CUSTOMER) {
        throw new ForbiddenException({
          code: 'FORBIDDEN_ROLE',
          message: 'Only customer accounts can be updated.',
        });
      }
      if (user.isActive === isActive)
        return { customer: customerSummary(user), changed: false as const };

      const updated = await tx.user.update({
        where: { id },
        data: { isActive },
        select: customerSelect,
      });
      // Also close any sessions left by older, out-of-band deactivations.
      // A reactivation must never make a pre-existing credential usable again.
      const revoked = await tx.userSession.updateManyAndReturn({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: updated.updatedAt, revokedReason: 'ACCOUNT_DISABLED' },
        select: { id: true, expiresAt: true },
      });
      await tx.adminAuditLog.create({
        data: {
          actorId,
          entityType: 'USER',
          entityId: id,
          ipAddress,
          action: isActive ? 'CUSTOMER_ACTIVATED' : 'CUSTOMER_SUSPENDED',
          beforeJson: { isActive: user.isActive },
          afterJson: { isActive, reason: reason ?? null },
          createdAt: updated.updatedAt,
        },
      });
      return { customer: customerSummary(updated), changed: true as const, revoked };
    });

    if (result.changed) await this.security.accountStatusChanged(id, isActive, result.revoked);
    return result.customer;
  }
}
