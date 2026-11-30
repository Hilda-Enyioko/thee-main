-- CreateEnum
CREATE TYPE "TokenPurpose" AS ENUM ('INVITE', 'PASSWORD_RESET');

-- CreateEnum
CREATE TYPE "AuthTokenKind" AS ENUM ('STAFF', 'PROVIDER', 'DISTRIBUTOR');

-- AlterEnum
ALTER TYPE "UserStatus" ADD VALUE 'INVITED';

-- CreateTable
CREATE TABLE "auth_tokens" (
    "id" UUID NOT NULL,
    "kind" "AuthTokenKind" NOT NULL,
    "user_id" UUID NOT NULL,
    "purpose" "TokenPurpose" NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "auth_tokens_token_hash_key" ON "auth_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "auth_tokens_kind_user_id_purpose_idx" ON "auth_tokens"("kind", "user_id", "purpose");
