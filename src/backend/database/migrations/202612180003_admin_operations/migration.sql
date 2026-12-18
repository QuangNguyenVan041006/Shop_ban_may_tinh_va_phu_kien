-- AlterTable
ALTER TABLE "Brand" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "completedAt" TIMESTAMPTZ(3),
ADD COLUMN     "shippedAt" TIMESTAMPTZ(3),
ADD COLUMN     "shippingReference" VARCHAR(150);

-- AlterTable
ALTER TABLE "SpecificationDefinition" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Warehouse" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "storageKey" TEXT NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "bytes" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "mime" VARCHAR(50) NOT NULL,
    "createdBy" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CashEvent" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "orderId" UUID NOT NULL,
    "kind" VARCHAR(30) NOT NULL,
    "amount" BIGINT NOT NULL,
    "reference" VARCHAR(150) NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "actorId" UUID NOT NULL,
    "operationKey" VARCHAR(150) NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_storageKey_key" ON "MediaAsset"("storageKey");

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_sha256_key" ON "MediaAsset"("sha256");

-- CreateIndex
CREATE UNIQUE INDEX "CashEvent_operationKey_key" ON "CashEvent"("operationKey");

-- CreateIndex
CREATE INDEX "CashEvent_occurredAt_kind_idx" ON "CashEvent"("occurredAt", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "CashEvent_orderId_kind_reference_key" ON "CashEvent"("orderId", "kind", "reference");

-- AddForeignKey
ALTER TABLE "CashEvent" ADD CONSTRAINT "CashEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Order" DROP CONSTRAINT "Order_payment_status_check";
ALTER TABLE "Order" ADD CONSTRAINT "Order_payment_status_check" CHECK ("paymentStatus" IN ('pending','paid','cancelled','partially_refunded','refunded'));
ALTER TABLE "CashEvent" ADD CONSTRAINT "CashEvent_amount_check" CHECK ("amount" > 0 AND "amount" <= 9007199254740991 AND "kind" IN ('cod_collection','refund'));
CREATE UNIQUE INDEX "CashEvent_single_collection" ON "CashEvent" ("orderId") WHERE kind='cod_collection';
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_image_check" CHECK (bytes > 0 AND width > 0 AND height > 0 AND mime='image/webp');
INSERT INTO "Permission" (id,code) VALUES (gen_random_uuid(),'reports.read'),(gen_random_uuid(),'payments.reconcile') ON CONFLICT (code) DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionId") SELECT r.id,p.id FROM "Role" r CROSS JOIN "Permission" p WHERE r.code IN ('owner','admin') AND p.code IN ('reports.read','payments.reconcile') ON CONFLICT DO NOTHING;
