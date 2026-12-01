-- AlterTable
ALTER TABLE "accounts" ADD COLUMN "wechat_openid" VARCHAR(64);

-- PostgreSQL 的唯一索引允许多个 NULL，已有账号可以先空着。
CREATE UNIQUE INDEX "accounts_wechat_openid_key" ON "accounts"("wechat_openid");
