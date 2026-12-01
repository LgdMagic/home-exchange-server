# F011 WeChat Pay

微信支付只用于向会员收取服务费。本期没有「创建支付」的会员接口：下单业务接入后，由服务内部调用 `PaymentService.createWechatJsapiPayment`。渠道只有微信小程序 JSAPI。

配置不齐时，这个回调仍在，但会拒绝通知，其他接口不受影响。

## POST /payments/wechat/notify

### Description

微信支付结果通知。调用方是微信支付服务器，不是会员，也不使用登录 token。

请求体保持微信原文。服务端用微信支付公钥验签，再用 APIv3 密钥解密。金额或商户单号对不上时不把支付单改成已支付，并返回 HTTP 500，让微信重试。同一笔成功通知重复到达时直接应答成功。

成功应答不走 `{ code, message, data }` 信封：

```json
{ "code": "SUCCESS", "message": "成功" }
```

失败应答 HTTP 500：

```json
{ "code": "FAIL", "message": "失败" }
```

通知地址配置在 `WECHAT_PAY_NOTIFY_URL`，必须是公网 HTTPS，并与这里的路径一致。
