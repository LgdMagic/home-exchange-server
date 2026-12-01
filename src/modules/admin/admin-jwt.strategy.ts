import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AdminPrincipal } from './admin-auth.types.js';

@Injectable()
export class AdminJwtStrategy extends PassportStrategy(Strategy, 'admin-jwt') {
  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('jwt.secret'),
    });
  }

  async validate(payload: {
    sub?: string;
    scope?: string;
    sv?: number;
    tokenType?: string;
  }): Promise<AdminPrincipal> {
    if (
      !payload.sub ||
      payload.scope !== 'admin' ||
      payload.tokenType === 'refresh' ||
      typeof payload.sv !== 'number'
    ) {
      throw new UnauthorizedException();
    }

    const operator = await this.prisma.adminOperator.findUnique({
      where: { id: payload.sub },
    });
    if (!operator || operator.sessionVersion !== payload.sv) {
      throw new UnauthorizedException();
    }

    return {
      id: operator.id,
      loginName: operator.loginName,
      menus: operator.menus,
      isBootstrap: operator.isBootstrap,
      sessionVersion: operator.sessionVersion,
      status: operator.status,
    };
  }
}
