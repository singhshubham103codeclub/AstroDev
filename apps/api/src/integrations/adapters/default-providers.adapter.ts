import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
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

  private isConfigured(): boolean {
    return Boolean(process.env.PAYMENT_KEY_ID && process.env.PAYMENT_KEY_SECRET);
  }

  async createOrder(input: PaymentGatewayOrderRequest): Promise<PaymentGatewayOrderResponse> {
    if (!this.isConfigured() && process.env.ALLOW_DEV_SANDBOX_GATEWAY !== 'true') {
      throw new ServiceUnavailableException({
        code: 'PAYMENT_PROVIDER_UNCONFIGURED',
        message:
          'Payment gateway credentials (PAYMENT_KEY_ID, PAYMENT_KEY_SECRET) are not configured. Set ALLOW_DEV_SANDBOX_GATEWAY=true only for local sandbox testing.',
      });
    }

    const gatewayOrderId = `order_${crypto.randomBytes(10).toString('hex')}`;
    return {
      provider: this.providerName,
      gatewayOrderId,
      amountPaise: input.amountPaise,
      currency: input.currency,
      checkoutConfig: {
        keyId: process.env.PAYMENT_KEY_ID ?? 'sandbox_unconfigured',
        sandboxMode: !this.isConfigured(),
        receipt: input.receipt,
      },
    };
  }

  verifyPaymentSignature(input: {
    gatewayOrderId: string;
    gatewayPaymentId: string;
    gatewaySignature: string;
  }): boolean {
    const secret = process.env.PAYMENT_KEY_SECRET;
    if (!secret) {
      if (process.env.ALLOW_DEV_SANDBOX_GATEWAY === 'true') {
        const expectedDev = crypto
          .createHmac('sha256', 'astrodev-sandbox-secret')
          .update(`${input.gatewayOrderId}|${input.gatewayPaymentId}`)
          .digest('hex');
        return crypto.timingSafeEqual(
          Buffer.from(expectedDev),
          Buffer.from(input.gatewaySignature.padEnd(expectedDev.length, '0').slice(0, expectedDev.length)),
        ) && expectedDev === input.gatewaySignature;
      }
      this.logger.warn('Payment verification rejected: PAYMENT_KEY_SECRET not set.');
      return false;
    }

    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${input.gatewayOrderId}|${input.gatewayPaymentId}`)
      .digest('hex');

    if (expected.length !== input.gatewaySignature.length) return false;
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(input.gatewaySignature));
  }

  verifyWebhookSignature(rawBody: string, signatureHeader: string): boolean {
    const secret = process.env.PAYMENT_WEBHOOK_SECRET;
    if (!secret) {
      this.logger.warn('Webhook rejected: PAYMENT_WEBHOOK_SECRET not configured.');
      return false;
    }
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    if (expected.length !== signatureHeader.length) return false;
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signatureHeader));
  }
}

@Injectable()
export class ConsoleSmsOtpAdapter implements SmsOtpProvider {
  private readonly logger = new Logger(ConsoleSmsOtpAdapter.name);
  readonly providerName = process.env.SMS_PROVIDER ?? 'unconfigured';

  async sendOtp(phone: string, code: string) {
    if (process.env.NODE_ENV === 'production' && !process.env.SMS_API_KEY) {
      throw new ServiceUnavailableException({
        code: 'SMS_PROVIDER_UNCONFIGURED',
        message: 'SMS_API_KEY is required in production to dispatch OTP codes.',
      });
    }
    // Never log raw OTP in production
    if (process.env.NODE_ENV !== 'production') {
      this.logger.log(`[DEV OTP DISPATCH] destination=${phone} code=${code}`);
    }
    return { accepted: true, providerMessageId: `dev_sms_${Date.now()}` };
  }
}

@Injectable()
export class ConsoleEmailAdapter implements EmailProvider {
  private readonly logger = new Logger(ConsoleEmailAdapter.name);
  readonly providerName = process.env.EMAIL_PROVIDER ?? 'unconfigured';

  async sendEmail(input: { to: string; subject: string; html: string }) {
    if (process.env.NODE_ENV !== 'production') {
      this.logger.log(`[DEV EMAIL] to=${input.to} subject="${input.subject}"`);
    }
    return { accepted: true, providerMessageId: `dev_email_${Date.now()}` };
  }
}

@Injectable()
export class RtcMediaAdapter implements RtcMediaProvider {
  readonly providerName = process.env.RTC_PROVIDER ?? 'unconfigured';

  async issueParticipantToken(input: {
    roomId: string;
    userId: string;
    displayName: string;
    role: 'HOST' | 'GUEST';
    format: 'AUDIO' | 'VIDEO';
  }) {
    const configured = Boolean(process.env.RTC_WS_URL && process.env.RTC_API_KEY && process.env.RTC_API_SECRET);
    if (!configured) {
      return {
        provider: this.providerName,
        roomId: input.roomId,
        wsUrl: null,
        token: null,
        isConfigured: false,
      };
    }

    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: input.userId,
        name: input.displayName,
        room: input.roomId,
        role: input.role,
        format: input.format,
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', process.env.RTC_API_SECRET!)
      .update(`${header}.${payload}`)
      .digest('base64url');

    return {
      provider: this.providerName,
      roomId: input.roomId,
      wsUrl: process.env.RTC_WS_URL!,
      token: `${header}.${payload}.${sig}`,
      isConfigured: true,
    };
  }
}

@Injectable()
export class LocalDiskStorageAdapter implements ObjectStorageProvider {
  readonly providerName = process.env.STORAGE_PROVIDER ?? 'local';
  private readonly baseDir = path.resolve(process.cwd(), 'storage');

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
