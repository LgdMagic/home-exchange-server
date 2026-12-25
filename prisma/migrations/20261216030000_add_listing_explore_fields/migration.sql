-- add-explore-feed：女性安心可读列 + 变为已上线的时间。
ALTER TABLE "home_listings" ADD COLUMN "women_safe" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "home_listings" ADD COLUMN "online_at" TIMESTAMP(3);

UPDATE "home_listings"
SET "online_at" = "updated_at"
WHERE "status" = 'ONLINE' AND "online_at" IS NULL;

CREATE INDEX "home_listings_women_safe_online_at_idx"
ON "home_listings"("women_safe", "status", "online_at");
