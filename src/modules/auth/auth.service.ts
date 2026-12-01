import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { LivingDaysService } from '../living-days/living-days.service.js';
import type { LoginWithSmsCodeDto } from './dto/login-with-sms-code.dto.js';
import type { LoginWithWechatPhoneDto } from './dto/login-with-wechat-phone.dto.js';
import type { SendSmsCodeDto } from './dto/send-sms-code.dto.js';
import {
  assertAgreedToTerms,
  assertValidPhone,
} from './phone-auth.validators.js';
import { TokenService } from './token.service.js';
import { VerificationCodeService } from './verification-code.service.js';
import { WechatPhoneService } from './wechat-phone.service.js';

/** 当前生效的用户协议/隐私政策版本号，见 product/ 下协议文档；随协议更新需要同步调整 */
const CURRENT_TERMS_VERSION = 'v1';

export interface LoginResultAccount {
  id: string;
  countryCode: string;
  phoneNumber: string;
  nickname: string | null;
  avatarUrl: string | null;
  isNewAccount: boolean;
}

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  account: LoginResultAccount;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly verificationCodeService: VerificationCodeService,
    private readonly wechatPhoneService: WechatPhoneService,
    private readonly tokenService: TokenService,
    private readonly livingDaysService: LivingDaysService,
  ) {}

  async sendSmsCode(dto: SendSmsCodeDto): Promise<void> {
    assertValidPhone(dto.countryCode, dto.phoneNumber);
    await this.verificationCodeService.sendCode(
      dto.countryCode,
      dto.phoneNumber,
    );
  }

  async loginWithSmsCode(dto: LoginWithSmsCodeDto): Promise<LoginResult> {
    assertValidPhone(dto.countryCode, dto.phoneNumber);
    assertAgreedToTerms(dto.agreedToTerms);
    const wechatOpenId = await this.wechatPhoneService.resolveOpenId(dto.wechatLoginCode);
    await this.verificationCodeService.verifyCode(
      dto.countryCode,
      dto.phoneNumber,
      dto.code,
    );
    return this.loginOrRegister(dto.countryCode, dto.phoneNumber, wechatOpenId);
  }

  async loginWithWechatPhone(
    dto: LoginWithWechatPhoneDto,
  ): Promise<LoginResult> {
    assertAgreedToTerms(dto.agreedToTerms);
    const { countryCode, phoneNumber } =
      await this.wechatPhoneService.resolvePhoneNumber(dto.code);
    const wechatOpenId = await this.wechatPhoneService.resolveOpenId(dto.wechatLoginCode);
    // 微信返回的区号自带，无需再走 assertValidPhone 的区号清单校验（见 spec.md
    // 「微信返回的手机号自带区号信息」场景），但仍交由同一套登录/注册逻辑处理唯一性。
    return this.loginOrRegister(countryCode, phoneNumber, wechatOpenId);
  }

  /**
   * 登录即注册：按「区号+手机号」查找账号，不存在则创建；处理并发创建时的唯一约束冲突。
   * openid 在签发登录态之前写入。其他账号上的同一个 openid 先清空。
   */
  private async loginOrRegister(
    countryCode: string,
    phoneNumber: string,
    wechatOpenId: string,
  ): Promise<LoginResult> {
    let saved: { accountId: string; isNewAccount: boolean } | undefined;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        saved = await this.prisma.$transaction((tx) =>
          this.persistLogin(tx, countryCode, phoneNumber, wechatOpenId),
        );
        break;
      } catch (error) {
        const retry =
          attempt === 0 &&
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002';
        if (!retry) throw error;
      }
    }
    if (!saved) {
      throw new Error('Failed to persist the login');
    }

    const account = await this.prisma.account.findUniqueOrThrow({
      where: { id: saved.accountId },
    });
    const tokens = await this.tokenService.issueTokens(account.id);

    return {
      ...tokens,
      account: {
        id: account.id,
        countryCode: account.countryCode,
        phoneNumber: account.phoneNumber,
        nickname: account.nickname,
        avatarUrl: account.avatarUrl,
        isNewAccount: saved.isNewAccount,
      },
    };
  }

  private async persistLogin(
    tx: Prisma.TransactionClient,
    countryCode: string,
    phoneNumber: string,
    wechatOpenId: string,
  ): Promise<{ accountId: string; isNewAccount: boolean }> {
    await tx.account.updateMany({
      where: { wechatOpenId },
      data: { wechatOpenId: null },
    });

    const existing = await tx.account.findUnique({
      where: { countryCode_phoneNumber: { countryCode, phoneNumber } },
    });

    if (!existing) {
      const created = await tx.account.create({
        data: {
          countryCode,
          phoneNumber,
          wechatOpenId,
          termsAgreedAt: new Date(),
          termsVersion: CURRENT_TERMS_VERSION,
        },
      });
      await this.livingDaysService.grantIfEligible(created.id, tx);
      return { accountId: created.id, isNewAccount: true };
    }

    const updated = await tx.account.update({
      where: { id: existing.id },
      data: {
        wechatOpenId,
        ...(existing.termsAgreedAt
          ? {}
          : {
              termsAgreedAt: new Date(),
              termsVersion: CURRENT_TERMS_VERSION,
            }),
      },
    });
    await this.livingDaysService.grantIfEligible(updated.id, tx);
    return { accountId: updated.id, isNewAccount: false };
  }
}
