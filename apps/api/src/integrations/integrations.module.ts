import { Global, Module } from '@nestjs/common';
import {
  EMAIL_PROVIDER,
  OBJECT_STORAGE_PROVIDER,
  PAYMENT_GATEWAY_PROVIDER,
  RTC_MEDIA_PROVIDER,
  SMS_OTP_PROVIDER,
} from './interfaces/providers.interface';
import {
  ConsoleEmailAdapter,
  ConsoleSmsOtpAdapter,
  HmacPaymentGatewayAdapter,
  LocalDiskStorageAdapter,
  RtcMediaAdapter,
} from './adapters/default-providers.adapter';

@Global()
@Module({
  providers: [
    { provide: PAYMENT_GATEWAY_PROVIDER, useClass: HmacPaymentGatewayAdapter },
    { provide: SMS_OTP_PROVIDER, useClass: ConsoleSmsOtpAdapter },
    { provide: EMAIL_PROVIDER, useClass: ConsoleEmailAdapter },
    { provide: RTC_MEDIA_PROVIDER, useClass: RtcMediaAdapter },
    { provide: OBJECT_STORAGE_PROVIDER, useClass: LocalDiskStorageAdapter },
  ],
  exports: [
    PAYMENT_GATEWAY_PROVIDER,
    SMS_OTP_PROVIDER,
    EMAIL_PROVIDER,
    RTC_MEDIA_PROVIDER,
    OBJECT_STORAGE_PROVIDER,
  ],
})
export class IntegrationsModule {}
