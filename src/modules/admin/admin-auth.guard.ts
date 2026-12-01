import { HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { AdminErrorCode } from './admin.error.js';
import type { AdminPrincipal } from './admin-auth.types.js';

@Injectable()
export class AdminAuthGuard extends AuthGuard('admin-jwt') {
  handleRequest<TUser = AdminPrincipal>(err: unknown, user: TUser): TUser {
    if (err) {
      throw err;
    }
    if (!user) {
      throw new UnauthorizedException();
    }
    const principal = user as unknown as AdminPrincipal;
    if (principal.status === 'DISABLED') {
      throw new BusinessException(
        AdminErrorCode.DISABLED,
        '账号已禁用',
        HttpStatus.FORBIDDEN,
      );
    }
    return user;
  }
}
