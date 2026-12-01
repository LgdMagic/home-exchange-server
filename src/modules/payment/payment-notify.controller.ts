import { Controller, Post, Req, Res } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request, Response } from 'express';
import { SkipResponseWrap } from '../../common/decorators/skip-response-wrap.decorator.js';
import { PaymentService } from './payment.service.js';

/**
 * 微信支付结果通知。应答格式是微信约定的 { code, message }，不走业务信封。
 * 没有会员登录态。处理失败时返回 500，微信会按它的策略重试。
 */
@Controller('payments/wechat')
@SkipResponseWrap()
export class PaymentNotifyController {
  constructor(private readonly paymentService: PaymentService) {}

  @Post('notify')
  async notify(
    @Req() request: RawBodyRequest<Request>,
    @Res() response: Response,
  ): Promise<void> {
    const rawBody = request.rawBody?.toString('utf8') ?? '';
    const header = (name: string) => {
      const value = request.headers[name];
      return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
    };
    try {
      const result = await this.paymentService.handleWechatNotify(
        {
          timestamp: header('wechatpay-timestamp'),
          nonce: header('wechatpay-nonce'),
          signature: header('wechatpay-signature'),
          serial: header('wechatpay-serial'),
        },
        rawBody,
      );
      if (!result.ok) {
        response.status(500).json({ code: 'FAIL', message: '失败' });
        return;
      }
      response.status(200).json({ code: 'SUCCESS', message: '成功' });
    } catch {
      response.status(500).json({ code: 'FAIL', message: '失败' });
    }
  }
}
