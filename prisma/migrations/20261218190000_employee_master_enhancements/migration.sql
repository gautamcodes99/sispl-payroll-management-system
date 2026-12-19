BEGIN;
-- Additive Employee Master changes. Do not alter historical payroll snapshots.
ALTER TABLE "Employee"
  ADD COLUMN "fullName" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "placeOfBirth" TEXT,
  ADD COLUMN "nationality" TEXT,
  ADD COLUMN "markOfIdentification" TEXT,
  ADD COLUMN "dept" TEXT;

-- Default only new employees; do not assume nationality for existing records.
ALTER TABLE "Employee" ALTER COLUMN "nationality" SET DEFAULT 'Indian';

-- Keep the canonical full name correct even for direct DB writes and imports.
CREATE FUNCTION sispl_employee_sync_full_name() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW."fullName" := concat_ws(' ',
    NULLIF(regexp_replace(NEW."firstName", '^[[:space:]]+|[[:space:]]+$', '', 'g'), ''),
    NULLIF(regexp_replace(NEW."lastName", '^[[:space:]]+|[[:space:]]+$', '', 'g'), '')
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER sispl_employee_sync_full_name_trigger
  BEFORE INSERT OR UPDATE OF "firstName", "lastName", "fullName" ON "Employee"
  FOR EACH ROW EXECUTE FUNCTION sispl_employee_sync_full_name();

-- Only backfill the new column. Preserve all original name components.
UPDATE "Employee" SET "fullName" = '';

COMMIT;
