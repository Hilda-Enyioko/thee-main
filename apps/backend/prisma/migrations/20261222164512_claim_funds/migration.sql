-- AlterEnum
ALTER TYPE "ClaimStatus" ADD VALUE 'FUNDED';

-- AlterEnum
ALTER TYPE "LedgerAccount" ADD VALUE 'CLAIMS_HELD';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "LedgerTxnType" ADD VALUE 'CLAIM_FUNDED';
ALTER TYPE "LedgerTxnType" ADD VALUE 'CLAIM_PAID';

-- AlterTable
ALTER TABLE "claims" ADD COLUMN     "funded_at" TIMESTAMP(3),
ADD COLUMN     "funding_ref" TEXT;
