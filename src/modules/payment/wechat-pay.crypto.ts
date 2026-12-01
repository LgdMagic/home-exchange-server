import {
  createCipheriv,
  createDecipheriv,
  createSign,
  createVerify,
  randomBytes,
  type KeyObject,
} from 'node:crypto';

const WECHAT_PAY_AUTH_SCHEME = 'WECHATPAY2-SHA256-RSA2048';

export interface WechatPayNotifyHeaders {
  timestamp: string;
  nonce: string;
  signature: string;
  serial: string;
}

export interface WechatPayResource {
  algorithm?: string;
  ciphertext?: string;
  nonce?: string;
  associated_data?: string;
}

/** 微信支付要求签名串以换行结束。 */
export function signRsaSha256(privateKey: KeyObject, message: string): string {
  return createSign('RSA-SHA256').update(message).sign(privateKey, 'base64');
}

export function verifyRsaSha256(
  publicKey: KeyObject,
  message: string,
  signature: string,
): boolean {
  return createVerify('RSA-SHA256')
    .update(message)
    .verify(publicKey, signature, 'base64');
}

export function buildRequestMessage(
  method: string,
  canonicalUrl: string,
  timestamp: string,
  nonce: string,
  body: string,
): string {
  return `${method}\n${canonicalUrl}\n${timestamp}\n${nonce}\n${body}\n`;
}

export function buildAuthorizationHeader(input: {
  mchId: string;
  serialNo: string;
  nonce: string;
  timestamp: string;
  signature: string;
}): string {
  return (
    `${WECHAT_PAY_AUTH_SCHEME} ` +
    `mchid="${input.mchId}",` +
    `nonce_str="${input.nonce}",` +
    `signature="${input.signature}",` +
    `timestamp="${input.timestamp}",` +
    `serial_no="${input.serialNo}"`
  );
}

/** 小程序 wx.requestPayment 的 RSA 签名串。 */
export function buildJsapiPayMessage(input: {
  appId: string;
  timeStamp: string;
  nonceStr: string;
  packageValue: string;
}): string {
  return `${input.appId}\n${input.timeStamp}\n${input.nonceStr}\n${input.packageValue}\n`;
}

export function buildNotifyMessage(
  timestamp: string,
  nonce: string,
  rawBody: string,
): string {
  return `${timestamp}\n${nonce}\n${rawBody}\n`;
}

export function nonceString(): string {
  return randomBytes(16).toString('hex');
}

/**
 * 回调 resource.ciphertext 是 base64，末尾 16 字节是 GCM auth tag。
 * key 是 APIv3 密钥的 UTF-8 字节，必须是 32 字节。
 */
export function decryptAesGcmResource(
  apiV3Key: string,
  resource: WechatPayResource,
): string {
  if (resource.algorithm !== 'AEAD_AES_256_GCM') {
    throw new Error('Unsupported WeChat Pay encryption algorithm');
  }
  const key = Buffer.from(apiV3Key, 'utf8');
  if (key.length !== 32) {
    throw new Error('WECHAT_PAY_API_V3_KEY must be 32 bytes');
  }
  const nonce = resource.nonce ?? '';
  const packed = Buffer.from(resource.ciphertext ?? '', 'base64');
  if (packed.length <= 16) {
    throw new Error('WeChat Pay ciphertext is too short');
  }
  const data = packed.subarray(0, packed.length - 16);
  const authTag = packed.subarray(packed.length - 16);
  const decipher = createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAuthTag(authTag);
  decipher.setAAD(Buffer.from(resource.associated_data ?? '', 'utf8'));
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

/** 测试里构造一条合法密文。 */
export function encryptAesGcmResource(
  apiV3Key: string,
  plaintext: string,
  nonce: string,
  associatedData = '',
): string {
  const key = Buffer.from(apiV3Key, 'utf8');
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(associatedData, 'utf8'));
  const data = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  return Buffer.concat([data, cipher.getAuthTag()]).toString('base64');
}
