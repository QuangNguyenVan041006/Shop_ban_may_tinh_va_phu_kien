-- Preserve the gateway bank identity separately from QR bank aliases/BINs.
ALTER TABLE "Payment" ADD COLUMN "bankGateway" VARCHAR(50);
