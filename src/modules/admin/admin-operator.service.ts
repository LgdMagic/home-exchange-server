import { HttpStatus, Injectable } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { Prisma } from '../../generated/prisma/client.js';
import { AdminMenu, AdminOperatorStatus } from '../../generated/prisma/enums.js';
import { CommonErrorCode } from '../../common/constants/error-code.js';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { isUuid } from '../../common/uuid.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AdminErrorCode } from './admin.error.js';
import type { AdminPrincipal } from './admin-auth.types.js';
import { ADMIN_LOGIN_NAME, ADMIN_MENU_CODES, BCRYPT_COST } from './admin.rules.js';

export interface AdminOperatorView {
  id: string;
  loginName: string;
  status: AdminOperatorStatus;
  menus: AdminMenu[];
  isBootstrap: boolean;
}

@Injectable()
export class AdminOperatorService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<{ list: AdminOperatorView[] }> {
    const rows = await this.prisma.adminOperator.findMany({
      orderBy: { createdAt: 'asc' },
    });
    return { list: rows.map((row) => this.toView(row)) };
  }

  async create(input: {
    loginName?: unknown;
    password?: unknown;
    menus?: unknown;
  }): Promise<AdminOperatorView> {
    const loginName = this.loginName(input.loginName);
    const password = this.password(input.password);
    const menus = this.menus(input.menus);
    try {
      const created = await this.prisma.adminOperator.create({
        data: {
          loginName,
          passwordHash: await bcrypt.hash(password, BCRYPT_COST),
          menus,
          status: AdminOperatorStatus.ACTIVE,
          isBootstrap: false,
        },
      });
      return this.toView(created);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new BusinessException(
          AdminErrorCode.LOGIN_NAME_TAKEN,
          '登录名已存在',
          HttpStatus.CONFLICT,
        );
      }
      throw error;
    }
  }

  async replaceMenus(
    actor: AdminPrincipal,
    operatorId: string,
    menus: unknown,
  ): Promise<AdminOperatorView> {
    const operator = await this.find(operatorId);
    const nextMenus = this.menus(menus);
    if (operator.isBootstrap && !nextMenus.includes(AdminMenu.SETTINGS)) {
      throw new BusinessException(
        AdminErrorCode.CANNOT_REMOVE_BOOTSTRAP_SETTINGS,
        '不能取消初始账号的设置权限',
        HttpStatus.CONFLICT,
      );
    }
    if (operator.id === actor.id && !nextMenus.includes(AdminMenu.SETTINGS)) {
      throw new BusinessException(
        AdminErrorCode.CANNOT_REMOVE_OWN_SETTINGS,
        '不能取消自己的设置权限',
        HttpStatus.CONFLICT,
      );
    }
    const updated = await this.prisma.adminOperator.update({
      where: { id: operator.id },
      data: { menus: nextMenus },
    });
    return this.toView(updated);
  }

  async resetPassword(
    operatorId: string,
    password: unknown,
  ): Promise<{ updated: true }> {
    const operator = await this.find(operatorId);
    const nextPassword = this.password(password);
    await this.prisma.adminOperator.update({
      where: { id: operator.id },
      data: {
        passwordHash: await bcrypt.hash(nextPassword, BCRYPT_COST),
        sessionVersion: { increment: 1 },
      },
    });
    return { updated: true };
  }

  async disable(actor: AdminPrincipal, operatorId: string): Promise<AdminOperatorView> {
    const operator = await this.find(operatorId);
    if (operator.id === actor.id) {
      throw new BusinessException(
        AdminErrorCode.CANNOT_DISABLE_SELF,
        '不能禁用自己',
        HttpStatus.CONFLICT,
      );
    }
    if (operator.isBootstrap) {
      throw new BusinessException(
        AdminErrorCode.CANNOT_DISABLE_BOOTSTRAP,
        '不能禁用初始账号',
        HttpStatus.CONFLICT,
      );
    }
    const updated = await this.prisma.adminOperator.update({
      where: { id: operator.id },
      data: {
        status: AdminOperatorStatus.DISABLED,
        sessionVersion: { increment: 1 },
      },
    });
    return this.toView(updated);
  }

  async enable(operatorId: string): Promise<AdminOperatorView> {
    const operator = await this.find(operatorId);
    const updated = await this.prisma.adminOperator.update({
      where: { id: operator.id },
      data: { status: AdminOperatorStatus.ACTIVE },
    });
    return this.toView(updated);
  }

  private async find(operatorId: string) {
    if (!isUuid(operatorId)) {
      throw new BusinessException(
        AdminErrorCode.OPERATOR_NOT_FOUND,
        '运营账号不存在',
        HttpStatus.NOT_FOUND,
      );
    }
    const operator = await this.prisma.adminOperator.findUnique({
      where: { id: operatorId },
    });
    if (!operator) {
      throw new BusinessException(
        AdminErrorCode.OPERATOR_NOT_FOUND,
        '运营账号不存在',
        HttpStatus.NOT_FOUND,
      );
    }
    return operator;
  }

  private loginName(value: unknown): string {
    const loginName = typeof value === 'string' ? value.trim() : '';
    if (!ADMIN_LOGIN_NAME.test(loginName)) {
      throw new BusinessException(
        CommonErrorCode.VALIDATION_ERROR,
        '登录名需为 3 到 32 位字母、数字或 . _ -',
      );
    }
    return loginName;
  }

  private password(value: unknown): string {
    const password = typeof value === 'string' ? value.trim() : '';
    if (!password) {
      throw new BusinessException(CommonErrorCode.VALIDATION_ERROR, '请填写密码');
    }
    if (password.length > 72) {
      throw new BusinessException(
        CommonErrorCode.VALIDATION_ERROR,
        '密码不能超过 72 个字符',
      );
    }
    return password;
  }

  private menus(value: unknown): AdminMenu[] {
    if (!Array.isArray(value) || value.length === 0) {
      throw new BusinessException(
        AdminErrorCode.MENU_REQUIRED,
        '至少选择一个菜单',
      );
    }
    const menus: AdminMenu[] = [];
    for (const item of value) {
      if (
        typeof item !== 'string' ||
        !ADMIN_MENU_CODES.includes(item as (typeof ADMIN_MENU_CODES)[number])
      ) {
        throw new BusinessException(CommonErrorCode.VALIDATION_ERROR, '菜单不正确');
      }
      const menu = item as AdminMenu;
      if (!menus.includes(menu)) menus.push(menu);
    }
    return menus;
  }

  private toView(operator: {
    id: string;
    loginName: string;
    status: AdminOperatorStatus;
    menus: AdminMenu[];
    isBootstrap: boolean;
  }): AdminOperatorView {
    return {
      id: operator.id,
      loginName: operator.loginName,
      status: operator.status,
      menus: operator.menus,
      isBootstrap: operator.isBootstrap,
    };
  }
}
