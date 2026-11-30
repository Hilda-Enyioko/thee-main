-- AlterTable
ALTER TABLE "distributor_users" ALTER COLUMN "password_hash" DROP NOT NULL;

-- AlterTable
ALTER TABLE "provider_users" ALTER COLUMN "password_hash" DROP NOT NULL;
