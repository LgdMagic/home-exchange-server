export interface StoredPayment {
  status: 'PENDING' | 'PAID' | 'CLOSED';
  amountCents: number;
  currency: string;
  wechatTransactionId: string | null;
}

export interface WechatPayNotice {
  outTradeNo: string;
  transactionId: string;
  tradeState: string;
  amountTotal: number;
  currency: string;
  successTime: string | null;
}

export type NotifyDecision =
  | { action: 'ack' }
  | { action: 'mark-paid'; paidAt: Date; transactionId: string }
  | { action: 'reject'; reason: string };

/**
 * 只根据通知内容和本地支付单决定怎么落库。验签和解密在这之前完成。
 * 已支付且微信单号相同，直接应答成功，避免微信反复回调。
 */
export function decideWechatNotify(
  payment: StoredPayment | null,
  notice: WechatPayNotice,
  now = new Date(),
): NotifyDecision {
  if (!payment) {
    return { action: 'reject', reason: 'payment not found' };
  }
  if (notice.tradeState !== 'SUCCESS') {
    return { action: 'ack' };
  }
  if (notice.currency !== 'CNY' || notice.amountTotal !== payment.amountCents) {
    return { action: 'reject', reason: 'amount mismatch' };
  }
  if (payment.currency !== 'CNY') {
    return { action: 'reject', reason: 'currency mismatch' };
  }
  if (payment.status === 'PAID') {
    if (payment.wechatTransactionId === notice.transactionId) {
      return { action: 'ack' };
    }
    return { action: 'reject', reason: 'transaction id mismatch' };
  }
  if (payment.status !== 'PENDING') {
    return { action: 'reject', reason: 'payment is not pending' };
  }
  const paidAt = notice.successTime ? new Date(notice.successTime) : now;
  return {
    action: 'mark-paid',
    paidAt: Number.isNaN(paidAt.getTime()) ? now : paidAt,
    transactionId: notice.transactionId,
  };
}
