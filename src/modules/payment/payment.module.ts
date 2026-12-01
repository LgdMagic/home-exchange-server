import { Module } from '@nestjs/common';
import { PaymentNotifyController } from './payment-notify.controller.js';
import { PaymentService } from './payment.service.js';
import { WechatPayClient } from './wechat-pay.client.js';

@Module({
  controllers: [PaymentNotifyController],
  providers: [PaymentService, WechatPayClient],
  exports: [PaymentService],
})
export class PaymentModule {}
