-- CreateEnum
CREATE TYPE "BannerSlot" AS ENUM ('hero', 'promo');

-- AlterTable
ALTER TABLE "Brand" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "imageKey" TEXT,
ADD COLUMN     "storefrontOrder" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Banner" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(80) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "imageKey" TEXT NOT NULL,
    "target" VARCHAR(500) NOT NULL,
    "slot" "BannerSlot" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "startsAt" TIMESTAMPTZ(3),
    "endsAt" TIMESTAMPTZ(3),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Banner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Deal" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "slug" VARCHAR(150) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "startsAt" TIMESTAMPTZ(3),
    "endsAt" TIMESTAMPTZ(3),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Deal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DealProduct" (
    "dealId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DealProduct_pkey" PRIMARY KEY ("dealId","productId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Banner_code_key" ON "Banner"("code");

-- CreateIndex
CREATE INDEX "Banner_active_slot_sortOrder_idx" ON "Banner"("active", "slot", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "Deal_slug_key" ON "Deal"("slug");

-- CreateIndex
CREATE INDEX "Deal_active_sortOrder_idx" ON "Deal"("active", "sortOrder");

-- CreateIndex
CREATE INDEX "DealProduct_productId_idx" ON "DealProduct"("productId");

-- AddForeignKey
ALTER TABLE "DealProduct" ADD CONSTRAINT "DealProduct_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DealProduct" ADD CONSTRAINT "DealProduct_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;
CREATE FUNCTION public.pcshop_search_normalize(value text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT lower(public.unaccent('public.unaccent', value)) $$;
CREATE INDEX "Product_search_name_idx" ON "Product" USING gin (public.pcshop_search_normalize("name") gin_trgm_ops);
CREATE INDEX "Sku_search_code_idx" ON "Sku" USING gin (public.pcshop_search_normalize("code") gin_trgm_ops);
CREATE INDEX "Sku_search_name_idx" ON "Sku" USING gin (public.pcshop_search_normalize("name") gin_trgm_ops);
ALTER TABLE "Banner" ADD CONSTRAINT "Banner_schedule_check" CHECK ("startsAt" IS NULL OR "endsAt" IS NULL OR "startsAt" < "endsAt");
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_schedule_check" CHECK ("startsAt" IS NULL OR "endsAt" IS NULL OR "startsAt" < "endsAt");
ALTER TABLE "Banner" ADD CONSTRAINT "Banner_target_check" CHECK ("target" LIKE '/%' AND "target" NOT LIKE '//%' AND position(chr(92) in "target") = 0);
