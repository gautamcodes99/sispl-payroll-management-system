BEGIN;
CREATE TABLE "CompanyAnnouncement" (
    "id" SERIAL NOT NULL,
    "companyProfileId" INTEGER NOT NULL DEFAULT 1,
    "title" VARCHAR(150) NOT NULL,
    "message" VARCHAR(1000) NOT NULL,
    "displayFrom" DATE NOT NULL,
    "displayTo" DATE NOT NULL,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CompanyAnnouncement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CompanyAnnouncement_dates_check" CHECK ("displayFrom" <= "displayTo")
);
CREATE TABLE "CompanyCustomerLogo" (
    "id" SERIAL NOT NULL,
    "companyProfileId" INTEGER NOT NULL DEFAULT 1,
    "customerName" VARCHAR(250) NOT NULL,
    "customerKey" VARCHAR(250) NOT NULL,
    "mimeType" VARCHAR(30) NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "content" BYTEA NOT NULL,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CompanyCustomerLogo_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CompanyCustomerLogo_size_check" CHECK ("fileSize" BETWEEN 1 AND 524288 AND octet_length("content") = "fileSize"),
    CONSTRAINT "CompanyCustomerLogo_type_check" CHECK ("mimeType" IN ('image/jpeg','image/png','image/webp'))
);
CREATE INDEX "CompanyAnnouncement_companyProfileId_isPublished_displayFro_idx" ON "CompanyAnnouncement"("companyProfileId", "isPublished", "displayFrom", "displayTo");
CREATE UNIQUE INDEX "CompanyCustomerLogo_companyProfileId_customerKey_key" ON "CompanyCustomerLogo"("companyProfileId", "customerKey");
CREATE INDEX "CompanyCustomerLogo_companyProfileId_isPublished_idx" ON "CompanyCustomerLogo"("companyProfileId", "isPublished");
ALTER TABLE "CompanyAnnouncement" ADD CONSTRAINT "CompanyAnnouncement_companyProfileId_fkey" FOREIGN KEY ("companyProfileId") REFERENCES "CompanyProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CompanyCustomerLogo" ADD CONSTRAINT "CompanyCustomerLogo_companyProfileId_fkey" FOREIGN KEY ("companyProfileId") REFERENCES "CompanyProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
COMMIT;
