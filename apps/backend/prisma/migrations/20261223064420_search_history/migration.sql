CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- AlterTable
ALTER TABLE "policies" ADD COLUMN     "search_text" TEXT NOT NULL DEFAULT '';

-- CreateIndex
CREATE INDEX "ledger_entries_mode_party_id_id_idx" ON "ledger_entries"("mode", "party_id", "id");

-- CreateIndex
CREATE INDEX "ledger_entries_mode_id_idx" ON "ledger_entries"("mode", "id");

-- CreateIndex
CREATE INDEX "policies_search" ON "policies" USING GIN ("search_text" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "webhook_deliveries_endpoint_id_id_idx" ON "webhook_deliveries"("endpoint_id", "id");

UPDATE "policies" SET "search_text" = lower(concat_ws(E'\n',
  "number", "holder_name", "holder_email", "holder_phone",
  "asset"->>'registrationNumber', "asset"->>'chassisNumber',
  "asset"->>'imei', "asset"->>'serialNumber',
  "asset"->>'make', "asset"->>'model'));