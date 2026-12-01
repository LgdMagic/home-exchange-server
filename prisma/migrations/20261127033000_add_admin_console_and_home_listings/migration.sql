-- add-home-listing-publish + add-admin-console
-- 房源表此前不存在，状态枚举一次建成四个值。
-- 排他约束和初始运营账号的部分唯一索引只写在 SQL 里，Prisma schema 表达不了。

CREATE TYPE "AdminOperatorStatus" AS ENUM ('ACTIVE', 'DISABLED');
CREATE TYPE "AdminMenu" AS ENUM ('MEMBERS', 'LISTINGS', 'SETTINGS');
CREATE TYPE "HomeListingStatus" AS ENUM ('UNDER_REVIEW', 'ONLINE', 'UNLISTED', 'REJECTED');
CREATE TYPE "HomeListingType" AS ENUM ('ENTIRE_PLACE', 'PRIVATE_ROOM', 'SHARED_SPACE');
CREATE TYPE "HomeAmenity" AS ENUM ('WIFI', 'KITCHEN', 'WASHING_MACHINE', 'AIR_CONDITIONING', 'PARKING', 'TV', 'HEATING', 'HOT_WATER');
CREATE TYPE "HomeProhibition" AS ENUM ('NO_SMOKING', 'NO_PETS', 'NO_PARTIES');
CREATE TYPE "ListingApplicationStatus" AS ENUM ('PENDING');

CREATE TABLE "admin_operators" (
    "id" TEXT NOT NULL,
    "login_name" VARCHAR(32) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "status" "AdminOperatorStatus" NOT NULL DEFAULT 'ACTIVE',
    "menus" "AdminMenu"[] NOT NULL DEFAULT ARRAY[]::"AdminMenu"[],
    "is_bootstrap" BOOLEAN NOT NULL DEFAULT false,
    "session_version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_operators_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "admin_operators_login_name_key" ON "admin_operators"("login_name");
CREATE UNIQUE INDEX "admin_operators_one_bootstrap" ON "admin_operators" ("is_bootstrap") WHERE "is_bootstrap";

CREATE TABLE "home_listings" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "status" "HomeListingStatus" NOT NULL DEFAULT 'UNDER_REVIEW',
    "name" VARCHAR(80) NOT NULL,
    "place_name" VARCHAR(100),
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(10,6) NOT NULL,
    "address_line" VARCHAR(200) NOT NULL,
    "home_type" "HomeListingType" NOT NULL,
    "area_square_meters" DECIMAL(8,2),
    "bedroom_count" INTEGER NOT NULL,
    "bed_count" INTEGER NOT NULL,
    "guest_capacity" INTEGER NOT NULL,
    "check_in_time" VARCHAR(5) NOT NULL,
    "check_out_time" VARCHAR(5) NOT NULL,
    "min_nights" INTEGER NOT NULL,
    "max_nights" INTEGER NOT NULL,
    "cleaning_notes" VARCHAR(1000) NOT NULL,
    "amenities" "HomeAmenity"[] NOT NULL DEFAULT ARRAY[]::"HomeAmenity"[],
    "prohibitions" "HomeProhibition"[] NOT NULL DEFAULT ARRAY[]::"HomeProhibition"[],
    "rejection_reason" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "home_listings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "home_listing_photos" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "listing_id" TEXT,
    "position" INTEGER,
    "storage_key" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "home_listing_photos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "home_listing_stay_ranges" (
    "id" TEXT NOT NULL,
    "listing_id" TEXT NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "nights" INTEGER NOT NULL,

    CONSTRAINT "home_listing_stay_ranges_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "listing_applications" (
    "id" TEXT NOT NULL,
    "listing_id" TEXT NOT NULL,
    "guest_account_id" TEXT NOT NULL,
    "check_in_date" DATE NOT NULL,
    "check_out_date" DATE NOT NULL,
    "nights" INTEGER NOT NULL,
    "status" "ListingApplicationStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listing_applications_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "home_listings_account_id_idx" ON "home_listings"("account_id");
CREATE INDEX "home_listings_status_created_at_idx" ON "home_listings"("status", "created_at");
CREATE UNIQUE INDEX "home_listing_photos_listing_id_position_key" ON "home_listing_photos"("listing_id", "position");
CREATE INDEX "home_listing_photos_account_id_idx" ON "home_listing_photos"("account_id");
CREATE INDEX "home_listing_stay_ranges_listing_id_idx" ON "home_listing_stay_ranges"("listing_id");
CREATE INDEX "listing_applications_listing_id_idx" ON "listing_applications"("listing_id");
CREATE INDEX "listing_applications_guest_account_id_idx" ON "listing_applications"("guest_account_id");

ALTER TABLE "home_listings" ADD CONSTRAINT "home_listings_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "home_listing_photos" ADD CONSTRAINT "home_listing_photos_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "home_listing_photos" ADD CONSTRAINT "home_listing_photos_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "home_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "home_listing_stay_ranges" ADD CONSTRAINT "home_listing_stay_ranges_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "home_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "listing_applications" ADD CONSTRAINT "listing_applications_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "home_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "listing_applications" ADD CONSTRAINT "listing_applications_guest_account_id_fkey" FOREIGN KEY ("guest_account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "home_listings" ADD CONSTRAINT "home_listings_counts_check" CHECK (
    "bedroom_count" >= 0
    AND "bed_count" >= 0
    AND "guest_capacity" >= 1
    AND "min_nights" >= 1
    AND "max_nights" >= "min_nights"
    AND ("area_square_meters" IS NULL OR "area_square_meters" > 0)
    AND "latitude" >= -90 AND "latitude" <= 90
    AND "longitude" >= -180 AND "longitude" <= 180
);

ALTER TABLE "home_listing_photos" ADD CONSTRAINT "home_listing_photos_attachment_check" CHECK (
    ("listing_id" IS NULL AND "position" IS NULL)
    OR ("listing_id" IS NOT NULL AND "position" IS NOT NULL AND "position" >= 0)
);

ALTER TABLE "home_listing_stay_ranges" ADD CONSTRAINT "home_listing_stay_ranges_nights_check" CHECK (
    "end_date" > "start_date" AND "nights" = ("end_date" - "start_date")
);

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "home_listing_stay_ranges" ADD CONSTRAINT "home_listing_stay_ranges_no_overlap" EXCLUDE USING gist (
    "listing_id" WITH =,
    daterange("start_date", "end_date", '[)') WITH &&
);
