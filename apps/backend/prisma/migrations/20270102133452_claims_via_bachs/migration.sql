/*
  Warnings:

  - A unique constraint covering the columns `[payout_ref]` on the table `claims` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "FundingStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'REVIEW', 'EXPIRED');

-- AlterEnum
ALTER TYPE "ClaimStatus" ADD VALUE 'PAYING';

-- AlterTable
ALTER TABLE "claims" ADD COLUMN     "payee_account_id" TEXT,
ADD COLUMN     "payee_destination_id" TEXT,
ADD COLUMN     "payee_name" TEXT,
ADD COLUMN     "payout_attempt" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "payout_error" TEXT,
ADD COLUMN     "payout_ref" TEXT,
ADD COLUMN     "transferred_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "claim_fundings" (
    "id" UUID NOT NULL,
    "claim_id" UUID NOT NULL,
    "gateway_mode" "KeyMode" NOT NULL,
    "status" "FundingStatus" NOT NULL DEFAULT 'PENDING',
    "amount" DECIMAL(18,2) NOT NULL,
    "checkout_id" TEXT,
    "checkout_url" TEXT,
    "charge_id" TEXT,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "paid_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "claim_fundings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "claim_fundings_checkout_id_key" ON "claim_fundings"("checkout_id");

-- CreateIndex
CREATE INDEX "claim_fundings_claim_id_idx" ON "claim_fundings"("claim_id");

-- CreateIndex
CREATE UNIQUE INDEX "claims_payout_ref_key" ON "claims"("payout_ref");

-- AddForeignKey
ALTER TABLE "claim_fundings" ADD CONSTRAINT "claim_fundings_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "claims"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "claim_fundings_one_open" ON "claim_fundings" ("claim_id") WHERE "status" = 'PENDING';