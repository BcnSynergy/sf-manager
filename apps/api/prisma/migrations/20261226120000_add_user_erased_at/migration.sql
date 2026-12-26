-- TD-63: when a deactivated user's personal data was erased. NULL for every
-- existing row: no account has been erased before this column existed.
-- AlterTable
ALTER TABLE "User" ADD COLUMN "erasedAt" TIMESTAMP(3);
