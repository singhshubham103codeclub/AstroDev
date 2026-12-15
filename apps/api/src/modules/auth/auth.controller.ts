import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UsePipes,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { CookieOptions, Request, Response } from 'express';
import {
  loginSchema,
  registerSchema,
  requestOtpSchema,
  verifyOtpSchema,
  type LoginInput,
  type RegisterInput,
  type RequestOtpInput,
  type VerifyOtpInput,
} from '@astrodev/validations';
import { CurrentUser, JwtUserPayload, Public } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { getCookieDomain } from '../../config/env';
import { AuthService } from './auth.service';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  private getCookieBaseOptions(): CookieOptions {
    const isProd = process.env.NODE_ENV === 'production';
    const domain = getCookieDomain();
    return {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      path: '/',
      ...(domain ? { domain } : {}),
    };
  }

  private attachCookies(res: Response, accessToken: string, refreshToken: string) {
    const base = this.getCookieBaseOptions();
    res.cookie('astrodev_access_token', accessToken, {
      ...base,
      maxAge: 15 * 60 * 1000,
    });
    res.cookie('astrodev_refresh_token', refreshToken, {
      ...base,
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
  }

  private clearCookies(res: Response) {
    const base = this.getCookieBaseOptions();
    res.clearCookie('astrodev_access_token', base);
    res.clearCookie('astrodev_refresh_token', base);
  }

  private extractBodyRefreshToken(body: unknown): string | undefined {
    if (body === undefined || body === null) return undefined;
    if (typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Malformed request body',
      });
    }
    const raw = (body as Record<string, unknown>).refreshToken;
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== 'string') {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'refreshToken must be a string',
      });
    }
    const trimmed = raw.trim();
    return trimmed || undefined;
  }

  private extractAccessToken(req: Request): string | undefined {
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    const cookieToken =
      typeof req.cookies?.astrodev_access_token === 'string'
        ? req.cookies.astrodev_access_token.trim()
        : undefined;
    return bearerToken || cookieToken || undefined;
  }

  @Public()
  @Post('otp/request')
  @Throttle({ default: { ttl: 60_000, limit: 5, blockDuration: 300_000 } })
  @UsePipes(new ZodValidationPipe(requestOtpSchema))
  requestOtp(@Body() body: RequestOtpInput) {
    return this.authService.requestOtp(body);
  }

  @Public()
  @Post('otp/verify')
  @Throttle({ default: { ttl: 60_000, limit: 10, blockDuration: 300_000 } })
  async verifyOtp(
    @Body(new ZodValidationPipe(verifyOtpSchema)) body: VerifyOtpInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.verifyOtp(body, {
      userAgent: req.headers['user-agent'],
      ip: req.ip,
    });
    this.attachCookies(res, result.accessToken, result.refreshToken);
    return result;
  }

  @Public()
  @Post('register')
  @Throttle({ default: { ttl: 300_000, limit: 5, blockDuration: 600_000 } })
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.register(body, {
      userAgent: req.headers['user-agent'],
      ip: req.ip,
    });
    this.attachCookies(res, result.accessToken, result.refreshToken);
    return result;
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 10, blockDuration: 300_000 } })
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(body, {
      userAgent: req.headers['user-agent'],
      ip: req.ip,
    });
    this.attachCookies(res, result.accessToken, result.refreshToken);
    return result;
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 30, blockDuration: 60_000 } })
  async refresh(
    @Req() req: Request,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const bodyToken = this.extractBodyRefreshToken(body);
    const cookieToken =
      typeof req.cookies?.astrodev_refresh_token === 'string'
        ? req.cookies.astrodev_refresh_token.trim()
        : undefined;
    const token = bodyToken || cookieToken || '';
    const result = await this.authService.refresh(token, {
      userAgent: req.headers['user-agent'],
      ip: req.ip,
    });
    this.attachCookies(res, result.accessToken, result.refreshToken);
    return result;
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  @ApiBearerAuth()
  async logout(
    @Req() req: Request,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const bodyToken = this.extractBodyRefreshToken(body);
    const cookieToken =
      typeof req.cookies?.astrodev_refresh_token === 'string'
        ? req.cookies.astrodev_refresh_token.trim()
        : undefined;
    const refreshToken = bodyToken || cookieToken;
    const accessToken = this.extractAccessToken(req);

    this.clearCookies(res);
    return this.authService.logout({ refreshToken, accessToken });
  }

  @Get('me')
  @ApiBearerAuth()
  me(@CurrentUser() user: JwtUserPayload) {
    return this.authService.getMe(user.sub);
  }
}
