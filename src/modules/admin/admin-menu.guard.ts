import { HttpStatus, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AdminMenu } from '../../generated/prisma/enums.js';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { ADMIN_MENU } from './require-admin-menu.decorator.js';
import { AdminErrorCode } from './admin.error.js';
import type { AdminPrincipal } from './admin-auth.types.js';

@Injectable()
export class AdminMenuGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const menu = this.reflector.getAllAndOverride<AdminMenu | undefined>(ADMIN_MENU, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!menu) return true;

    const request = context.switchToHttp().getRequest<{ user?: AdminPrincipal }>();
    if (!request.user?.menus.includes(menu)) {
      throw new BusinessException(
        AdminErrorCode.PERMISSION_DENIED,
        '没有权限',
        HttpStatus.FORBIDDEN,
      );
    }
    return true;
  }
}
