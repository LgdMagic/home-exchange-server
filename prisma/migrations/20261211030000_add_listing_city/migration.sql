-- add-city-management：房源城市字段最小前置。
-- 城市字段（房主手选省和市）的写入由 add-city-service-fee 负责，本变更只加可空字段供聚合读取。
ALTER TABLE "home_listings" ADD COLUMN "city_id" VARCHAR(6);
ALTER TABLE "home_listings" ADD COLUMN "city_name" VARCHAR(64);

-- 按城市下钻房源列表时按 city_id 过滤。
CREATE INDEX "home_listings_city_id_idx" ON "home_listings"("city_id");
