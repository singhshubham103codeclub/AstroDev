import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import type { ProviderMode } from '@astrodev/types';
import type {
  EmailProvider,
  ObjectStorageProvider,
  PaymentGatewayOrderRequest,
  PaymentGatewayOrderResponse,
  PaymentGatewayProvider,
  RtcMediaProvider,
  SmsOtpProvider,
} from '../interfaces/providers.interface';

@Injectable()
export class HmacPaymentGatewayAdapter implements PaymentGatewayProvider {
  private readonly logger = new Logger(HmacPaymentGatewayAdapter.name);
  readonly providerName = process.env.PAYMENT_PROVIDER ?? 'razorpay';

  private isRealConfigured(): boolean {
    return Boolean(process.env.PAYMENT_KEY_ID?.trim() && process.env.PAYMENT_KEY_SECRET?.trim());
  }

  private isSandboxAllowed(): boolean {
    return (
      process.env.NODE_ENV !== 'production' &&
      process.env.ALLOW_DEV_SANDBOX_GATEWAY === 'true'
    );
  }

  getMode(): ProviderMode {
    if (this.isRealConfigured()) return 'real';
    if (this.isSandboxAllowed()) return 'development';
    return 'unconfigured';
  }

  async createOrder(input: PaymentGatewayOrderRequest): Promise<PaymentGatewayOrderResponse> {
    const mode = this.getMode();
    if (mode === 'unconfigured') {
      throw new ServiceUnavailableException({
        code: 'PAYMENT_PROVIDER_UNCONFIGURED',
        message:
          'Payment gateway credentials (PAYMENT_KEY_ID, PAYMENT_KEY_SECRET) are not configured. Set ALLOW_DEV_SANDBOX_GATEWAY=true only in non-production for local sandbox testing.',
      });
    }

    if (mode === 'development') {
      const gatewayOrderId = `order_sandbox_${crypto.randomBytes(10).toString('hex')}`;
      return {
        provider: `${this.providerName}:sandbox`,
        mode: 'development',
        gatewayOrderId,
        amountPaise: input.amountPaise,
        currency: input.currency,
        checkoutConfig: {
          keyId: 'sandbox_dev_key',
          sandboxMode: true,
          receipt: input.receipt,
        },
      };
    }

    if (this.providerName.toLowerCase() === 'razorpay') {
      const keyId = process.env.PAYMENT_KEY_ID!.trim();
      const keySecret = process.env.PAYMENT_KEY_SECRET!.trim();
      const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

      let response: Response;
      try {
        response = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: input.amountPaise,
            currency: input.currency,
            receipt: input.receipt,
            notes: input.notes,
          }),
        });
      } catch (err) {
        this.logger.error(`Razorpay order creation network error: ${(err as Error).message}`);
        throw new ServiceUnavailableException({
          code: 'PAYMENT_GATEWAY_UNREACHABLE',
          message: 'Unable to reach Razorpay order creation API.',
        });
      }

      if (!response.ok) {
        this.logger.error(`Razorpay order creation failed with HTTP ${response.status}`);
        throw new ServiceUnavailableException({
          code: 'PAYMENT_GATEWAY_ERROR',
          message: 'Payment gateway rejected order creation request.',
        });
      }

      const data = (await response.json()) as { id?: string };
      if (!data.id) {
        throw new ServiceUnavailableException({
          code: 'PAYMENT_GATEWAY_ERROR',
          message: 'Payment gateway returned an invalid order response.',
        });
      }

      return {
        provider: this.providerName,
        mode: 'real',
        gatewayOrderId: data.id,
        amountPaise: input.amountPaise,
        currency: input.currency,
        checkoutConfig: {
          keyId,
          sandboxMode: false,
          receipt: input.receipt,
        },
      };
    }

    throw new ServiceUnavailableException({
      code: 'PAYMENT_PROVIDER_UNSUPPORTED',
      message: `Payment provider "${this.providerName}" is not implemented for live order creation.`,
    });
  }

  verifyPaymentSignature(input: {
    gatewayOrderId: string;
    gatewayPaymentId: string;
    gatewaySignature: string;
  }): boolean {
    const secret = process.env.PAYMENT_KEY_SECRET?.trim();
    if (!secret) {
      if (this.isSandboxAllowed()) {
        const expectedDev = crypto
          .createHmac('sha256', 'astrodev-sandbox-secret')
          .update(`${input.gatewayOrderId}|${input.gatewayPaymentId}`)
          .digest('hex');
        if (expectedDev.length !== input.gatewaySignature.length) return false;
        return crypto.timingSafeEqual(
          Buffer.from(expectedDev, 'utf8'),
          Buffer.from(input.gatewaySignature, 'utf8'),
        );
      }
      this.logger.warn('Payment verification rejected: PAYMENT_KEY_SECRET not configured.');
      return false;
    }

    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${input.gatewayOrderId}|${input.gatewayPaymentId}`)
      .digest('hex');

    if (expected.length !== input.gatewaySignature.length) return false;
    return crypto.timingSafeEqual(
      Buffer.from(expected, 'utf8'),
      Buffer.from(input.gatewaySignature, 'utf8'),
    );
  }

  verifyWebhookSignature(rawBody: string, signatureHeader: string): boolean {
    const secret = process.env.PAYMENT_WEBHOOK_SECRET?.trim();
    if (!secret || !rawBody || !signatureHeader) {
      this.logger.warn('Webhook rejected: missing PAYMENT_WEBHOOK_SECRET, rawBody, or signature.');
      return false;
    }
    const expected = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
    if (expected.length !== signatureHeader.length) return false;
    return crypto.timingSafeEqual(
      Buffer.from(expected, 'utf8'),
      Buffer.from(signatureHeader, 'utf8'),
    );
  }
}

@Injectable()
export class ConsoleSmsOtpAdapter implements SmsOtpProvider {
  private readonly logger = new Logger(ConsoleSmsOtpAdapter.name);
  readonly providerName = process.env.SMS_PROVIDER ?? 'unconfigured';

  getMode(): ProviderMode {
    const apiKey = process.env.SMS_API_KEY?.trim();
    const provider = this.providerName.toLowerCase();
    if (apiKey && provider !== 'console' && provider !== 'unconfigured') {
      return 'real';
    }
    if (process.env.NODE_ENV !== 'production') {
      return 'development';
    }
    return 'unconfigured';
  }

  async sendOtp(phone: string, code: string) {
    const mode = this.getMode();
    if (mode === 'unconfigured') {
      throw new ServiceUnavailableException({
        code: 'SMS_PROVIDER_UNCONFIGURED',
        message: 'A real SMS provider and SMS_API_KEY are required in production to dispatch OTP codes.',
      });
    }

    if (mode === 'real') {
      if (this.providerName.toLowerCase() === 'msg91') {
        const res = await fetch('https://control.msg91.com/api/v5/otp', {
          method: 'POST',
          headers: {
            authkey: process.env.SMS_API_KEY!.trim(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            mobile: phone.replace(/^\+/, ''),
            otp: code,
            sender: process.env.SMS_SENDER_ID ?? 'ASTDEV',
          }),
        }).catch((err: Error) => {
          this.logger.error(`MSG91 dispatch network error: ${err.message}`);
          return null;
        });

        if (!res || !res.ok) {
          throw new ServiceUnavailableException({
            code: 'SMS_PROVIDER_DELIVERY_FAILED',
            message: 'SMS provider failed to accept OTP dispatch request.',
          });
        }

        const body = (await res.json().catch(() => ({}))) as { request_id?: string };
        return {
          accepted: true,
          mode: 'real' as const,
          providerMessageId: body.request_id ?? `msg91_${Date.now()}`,
        };
      }

      throw new ServiceUnavailableException({
        code: 'SMS_PROVIDER_UNSUPPORTED',
        message: `SMS provider "${this.providerName}" has no production transport implementation.`,
      });
    }

    if (process.env.NODE_ENV === 'development') {
      this.logger.log(`[DEV OTP DISPATCH] destination=${phone} code=${code}`);
    }
    return {
      accepted: true,
      mode: 'development' as const,
      providerMessageId: `dev_sms_${Date.now()}`,
    };
  }
}

@Injectable()
export class ConsoleEmailAdapter implements EmailProvider {
  private readonly logger = new Logger(ConsoleEmailAdapter.name);
  readonly providerName = process.env.EMAIL_PROVIDER ?? 'unconfigured';

  getMode(): ProviderMode {
    const apiKey = process.env.EMAIL_API_KEY?.trim();
    const provider = this.providerName.toLowerCase();
    if (apiKey && provider !== 'console' && provider !== 'unconfigured') {
      return 'real';
    }
    if (process.env.NODE_ENV !== 'production') {
      return 'development';
    }
    return 'unconfigured';
  }

  async sendEmail(input: { to: string; subject: string; html: string }) {
    const mode = this.getMode();
    if (mode === 'unconfigured') {
      throw new ServiceUnavailableException({
        code: 'EMAIL_PROVIDER_UNCONFIGURED',
        message:
          'A real email provider and EMAIL_API_KEY are required in production to send emails.',
      });
    }

    if (mode === 'real') {
      if (this.providerName.toLowerCase() === 'resend') {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.EMAIL_API_KEY!.trim()}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: process.env.EMAIL_FROM ?? 'sanctuary@astrodev.in',
            to: [input.to],
            subject: input.subject,
            html: input.html,
          }),
        }).catch((err: Error) => {
          this.logger.error(`Resend dispatch network error: ${err.message}`);
          return null;
        });

        if (!res || !res.ok) {
          throw new ServiceUnavailableException({
            code: 'EMAIL_PROVIDER_DELIVERY_FAILED',
            message: 'Email provider failed to accept delivery request.',
          });
        }

        const data = (await res.json().catch(() => ({}))) as { id?: string };
        return {
          accepted: true,
          mode: 'real' as const,
          providerMessageId: data.id ?? `resend_${Date.now()}`,
        };
      }

      throw new ServiceUnavailableException({
        code: 'EMAIL_PROVIDER_UNSUPPORTED',
        message: `Email provider "${this.providerName}" has no production transport implementation.`,
      });
    }

    if (process.env.NODE_ENV === 'development') {
      this.logger.log(`[DEV EMAIL] to=${input.to} subject="${input.subject}"`);
    }
    return {
      accepted: true,
      mode: 'development' as const,
      providerMessageId: `dev_email_${Date.now()}`,
    };
  }
}

@Injectable()
export class RtcMediaAdapter implements RtcMediaProvider {
  readonly providerName = process.env.RTC_PROVIDER ?? 'unconfigured';

  getMode(): ProviderMode {
    const configured = Boolean(
      process.env.RTC_WS_URL?.trim() &&
        process.env.RTC_API_KEY?.trim() &&
        process.env.RTC_API_SECRET?.trim(),
    );
    return configured ? 'real' : 'unconfigured';
  }

  async issueParticipantToken(input: {
    roomId: string;
    userId: string;
    displayName: string;
    role: 'HOST' | 'GUEST';
    format: 'AUDIO' | 'VIDEO';
  }) {
    const mode = this.getMode();
    if (mode !== 'real') {
      if (process.env.NODE_ENV === 'production') {
        throw new ServiceUnavailableException({
          code: 'RTC_PROVIDER_UNCONFIGURED',
          message: 'RTC_WS_URL, RTC_API_KEY, and RTC_API_SECRET are required in production.',
        });
      }
      return {
        provider: this.providerName,
        mode: 'unconfigured' as const,
        roomId: input.roomId,
        wsUrl: null,
        token: null,
        isConfigured: false,
      };
    }

    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        iss: process.env.RTC_API_KEY!.trim(),
        sub: input.userId,
        name: input.displayName,
        room: input.roomId,
        role: input.role,
        format: input.format,
        video: {
          roomJoin: true,
          room: input.roomId,
        },
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', process.env.RTC_API_SECRET!.trim())
      .update(`${header}.${payload}`)
      .digest('base64url');

    return {
      provider: this.providerName,
      mode: 'real' as const,
      roomId: input.roomId,
      wsUrl: process.env.RTC_WS_URL!.trim(),
      token: `${header}.${payload}.${sig}`,
      isConfigured: true,
    };
  }
}

@Injectable()
export class LocalDiskStorageAdapter implements ObjectStorageProvider {
  readonly providerName = process.env.STORAGE_PROVIDER ?? 'local';
  private readonly baseDir = path.resolve(process.cwd(), 'storage');

  getMode(): ProviderMode {
    if (this.providerName === 'local') {
      return process.env.NODE_ENV === 'production' ? 'unconfigured' : 'development';
    }
    return Boolean(process.env.S3_BUCKET && process.env.S3_ACCESS_KEY && process.env.S3_SECRET_KEY)
      ? 'real'
      : 'unconfigured';
  }

  async putObject(key: string, body: Buffer): Promise<{ storageKey: string }> {
    const safeKey = key.replace(/\.\./g, '');
    const target = path.join(this.baseDir, safeKey);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, body);
    return { storageKey: safeKey };
  }

  async getObject(key: string): Promise<Buffer | null> {
    const safeKey = key.replace(/\.\./g, '');
    const target = path.join(this.baseDir, safeKey);
    try {
      return await fs.readFile(target);
    } catch {
      return null;
    }
  }
}
