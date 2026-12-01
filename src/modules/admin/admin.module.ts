import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AdminAuthController } from './admin-auth.controller.js';
import { AdminAuthGuard } from './admin-auth.guard.js';
import { AdminAuthService } from './admin-auth.service.js';
import { AdminBootstrapService } from './admin-bootstrap.service.js';
import { AdminJwtStrategy } from './admin-jwt.strategy.js';
import { AdminMemberController } from './admin-member.controller.js';
import { AdminMemberService } from './admin-member.service.js';
import { AdminMenuGuard } from './admin-menu.guard.js';
import { AdminOperatorController } from './admin-operator.controller.js';
import { AdminOperatorService } from './admin-operator.service.js';

@Module({
  imports: [
    PassportModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('jwt.secret'),
      }),
    }),
  ],
  controllers: [AdminAuthController, AdminOperatorController, AdminMemberController],
  providers: [
    AdminJwtStrategy,
    AdminAuthGuard,
    AdminMenuGuard,
    AdminBootstrapService,
    AdminAuthService,
    AdminOperatorService,
    AdminMemberService,
  ],
  exports: [AdminAuthGuard, AdminMenuGuard],
})
export class AdminModule {}
