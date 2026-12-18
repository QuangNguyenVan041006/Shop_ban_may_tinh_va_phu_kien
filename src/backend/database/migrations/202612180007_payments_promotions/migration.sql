-- AlterTable
ALTER TABLE "CashEvent" ADD COLUMN     "paymentId" UUID,
ALTER COLUMN "actorId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "couponSnapshot" JSONB,
ADD COLUMN     "paymentMethod" VARCHAR(20) NOT NULL DEFAULT 'cod';

-- CreateTable
CREATE TABLE "Promotion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "kind" VARCHAR(20) NOT NULL,
    "value" INTEGER NOT NULL,
    "minimumSubtotal" BIGINT NOT NULL,
    "maximumDiscount" BIGINT NOT NULL,
    "maxUses" INTEGER NOT NULL,
    "perUserLimit" INTEGER NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "skuIds" UUID[],
    "categoryIds" UUID[],
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Promotion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PromotionUse" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "promotionId" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "discountAmount" BIGINT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "releasedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PromotionUse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "orderId" UUID NOT NULL,
    "reference" VARCHAR(40) NOT NULL,
    "provider" VARCHAR(20) NOT NULL DEFAULT 'sepay',
    "environment" VARCHAR(20) NOT NULL,
    "accountNumber" VARCHAR(50) NOT NULL,
    "bankCode" VARCHAR(50) NOT NULL,
    "accountHolder" VARCHAR(150) NOT NULL,
    "amount" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'VND',
    "status" VARCHAR(30) NOT NULL DEFAULT 'pending',
    "version" INTEGER NOT NULL DEFAULT 1,
    "transactionNo" VARCHAR(150),
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "paidAt" TIMESTAMPTZ(3),
    "responseCode" VARCHAR(10),
    "exception" VARCHAR(300),
    "lastQueriedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentSettings" (
    "code" VARCHAR(30) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "configuration" JSONB NOT NULL,
    "encryptedSecrets" TEXT NOT NULL,
    "updatedBy" UUID NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PaymentSettings_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "PaymentEvent" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "paymentId" UUID NOT NULL,
    "digest" CHAR(64) NOT NULL,
    "source" VARCHAR(20) NOT NULL,
    "responseCode" VARCHAR(10) NOT NULL,
    "transactionStatus" VARCHAR(10) NOT NULL,
    "applied" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentRefund" (
    "bankTransferId" UUID,
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "paymentId" UUID NOT NULL,
    "reference" VARCHAR(32) NOT NULL,
    "amount" BIGINT NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "serviceCaseId" UUID,
    "status" VARCHAR(30) NOT NULL DEFAULT 'requested',
    "version" INTEGER NOT NULL DEFAULT 1,
    "requestedBy" UUID NOT NULL,
    "approvedBy" UUID,
    "evidence" VARCHAR(150),
    "requestSnapshot" JSONB,
    "responseCode" VARCHAR(10),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PaymentRefund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankTransfer" (
    "version" INTEGER NOT NULL DEFAULT 1,
    "matchedReference" VARCHAR(40),
    "settlementEvidence" VARCHAR(150),
    "settlementActorId" UUID,
    "settledAt" TIMESTAMPTZ(3),
    "refundedByDebitId" UUID,
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "providerId" VARCHAR(100) NOT NULL,
    "environment" VARCHAR(20) NOT NULL,
    "digest" CHAR(64) NOT NULL,
    "paymentId" UUID,
    "accountNumber" VARCHAR(50) NOT NULL,
    "bankCode" VARCHAR(50) NOT NULL,
    "referenceCode" VARCHAR(150) NOT NULL,
    "content" VARCHAR(2000) NOT NULL,
    "direction" VARCHAR(10) NOT NULL,
    "amount" BIGINT NOT NULL,
    "transactionDate" TIMESTAMPTZ(3) NOT NULL,
    "source" VARCHAR(20) NOT NULL,
    "status" VARCHAR(30) NOT NULL DEFAULT 'pending',
    "error" VARCHAR(300),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Promotion_code_key" ON "Promotion"("code");

-- CreateIndex
CREATE UNIQUE INDEX "PromotionUse_orderId_key" ON "PromotionUse"("orderId");

-- CreateIndex
CREATE INDEX "PromotionUse_promotionId_userId_releasedAt_idx" ON "PromotionUse"("promotionId", "userId", "releasedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_orderId_key" ON "Payment"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_reference_key" ON "Payment"("reference");

-- CreateIndex
CREATE INDEX "Payment_status_lastQueriedAt_idx" ON "Payment"("status", "lastQueriedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_environment_accountNumber_transactionNo_key" ON "Payment"("environment", "accountNumber", "transactionNo");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentEvent_digest_key" ON "PaymentEvent"("digest");

-- CreateIndex
CREATE INDEX "PaymentEvent_paymentId_createdAt_idx" ON "PaymentEvent"("paymentId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentRefund_bankTransferId_key" ON "PaymentRefund"("bankTransferId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentRefund_reference_key" ON "PaymentRefund"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentRefund_serviceCaseId_key" ON "PaymentRefund"("serviceCaseId");

-- CreateIndex
CREATE INDEX "PaymentRefund_paymentId_status_idx" ON "PaymentRefund"("paymentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "BankTransfer_refundedByDebitId_key" ON "BankTransfer"("refundedByDebitId");

-- CreateIndex
CREATE INDEX "BankTransfer_status_createdAt_idx" ON "BankTransfer"("status", "createdAt");

-- CreateIndex
CREATE INDEX "BankTransfer_environment_accountNumber_referenceCode_idx" ON "BankTransfer"("environment", "accountNumber", "referenceCode");

-- CreateIndex
CREATE UNIQUE INDEX "BankTransfer_environment_providerId_key" ON "BankTransfer"("environment", "providerId");

-- AddForeignKey
ALTER TABLE "CashEvent" ADD CONSTRAINT "CashEvent_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromotionUse" ADD CONSTRAINT "PromotionUse_promotionId_fkey" FOREIGN KEY ("promotionId") REFERENCES "Promotion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromotionUse" ADD CONSTRAINT "PromotionUse_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromotionUse" ADD CONSTRAINT "PromotionUse_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentEvent" ADD CONSTRAINT "PaymentEvent_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentRefund" ADD CONSTRAINT "PaymentRefund_bankTransferId_fkey" FOREIGN KEY ("bankTransferId") REFERENCES "BankTransfer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentRefund" ADD CONSTRAINT "PaymentRefund_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransfer" ADD CONSTRAINT "BankTransfer_refundedByDebitId_fkey" FOREIGN KEY ("refundedByDebitId") REFERENCES "BankTransfer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransfer" ADD CONSTRAINT "BankTransfer_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Order" DROP CONSTRAINT "Order_payment_method_check";
ALTER TABLE "Order" ADD CONSTRAINT "Order_payment_method_check" CHECK ("paymentMethod" IN ('cod','bank_qr'));
ALTER TABLE "Order" DROP CONSTRAINT "Order_payment_status_check";
ALTER TABLE "Order" ADD CONSTRAINT "Order_payment_status_check" CHECK ("paymentStatus" IN ('pending','paid','cancelled','partially_refunded','refunded','review_required'));
ALTER TABLE "CashEvent" DROP CONSTRAINT "CashEvent_amount_check";
ALTER TABLE "CashEvent" ADD CONSTRAINT "CashEvent_amount_check" CHECK ("amount">0 AND "amount"<=9007199254740991 AND kind IN ('cod_collection','online_collection','refund'));
DROP INDEX "CashEvent_single_collection";
CREATE UNIQUE INDEX "CashEvent_single_collection" ON "CashEvent"("orderId") WHERE kind IN ('cod_collection','online_collection');
ALTER TABLE "Payment" ADD CONSTRAINT "payment_amount_valid" CHECK (amount BETWEEN 1 AND 1000000000 AND currency='VND');
ALTER TABLE "PaymentRefund" ADD CONSTRAINT "payment_refund_positive" CHECK (amount BETWEEN 1 AND 1000000000);
ALTER TABLE "BankTransfer" ADD CONSTRAINT "bank_transfer_amount_valid" CHECK (amount BETWEEN 1 AND 1000000000000 AND direction IN ('in','out'));
ALTER TABLE "Promotion" ADD CONSTRAINT "promotion_limits_valid" CHECK (value>0 AND "maximumDiscount">0 AND "minimumSubtotal">=0 AND "maxUses">0 AND "perUserLimit">0 AND "endsAt">"startsAt" AND ((kind='percent' AND value<=100) OR kind='fixed'));
ALTER TABLE "PromotionUse" ADD CONSTRAINT "promotion_use_positive" CHECK ("discountAmount">0);
INSERT INTO "Permission"(id,code) VALUES(gen_random_uuid(),'payments.configure'),(gen_random_uuid(),'promotions.write') ON CONFLICT(code) DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionId") SELECT r.id,p.id FROM "Role" r CROSS JOIN "Permission" p WHERE (r.code='owner' AND p.code='payments.configure') OR (r.code IN ('owner','admin') AND p.code='promotions.write') ON CONFLICT DO NOTHING;
