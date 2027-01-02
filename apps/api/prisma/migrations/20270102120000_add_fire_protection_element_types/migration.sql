-- Additive only: existing rows keep EXTINGUISHER. Postgres cannot drop an enum
-- value, and an API version older than this migration cannot read rows that use
-- the new values.
ALTER TYPE "ElementType" ADD VALUE 'BIE';
ALTER TYPE "ElementType" ADD VALUE 'CONTROL_PANEL';
ALTER TYPE "ElementType" ADD VALUE 'MANUAL_CALL_POINT';
ALTER TYPE "ElementType" ADD VALUE 'SIREN';
ALTER TYPE "ElementType" ADD VALUE 'DETECTOR';
