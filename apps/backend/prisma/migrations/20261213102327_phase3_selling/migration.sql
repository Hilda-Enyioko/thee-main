-- CreateEnum
CREATE TYPE "PolicyStatus" AS ENUM ('PENDING_PAYMENT', 'ISSUING', 'ACTIVE', 'ISSUE_FAILED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'EXPIRED', 'REVIEW', 'REFUNDED');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('PENDING', 'DELIVERED', 'FAILED');

-- CreateEnum
CREATE TYPE "LedgerAccount" AS ENUM ('CASH', 'PROCESSOR_FEES', 'SUSPENSE', 'PROVIDER_PAYABLE', 'DISTRIBUTOR_PAYABLE', 'PLATFORM_REVENUE');

-- CreateEnum
CREATE TYPE "LedgerTxnType" AS ENUM ('PREMIUM_RECEIVED', 'PREMIUM_ALLOCATED', 'SETTLEMENT', 'REFUND');

-- CreateTable
CREATE TABLE "policies" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "mode" "KeyMode" NOT NULL,
    "status" "PolicyStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "quote_id" UUID NOT NULL,
    "quote_valid_until" TIMESTAMP(3) NOT NULL,
    "distributor_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "product_type" "ProductType" NOT NULL,
    "product_name" TEXT NOT NULL,
    "plan_name" TEXT NOT NULL,
    "provider_name" TEXT NOT NULL,
    "distributor_name" TEXT NOT NULL,
    "holder_name" TEXT NOT NULL,
    "holder_email" TEXT NOT NULL,
    "holder_phone" TEXT,
    "asset_key" TEXT NOT NULL,
    "asset" JSONB NOT NULL,
    "risk" JSONB NOT NULL,
    "premium" DECIMAL(18,2) NOT NULL,
    "cover_amount" DECIMAL(18,2) NOT NULL,
    "commission_bps" INTEGER NOT NULL,
    "platform_fee_bps" INTEGER NOT NULL,
    "duration_months" INTEGER NOT NULL,
    "adapter_key" TEXT NOT NULL,
    "adapter_ref" TEXT NOT NULL,
    "provider_policy_ref" TEXT,
    "starts_at" TIMESTAMP(3),
    "ends_at" TIMESTAMP(3),
    "issue_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "policy_id" UUID NOT NULL,
    "gateway_mode" "KeyMode" NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "amount" DECIMAL(18,2) NOT NULL,
    "checkout_id" TEXT,
    "checkout_url" TEXT,
    "charge_id" TEXT,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "paid_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_events" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_transactions" (
    "id" UUID NOT NULL,
    "mode" "KeyMode" NOT NULL,
    "type" "LedgerTxnType" NOT NULL,
    "reference" TEXT NOT NULL,
    "policy_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_entries" (
    "id" UUID NOT NULL,
    "transaction_id" UUID NOT NULL,
    "mode" "KeyMode" NOT NULL,
    "account" "LedgerAccount" NOT NULL,
    "party_id" UUID,
    "amount" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_endpoints" (
    "id" UUID NOT NULL,
    "distributor_id" UUID NOT NULL,
    "mode" "KeyMode" NOT NULL,
    "url" TEXT NOT NULL,
    "secret_version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webhook_endpoints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_deliveries" (
    "id" UUID NOT NULL,
    "endpoint_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webhook_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "policies_number_key" ON "policies"("number");

-- CreateIndex
CREATE UNIQUE INDEX "policies_quote_id_key" ON "policies"("quote_id");

-- CreateIndex
CREATE INDEX "policies_distributor_id_mode_id_idx" ON "policies"("distributor_id", "mode", "id");

-- CreateIndex
CREATE INDEX "policies_provider_id_mode_id_idx" ON "policies"("provider_id", "mode", "id");

-- CreateIndex
CREATE INDEX "policies_mode_asset_key_idx" ON "policies"("mode", "asset_key");

-- CreateIndex
CREATE INDEX "policies_status_updated_at_idx" ON "policies"("status", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "payments_checkout_id_key" ON "payments"("checkout_id");

-- CreateIndex
CREATE INDEX "payments_policy_id_idx" ON "payments"("policy_id");

-- CreateIndex
CREATE INDEX "payments_status_id_idx" ON "payments"("status", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_transactions_reference_key" ON "ledger_transactions"("reference");

-- CreateIndex
CREATE INDEX "ledger_transactions_policy_id_idx" ON "ledger_transactions"("policy_id");

-- CreateIndex
CREATE INDEX "ledger_entries_mode_account_party_id_idx" ON "ledger_entries"("mode", "account", "party_id");

-- CreateIndex
CREATE INDEX "ledger_entries_transaction_id_idx" ON "ledger_entries"("transaction_id");

-- CreateIndex
CREATE UNIQUE INDEX "webhook_endpoints_distributor_id_mode_key" ON "webhook_endpoints"("distributor_id", "mode");

-- CreateIndex
CREATE INDEX "webhook_deliveries_status_created_at_idx" ON "webhook_deliveries"("status", "created_at");

-- AddForeignKey
ALTER TABLE "policies" ADD CONSTRAINT "policies_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "ledger_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_endpoint_id_fkey" FOREIGN KEY ("endpoint_id") REFERENCES "webhook_endpoints"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "policies_live_asset" ON "policies" ("mode", "asset_key")
  WHERE "status" IN ('PENDING_PAYMENT', 'ISSUING', 'ACTIVE');

CREATE UNIQUE INDEX "payments_one_open" ON "payments" ("policy_id") WHERE "status" = 'PENDING';

UPDATE "distributor_api_keys"
  SET "scopes" = "scopes" || ARRAY['policies:read', 'policies:write', 'payments:write'];