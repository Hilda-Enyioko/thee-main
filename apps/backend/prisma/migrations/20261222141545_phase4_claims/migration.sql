-- CreateEnum
CREATE TYPE "ClaimStatus" AS ENUM ('AWAITING_DOCUMENTS', 'CHECKING', 'WITH_PROVIDER', 'APPROVED', 'DECLINED', 'SETTLED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "ClaimChannel" AS ENUM ('DASHBOARD', 'API', 'PORTAL');

-- CreateEnum
CREATE TYPE "AiVerdict" AS ENUM ('CONSISTENT', 'NEEDS_REVIEW', 'UNAVAILABLE');

-- CreateEnum
CREATE TYPE "ReminderKind" AS ENUM ('PAYMENT_FAILED', 'PAYMENT_FINAL', 'RENEWAL_30', 'RENEWAL_7', 'RENEWAL_1');

-- CreateTable
CREATE TABLE "claims" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "policy_id" UUID NOT NULL,
    "distributor_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "mode" "KeyMode" NOT NULL,
    "channel" "ClaimChannel" NOT NULL,
    "status" "ClaimStatus" NOT NULL DEFAULT 'AWAITING_DOCUMENTS',
    "incident_at" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "checklist" TEXT[],
    "sla_hours" INTEGER NOT NULL,
    "payout" JSONB,
    "repair_estimate" DECIMAL(18,2),
    "repair_shop" JSONB,
    "ai_verdict" "AiVerdict",
    "ai_findings" TEXT[],
    "submitted_at" TIMESTAMP(3),
    "sla_due_at" TIMESTAMP(3),
    "escalated_at" TIMESTAMP(3),
    "approved_amount" DECIMAL(18,2),
    "decision_note" TEXT,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMP(3),
    "receipt_id" TEXT,
    "receipt_format" TEXT,
    "settlement_ref" TEXT,
    "settled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "claim_documents" (
    "id" UUID NOT NULL,
    "claim_id" UUID NOT NULL,
    "item" TEXT NOT NULL,
    "public_id" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "claim_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reminders" (
    "id" UUID NOT NULL,
    "policy_id" UUID NOT NULL,
    "kind" "ReminderKind" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reminders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "claims_number_key" ON "claims"("number");

-- CreateIndex
CREATE INDEX "claims_distributor_id_mode_id_idx" ON "claims"("distributor_id", "mode", "id");

-- CreateIndex
CREATE INDEX "claims_provider_id_mode_id_idx" ON "claims"("provider_id", "mode", "id");

-- CreateIndex
CREATE INDEX "claims_policy_id_idx" ON "claims"("policy_id");

-- CreateIndex
CREATE INDEX "claims_status_sla_due_at_idx" ON "claims"("status", "sla_due_at");

-- CreateIndex
CREATE UNIQUE INDEX "claim_documents_public_id_key" ON "claim_documents"("public_id");

-- CreateIndex
CREATE INDEX "claim_documents_claim_id_idx" ON "claim_documents"("claim_id");

-- CreateIndex
CREATE UNIQUE INDEX "reminders_policy_id_kind_key" ON "reminders"("policy_id", "kind");

-- CreateIndex
CREATE INDEX "policies_status_ends_at_idx" ON "policies"("status", "ends_at");

-- AddForeignKey
ALTER TABLE "claims" ADD CONSTRAINT "claims_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_documents" ADD CONSTRAINT "claim_documents_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "claims"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "claims_one_open" ON "claims" ("policy_id")
  WHERE "status" IN ('AWAITING_DOCUMENTS', 'CHECKING', 'WITH_PROVIDER');
UPDATE "distributor_api_keys" SET "scopes" = "scopes" || ARRAY['claims:read', 'claims:write'];
