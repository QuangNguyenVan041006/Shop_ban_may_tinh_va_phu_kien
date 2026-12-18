-- AlterTable
ALTER TABLE "CartItem" ADD COLUMN     "unitPriceSeen" BIGINT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "paymentMethod" VARCHAR(20) NOT NULL DEFAULT 'cod',
ADD COLUMN     "paymentStatus" VARCHAR(30) NOT NULL DEFAULT 'pending';

-- CreateTable
CREATE TABLE "CheckoutPolicy" (
    "code" VARCHAR(40) NOT NULL,
    "configuration" JSONB NOT NULL,
    "testOnly" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CheckoutPolicy_pkey" PRIMARY KEY ("code")
);

ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_seen_price_check" CHECK ("unitPriceSeen" IS NULL OR "unitPriceSeen" >= 0);
ALTER TABLE "Order" ADD CONSTRAINT "Order_payment_method_check" CHECK ("paymentMethod" IN ('cod'));
ALTER TABLE "Order" ADD CONSTRAINT "Order_payment_status_check" CHECK ("paymentStatus" IN ('pending','paid','cancelled','refunded'));
