import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { PaymentPurpose, PaymentStatus } from '../../generated/prisma/enums.js';
import { Prisma } from '../../generated/prisma/client.js';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { decideWechatNotify } from './payment-notify.policy.js';
import { PaymentErrorCode } from './payment.error.js';
import {
  WechatPayClient,
  type WechatJsapiClientParams,
} from './wechat-pay.client.js';
import type { WechatPayNotifyHeaders } from './wechat-pay.crypto.js';

const PREPAY_REUSE_MS = 110 * 60 * 1000;
const MAX_AMOUNT_CENTS = 100_000_000;

export interface CreateWechatJsapiPaymentInput {
  accountId: string;
  openid: string;
  amountCents: number;
  description: string;
  purpose: PaymentPurpose;
  bizType: string;
  bizId: string;
}

export interface WechatJsapiPaymentResult {
  paymentId: string;
  outTradeNo: string;
  pay: WechatJsapiClientParams;
}

/**
 * 支付架子。下单业务以后调用 createWechatJsapiPayment，不要在这里写交换申请规则。
 * 同一 bizType + bizId + purpose 在待支付或已支付时只有一笔。
 */
@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly wechatPay: WechatPayClient,
  ) {}

  async createWechatJsapiPayment(
    input: CreateWechatJsapiPaymentInput,
  ): Promise<WechatJsapiPaymentResult> {
    this.assertReady(input);
    const existing = await this.prisma.payment.findFirst({
      where: {
        bizType: input.bizType,
        bizId: input.bizId,
        purpose: input.purpose,
        status: { in: [PaymentStatus.PENDING, PaymentStatus.PAID] },
      },
    });
    if (existing?.status === PaymentStatus.PAID) {
      throw new BusinessException(
        PaymentErrorCode.ALREADY_PAID,
        '这笔费用已支付',
        HttpStatus.CONFLICT,
      );
    }
    if (existing?.status === PaymentStatus.PENDING) {
      return this.reuseOrReplace(existing, input);
    }
    return this.insertPrepay(input);
  }

  async handleWechatNotify(
    headers: WechatPayNotifyHeaders,
    rawBody: string,
  ): Promise<{ ok: boolean }> {
    if (!this.wechatPay.enabled) {
      this.logger.error('WeChat Pay notify arrived but payments are not configured');
      return { ok: false };
    }
    let notice;
    try {
      notice = this.wechatPay.verifyAndDecryptNotify(headers, rawBody);
    } catch (error) {
      this.logger.warn(
        `WeChat Pay notify rejected: ${error instanceof Error ? error.message : 'invalid'}`,
      );
      return { ok: false };
    }
    const payment = await this.prisma.payment.findUnique({
      where: { outTradeNo: notice.outTradeNo },
    });
    const decision = decideWechatNotify(
      payment
        ? {
            status: payment.status,
            amountCents: payment.amountCents,
            currency: payment.currency,
            wechatTransactionId: payment.wechatTransactionId,
          }
        : null,
      notice,
    );
    if (decision.action === 'reject') {
      this.logger.error(
        `WeChat Pay notify rejected for ${notice.outTradeNo}: ${decision.reason}`,
      );
      return { ok: false };
    }
    if (decision.action === 'mark-paid') {
      await this.prisma.payment.updateMany({
        where: { outTradeNo: notice.outTradeNo, status: PaymentStatus.PENDING },
        data: {
          status: PaymentStatus.PAID,
          wechatTransactionId: decision.transactionId,
          paidAt: decision.paidAt,
        },
      });
    }
    return { ok: true };
  }

  private async reuseOrReplace(
    existing: {
      id: string;
      outTradeNo: string;
      wechatPrepayId: string | null;
      payerOpenid: string;
      createdAt: Date;
      accountId: string;
    },
    input: CreateWechatJsapiPaymentInput,
  ): Promise<WechatJsapiPaymentResult> {
    const fresh =
      existing.wechatPrepayId &&
      existing.accountId === input.accountId &&
      existing.payerOpenid === input.openid &&
      Date.now() - existing.createdAt.getTime() < PREPAY_REUSE_MS;
    if (fresh && existing.wechatPrepayId) {
      return {
        paymentId: existing.id,
        outTradeNo: existing.outTradeNo,
        pay: this.wechatPay.clientParamsForPrepay(existing.wechatPrepayId),
      };
    }
    try {
      await this.wechatPay.close(existing.outTradeNo);
    } catch (error) {
      this.logger.warn(
        `Closing WeChat Pay order ${existing.outTradeNo} failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      throw new BusinessException(
        PaymentErrorCode.ALREADY_PENDING,
        '这笔费用已有待支付订单',
        HttpStatus.CONFLICT,
      );
    }
    const closed = await this.prisma.payment.updateMany({
      where: { id: existing.id, status: PaymentStatus.PENDING },
      data: { status: PaymentStatus.CLOSED },
    });
    if (closed.count !== 1) {
      throw new BusinessException(
        PaymentErrorCode.ALREADY_PENDING,
        '这笔费用已有待支付订单',
        HttpStatus.CONFLICT,
      );
    }
    return this.insertPrepay(input);
  }

  private async insertPrepay(
    input: CreateWechatJsapiPaymentInput,
  ): Promise<WechatJsapiPaymentResult> {
    const outTradeNo = randomUUID().replaceAll('-', '');
    let created;
    try {
      created = await this.prisma.payment.create({
        data: {
          accountId: input.accountId,
          channel: 'WECHAT',
          purpose: input.purpose,
          amountCents: input.amountCents,
          description: input.description.trim(),
          bizType: input.bizType,
          bizId: input.bizId,
          outTradeNo,
          payerOpenid: input.openid,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new BusinessException(
          PaymentErrorCode.ALREADY_PENDING,
          '这笔费用已有待支付订单',
          HttpStatus.CONFLICT,
        );
      }
      throw error;
    }
    try {
      const prepay = await this.wechatPay.createJsapiPrepay({
        description: created.description,
        outTradeNo,
        amountCents: input.amountCents,
        openid: input.openid,
      });
      await this.prisma.payment.update({
        where: { id: created.id },
        data: { wechatPrepayId: prepay.prepayId },
      });
      return {
        paymentId: created.id,
        outTradeNo,
        pay: prepay.clientParams,
      };
    } catch (error) {
      await this.prisma.payment.updateMany({
        where: { id: created.id, status: PaymentStatus.PENDING },
        data: { status: PaymentStatus.CLOSED },
      });
      throw error;
    }
  }

  private assertReady(input: CreateWechatJsapiPaymentInput): void {
    if (!this.wechatPay.enabled) {
      throw new BusinessException(
        PaymentErrorCode.NOT_CONFIGURED,
        '微信支付未配置',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
    const amountOk =
      Number.isInteger(input.amountCents) &&
      input.amountCents >= 1 &&
      input.amountCents <= MAX_AMOUNT_CENTS;
    const description = input.description.trim();
    if (
      !amountOk ||
      !description ||
      description.length > 127 ||
      !input.openid.trim() ||
      input.openid.length > 128 ||
      !input.bizType.trim() ||
      input.bizType.length > 64 ||
      !input.bizId.trim() ||
      input.bizId.length > 64
    ) {
      throw new BusinessException(
        PaymentErrorCode.AMOUNT_INVALID,
        '支付金额或订单信息不正确',
        HttpStatus.BAD_REQUEST,
      );
    }
  }
}
