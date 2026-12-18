-- Preserve gross customer COD, carrier charges and net merchant remittance separately.
ALTER TABLE "CashEvent" ADD COLUMN "remittance" JSONB;
