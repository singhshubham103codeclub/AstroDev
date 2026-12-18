import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { getAllowedCorsOrigins, validateEnv } from './config/env';
import { JwtAuthGuard, RolesGuard } from './common/guards/auth.guards';
import { CsrfOriginGuard } from './common/guards/csrf-origin.guard';
import { AppThrottlerGuard } from './common/throttling/app-throttler.guard';
import { RedisThrottlerStorage } from './common/throttling/redis-throttler.storage';
import { DatabaseModule } from './database/database.module';
import { RedisService } from './database/redis.service';
import { IntegrationsModule } from './integrations/integrations.module';
import { JobsModule } from './jobs/jobs.module';
import { PlatformModule } from './modules/platform/platform.module';
import { AdminModule } from './modules/admin/admin.module';
import { AstrologerPanelModule } from './modules/astrologer-panel/astrologer-panel.module';
import { AstrologyModule } from './modules/astrology/astrology.module';
import { AuthModule } from './modules/auth/auth.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { ConsultationsModule } from './modules/consultations/consultations.module';
import { HealthModule } from './modules/health/health.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { ServicesModule } from './modules/services/services.module';
import { SupportModule } from './modules/support/support.module';
import { UsersModule } from './modules/users/users.module';
import { WalletModule } from './modules/wallet/wallet.module';

// Re-export origin config helper usage check clean at startup via validateEnv
void getAllowedCorsOrigins;

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    ThrottlerModule.forRootAsync({
      inject: [RedisService],
      useFactory: (redis: RedisService) => ({
        throttlers: [{ ttl: 60_000, limit: 120 }],
        storage: new RedisThrottlerStorage(redis),
      }),
    }),
    JwtModule.register({}),
    DatabaseModule,
    IntegrationsModule,
    JobsModule,
    HealthModule,
    AuthModule,
    UsersModule,
    ServicesModule,
    BookingsModule,
    WalletModule,
    ConsultationsModule,
    AstrologyModule,
    ReviewsModule,
    AstrologerPanelModule,
    SupportModule,
    PlatformModule,
    AdminModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: AppThrottlerGuard },
    { provide: APP_GUARD, useClass: CsrfOriginGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
