import Joi from 'joi';

/**
 * @nestjs/config v12 的 `validationSchema` 选项要求 Standard Schema
 * （https://standardschema.dev/，例如 Zod/Valibot），Joi 并未实现该接口。
 * 因此这里改用 `validate` 自定义函数的方式接入 Joi，保持 Joi 的表达力
 * （uri/port 等内置校验），同时兼容当前 @nestjs/config 的类型约束。
 */
const envSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  // 未显式设置时在 configuration.ts 里回退到 NODE_ENV，这里允许留空；
  // 与 NODE_ENV 分开校验，见 configuration.ts 中 app.appEnv 的说明。
  APP_ENV: Joi.string()
    .valid('development', 'test', 'staging', 'production')
    .optional(),
  PORT: Joi.number().port().default(3000),

  DATABASE_URL: Joi.string()
    .uri({ scheme: ['postgresql', 'postgres'] })
    .required(),

  JWT_SECRET: Joi.string().min(16).required(),
  ADMIN_BOOTSTRAP_USERNAME: Joi.string().allow('').default(''),
  ADMIN_BOOTSTRAP_PASSWORD: Joi.string().allow('').default(''),
  JWT_ACCESS_TOKEN_TTL: Joi.string().default('15m'),
  JWT_ADMIN_ACCESS_TOKEN_TTL: Joi.string().default('1d'),
  JWT_REFRESH_TOKEN_TTL: Joi.string().default('30d'),

  LOG_LEVEL: Joi.string()
    .valid('fatal', 'error', 'warn', 'info', 'debug', 'trace')
    .default('info'),

  // customer-phone-auth（OpenSpec Change: add-customer-phone-login）
  AUTH_SMS_TEST_MODE: Joi.string().valid('true', 'false').default('true'),
  WECHAT_MINI_APP_ID: Joi.string().allow('').default(''),
  WECHAT_MINI_APP_SECRET: Joi.string().allow('').default(''),
  TENCENT_SMS_SECRET_ID: Joi.string().allow('').default(''),
  TENCENT_SMS_SECRET_KEY: Joi.string().allow('').default(''),
  TENCENT_SMS_SDK_APP_ID: Joi.string().allow('').default(''),
  TENCENT_SMS_SIGN_NAME: Joi.string().allow('').default(''),
  TENCENT_SMS_TEMPLATE_ID: Joi.string().allow('').default(''),
  FACEID_TEST_MODE: Joi.string().valid('true', 'false').default('true'),
  TENCENT_FACEID_SECRET_ID: Joi.string().allow('').default(''),
  TENCENT_FACEID_SECRET_KEY: Joi.string().allow('').default(''),

  // customer-profile（OpenSpec Change: add-customer-profile-setup）
  PII_ENCRYPTION_KEY: Joi.string().base64().required(),

  // 腾讯云对象存储。一个环境一个私有桶。留空时证件照片仍落在本地目录。
  COS_SECRET_ID: Joi.string().allow('').default(''),
  COS_SECRET_KEY: Joi.string().allow('').default(''),
  COS_REGION: Joi.string().allow('').default(''),
  COS_BUCKET: Joi.string().allow('').default(''),
  COS_CDN_BASE_URL: Joi.string()
    .uri({ scheme: ['https'] })
    .allow('')
    .default(''),

  // 微信支付（小程序 JSAPI）。留空时支付模块不启用，服务仍能启动。
  WECHAT_PAY_APP_ID: Joi.string().allow('').default(''),
  WECHAT_PAY_MCH_ID: Joi.string().allow('').default(''),
  WECHAT_PAY_API_V3_KEY: Joi.string().allow('').default(''),
  WECHAT_PAY_MCH_SERIAL_NO: Joi.string().allow('').default(''),
  WECHAT_PAY_PRIVATE_KEY_PATH: Joi.string().allow('').default(''),
  WECHAT_PAY_PUBLIC_KEY_PATH: Joi.string().allow('').default(''),
  WECHAT_PAY_PUBLIC_KEY_ID: Joi.string().allow('').default(''),
  WECHAT_PAY_NOTIFY_URL: Joi.string()
    .uri({ scheme: ['https'] })
    .allow('')
    .default(''),
}).unknown(true);

export function validateEnv(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const { error, value } = envSchema.validate(config, { abortEarly: false });

  if (error) {
    throw new Error(`Environment validation error: ${error.message}`);
  }

  return value as Record<string, unknown>;
}
