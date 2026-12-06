import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { UserRole } from '@astrodev/types';
import type { LoginInput, RegisterInput, RequestOtpInput, VerifyOtpInput } from '@astrodev/validations';
import { getJwtAccessSecret, getOtpHashSecret } from '../../config/env';
import { PrismaService } from '../../database/prisma.service';
import {
  EMAIL_PROVIDER,
  EmailProvider,
  SMS_OTP_PROVIDER,
  SmsOtpProvider,
} from '../../integrations/interfaces/providers.interface';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    @Inject(SMS_OTP_PROVIDER) private readonly smsProvider: SmsOtpProvider,
    @Inject(EMAIL_PROVIDER) private readonly emailProvider: EmailProvider,
  ) {}

  private normalizeIdentifier(identifier: string): string {
    const trimmed = identifier.trim();
    return trimmed.includes('@') ? trimmed.toLowerCase() : trimmed;
  }

  private hashToken(raw: string): string {
    return crypto.createHmac('sha256', getOtpHashSecret()).update(raw).digest('hex');
  }

  private safeEqualHex(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  }

  async requestOtp(input: RequestOtpInput) {
    const identifier = this.normalizeIdentifier(input.identifier);
    const code = String(crypto.randomInt(100000, 999999));
    const codeHash = this.hashToken(`${identifier}:${code}`);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    const existingUser = await this.prisma.user.findFirst({
      where: {
        OR: [{ phone: identifier }, { email: identifier }],
        deletedAt: null,
      },
    });

    const record = await this.prisma.$transaction(async (tx) => {
      await tx.otpVerification.updateMany({
        where: { identifier, consumedAt: null },
        data: { consumedAt: new Date() },
      });

      return tx.otpVerification.create({
        data: {
          userId: existingUser?.id,
          identifier,
          channel: input.channel,
          codeHash,
          expiresAt,
        },
      });
    });

    try {
      if (input.channel === 'EMAIL' || identifier.includes('@')) {
        await this.emailProvider.sendEmail({
          to: identifier,
          subject: 'Your AstroDev Sanctuary Verification Code',
          html: `<p>Namaste! Your 6-digit AstroDev verification code is <strong>${code}</strong>. Valid for 5 minutes.</p>`,
        });
      } else {
        await this.smsProvider.sendOtp(identifier, code);
      }
    } catch (error) {
      await this.prisma.otpVerification
        .update({ where: { id: record.id }, data: { consumedAt: new Date() } })
        .catch(() => undefined);
      throw error;
    }

    return {
      sent: true,
      identifier,
      expiresInSeconds: 300,
      ...(process.env.NODE_ENV !== 'production' ? { devOtpPreview: code } : {}),
    };
  }

  async verifyOtp(input: VerifyOtpInput, meta?: { userAgent?: string; ip?: string }) {
    const identifier = this.normalizeIdentifier(input.identifier);
    const now = new Date();

    const record = await this.prisma.otpVerification.findFirst({
      where: {
        identifier,
        consumedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!record || record.expiresAt <= now) {
      throw new UnauthorizedException({
        code: 'OTP_EXPIRED',
        message: 'Verification code expired or not found. Request a new OTP.',
      });
    }

    if (record.attempts >= record.maxAttempts) {
      throw new UnauthorizedException({
        code: 'OTP_LOCKED',
        message: 'Maximum verification attempts exceeded. Request a new OTP.',
      });
    }

    const expectedHash = this.hashToken(`${identifier}:${input.code}`);
    if (!this.safeEqualHex(expectedHash, record.codeHash)) {
      const updated = await this.prisma.otpVerification.updateMany({
        where: {
          id: record.id,
          consumedAt: null,
          expiresAt: { gt: now },
          attempts: { lt: record.maxAttempts },
        },
        data: { attempts: { increment: 1 } },
      });

      if (updated.count === 0 || record.attempts + 1 >= record.maxAttempts) {
        throw new UnauthorizedException({
          code: 'OTP_LOCKED',
          message: 'Maximum verification attempts exceeded. Request a new OTP.',
        });
      }

      throw new UnauthorizedException({
        code: 'OTP_INVALID',
        message: 'Invalid 6-digit verification code.',
      });
    }

    const isEmail = identifier.includes('@');

    const user = await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.otpVerification.updateMany({
        where: {
          id: record.id,
          consumedAt: null,
          expiresAt: { gt: new Date() },
          attempts: { lt: record.maxAttempts },
        },
        data: { consumedAt: new Date() },
      });

      if (consumed.count === 0) {
        throw new UnauthorizedException({
          code: 'OTP_EXPIRED',
          message: 'Verification code already used, locked, or expired. Request a new OTP.',
        });
      }

      let found = await tx.user.findFirst({
        where: {
          OR: [{ phone: identifier }, { email: identifier }],
          deletedAt: null,
        },
        include: { role: true, wallet: true },
      });

      if (!found) {
        const customerRole = await tx.role.upsert({
          where: { code: 'CUSTOMER' },
          update: {},
          create: { code: 'CUSTOMER', name: 'Customer', permissions: ['booking:create'] },
        });
        found = await tx.user.create({
          data: {
            roleId: customerRole.id,
            fullName: input.fullName ?? 'Vedic Seeker',
            email: isEmail ? identifier : null,
            phone: isEmail ? null : identifier,
            isEmailVerified: isEmail,
            isPhoneVerified: !isEmail,
            wallet: { create: { balancePaise: 0 } },
          },
          include: { role: true, wallet: true },
        });
      } else {
        if (!found.isActive) {
          throw new UnauthorizedException({
            code: 'ACCOUNT_DISABLED',
            message: 'Account is inactive.',
          });
        }
        found = await tx.user.update({
          where: { id: found.id },
          data: isEmail ? { isEmailVerified: true } : { isPhoneVerified: true },
          include: { role: true, wallet: true },
        });
      }

      return found;
    });

    return this.issueTokens(user, meta);
  }

  async register(input: RegisterInput, meta?: { userAgent?: string; ip?: string }) {
    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [
          { email: input.email.toLowerCase() },
          ...(input.phone ? [{ phone: input.phone }] : []),
        ],
      },
    });
    if (existing) {
      throw new ConflictException({
        code: 'USER_EXISTS',
        message: 'An account with this email or mobile already exists.',
      });
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const user = await this.prisma.$transaction(async (tx) => {
      const customerRole = await tx.role.upsert({
        where: { code: 'CUSTOMER' },
        update: {},
        create: { code: 'CUSTOMER', name: 'Customer', permissions: ['booking:create'] },
      });
      return tx.user.create({
        data: {
          roleId: customerRole.id,
          fullName: input.fullName,
          email: input.email.toLowerCase(),
          phone: input.phone ?? null,
          passwordHash,
          wallet: { create: { balancePaise: 0 } },
        },
        include: { role: true, wallet: true },
      });
    });

    return this.issueTokens(user, meta);
  }

  async login(input: LoginInput, meta?: { userAgent?: string; ip?: string }) {
    const normalized = input.identifier.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ email: normalized }, { phone: input.identifier.trim() }],
        deletedAt: null,
        isActive: true,
      },
      include: { role: true, wallet: true },
    });

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email/mobile or password.',
      });
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email/mobile or password.',
      });
    }

    return this.issueTokens(user, meta);
  }

  async refresh(refreshToken: string) {
    if (!refreshToken) {
      throw new BadRequestException({ code: 'REFRESH_REQUIRED', message: 'Refresh token missing' });
    }
    const hash = this.hashToken(refreshToken);
    const now = new Date();

    const session = await this.prisma.$transaction(async (tx) => {
      const found = await tx.userSession.findUnique({
        where: { refreshTokenHash: hash },
        include: { user: { include: { role: true, wallet: true } } },
      });

      if (
        !found ||
        found.revokedAt ||
        found.expiresAt < now ||
        !found.user.isActive ||
        found.user.deletedAt
      ) {
        throw new UnauthorizedException({
          code: 'SESSION_EXPIRED',
          message: 'Refresh session is invalid or expired',
        });
      }

      const revoked = await tx.userSession.updateMany({
        where: { id: found.id, revokedAt: null },
        data: { revokedAt: now },
      });
      if (revoked.count === 0) {
        throw new UnauthorizedException({
          code: 'SESSION_EXPIRED',
          message: 'Refresh session has already been rotated',
        });
      }

      return found;
    });

    return this.issueTokens(session.user, {
      userAgent: session.userAgent ?? undefined,
      ip: session.ipAddress ?? undefined,
    });
  }

  async logout(refreshToken?: string) {
    if (!refreshToken) return { loggedOut: true };
    const hash = this.hashToken(refreshToken);
    await this.prisma.userSession.updateMany({
      where: { refreshTokenHash: hash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { loggedOut: true };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { role: true, wallet: true },
    });
    if (!user || user.deletedAt || !user.isActive) {
      throw new UnauthorizedException({ code: 'USER_NOT_FOUND', message: 'Account not found' });
    }
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      role: user.role.code as UserRole,
      walletBalancePaise: user.wallet?.balancePaise ?? 0,
      isFirstChatFreeUsed: user.isFirstChatFreeUsed,
      preferredLanguage: user.preferredLanguage === 'hi' ? 'hi' : 'en',
    };
  }

  private async issueTokens(
    user: {
      id: string;
      fullName: string;
      email: string | null;
      phone: string | null;
      isFirstChatFreeUsed: boolean;
      preferredLanguage: string;
      role: { code: string };
      wallet: { balancePaise: number } | null;
    },
    meta?: { userAgent?: string; ip?: string },
  ) {
    const rawRefresh = crypto.randomBytes(40).toString('hex');
    const refreshHash = this.hashToken(rawRefresh);
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    const session = await this.prisma.userSession.create({
      data: {
        userId: user.id,
        refreshTokenHash: refreshHash,
        userAgent: meta?.userAgent,
        ipAddress: meta?.ip,
        expiresAt,
      },
    });

    const accessToken = await this.jwtService.signAsync(
      {
        sub: user.id,
        role: user.role.code,
        email: user.email,
        phone: user.phone,
        sessionId: session.id,
      },
      {
        secret: getJwtAccessSecret(),
        expiresIn: process.env.JWT_ACCESS_TTL ?? '15m',
      },
    );

    return {
      accessToken,
      refreshToken: rawRefresh,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role.code as UserRole,
        walletBalancePaise: user.wallet?.balancePaise ?? 0,
        isFirstChatFreeUsed: user.isFirstChatFreeUsed,
        preferredLanguage: user.preferredLanguage === 'hi' ? 'hi' : 'en',
      },
    };
  }
}
