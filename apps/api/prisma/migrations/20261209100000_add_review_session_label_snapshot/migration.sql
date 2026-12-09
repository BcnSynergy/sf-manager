-- label-snapshot: the reference labels a review document shows (letterhead,
-- community, maintenance company, performer email, and each entry's element
-- code, name and location) are frozen on the session when it is completed.
-- All null for a draft. Sessions that were completed before this change take
-- the values current now, which are the ones their document shows today.

-- AlterTable
ALTER TABLE "ReviewSession"
  ADD COLUMN "letterheadName" TEXT,
  ADD COLUMN "letterheadLegalName" TEXT,
  ADD COLUMN "letterheadTaxId" TEXT,
  ADD COLUMN "letterheadAddress" TEXT,
  ADD COLUMN "letterheadPhone" TEXT,
  ADD COLUMN "letterheadEmail" TEXT,
  ADD COLUMN "letterheadLogoKey" TEXT,
  ADD COLUMN "communityName" TEXT,
  ADD COLUMN "maintenanceCompanyName" TEXT,
  ADD COLUMN "performerEmail" TEXT;

-- AlterTable
ALTER TABLE "ElementReviewEntry"
  ADD COLUMN "elementCode" TEXT,
  ADD COLUMN "elementName" TEXT,
  ADD COLUMN "elementLocation" TEXT;

-- Backfill (completed sessions only; drafts stay NULL). Community, company,
-- performer and element rows are read regardless of soft-delete or
-- deactivation, as the document does. A missing row falls back to '' like
-- the document, except the company name, which is NULL when the session has
-- no company.
UPDATE "ReviewSession" AS s
SET "letterheadName" = COALESCE(p."name", ''),
    "letterheadLegalName" = COALESCE(p."legalName", ''),
    "letterheadTaxId" = COALESCE(p."taxId", ''),
    "letterheadAddress" = COALESCE(p."address", ''),
    "letterheadPhone" = COALESCE(p."phone", ''),
    "letterheadEmail" = COALESCE(p."email", ''),
    "letterheadLogoKey" = p."logoAssetId",
    "communityName" = COALESCE(
      (SELECT c."name" FROM "Community" AS c WHERE c."id" = s."communityId"),
      ''
    ),
    "maintenanceCompanyName" = CASE
      WHEN s."performedByCompanyId" IS NULL THEN NULL
      ELSE COALESCE(
        (SELECT m."name" FROM "MaintenanceCompany" AS m WHERE m."id" = s."performedByCompanyId"),
        ''
      )
    END,
    "performerEmail" = COALESCE(
      (SELECT u."email" FROM "User" AS u WHERE u."id" = s."performedById"),
      ''
    )
FROM (SELECT 1) AS one
LEFT JOIN "OrganizationProfile" AS p ON true
WHERE s."status" = 'completed';

UPDATE "ElementReviewEntry" AS e
SET "elementCode" = i."code",
    "elementName" = i."name",
    "elementLocation" = i."location"
FROM "InspectableElement" AS i, "ReviewSession" AS s
WHERE i."id" = e."inspectableElementId"
  AND s."id" = e."reviewSessionId"
  AND s."status" = 'completed';
