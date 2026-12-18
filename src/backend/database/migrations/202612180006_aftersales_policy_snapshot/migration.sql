-- Freeze the published after-sales terms for new purchases without inventing legacy terms.
ALTER TABLE "Order" ADD COLUMN "afterSalesPolicy" JSONB;
