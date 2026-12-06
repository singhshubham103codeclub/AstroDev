import { Body, Controller, Get, Post, Req, Res, UsePipes } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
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
import { AuthService } from './auth.service';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  private attachCookies(res: Response, accessToken: string, refreshToken: string) {
    const isProd = process.env.NODE_ENV === 'production';
    res.cookie('astrodev_access_token', accessToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      maxAge: 15 * 60 * 1000,
    });
    res.cookie('astrodev_refresh_token', refreshToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
  }

  @Public()
  @Post('otp/request')
  @UsePipes(new ZodValidationPipe(requestOtpSchema))
  requestOtp(@Body() body: RequestOtpInput) {
    return this.authService.requestOtp(body);
  }

  @Public()
  @Post('otp/verify')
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
  async refresh(
    @Req() req: Request,
    @Body('refreshToken') bodyToken: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = bodyToken || (req.cookies?.astrodev_refresh_token as string);
    const result = await this.authService.refresh(token);
    this.attachCookies(res, result.accessToken, result.refreshToken);
    return result;
  }

  @Post('logout')
  @ApiBearerAuth()
  async logout(
    @Req() req: Request,
    @Body('refreshToken') bodyToken: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = bodyToken || (req.cookies?.astrodev_refresh_token as string | undefined);
    res.clearCookie('astrodev_access_token');
    res.clearCookie('astrodev_refresh_token');
    return this.authService.logout(token);
  }

  @Get('me')
  @ApiBearerAuth()
  me(@CurrentUser() user: JwtUserPayload) {
    return this.authService.getMe(user.sub);
  }
}
