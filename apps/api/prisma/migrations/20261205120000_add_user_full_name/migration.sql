-- signer-name: every user has a required full name (the review document's
-- signer). Hand-written in three steps so existing rows survive: add the
-- column nullable, fill every existing row with the part of the email before
-- the "@" (emails are stored lowercase-normalized and always contain one),
-- then make it NOT NULL. There is no column default: a new user always
-- supplies a name.

-- AlterTable
ALTER TABLE "User" ADD COLUMN "fullName" TEXT;

-- Backfill (soft-deleted rows included, so the NOT NULL below always holds)
UPDATE "User" SET "fullName" = split_part("email", '@', 1);

-- AlterTable
ALTER TABLE "User" ALTER COLUMN "fullName" SET NOT NULL;
