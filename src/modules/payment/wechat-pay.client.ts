import { readFileSync } from 'node:fs';
import { createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  buildAuthorizationHeader,
  buildJsapiPayMessage,
  buildNotifyMessage,
  buildRequestMessage,
  decryptAesGcmResource,
  nonceString,
  signRsaSha256,
  verifyRsaSha256,
  type WechatPayNotifyHeaders,
  type WechatPayResource,
} from './wechat-pay.crypto.js';

const WECHAT_PAY_HOST = 'https://api.mch.weixin.qq.com';

export interface WechatJsapiPrepayInput {
  description: string;
  outTradeNo: string;
  amountCents: number;
  openid: string;
}

export interface WechatJsapiClientParams {
  appId: string;
  timeStamp: string;
  nonceStr: string;
  package: string;
  signType: 'RSA';
  paySign: string;
}

export interface DecryptedWechatNotice {
  outTradeNo: string;
  transactionId: string;
  tradeState: string;
  amountTotal: number;
  currency: string;
  successTime: string | null;
}

interface WechatPayCredentials {
  appId: string;
  mchId: string;
  apiV3Key: string;
  mchSerialNo: string;
  publicKeyId: string;
  notifyUrl: string;
  privateKey: KeyObject;
  publicKey: KeyObject;
}

/**
 * 微信支付 API v3，小程序 JSAPI。
 * 使用商户私钥签名，使用「微信支付公钥」验签，不下载平台证书。
 * 配置或密钥文件不齐时 enabled 为 false，不在启动时把整个服务打停。
 */
@Injectable()
export class WechatPayClient {
  private readonly logger = new Logger(WechatPayClient.name);
  private credentials: WechatPayCredentials | null | undefined;

  constructor(private readonly configService: ConfigService) {}

  get enabled(): boolean {
    return this.load() !== null;
  }

  async createJsapiPrepay(
    input: WechatJsapiPrepayInput,
  ): Promise<{ prepayId: string; clientParams: WechatJsapiClientParams }> {
    const credentials = this.requireCredentials();
    const path = '/v3/pay/transactions/jsapi';
    const payload = {
      appid: credentials.appId,
      mchid: credentials.mchId,
      description: input.description,
      out_trade_no: input.outTradeNo,
      notify_url: credentials.notifyUrl,
      amount: { total: input.amountCents, currency: 'CNY' },
      payer: { openid: input.openid },
    };
    const response = await this.request(credentials, 'POST', path, payload);
    const prepayId = response.prepay_id;
    if (typeof prepayId !== 'string' || !prepayId) {
      throw new Error('WeChat Pay prepay_id is missing');
    }
    return {
      prepayId,
      clientParams: this.clientParams(credentials, prepayId),
    };
  }

  clientParamsForPrepay(prepayId: string): WechatJsapiClientParams {
    return this.clientParams(this.requireCredentials(), prepayId);
  }

  async close(outTradeNo: string): Promise<void> {
    const credentials = this.requireCredentials();
    const path = `/v3/pay/transactions/out-trade-no/${encodeURIComponent(outTradeNo)}/close`;
    await this.request(credentials, 'POST', path, { mchid: credentials.mchId }, {
      allowEmpty: true,
    });
  }

  verifyAndDecryptNotify(
    headers: WechatPayNotifyHeaders,
    rawBody: string,
  ): DecryptedWechatNotice {
    const credentials = this.requireCredentials();
    const timestampSeconds = Number(headers.timestamp);
    const skewMs = Math.abs(Date.now() - timestampSeconds * 1000);
    if (!Number.isFinite(timestampSeconds) || skewMs > 5 * 60 * 1000) {
      throw new Error('WeChat Pay notify timestamp is outside the allowed window');
    }
    if (headers.serial !== credentials.publicKeyId) {
      throw new Error('WeChat Pay serial does not match the configured public key');
    }
    const ok = verifyRsaSha256(
      credentials.publicKey,
      buildNotifyMessage(headers.timestamp, headers.nonce, rawBody),
      headers.signature,
    );
    if (!ok) {
      throw new Error('WeChat Pay notify signature is invalid');
    }
    const body = JSON.parse(rawBody) as { resource?: WechatPayResource };
    const plaintext = decryptAesGcmResource(
      credentials.apiV3Key,
      body.resource ?? {},
    );
    const notice = JSON.parse(plaintext) as {
      out_trade_no?: string;
      transaction_id?: string;
      trade_state?: string;
      success_time?: string;
      amount?: { total?: number; currency?: string };
    };
    if (!notice.out_trade_no || !notice.transaction_id || !notice.trade_state) {
      throw new Error('WeChat Pay notify is missing trade fields');
    }
    return {
      outTradeNo: notice.out_trade_no,
      transactionId: notice.transaction_id,
      tradeState: notice.trade_state,
      amountTotal: notice.amount?.total ?? -1,
      currency: notice.amount?.currency ?? '',
      successTime: notice.success_time ?? null,
    };
  }

  private clientParams(
    credentials: WechatPayCredentials,
    prepayId: string,
  ): WechatJsapiClientParams {
    const timeStamp = Math.floor(Date.now() / 1000).toString();
    const nonceStr = nonceString();
    const packageValue = `prepay_id=${prepayId}`;
    const paySign = signRsaSha256(
      credentials.privateKey,
      buildJsapiPayMessage({
        appId: credentials.appId,
        timeStamp,
        nonceStr,
        packageValue,
      }),
    );
    return {
      appId: credentials.appId,
      timeStamp,
      nonceStr,
      package: packageValue,
      signType: 'RSA',
      paySign,
    };
  }

  private async request(
    credentials: WechatPayCredentials,
    method: string,
    path: string,
    body: object | undefined,
    options?: { allowEmpty?: boolean },
  ): Promise<Record<string, unknown>> {
    const rawBody = body ? JSON.stringify(body) : '';
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const nonce = nonceString();
    const signature = signRsaSha256(
      credentials.privateKey,
      buildRequestMessage(method, path, timestamp, nonce, rawBody),
    );
    const response = await fetch(`${WECHAT_PAY_HOST}${path}`, {
      method,
      headers: {
        Authorization: buildAuthorizationHeader({
          mchId: credentials.mchId,
          serialNo: credentials.mchSerialNo,
          nonce,
          timestamp,
          signature,
        }),
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'Wechatpay-Serial': credentials.publicKeyId,
      },
      body: rawBody || undefined,
    });
    const text = await response.text();
    if (!response.ok) {
      this.logger.error(
        `WeChat Pay ${method} ${path} failed: status=${response.status}`,
      );
      throw new Error(`WeChat Pay request failed with status ${response.status}`);
    }
    if (!text) {
      if (options?.allowEmpty) return {};
      throw new Error('WeChat Pay response is empty');
    }
    return JSON.parse(text) as Record<string, unknown>;
  }

  private requireCredentials(): WechatPayCredentials {
    const credentials = this.load();
    if (!credentials) {
      throw new Error('WeChat Pay is not configured');
    }
    return credentials;
  }

  private load(): WechatPayCredentials | null {
    if (this.credentials !== undefined) return this.credentials;
    const appId = this.configService.get<string>('payment.wechat.appId') ?? '';
    const mchId = this.configService.get<string>('payment.wechat.mchId') ?? '';
    const apiV3Key = this.configService.get<string>('payment.wechat.apiV3Key') ?? '';
    const mchSerialNo =
      this.configService.get<string>('payment.wechat.mchSerialNo') ?? '';
    const privateKeyPath =
      this.configService.get<string>('payment.wechat.privateKeyPath') ?? '';
    const publicKeyPath =
      this.configService.get<string>('payment.wechat.publicKeyPath') ?? '';
    const publicKeyId =
      this.configService.get<string>('payment.wechat.publicKeyId') ?? '';
    const notifyUrl =
      this.configService.get<string>('payment.wechat.notifyUrl') ?? '';
    const complete = [
      appId,
      mchId,
      apiV3Key,
      mchSerialNo,
      privateKeyPath,
      publicKeyPath,
      publicKeyId,
      notifyUrl,
    ].every((value) => value.length > 0);
    if (!complete || Buffer.byteLength(apiV3Key) !== 32) {
      this.credentials = null;
      return null;
    }
    try {
      this.credentials = {
        appId,
        mchId,
        apiV3Key,
        mchSerialNo,
        publicKeyId,
        notifyUrl,
        privateKey: createPrivateKey(readFileSync(privateKeyPath)),
        publicKey: createPublicKey(readFileSync(publicKeyPath)),
      };
    } catch (error) {
      this.logger.error(
        `WeChat Pay keys could not be loaded: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      this.credentials = null;
    }
    return this.credentials;
  }
}
