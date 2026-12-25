import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PiiEncryptionModule } from './common/crypto/pii-encryption.module.js';
import { ObjectStorageModule } from './common/storage/object-storage.module.js';
import configuration from './config/configuration.js';
import { validateEnv } from './config/env.validation.js';
import { HealthModule } from './health/health.module.js';
import { AccountModule } from './modules/account/account.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CustomerProfileModule } from './modules/customer-profile/customer-profile.module.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { HomeFeedModule } from './modules/home-feed/home-feed.module.js';
import { CityModule } from './modules/city/city.module.js';
import { ExploreFeedModule } from './modules/explore-feed/explore-feed.module.js';
import { HomeListingModule } from './modules/home-listing/home-listing.module.js';
import { LivingDaysModule } from './modules/living-days/living-days.module.js';
import { PaymentModule } from './modules/payment/payment.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validate: validateEnv,
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        pinoHttp: {
          level: config.get<string>('log.level'),
          transport:
            config.get<string>('app.nodeEnv') !== 'production'
              ? { target: 'pino-pretty', options: { singleLine: true } }
              : undefined,
          redact: [
            'req.headers.authorization',
            'req.headers.cookie',
            'req.body.password',
            'req.body.idCardNumber',
            'req.body.wechatLoginCode',
          ],
        },
      }),
    }),
    PrismaModule,
    PiiEncryptionModule,
    ObjectStorageModule,
    HealthModule,
    AuthModule,
    AccountModule,
    CustomerProfileModule,
    LivingDaysModule,
    HomeFeedModule,
    AdminModule,
    CityModule,
    ExploreFeedModule,
    HomeListingModule,
    PaymentModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
