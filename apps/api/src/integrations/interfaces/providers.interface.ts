import type { ProviderMode } from '@astrodev/types';

export interface PaymentGatewayOrderRequest {
  amountPaise: number;
  currency: 'INR';
  receipt: string;
  notes?: Record<string, string>;
}

export interface PaymentGatewayOrderResponse {
  provider: string;
  mode: ProviderMode;
  gatewayOrderId: string;
  amountPaise: number;
  currency: 'INR';
  checkoutConfig: Record<string, unknown>;
}

export interface GatewayPaymentVerificationResult {
  verified: boolean;
  mode: ProviderMode;
  gatewayPaymentId: string;
  gatewayOrderId: string;
  status: string;
  amountPaise: number;
  currency: string;
}

export interface GatewayRefundResult {
  mode: ProviderMode;
  gatewayRefundId: string;
  gatewayPaymentId: string;
  amountPaise: number;
  status: 'processed' | 'pending' | 'failed';
}

export interface ParsedGatewayWebhookEvent {
  provider: string;
  eventId: string;
  eventType: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  gatewayRefundId?: string;
  amountPaise?: number;
  currency?: string;
  isNativeFormat: boolean;
}

export interface PaymentGatewayProvider {
  readonly providerName: string;
  getMode(): ProviderMode;
  createOrder(input: PaymentGatewayOrderRequest): Promise<PaymentGatewayOrderResponse>;
  verifyPaymentSignature(input: {
    gatewayOrderId: string;
    gatewayPaymentId: string;
    gatewaySignature: string;
  }): boolean;
  verifyPaymentStatus(input: {
    gatewayOrderId: string;
    gatewayPaymentId: string;
    expectedAmountPaise: number;
    currency: string;
  }): Promise<GatewayPaymentVerificationResult>;
  createRefund(input: {
    gatewayPaymentId: string;
    amountPaise: number;
    reason: string;
    idempotencyKey?: string;
  }): Promise<GatewayRefundResult>;
  verifyWebhookSignature(rawBody: string, signatureHeader: string): boolean;
  parseWebhookEvent(input: {
    provider: string;
    headers: Record<string, string | undefined>;
    payload: Record<string, unknown>;
  }): ParsedGatewayWebhookEvent;
}

export interface SmsOtpProvider {
  readonly providerName: string;
  getMode(): ProviderMode;
  sendOtp(
    phone: string,
    code: string,
  ): Promise<{ accepted: boolean; mode: ProviderMode; providerMessageId?: string }>;
}

export interface EmailProvider {
  readonly providerName: string;
  getMode(): ProviderMode;
  sendEmail(input: {
    to: string;
    subject: string;
    html: string;
  }): Promise<{ accepted: boolean; mode: ProviderMode; providerMessageId?: string }>;
}

export interface RtcMediaProvider {
  readonly providerName: string;
  getMode(): ProviderMode;
  issueParticipantToken(input: {
    roomId: string;
    userId: string;
    displayName: string;
    role: 'HOST' | 'GUEST';
    format: 'AUDIO' | 'VIDEO';
  }): Promise<{
    provider: string;
    mode: ProviderMode;
    roomId: string;
    wsUrl: string | null;
    token: string | null;
    isConfigured: boolean;
  }>;
}

export interface ObjectStorageProvider {
  readonly providerName: string;
  getMode(): ProviderMode;
  putObject(key: string, body: Buffer, contentType: string): Promise<{ storageKey: string }>;
  getObject(key: string): Promise<Buffer | null>;
}

export const PAYMENT_GATEWAY_PROVIDER = Symbol('PAYMENT_GATEWAY_PROVIDER');
export const SMS_OTP_PROVIDER = Symbol('SMS_OTP_PROVIDER');
export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');
export const RTC_MEDIA_PROVIDER = Symbol('RTC_MEDIA_PROVIDER');
export const OBJECT_STORAGE_PROVIDER = Symbol('OBJECT_STORAGE_PROVIDER');
