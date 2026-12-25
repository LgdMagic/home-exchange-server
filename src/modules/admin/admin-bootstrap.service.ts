import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import bcrypt from 'bcryptjs';
import { Prisma } from '../../generated/prisma/client.js';
import { AdminMenu } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ADMIN_LOGIN_NAME, BCRYPT_COST } from './admin.rules.js';

@Injectable()
export class AdminBootstrapService implements OnModuleInit {
  private readonly logger = new Logger(AdminBootstrapService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    const existing = await this.prisma.adminOperator.findFirst({
      where: { isBootstrap: true },
      select: { id: true },
    });
    if (existing) return;

    const loginName = (
      this.configService.get<string>('admin.bootstrapUsername') ?? ''
    ).trim();
    const password = this.configService.get<string>('admin.bootstrapPassword') ?? '';
    const trimmedPassword = password.trim();
    if (!loginName || !trimmedPassword) {
      throw new Error(
        '缺少 ADMIN_BOOTSTRAP_USERNAME / ADMIN_BOOTSTRAP_PASSWORD，且数据库里没有初始运营账号，拒绝启动',
      );
    }
    if (!ADMIN_LOGIN_NAME.test(loginName) || trimmedPassword.length > 72) {
      throw new Error('初始运营账号的登录名或密码不符合规则，拒绝启动');
    }

    try {
      await this.prisma.adminOperator.create({
        data: {
          loginName,
          passwordHash: await bcrypt.hash(trimmedPassword, BCRYPT_COST),
          status: 'ACTIVE',
          menus: [
            AdminMenu.MEMBERS,
            AdminMenu.LISTINGS,
            AdminMenu.SETTINGS,
            AdminMenu.HOME_FEED,
            AdminMenu.CITIES,
            AdminMenu.EXPLORE_FEED,
          ],
          isBootstrap: true,
        },
      });
      this.logger.log('Created the bootstrap admin operator');
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const winner = await this.prisma.adminOperator.findFirst({
          where: { isBootstrap: true },
          select: { id: true },
        });
        if (winner) return;
      }
      throw error;
    }
  }
}
