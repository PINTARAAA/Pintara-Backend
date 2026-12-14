import { ExecutionContext, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { env } from './config/env';
import { JwtAuthGuard, RolesGuard } from './common/guards';
import { PrismaModule } from './infrastructure/prisma/prisma.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { RedisThrottlerStorage } from './infrastructure/redis/redis-throttler.storage';
import { StorageModule } from './infrastructure/storage/storage.module';
import { MailerModule } from './infrastructure/mailer/mailer.module';
import { EventsModule } from './infrastructure/events/events.module';
import { GeocodingModule } from './infrastructure/geocoding/geocoding.module';
import { SharedModule } from './modules/shared/shared.module';
import { AuthModule } from './modules/auth/auth.module';
import { HealthModule } from './modules/health/health.module';
import { WaliModule } from './modules/wali/wali.module';
import { TutorModule } from './modules/tutor/tutor.module';
import { PengelolaModule } from './modules/pengelola/pengelola.module';
import { EventsFeatureModule } from './modules/events/events.module';
import { PublikModule } from './modules/publik/publik.module';
import { LokasiModule } from './modules/lokasi/lokasi.module';

@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      imports: [RedisModule],
      inject: [RedisThrottlerStorage],
      useFactory: (storage: RedisThrottlerStorage) => ({
        throttlers: [
          { name: 'default', ttl: env.throttleTtlMs, limit: env.throttleLimit },
          {
            name: 'auth',
            ttl: env.throttleTtlMs,
            limit: env.authThrottleLimit,
            // Batas ketat hanya untuk login, lupa-password, dan konsultasi
            // publik (temuan #13, BUG-04). Throttler bernama berlaku global
            // bila tidak di-skip, sehingga route lain ikut terkena batas ini
            // tanpa pengecualian di bawah.
            skipIf: (context: ExecutionContext) =>
              !/^\/?(auth\/login|auth\/lupa-password|publik\/konsultasi)\/?$/.test(
                `${context.switchToHttp().getRequest()?.path ?? ''}`,
              ),
          },
        ],
        storage,
      }),
    }),
    ScheduleModule.forRoot(),
    PrismaModule,
    RedisModule,
    StorageModule,
    MailerModule,
    EventsModule,
    GeocodingModule,
    SharedModule,
    AuthModule,
    HealthModule,
    WaliModule,
    TutorModule,
    PengelolaModule,
    EventsFeatureModule,
    PublikModule,
    LokasiModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
