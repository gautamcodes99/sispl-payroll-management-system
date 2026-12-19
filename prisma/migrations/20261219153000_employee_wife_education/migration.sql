-- Add optional employee profile fields; preserve all existing records.
ALTER TABLE "Employee" ADD COLUMN "wifeName" TEXT, ADD COLUMN "educationLevel" TEXT;
