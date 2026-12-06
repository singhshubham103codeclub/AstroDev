export interface PaymentGatewayOrderRequest {
  amountPaise: number;
  currency: 'INR';
  receipt: string;
  notes?: Record<string, string>;
}

export interface PaymentGatewayOrderResponse {
  provider: string;
  gatewayOrderId: string;
  amountPaise: number;
  currency: 'INR';
  checkoutConfig: Record<string, unknown>;
}

export interface PaymentGatewayProvider {
  readonly providerName: string;
  createOrder(input: PaymentGatewayOrderRequest): Promise<PaymentGatewayOrderResponse>;
  verifyPaymentSignature(input: {
    gatewayOrderId: string;
    gatewayPaymentId: string;
    gatewaySignature: string;
  }): boolean;
  verifyWebhookSignature(rawBody: string, signatureHeader: string): boolean;
}

export interface SmsOtpProvider {
  readonly providerName: string;
  sendOtp(phone: string, code: string): Promise<{ accepted: boolean; providerMessageId?: string }>;
}

export interface EmailProvider {
  readonly providerName: string;
  sendEmail(input: {
    to: string;
    subject: string;
    html: string;
  }): Promise<{ accepted: boolean; providerMessageId?: string }>;
}

export interface RtcMediaProvider {
  readonly providerName: string;
  issueParticipantToken(input: {
    roomId: string;
    userId: string;
    displayName: string;
    role: 'HOST' | 'GUEST';
    format: 'AUDIO' | 'VIDEO';
  }): Promise<{
    provider: string;
    roomId: string;
    wsUrl: string | null;
    token: string | null;
    isConfigured: boolean;
  }>;
}

export interface ObjectStorageProvider {
  readonly providerName: string;
  putObject(key: string, body: Buffer, contentType: string): Promise<{ storageKey: string }>;
  getObject(key: string): Promise<Buffer | null>;
}

export const PAYMENT_GATEWAY_PROVIDER = Symbol('PAYMENT_GATEWAY_PROVIDER');
export const SMS_OTP_PROVIDER = Symbol('SMS_OTP_PROVIDER');
export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');
export const RTC_MEDIA_PROVIDER = Symbol('RTC_MEDIA_PROVIDER');
export const OBJECT_STORAGE_PROVIDER = Symbol('OBJECT_STORAGE_PROVIDER');
