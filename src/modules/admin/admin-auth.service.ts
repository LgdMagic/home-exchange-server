import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AdminErrorCode } from './admin.error.js';
import type { AdminSessionView } from './admin-auth.types.js';

@Injectable()
export class AdminAuthService {
  private readonly dummyHash = bcrypt.hashSync('admin-login-dummy', 12);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async login(loginName: unknown, password: unknown): Promise<
    AdminSessionView & { accessToken: string }
  > {
    const name = typeof loginName === 'string' ? loginName.trim() : '';
    const secret = typeof password === 'string' ? password.trim() : '';
    const operator = name
      ? await this.prisma.adminOperator.findUnique({ where: { loginName: name } })
      : null;
    const matches = await bcrypt.compare(
      secret,
      operator?.passwordHash ?? this.dummyHash,
    );
    if (!operator || !secret || !matches) {
      throw new BusinessException(
        AdminErrorCode.LOGIN_FAILED,
        '登录名或密码错误',
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (operator.status === 'DISABLED') {
      throw new BusinessException(
        AdminErrorCode.DISABLED,
        '账号已禁用',
        HttpStatus.FORBIDDEN,
      );
    }

    const accessToken = await this.jwtService.signAsync(
      { sub: operator.id, scope: 'admin', sv: operator.sessionVersion },
      {
        expiresIn: this.configService.get<string>('jwt.adminAccessTokenTtl'),
      } as JwtSignOptions,
    );
    return {
      accessToken,
      id: operator.id,
      loginName: operator.loginName,
      menus: operator.menus,
      isBootstrap: operator.isBootstrap,
    };
  }
}
