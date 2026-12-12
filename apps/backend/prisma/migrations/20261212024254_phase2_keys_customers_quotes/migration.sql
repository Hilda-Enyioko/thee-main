/*
  Warnings:

  - A unique constraint covering the columns `[distributor_id,mode,external_id]` on the table `customer_distributors` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[mode,email]` on the table `customers` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `full_name` to the `customer_distributors` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "ConsentChannel" AS ENUM ('DASHBOARD', 'API');

-- AlterEnum
ALTER TYPE "ActorType" ADD VALUE 'API_KEY';

-- DropIndex
DROP INDEX "customer_distributors_distributor_id_external_id_key";

-- DropIndex
DROP INDEX "customer_distributors_distributor_id_idx";

-- DropIndex
DROP INDEX "customers_email_key";

-- DropIndex
DROP INDEX "customers_phone_key";

-- AlterTable
ALTER TABLE "customer_distributors" ADD COLUMN     "full_name" TEXT NOT NULL,
ADD COLUMN     "mode" "KeyMode" NOT NULL DEFAULT 'LIVE',
ADD COLUMN     "phone" TEXT;

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "mode" "KeyMode" NOT NULL DEFAULT 'LIVE';

-- CreateTable
CREATE TABLE "customer_consents" (
    "id" UUID NOT NULL,
    "customer_distributor_id" UUID NOT NULL,
    "notice_version" TEXT NOT NULL,
    "channel" "ConsentChannel" NOT NULL,
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotes" (
    "id" UUID NOT NULL,
    "mode" "KeyMode" NOT NULL,
    "distributor_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "customer_distributor_id" UUID NOT NULL,
    "risk" JSONB NOT NULL,
    "premium" DECIMAL(18,2) NOT NULL,
    "cover_amount" DECIMAL(18,2) NOT NULL,
    "commission_bps" INTEGER NOT NULL,
    "duration_months" INTEGER NOT NULL,
    "adapter_key" TEXT NOT NULL,
    "adapter_ref" TEXT NOT NULL,
    "valid_until" TIMESTAMP(3) NOT NULL,
    "created_by_type" "ActorType" NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quotes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customer_consents_customer_distributor_id_notice_version_key" ON "customer_consents"("customer_distributor_id", "notice_version");

-- CreateIndex
CREATE INDEX "quotes_distributor_id_mode_id_idx" ON "quotes"("distributor_id", "mode", "id");

-- CreateIndex
CREATE INDEX "quotes_customer_distributor_id_idx" ON "quotes"("customer_distributor_id");

-- CreateIndex
CREATE INDEX "customer_distributors_distributor_id_mode_id_idx" ON "customer_distributors"("distributor_id", "mode", "id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_distributors_distributor_id_mode_external_id_key" ON "customer_distributors"("distributor_id", "mode", "external_id");

-- CreateIndex
CREATE INDEX "customers_phone_idx" ON "customers"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "customers_mode_email_key" ON "customers"("mode", "email");

-- AddForeignKey
ALTER TABLE "customer_consents" ADD CONSTRAINT "customer_consents_customer_distributor_id_fkey" FOREIGN KEY ("customer_distributor_id") REFERENCES "customer_distributors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_distributor_id_fkey" FOREIGN KEY ("distributor_id") REFERENCES "distributors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "product_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_customer_distributor_id_fkey" FOREIGN KEY ("customer_distributor_id") REFERENCES "customer_distributors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
