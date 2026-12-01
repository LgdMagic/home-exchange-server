-- CreateEnum
CREATE TYPE "PaymentChannel" AS ENUM ('WECHAT');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'PAID', 'CLOSED');

-- CreateEnum
CREATE TYPE "PaymentPurpose" AS ENUM ('LISTING_SERVICE_FEE');

-- CreateTable
CREATE TABLE "payments" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "channel" "PaymentChannel" NOT NULL,
    "purpose" "PaymentPurpose" NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "amount_cents" INTEGER NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'CNY',
    "description" VARCHAR(127) NOT NULL,
    "biz_type" VARCHAR(64) NOT NULL,
    "biz_id" VARCHAR(64) NOT NULL,
    "out_trade_no" VARCHAR(32) NOT NULL,
    "wechat_prepay_id" VARCHAR(64),
    "wechat_transaction_id" VARCHAR(64),
    "payer_openid" VARCHAR(128) NOT NULL,
    "paid_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payments_out_trade_no_key" ON "payments"("out_trade_no");

-- CreateIndex
CREATE UNIQUE INDEX "payments_wechat_transaction_id_key" ON "payments"("wechat_transaction_id");

-- CreateIndex
CREATE INDEX "payments_account_id_created_at_idx" ON "payments"("account_id", "created_at");

-- CreateIndex
CREATE INDEX "payments_biz_type_biz_id_idx" ON "payments"("biz_type", "biz_id");

-- 同一业务单据在待支付或已支付时只能有一笔。已关闭的可以再下一笔。
CREATE UNIQUE INDEX "payments_one_active_biz"
ON "payments" ("biz_type", "biz_id", "purpose")
WHERE "status" IN ('PENDING', 'PAID');

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "payments" ADD CONSTRAINT "payments_amount_positive" CHECK ("amount_cents" > 0);
ALTER TABLE "payments" ADD CONSTRAINT "payments_currency_cny" CHECK ("currency" = 'CNY');
