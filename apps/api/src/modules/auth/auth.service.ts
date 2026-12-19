import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { UserRole } from '@astrodev/types';
import type { LoginInput, RegisterInput, RequestOtpInput, VerifyOtpInput } from '@astrodev/validations';
import {
  getJwtAccessSecret,
  getJwtRefreshSecret,
  getOtpHashSecret,
  getOtpResendCooldownSeconds,
  getRefreshReuseGraceMs,
} from '../../config/env';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';
import {
  EMAIL_PROVIDER,
  EmailProvider,
  SMS_OTP_PROVIDER,
  SmsOtpProvider,
} from '../../integrations/interfaces/providers.interface';
import { AuthSessionValidatorService } from './session-security.service';

const DUMMY_PASSWORD_HASH = '$2a$10$7EqJtq98hPqEX7fNZaFWoOa5eP8k9A9V8f4h7E0jI9x3l5T3X2O5G';
const MAX_PASSWORD_FAILURES = 5;
const PASSWORD_LOCKOUT_SECONDS = 15 * 60;
const REFRESH_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  private readonly fallbackPasswordFailures = new Map<
    string,
    { count: number; expiresAt: number }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    @Inject(SMS_OTP_PROVIDER) private readonly smsProvider: SmsOtpProvider,
    @Inject(EMAIL_PROVIDER) private readonly emailProvider: EmailProvider,
    @Optional() private readonly sessionValidator?: AuthSessionValidatorService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  private normalizeIdentifier(identifier: string): string {
    const trimmed = identifier.trim();
    return trimmed.includes('@') ? trimmed.toLowerCase() : trimmed.replace(/[\s()-]+/g, '');
  }

  private hashOtp(raw: string): string {
    return crypto.createHmac('sha256', getOtpHashSecret()).update(raw).digest('hex');
  }

  private hashRefreshToken(raw: string): string {
    return crypto
      .createHmac('sha256', getJwtRefreshSecret())
      .update(`refresh:${raw}`)
      .digest('hex');
  }

  private safeEqualHex(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  }

  private passwordFailureKey(normalizedIdentifier: string): string {
    const digest = crypto.createHash('sha256').update(normalizedIdentifier).digest('hex').slice(0, 24);
    return `auth:pwfail:${digest}`;
  }

  private async assertPasswordAttemptsAllowed(normalizedIdentifier: string): Promise<void> {
    const key = this.passwordFailureKey(normalizedIdentifier);
    if (this.redis && typeof this.redis.getString === 'function') {
      const raw = await this.redis.getString(key);
      const count = raw ? Number.parseInt(raw, 10) : 0;
      if (Number.isFinite(count) && count >= MAX_PASSWORD_FAILURES) {
        throw new HttpException(
          {
            code: 'TOO_MANY_LOGIN_ATTEMPTS',
            message: 'Too many failed login attempts. Please try again later.',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if (raw !== null) return;
    }

    const mem = this.fallbackPasswordFailures.get(key);
    if (mem) {
      if (mem.expiresAt <= Date.now()) {
        this.fallbackPasswordFailures.delete(key);
      } else if (mem.count >= MAX_PASSWORD_FAILURES) {
        throw new HttpException(
          {
            code: 'TOO_MANY_LOGIN_ATTEMPTS',
            message: 'Too many failed login attempts. Please try again later.',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
  }

  private async recordPasswordFailure(normalizedIdentifier: string): Promise<void> {
    const key = this.passwordFailureKey(normalizedIdentifier);
    if (this.redis && typeof this.redis.evalScript === 'function') {
      const script =
        'local c = redis.call("INCR", KEYS[1]); if c == 1 then redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1])) end; return c';
      const res = await this.redis.evalScript<number>(script, [key], [PASSWORD_LOCKOUT_SECONDS]);
      if (res.ok) return;
    }

    const now = Date.now();
    const existing = this.fallbackPasswordFailures.get(key);
    if (!existing || existing.expiresAt <= now) {
      this.fallbackPasswordFailures.set(key, {
        count: 1,
        expiresAt: now + PASSWORD_LOCKOUT_SECONDS * 1000,
      });
    } else {
      existing.count += 1;
    }
  }

  private async clearPasswordFailures(normalizedIdentifier: string): Promise<void> {
    const key = this.passwordFailureKey(normalizedIdentifier);
    this.fallbackPasswordFailures.delete(key);
    if (this.redis && typeof this.redis.del === 'function') {
      await this.redis.del(key);
    }
  }

  async requestOtp(input: RequestOtpInput) {
    const identifier = this.normalizeIdentifier(input.identifier);
    const now = new Date();
    const cooldownSeconds = getOtpResendCooldownSeconds();

    if (cooldownSeconds > 0 && typeof this.prisma.otpVerification.findFirst === 'function') {
      const latestUnconsumed = await this.prisma.otpVerification.findFirst({
        where: { identifier, consumedAt: null },
        orderBy: { createdAt: 'desc' },
      });

      if (
        latestUnconsumed &&
        latestUnconsumed.expiresAt > now &&
        latestUnconsumed.attempts < latestUnconsumed.maxAttempts
      ) {
        const elapsedMs = now.getTime() - latestUnconsumed.createdAt.getTime();
        const cooldownMs = cooldownSeconds * 1000;
        if (elapsedMs < cooldownMs) {
          throw new HttpException(
            {
              code: 'OTP_COOLDOWN',
              message: 'Please wait before requesting another verification code.',
              details: {
                retryAfterSeconds: Math.ceil((cooldownMs - elapsedMs) / 1000),
              },
            },
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
      }
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = this.hashOtp(`${identifier}:${code}`);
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

    const expectedHash = this.hashOtp(`${identifier}:${input.code}`);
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
            message: 'Account is inactive or has been disabled.',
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
    const normalizedEmail = input.email.trim().toLowerCase();
    const normalizedPhone = input.phone ? input.phone.trim().replace(/[\s()-]+/g, '') : null;

    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [
          { email: normalizedEmail },
          ...(normalizedPhone ? [{ phone: normalizedPhone }] : []),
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
          email: normalizedEmail,
          phone: normalizedPhone,
          passwordHash,
          wallet: { create: { balancePaise: 0 } },
        },
        include: { role: true, wallet: true },
      });
    });

    return this.issueTokens(user, meta);
  }

  async login(input: LoginInput, meta?: { userAgent?: string; ip?: string }) {
    const normalizedIdentifier = this.normalizeIdentifier(input.identifier);
    await this.assertPasswordAttemptsAllowed(normalizedIdentifier);

    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ email: normalizedIdentifier }, { phone: normalizedIdentifier }],
        deletedAt: null,
      },
      include: { role: true, wallet: true },
    });

    if (!user || !user.passwordHash) {
      await bcrypt.compare(input.password, DUMMY_PASSWORD_HASH);
      await this.recordPasswordFailure(normalizedIdentifier);
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email/mobile or password.',
      });
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      await this.recordPasswordFailure(normalizedIdentifier);
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email/mobile or password.',
      });
    }

    if (!user.isActive) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_DISABLED',
        message: 'Account is inactive or has been disabled.',
      });
    }

    await this.clearPasswordFailures(normalizedIdentifier);
    return this.issueTokens(user, meta);
  }

  async refresh(refreshToken: string, meta?: { userAgent?: string; ip?: string }) {
    if (!refreshToken || !refreshToken.trim()) {
      throw new BadRequestException({ code: 'REFRESH_REQUIRED', message: 'Refresh token missing' });
    }

    const hash = this.hashRefreshToken(refreshToken.trim());
    const now = new Date();
    const graceMs = getRefreshReuseGraceMs();

    type TxUser = {
      id: string;
      fullName: string;
      email: string | null;
      phone: string | null;
      isFirstChatFreeUsed: boolean;
      preferredLanguage: string;
      isActive: boolean;
      deletedAt: Date | null;
      role: { code: string };
      wallet: { balancePaise: number } | null;
    };

    type RefreshTxOutcome =
      | {
          ok: true;
          user: TxUser;
          session: { id: string; expiresAt: Date };
          rawRefresh: string;
          revokeSessions: Array<{ id: string; expiresAt?: Date }>;
        }
      | {
          ok: false;
          code: string;
          message: string;
          revokeSessions: Array<{ id: string; expiresAt?: Date }>;
        };

    const outcome = await this.prisma.$transaction<RefreshTxOutcome>(async (tx) => {
      // Lock the owner before reading session state. Concurrent rotations still
      // share the lock and use the existing CAS and reuse detection below.
      await tx.$executeRaw`SELECT u.id FROM users u
        JOIN user_sessions s ON s.user_id = u.id
        WHERE s.refresh_token_hash = ${hash} FOR SHARE OF u`;
      const found = await tx.userSession.findUnique({
        where: { refreshTokenHash: hash },
        include: { user: { include: { role: true, wallet: true } } },
      });

      if (!found) {
        return {
          ok: false,
          code: 'SESSION_EXPIRED',
          message: 'Refresh session is invalid or expired',
          revokeSessions: [],
        };
      }

      const handleRevokedOrContended = async (
        sessionRecord: typeof found,
        inFlightRace: boolean,
      ): Promise<RefreshTxOutcome> => {
        if (sessionRecord.revokedReason === 'ROTATED' && sessionRecord.replacedBySessionId) {
          const child = await tx.userSession.findUnique({
            where: { id: sessionRecord.replacedBySessionId },
            select: { id: true, revokedAt: true, replacedBySessionId: true, expiresAt: true },
          });
          const childUntouched = Boolean(
            child && child.revokedAt === null && child.replacedBySessionId === null,
          );

          if (inFlightRace && childUntouched) {
            return {
              ok: false,
              code: 'REFRESH_ALREADY_ROTATED',
              message: 'Refresh token has already been rotated',
              revokeSessions: [{ id: sessionRecord.id, expiresAt: sessionRecord.expiresAt }],
            };
          }

          const rotatedAtMs =
            (sessionRecord.rotatedAt ?? sessionRecord.revokedAt)?.getTime() ?? 0;
          const withinGraceWindow = graceMs > 0 && now.getTime() - rotatedAtMs <= graceMs;
          const sameUserAgent =
            !sessionRecord.userAgent ||
            !meta?.userAgent ||
            sessionRecord.userAgent === meta.userAgent;
          const sameIp =
            !sessionRecord.ipAddress || !meta?.ip || sessionRecord.ipAddress === meta.ip;

          if (
            withinGraceWindow &&
            sameUserAgent &&
            sameIp &&
            childUntouched &&
            (sessionRecord.reuseAttempts ?? 0) === 0
          ) {
            await tx.userSession.updateMany({
              where: { id: sessionRecord.id, reuseAttempts: 0 },
              data: { reuseAttempts: { increment: 1 } },
            });
            return {
              ok: false,
              code: 'REFRESH_ALREADY_ROTATED',
              message: 'Refresh token has already been rotated',
              revokeSessions: [{ id: sessionRecord.id, expiresAt: sessionRecord.expiresAt }],
            };
          }
        }

        // Genuine reuse or replay of a previously revoked token: revoke entire family.
        const activeFamily = await tx.userSession.findMany({
          where: { familyId: sessionRecord.familyId, revokedAt: null },
          select: { id: true, expiresAt: true },
        });
        await tx.userSession.updateMany({
          where: { familyId: sessionRecord.familyId, revokedAt: null },
          data: { revokedAt: now, revokedReason: 'REUSE_DETECTED' },
        });
        await tx.userSession
          .updateMany({
            where: { id: sessionRecord.id },
            data: { reuseAttempts: { increment: 1 } },
          })
          .catch(() => undefined);

        return {
          ok: false,
          code: 'SESSION_REVOKED',
          message: 'Refresh token reuse detected; session family revoked',
          revokeSessions: [
            { id: sessionRecord.id, expiresAt: sessionRecord.expiresAt },
            ...activeFamily,
          ],
        };
      };

      if (!found.user || found.user.deletedAt !== null || !found.user.isActive) {
        const activeFamily = await tx.userSession.findMany({
          where: { familyId: found.familyId, revokedAt: null },
          select: { id: true, expiresAt: true },
        });
        await tx.userSession.updateMany({
          where: { familyId: found.familyId, revokedAt: null },
          data: { revokedAt: now, revokedReason: 'ACCOUNT_DISABLED' },
        });
        return {
          ok: false,
          code: 'ACCOUNT_DISABLED',
          message: 'Account is inactive or has been disabled',
          revokeSessions: [{ id: found.id, expiresAt: found.expiresAt }, ...activeFamily],
        };
      }

      if (found.revokedAt !== null) {
        return handleRevokedOrContended(found, false);
      }

      if (found.expiresAt <= now) {
        return {
          ok: false,
          code: 'SESSION_EXPIRED',
          message: 'Refresh session is invalid or expired',
          revokeSessions: [{ id: found.id, expiresAt: found.expiresAt }],
        };
      }

      const rotated = await tx.userSession.updateMany({
        where: { id: found.id, revokedAt: null },
        data: { revokedAt: now, rotatedAt: now, revokedReason: 'ROTATED' },
      });

      if (rotated.count === 0) {
        const refreshed = await tx.userSession.findUnique({
          where: { id: found.id },
          include: { user: { include: { role: true, wallet: true } } },
        });
        if (refreshed) {
          return handleRevokedOrContended(refreshed, true);
        }
        return {
          ok: false,
          code: 'REFRESH_ALREADY_ROTATED',
          message: 'Refresh token has already been rotated',
          revokeSessions: [{ id: found.id, expiresAt: found.expiresAt }],
        };
      }

      const rawRefresh = crypto.randomBytes(40).toString('hex');
      const nextRefreshHash = this.hashRefreshToken(rawRefresh);
      const nextExpiresAt = new Date(now.getTime() + REFRESH_SESSION_TTL_MS);

      const nextSession = await tx.userSession.create({
        data: {
          userId: found.user.id,
          familyId: found.familyId,
          parentSessionId: found.id,
          refreshTokenHash: nextRefreshHash,
          userAgent: meta?.userAgent ?? found.userAgent,
          ipAddress: meta?.ip ?? found.ipAddress,
          expiresAt: nextExpiresAt,
        },
      });

      await tx.userSession.update({
        where: { id: found.id },
        data: { replacedBySessionId: nextSession.id },
      });

      return {
        ok: true,
        user: found.user,
        session: { id: nextSession.id, expiresAt: nextSession.expiresAt },
        rawRefresh,
        revokeSessions: [{ id: found.id, expiresAt: found.expiresAt }],
      };
    });

    if (outcome.revokeSessions.length > 0 && this.sessionValidator) {
      await this.sessionValidator.markSessionsRevoked(outcome.revokeSessions);
    }

    if (!outcome.ok) {
      throw new UnauthorizedException({
        code: outcome.code,
        message: outcome.message,
      });
    }

    return this.buildAuthPayload(outcome.user, outcome.session.id, outcome.rawRefresh);
  }

  async logout(input?: string | { refreshToken?: string; accessToken?: string }) {
    const refreshToken = typeof input === 'string' ? input : input?.refreshToken;
    const accessToken = typeof input === 'object' && input ? input.accessToken : undefined;
    const now = new Date();
    const sessionsToRevoke: Array<{ id: string; expiresAt?: Date }> = [];

    if (refreshToken && refreshToken.trim()) {
      const hash = this.hashRefreshToken(refreshToken.trim());
      const matching = await this.prisma.userSession.findUnique({
        where: { refreshTokenHash: hash },
        select: { id: true, expiresAt: true },
      });
      await this.prisma.userSession.updateMany({
        where: { refreshTokenHash: hash, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'LOGOUT' },
      });
      if (matching) {
        sessionsToRevoke.push({ id: matching.id, expiresAt: matching.expiresAt });
      }
    }

    if (accessToken && accessToken.trim()) {
      let sessionId: string | undefined;
      if (this.sessionValidator) {
        const payload = await this.sessionValidator.verifyAccessPayloadAllowExpired(
          accessToken.trim(),
        );
        sessionId = payload?.sessionId;
      } else {
        try {
          const payload = await this.jwtService.verifyAsync<{ sessionId?: string }>(
            accessToken.trim(),
            { secret: getJwtAccessSecret(), ignoreExpiration: true },
          );
          sessionId = payload?.sessionId;
        } catch {
          sessionId = undefined;
        }
      }

      if (sessionId) {
        await this.prisma.userSession.updateMany({
          where: { id: sessionId, revokedAt: null },
          data: { revokedAt: now, revokedReason: 'LOGOUT' },
        });
        sessionsToRevoke.push({ id: sessionId });
      }
    }

    if (sessionsToRevoke.length > 0 && this.sessionValidator) {
      await this.sessionValidator.markSessionsRevoked(sessionsToRevoke);
    }

    return { loggedOut: true };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { role: true, wallet: true },
    });
    if (!user || user.deletedAt || !user.isActive) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_DISABLED',
        message: 'Account not found or inactive',
      });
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

  private async buildAuthPayload(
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
    sessionId: string,
    rawRefresh: string,
  ) {
    const accessToken = await this.jwtService.signAsync(
      {
        sub: user.id,
        role: user.role.code,
        email: user.email,
        phone: user.phone,
        sessionId,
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
    meta?: { userAgent?: string; ip?: string; familyId?: string; parentSessionId?: string },
  ) {
    const rawRefresh = crypto.randomBytes(40).toString('hex');
    const refreshHash = this.hashRefreshToken(rawRefresh);
    const expiresAt = new Date(Date.now() + REFRESH_SESSION_TTL_MS);

    const session = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM users WHERE id = ${user.id} FOR SHARE`;
      const current = await tx.user.findUnique({
        where: { id: user.id },
        select: { isActive: true, deletedAt: true },
      });
      if (!current?.isActive || current.deletedAt) {
        throw new UnauthorizedException({
          code: 'ACCOUNT_DISABLED',
          message: 'Account is inactive or has been disabled',
        });
      }
      return tx.userSession.create({
        data: {
          userId: user.id,
          familyId: meta?.familyId ?? crypto.randomUUID(),
          parentSessionId: meta?.parentSessionId ?? null,
          refreshTokenHash: refreshHash,
          userAgent: meta?.userAgent,
          ipAddress: meta?.ip,
          expiresAt,
        },
      });
    });

    return this.buildAuthPayload(user, session.id, rawRefresh);
  }
}
