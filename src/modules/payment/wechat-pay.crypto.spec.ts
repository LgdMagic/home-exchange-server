import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decideWechatNotify } from './payment-notify.policy.js';
import {
  buildJsapiPayMessage,
  buildNotifyMessage,
  decryptAesGcmResource,
  encryptAesGcmResource,
  signRsaSha256,
  verifyRsaSha256,
} from './wechat-pay.crypto.js';

const apiV3Key = '0123456789abcdef0123456789abcdef';

describe('wechat pay crypto', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });

  it('verifies a request signature made with the merchant private key', () => {
    const message = buildNotifyMessage('1710000000', 'nonce', '{"ok":true}');
    const signature = signRsaSha256(privateKey, message);
    expect(verifyRsaSha256(publicKey, message, signature)).toBe(true);
    expect(verifyRsaSha256(publicKey, `${message}tampered`, signature)).toBe(false);
  });

  it('round-trips the notify resource with AES-256-GCM', () => {
    const plaintext = JSON.stringify({
      out_trade_no: 'a'.repeat(32),
      trade_state: 'SUCCESS',
    });
    const ciphertext = encryptAesGcmResource(
      apiV3Key,
      plaintext,
      'nonce-123456',
      'transaction',
    );
    expect(
      decryptAesGcmResource(apiV3Key, {
        algorithm: 'AEAD_AES_256_GCM',
        ciphertext,
        nonce: 'nonce-123456',
        associated_data: 'transaction',
      }),
    ).toBe(plaintext);
  });

  it('rejects a ciphertext encrypted with another key', () => {
    const ciphertext = encryptAesGcmResource(
      apiV3Key,
      'secret',
      'nonce-123456',
      'transaction',
    );
    expect(() =>
      decryptAesGcmResource(`${'z'.repeat(32)}`, {
        algorithm: 'AEAD_AES_256_GCM',
        ciphertext,
        nonce: 'nonce-123456',
        associated_data: 'transaction',
      }),
    ).toThrow();
  });

  it('builds the mini program pay message with a trailing newline', () => {
    expect(
      buildJsapiPayMessage({
        appId: 'wx123',
        timeStamp: '1710000000',
        nonceStr: 'abc',
        packageValue: 'prepay_id=prepay',
      }),
    ).toBe('wx123\n1710000000\nabc\nprepay_id=prepay\n');
  });
});

describe('wechat pay notify policy', () => {
  const notice = {
    outTradeNo: 'out',
    transactionId: 'tx-1',
    tradeState: 'SUCCESS',
    amountTotal: 100,
    currency: 'CNY',
    successTime: '2026-12-01T03:00:00+08:00',
  };

  it('marks a pending payment paid when the amount matches', () => {
    const decision = decideWechatNotify(
      {
        status: 'PENDING',
        amountCents: 100,
        currency: 'CNY',
        wechatTransactionId: null,
      },
      notice,
    );
    expect(decision.action).toBe('mark-paid');
  });

  it('acks a repeated success for the same transaction', () => {
    expect(
      decideWechatNotify(
        {
          status: 'PAID',
          amountCents: 100,
          currency: 'CNY',
          wechatTransactionId: 'tx-1',
        },
        notice,
      ),
    ).toEqual({ action: 'ack' });
  });

  it('rejects an amount that does not match the local payment', () => {
    const decision = decideWechatNotify(
      {
        status: 'PENDING',
        amountCents: 200,
        currency: 'CNY',
        wechatTransactionId: null,
      },
      notice,
    );
    expect(decision).toEqual({ action: 'reject', reason: 'amount mismatch' });
  });

  it('does not mark a missing payment as paid', () => {
    expect(decideWechatNotify(null, notice).action).toBe('reject');
  });
});
