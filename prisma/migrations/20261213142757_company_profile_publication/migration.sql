BEGIN;

ALTER TABLE "CompanyProfile"
ADD COLUMN "publishOnLoginPage" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "CompanyProfileImage"
ADD COLUMN "publishOnLoginPage" BOOLEAN NOT NULL DEFAULT false;

COMMIT;
