-- CreateTable
CREATE TABLE "cities" (
    "city_id" VARCHAR(6) NOT NULL,
    "cover_image_key" VARCHAR(512),
    "description" VARCHAR(1000),
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "updated_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cities_pkey" PRIMARY KEY ("city_id")
);

-- CreateIndex
CREATE INDEX "cities_featured_idx" ON "cities"("featured");

-- AddForeignKey
ALTER TABLE "cities" ADD CONSTRAINT "cities_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "admin_operators"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 已有初始账号补上城市管理。其他运营账号不自动授权。
UPDATE "admin_operators"
SET "menus" = array_append("menus", 'CITIES'::"AdminMenu")
WHERE "is_bootstrap" = true
  AND NOT ('CITIES'::"AdminMenu" = ANY("menus"));
