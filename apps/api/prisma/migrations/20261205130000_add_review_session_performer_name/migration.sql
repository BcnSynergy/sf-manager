-- signer-name: the performer's full name, frozen on the session when it is
-- completed (the review document's signer). Null for a draft. Sessions that
-- were completed before this change take their performer's current name.

-- AlterTable
ALTER TABLE "ReviewSession" ADD COLUMN "performerName" TEXT;

-- Backfill (completed sessions only; drafts stay NULL)
UPDATE "ReviewSession" AS s
SET "performerName" = u."fullName"
FROM "User" AS u
WHERE u."id" = s."performedById"
  AND s."status" = 'completed';
