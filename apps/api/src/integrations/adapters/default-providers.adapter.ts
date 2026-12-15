import {
  BadRequestException,
  ConflictException,
  GatewayTimeoutException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import type { ProviderMode } from '@astrodev/types';
import type {
  EmailProvider,
  GatewayPaymentVerificationResult,
  GatewayRefundResult,
  ObjectStorageProvider,
  ParsedGatewayWebhookEvent,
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
      const sampleGatewayPaymentId = `pay_sandbox_${crypto.randomBytes(8).toString('hex')}`;
      const devSignatureHint = crypto
        .createHmac('sha256', 'astrodev-sandbox-secret')
        .update(`${gatewayOrderId}|${sampleGatewayPaymentId}`)
        .digest('hex');
      return {
        provider: `${this.providerName}:sandbox`,
        mode: 'development',
        gatewayOrderId,
        amountPaise: input.amountPaise,
        currency: input.currency,
        checkoutConfig: {
          keyId: 'sandbox_dev_key',
          mode: 'development',
          sandboxMode: true,
          receipt: input.receipt,
          sampleGatewayPaymentId,
          devSignatureHint,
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
          mode: 'real',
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

  async verifyPaymentStatus(input: {
    gatewayOrderId: string;
    gatewayPaymentId: string;
    expectedAmountPaise: number;
    currency: string;
  }): Promise<GatewayPaymentVerificationResult> {
    const mode = this.getMode();
    if (mode === 'unconfigured') {
      throw new ServiceUnavailableException({
        code: 'PAYMENT_PROVIDER_UNCONFIGURED',
        message: 'Payment gateway credentials are required to verify payment capture status.',
      });
    }

    if (mode === 'development') {
      return {
        verified: true,
        mode: 'development',
        gatewayPaymentId: input.gatewayPaymentId,
        gatewayOrderId: input.gatewayOrderId,
        status: 'captured',
        amountPaise: input.expectedAmountPaise,
        currency: input.currency.toUpperCase(),
      };
    }

    if (this.providerName.toLowerCase() !== 'razorpay') {
      throw new ServiceUnavailableException({
        code: 'PAYMENT_PROVIDER_UNSUPPORTED',
        message: `Payment provider "${this.providerName}" is not supported for live status verification.`,
      });
    }

    const keyId = process.env.PAYMENT_KEY_ID!.trim();
    const keySecret = process.env.PAYMENT_KEY_SECRET!.trim();
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

    let response: Response;
    try {
      response = await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(input.gatewayPaymentId)}`,
        {
          method: 'GET',
          headers: { Authorization: `Basic ${auth}` },
          signal: AbortSignal.timeout(10_000),
        },
      );
    } catch (err) {
      const errorName = err instanceof Error ? err.name : '';
      if (errorName === 'TimeoutError' || errorName === 'AbortError') {
        this.logger.error('Razorpay payment verification request timed out.');
        throw new GatewayTimeoutException({
          code: 'PAYMENT_GATEWAY_TIMEOUT',
          message: 'Payment gateway verification timed out. Please retry shortly.',
        });
      }
      this.logger.error(`Razorpay payment lookup failed: ${(err as Error).message}`);
      throw new ServiceUnavailableException({
        code: 'PAYMENT_GATEWAY_UNREACHABLE',
        message: 'Unable to reach Razorpay payment verification API.',
      });
    }

    if (!response.ok) {
      this.logger.warn(`Razorpay payment verification returned HTTP ${response.status}`);
      if (response.status === 400 || response.status === 404) {
        throw new BadRequestException({
          code: 'PAYMENT_GATEWAY_NOT_FOUND',
          message: 'Payment record could not be confirmed on the payment gateway.',
        });
      }
      throw new ServiceUnavailableException({
        code: 'PAYMENT_GATEWAY_ERROR',
        message: 'Payment gateway returned an error while verifying payment status.',
      });
    }

    const data = (await response.json()) as {
      id?: string;
      order_id?: string | null;
      status?: string;
      amount?: number;
      currency?: string;
    };

    if (data.id !== input.gatewayPaymentId) {
      throw new ConflictException({
        code: 'PAYMENT_MISMATCH',
        message: 'Gateway payment identifier mismatch.',
      });
    }
    if (data.order_id !== input.gatewayOrderId) {
      throw new BadRequestException({
        code: 'PAYMENT_ORDER_MISMATCH',
        message: 'Gateway payment does not belong to this order.',
      });
    }
    if (data.status !== 'captured') {
      throw new BadRequestException({
        code: 'PAYMENT_NOT_CAPTURED',
        message: `Gateway payment status is "${data.status ?? 'unknown'}", expected "captured".`,
      });
    }
    if (
      !Number.isInteger(data.amount) ||
      data.amount !== input.expectedAmountPaise ||
      (data.currency ?? '').toUpperCase() !== input.currency.toUpperCase()
    ) {
      throw new BadRequestException({
        code: 'PAYMENT_AMOUNT_MISMATCH',
        message: 'Gateway captured amount or currency does not match the stored order.',
      });
    }

    return {
      verified: true,
      mode: 'real',
      gatewayPaymentId: data.id,
      gatewayOrderId: data.order_id,
      status: data.status,
      amountPaise: data.amount,
      currency: data.currency!.toUpperCase(),
    };
  }

  async createRefund(input: {
    gatewayPaymentId: string;
    amountPaise: number;
    reason: string;
    idempotencyKey?: string;
  }): Promise<GatewayRefundResult> {
    const mode = this.getMode();
    if (mode === 'unconfigured') {
      throw new ServiceUnavailableException({
        code: 'PAYMENT_PROVIDER_UNCONFIGURED',
        message: 'Payment gateway credentials are required for source-gateway refunds.',
      });
    }

    if (mode === 'development') {
      return {
        mode: 'development',
        gatewayRefundId: `rfnd_sandbox_${crypto.randomBytes(8).toString('hex')}`,
        gatewayPaymentId: input.gatewayPaymentId,
        amountPaise: input.amountPaise,
        status: 'pending',
      };
    }

    if (this.providerName.toLowerCase() !== 'razorpay') {
      throw new ServiceUnavailableException({
        code: 'PAYMENT_PROVIDER_UNSUPPORTED',
        message: `Payment provider "${this.providerName}" is not supported for source-gateway refunds.`,
      });
    }

    const keyId = process.env.PAYMENT_KEY_ID!.trim();
    const keySecret = process.env.PAYMENT_KEY_SECRET!.trim();
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

    let response: Response;
    try {
      response = await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(input.gatewayPaymentId)}/refund`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/json',
            ...(input.idempotencyKey ? { 'X-Razorpay-Idempotency': input.idempotencyKey } : {}),
          },
          body: JSON.stringify({
            amount: input.amountPaise,
            speed: 'normal',
            notes: { reason: input.reason },
            ...(input.idempotencyKey ? { receipt: input.idempotencyKey.slice(0, 40) } : {}),
          }),
          signal: AbortSignal.timeout(10_000),
        },
      );
    } catch (err) {
      const errorName = err instanceof Error ? err.name : '';
      if (errorName === 'TimeoutError' || errorName === 'AbortError') {
        this.logger.error('Razorpay refund request timed out.');
        throw new GatewayTimeoutException({
          code: 'REFUND_GATEWAY_TIMEOUT',
          message: 'Payment gateway refund request timed out.',
        });
      }
      this.logger.error(`Razorpay refund network error: ${(err as Error).message}`);
      throw new ServiceUnavailableException({
        code: 'REFUND_GATEWAY_UNREACHABLE',
        message: 'Unable to reach Razorpay refund API.',
      });
    }

    if (!response.ok) {
      this.logger.warn(`Razorpay refund rejected with HTTP ${response.status}`);
      throw new BadRequestException({
        code: 'REFUND_GATEWAY_REJECTED',
        message: 'Payment gateway rejected the refund request.',
      });
    }

    const data = (await response.json()) as {
      id?: string;
      payment_id?: string;
      amount?: number;
      status?: string;
    };
    if (!data.id) {
      throw new ServiceUnavailableException({
        code: 'REFUND_GATEWAY_ERROR',
        message: 'Payment gateway returned an invalid refund payload.',
      });
    }

    const normalizedStatus: GatewayRefundResult['status'] =
      data.status === 'processed' ? 'processed' : data.status === 'failed' ? 'failed' : 'pending';

    return {
      mode: 'real',
      gatewayRefundId: data.id,
      gatewayPaymentId: data.payment_id ?? input.gatewayPaymentId,
      amountPaise: typeof data.amount === 'number' ? data.amount : input.amountPaise,
      status: normalizedStatus,
    };
  }

  parseWebhookEvent(input: {
    provider: string;
    headers: Record<string, string | undefined>;
    payload: Record<string, unknown>;
  }): ParsedGatewayWebhookEvent {
    const normalizedProvider = input.provider.trim().toLowerCase();
    if (normalizedProvider !== 'razorpay') {
      throw new BadRequestException({
        code: 'WEBHOOK_PROVIDER_UNSUPPORTED',
        message: `Webhook provider "${normalizedProvider}" is not supported.`,
      });
    }

    const asRecord = (v: unknown): Record<string, unknown> | undefined =>
      typeof v === 'object' && v !== null && !Array.isArray(v)
        ? (v as Record<string, unknown>)
        : undefined;
    const asString = (v: unknown): string | undefined =>
      typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined;
    const asInt = (v: unknown): number | undefined =>
      typeof v === 'number' && Number.isInteger(v) ? v : undefined;

    const headerEventId = asString(input.headers['x-razorpay-event-id']);
    const nativeEventType = asString(input.payload.event);
    const nativePayload = asRecord(input.payload.payload);
    const paymentEntity = asRecord(asRecord(nativePayload?.payment)?.entity);
    const refundEntity = asRecord(asRecord(nativePayload?.refund)?.entity);

    const isNativeFormat = Boolean(nativeEventType || paymentEntity || refundEntity);
    if (isNativeFormat) {
      const eventType = nativeEventType ?? '';
      const gatewayPaymentId = asString(paymentEntity?.id) ?? asString(refundEntity?.payment_id);
      const gatewayOrderId = asString(paymentEntity?.order_id) ?? asString(refundEntity?.order_id);
      const gatewayRefundId = asString(refundEntity?.id);
      const amountPaise = asInt(refundEntity?.amount) ?? asInt(paymentEntity?.amount);
      const currency = (asString(refundEntity?.currency) ?? asString(paymentEntity?.currency))?.toUpperCase();
      const entityId = gatewayRefundId ?? gatewayPaymentId ?? gatewayOrderId;
      const eventId =
        headerEventId ??
        asString(input.payload.eventId) ??
        (eventType && entityId ? `${eventType}:${entityId}` : undefined);

      if (!eventId || !eventType) {
        throw new BadRequestException({
          code: 'WEBHOOK_PAYLOAD_INVALID',
          message: 'Webhook payload must contain event metadata and a stable event identifier.',
        });
      }

      return {
        provider: normalizedProvider,
        eventId,
        eventType,
        gatewayOrderId,
        gatewayPaymentId,
        gatewayRefundId,
        amountPaise,
        currency,
        isNativeFormat: true,
      };
    }

    const legacyEventId = headerEventId ?? asString(input.payload.eventId);
    const legacyEventType = asString(input.payload.eventType);
    if (!legacyEventId || !legacyEventType) {
      throw new BadRequestException({
        code: 'WEBHOOK_EVENT_ID_REQUIRED',
        message: 'Webhook payload must include a stable eventId for idempotency.',
      });
    }

    return {
      provider: normalizedProvider,
      eventId: legacyEventId,
      eventType: legacyEventType,
      gatewayOrderId: asString(input.payload.gatewayOrderId),
      gatewayPaymentId: asString(input.payload.gatewayPaymentId),
      gatewayRefundId: asString(input.payload.gatewayRefundId),
      amountPaise: asInt(input.payload.amountPaise),
      currency: asString(input.payload.currency)?.toUpperCase(),
      isNativeFormat: false,
    };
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
