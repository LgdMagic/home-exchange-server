-- CreateTable
CREATE TABLE "explore_feed_config" (
    "id" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by_id" TEXT,

    CONSTRAINT "explore_feed_config_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "explore_feed_config" ADD CONSTRAINT "explore_feed_config_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "admin_operators"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 已有初始账号补上探索运营。其他运营账号不自动授权。
UPDATE "admin_operators"
SET "menus" = array_append("menus", 'EXPLORE_FEED'::"AdminMenu")
WHERE "is_bootstrap" = true
  AND NOT ('EXPLORE_FEED'::"AdminMenu" = ANY("menus"));
