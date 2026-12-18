-- AlterTable
ALTER TABLE "CashEvent" ADD COLUMN     "serviceCaseId" UUID;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "warrantyMonthsSnapshot" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "FulfillmentPolicy" (
    "code" VARCHAR(40) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "configuration" JSONB NOT NULL,
    "testOnly" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "FulfillmentPolicy_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "Shipment" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "orderId" UUID NOT NULL,
    "reference" VARCHAR(80) NOT NULL,
    "trackingNumber" VARCHAR(100),
    "mode" VARCHAR(20) NOT NULL,
    "status" VARCHAR(30) NOT NULL DEFAULT 'prepared',
    "version" INTEGER NOT NULL DEFAULT 1,
    "requestSnapshot" JSONB NOT NULL,
    "carrierFee" BIGINT,
    "expectedCod" BIGINT NOT NULL,
    "lastCarrierAt" TIMESTAMPTZ(3),
    "exception" VARCHAR(300),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Shipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShipmentEvent" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "shipmentId" UUID NOT NULL,
    "eventKey" VARCHAR(150) NOT NULL,
    "status" VARCHAR(30) NOT NULL,
    "source" VARCHAR(20) NOT NULL,
    "note" VARCHAR(1000) NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "actorId" UUID,
    "applied" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShipmentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CarrierWebhook" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "digest" CHAR(64) NOT NULL,
    "payload" JSONB NOT NULL,
    "state" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" VARCHAR(100),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMPTZ(3),

    CONSTRAINT "CarrierWebhook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceCase" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "orderId" UUID NOT NULL,
    "kind" VARCHAR(30) NOT NULL,
    "status" VARCHAR(30) NOT NULL DEFAULT 'requested',
    "version" INTEGER NOT NULL DEFAULT 1,
    "reason" VARCHAR(1000) NOT NULL,
    "evidence" JSONB NOT NULL,
    "policySnapshot" JSONB NOT NULL,
    "items" JSONB NOT NULL,
    "resolution" VARCHAR(30),
    "resolutionNote" VARCHAR(1000),
    "refundAmount" BIGINT NOT NULL DEFAULT 0,
    "approvedBy" UUID,
    "approvedAt" TIMESTAMPTZ(3),
    "receiptReference" VARCHAR(150),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ServiceCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceCaseHistory" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "caseId" UUID NOT NULL,
    "status" VARCHAR(30) NOT NULL,
    "note" VARCHAR(1000) NOT NULL,
    "actorId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServiceCaseHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReturnReceipt" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "caseId" UUID NOT NULL,
    "balanceId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "disposition" VARCHAR(20) NOT NULL DEFAULT 'inspection',
    "actorId" UUID NOT NULL,
    "inspectionNote" VARCHAR(1000),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ReturnReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderSerial" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "orderId" UUID NOT NULL,
    "skuId" UUID NOT NULL,
    "serial" VARCHAR(150) NOT NULL,
    "warrantyMonths" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderSerial_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_reference_key" ON "Shipment"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_trackingNumber_key" ON "Shipment"("trackingNumber");

-- CreateIndex
CREATE INDEX "Shipment_orderId_createdAt_idx" ON "Shipment"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "Shipment_status_updatedAt_idx" ON "Shipment"("status", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ShipmentEvent_eventKey_key" ON "ShipmentEvent"("eventKey");

-- CreateIndex
CREATE INDEX "ShipmentEvent_shipmentId_occurredAt_idx" ON "ShipmentEvent"("shipmentId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "CarrierWebhook_digest_key" ON "CarrierWebhook"("digest");

-- CreateIndex
CREATE INDEX "CarrierWebhook_state_createdAt_idx" ON "CarrierWebhook"("state", "createdAt");

-- CreateIndex
CREATE INDEX "ServiceCase_orderId_createdAt_idx" ON "ServiceCase"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "ServiceCase_status_createdAt_idx" ON "ServiceCase"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ServiceCaseHistory_caseId_createdAt_idx" ON "ServiceCaseHistory"("caseId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReturnReceipt_caseId_balanceId_key" ON "ReturnReceipt"("caseId", "balanceId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderSerial_serial_key" ON "OrderSerial"("serial");

-- CreateIndex
CREATE INDEX "OrderSerial_orderId_skuId_idx" ON "OrderSerial"("orderId", "skuId");

-- CreateIndex
CREATE UNIQUE INDEX "CashEvent_serviceCaseId_key" ON "CashEvent"("serviceCaseId");

-- AddForeignKey
ALTER TABLE "CashEvent" ADD CONSTRAINT "CashEvent_serviceCaseId_fkey" FOREIGN KEY ("serviceCaseId") REFERENCES "ServiceCase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShipmentEvent" ADD CONSTRAINT "ShipmentEvent_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceCase" ADD CONSTRAINT "ServiceCase_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceCaseHistory" ADD CONSTRAINT "ServiceCaseHistory_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "ServiceCase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReturnReceipt" ADD CONSTRAINT "ReturnReceipt_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "ServiceCase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderSerial" ADD CONSTRAINT "OrderSerial_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ReturnReceipt" ADD CONSTRAINT "ReturnReceipt_balanceId_fkey" FOREIGN KEY ("balanceId") REFERENCES "InventoryBalance"("id") ON DELETE RESTRICT;
ALTER TABLE "OrderSerial" ADD CONSTRAINT "OrderSerial_skuId_fkey" FOREIGN KEY ("skuId") REFERENCES "Sku"("id") ON DELETE RESTRICT;
ALTER TABLE "ReturnReceipt" ADD CONSTRAINT "return_receipt_positive" CHECK (quantity > 0 AND disposition IN ('inspection','saleable','damaged','customer'));
ALTER TABLE "ServiceCase" ADD CONSTRAINT "case_money_positive" CHECK ("refundAmount" >= 0);
ALTER TABLE "OrderSerial" ADD CONSTRAINT "serial_warranty_valid" CHECK ("warrantyMonths" BETWEEN 0 AND 120);
CREATE UNIQUE INDEX "Shipment_active_order_unique" ON "Shipment"("orderId") WHERE status <> 'cancelled';
INSERT INTO "Permission" (id,code) VALUES (gen_random_uuid(),'shipping.configure'),(gen_random_uuid(),'shipping.write'),(gen_random_uuid(),'returns.approve') ON CONFLICT (code) DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionId") SELECT r.id,p.id FROM "Role" r CROSS JOIN "Permission" p WHERE (r.code IN ('owner','admin') AND p.code IN ('shipping.configure','shipping.write','returns.approve')) OR (r.code='warehouse' AND p.code IN ('shipping.write','support.read')) ON CONFLICT DO NOTHING;
