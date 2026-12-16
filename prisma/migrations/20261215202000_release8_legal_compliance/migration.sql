BEGIN;
SET LOCAL lock_timeout = '5s';
-- CreateEnum
CREATE TYPE "public"."ComplianceDocumentType" AS ENUM ('SALARY_PAYMENT_PROOF', 'EPF_ECR', 'EPF_CHALLAN', 'EPF_PAID_CHALLAN', 'ESIC_ECR', 'ESIC_PAID_CHALLAN', 'GST_PAID_CHALLAN', 'GSTR_1', 'GSTR_3B', 'PTAX_PAID_CHALLAN', 'PTAX_RETURN', 'MLWF_PAID_CHALLAN', 'MLWF_ACKNOWLEDGEMENT');

-- CreateEnum
CREATE TYPE "public"."ComplianceState" AS ENUM ('PENDING', 'REVIEW_REQUIRED', 'COMPLETED', 'COMPLETED_WITH_REMARKS', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "public"."ComplianceFileKind" AS ENUM ('ORIGINAL', 'SUPPLEMENTARY', 'REVISED');

-- CreateEnum
CREATE TYPE "public"."CompliancePaymentState" AS ENUM ('UNVERIFIED', 'CONFIRMED', 'FAILED');

-- CreateEnum
CREATE TYPE "public"."ComplianceRequirement" AS ENUM ('REQUIRED', 'OPTIONAL', 'EXCLUDED');

-- CreateEnum
CREATE TYPE "public"."ComplianceMatch" AS ENUM ('MATCHED', 'DIFFERENCE', 'MISSING', 'ADDITIONAL', 'DUPLICATE', 'UNIDENTIFIED');

-- CreateEnum
CREATE TYPE "public"."ComplianceAlert" AS ENUM ('DUE_SOON', 'DUE_TODAY', 'OVERDUE', 'REVIEW_REQUIRED');

-- CreateTable
CREATE TABLE "public"."ComplianceDocument" (
    "id" SERIAL NOT NULL,
    "salaryMonth" DATE NOT NULL,
    "statutoryMonth" DATE NOT NULL,
    "type" "public"."ComplianceDocumentType" NOT NULL,
    "siteId" INTEGER,
    "dueDate" DATE,
    "state" "public"."ComplianceState" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ComplianceDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ComplianceDocumentFile" (
    "id" SERIAL NOT NULL,
    "documentId" INTEGER NOT NULL,
    "kind" "public"."ComplianceFileKind" NOT NULL DEFAULT 'ORIGINAL',
    "version" INTEGER NOT NULL,
    "replacesId" INTEGER,
    "originalName" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "byteSize" BIGINT NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "referenceNumber" TEXT,
    "filedOn" DATE,
    "extractionMethod" TEXT,
    "extractedData" JSONB,
    "confirmedData" JSONB,
    "state" "public"."ComplianceState" NOT NULL DEFAULT 'REVIEW_REQUIRED',
    "remarks" TEXT,
    "uploadedById" INTEGER NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ComplianceDocumentFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."CompliancePayment" (
    "id" SERIAL NOT NULL,
    "documentId" INTEGER NOT NULL,
    "fileId" INTEGER NOT NULL,
    "transactionKey" TEXT NOT NULL,
    "challanNumber" TEXT,
    "bankReference" TEXT,
    "paidOn" DATE,
    "amount" DECIMAL(20,2) NOT NULL,
    "isPartial" BOOLEAN,
    "state" "public"."CompliancePaymentState" NOT NULL DEFAULT 'UNVERIFIED',
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompliancePayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ComplianceChecklist" (
    "id" SERIAL NOT NULL,
    "siteId" INTEGER NOT NULL,
    "itemCode" TEXT NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "requirement" "public"."ComplianceRequirement" NOT NULL,
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ComplianceChecklist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ComplianceSetting" (
    "id" SERIAL NOT NULL,
    "key" TEXT NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "value" JSONB NOT NULL,
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ComplianceSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ComplianceReconciliation" (
    "id" SERIAL NOT NULL,
    "documentId" INTEGER NOT NULL,
    "payrollRunId" INTEGER NOT NULL,
    "sourceFileIds" INTEGER[],
    "summary" JSONB NOT NULL,
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ComplianceReconciliation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ComplianceReconciliationItem" (
    "id" SERIAL NOT NULL,
    "reconciliationId" INTEGER NOT NULL,
    "snapshotId" INTEGER,
    "identifier" TEXT,
    "result" "public"."ComplianceMatch" NOT NULL,
    "expected" JSONB,
    "reported" JSONB,
    "differences" JSONB,

    CONSTRAINT "ComplianceReconciliationItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ComplianceVerification" (
    "id" SERIAL NOT NULL,
    "documentId" INTEGER NOT NULL,
    "fileId" INTEGER,
    "itemId" INTEGER,
    "state" "public"."ComplianceState" NOT NULL,
    "remarks" TEXT,
    "evidence" JSONB,
    "reviewedById" INTEGER NOT NULL,
    "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ComplianceVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ComplianceNotification" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "documentId" INTEGER NOT NULL,
    "kind" "public"."ComplianceAlert" NOT NULL,
    "eventKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "ComplianceNotification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ComplianceDocument_siteId_salaryMonth_idx" ON "public"."ComplianceDocument"("siteId", "salaryMonth");

-- CreateIndex
CREATE INDEX "ComplianceDocument_state_dueDate_idx" ON "public"."ComplianceDocument"("state", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "ComplianceDocument_salaryMonth_type_siteId_key" ON "public"."ComplianceDocument"("salaryMonth", "type", "siteId");

-- CreateIndex
CREATE UNIQUE INDEX "ComplianceDocumentFile_storageKey_key" ON "public"."ComplianceDocumentFile"("storageKey");

-- CreateIndex
CREATE INDEX "ComplianceDocumentFile_sha256_idx" ON "public"."ComplianceDocumentFile"("sha256");

-- CreateIndex
CREATE INDEX "ComplianceDocumentFile_referenceNumber_idx" ON "public"."ComplianceDocumentFile"("referenceNumber");

-- CreateIndex
CREATE INDEX "ComplianceDocumentFile_uploadedById_idx" ON "public"."ComplianceDocumentFile"("uploadedById");

-- CreateIndex
CREATE UNIQUE INDEX "ComplianceDocumentFile_documentId_version_key" ON "public"."ComplianceDocumentFile"("documentId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "CompliancePayment_transactionKey_key" ON "public"."CompliancePayment"("transactionKey");

-- CreateIndex
CREATE INDEX "CompliancePayment_documentId_state_idx" ON "public"."CompliancePayment"("documentId", "state");

-- CreateIndex
CREATE INDEX "CompliancePayment_fileId_idx" ON "public"."CompliancePayment"("fileId");

-- CreateIndex
CREATE INDEX "CompliancePayment_challanNumber_idx" ON "public"."CompliancePayment"("challanNumber");

-- CreateIndex
CREATE UNIQUE INDEX "ComplianceChecklist_siteId_itemCode_effectiveFrom_key" ON "public"."ComplianceChecklist"("siteId", "itemCode", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "ComplianceSetting_key_effectiveFrom_key" ON "public"."ComplianceSetting"("key", "effectiveFrom");

-- CreateIndex
CREATE INDEX "ComplianceReconciliation_documentId_createdAt_idx" ON "public"."ComplianceReconciliation"("documentId", "createdAt");

-- CreateIndex
CREATE INDEX "ComplianceReconciliation_payrollRunId_idx" ON "public"."ComplianceReconciliation"("payrollRunId");

-- CreateIndex
CREATE INDEX "ComplianceReconciliationItem_reconciliationId_result_idx" ON "public"."ComplianceReconciliationItem"("reconciliationId", "result");

-- CreateIndex
CREATE INDEX "ComplianceReconciliationItem_snapshotId_idx" ON "public"."ComplianceReconciliationItem"("snapshotId");

-- CreateIndex
CREATE INDEX "ComplianceReconciliationItem_identifier_idx" ON "public"."ComplianceReconciliationItem"("identifier");

-- CreateIndex
CREATE INDEX "ComplianceVerification_documentId_reviewedAt_idx" ON "public"."ComplianceVerification"("documentId", "reviewedAt");

-- CreateIndex
CREATE INDEX "ComplianceVerification_fileId_idx" ON "public"."ComplianceVerification"("fileId");

-- CreateIndex
CREATE INDEX "ComplianceVerification_itemId_idx" ON "public"."ComplianceVerification"("itemId");

-- CreateIndex
CREATE INDEX "ComplianceNotification_userId_resolvedAt_readAt_idx" ON "public"."ComplianceNotification"("userId", "resolvedAt", "readAt");

-- CreateIndex
CREATE INDEX "ComplianceNotification_documentId_idx" ON "public"."ComplianceNotification"("documentId");

-- CreateIndex
CREATE UNIQUE INDEX "ComplianceNotification_userId_eventKey_key" ON "public"."ComplianceNotification"("userId", "eventKey");

-- AddForeignKey
ALTER TABLE "public"."ComplianceDocument" ADD CONSTRAINT "ComplianceDocument_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "public"."Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ComplianceDocumentFile" ADD CONSTRAINT "ComplianceDocumentFile_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "public"."ComplianceDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ComplianceDocumentFile" ADD CONSTRAINT "ComplianceDocumentFile_replacesId_fkey" FOREIGN KEY ("replacesId") REFERENCES "public"."ComplianceDocumentFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ComplianceDocumentFile" ADD CONSTRAINT "ComplianceDocumentFile_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."CompliancePayment" ADD CONSTRAINT "CompliancePayment_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "public"."ComplianceDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."CompliancePayment" ADD CONSTRAINT "CompliancePayment_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "public"."ComplianceDocumentFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ComplianceChecklist" ADD CONSTRAINT "ComplianceChecklist_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "public"."Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ComplianceChecklist" ADD CONSTRAINT "ComplianceChecklist_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ComplianceSetting" ADD CONSTRAINT "ComplianceSetting_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ComplianceReconciliation" ADD CONSTRAINT "ComplianceReconciliation_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "public"."ComplianceDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ComplianceReconciliation" ADD CONSTRAINT "ComplianceReconciliation_payrollRunId_fkey" FOREIGN KEY ("payrollRunId") REFERENCES "public"."PayrollRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ComplianceReconciliation" ADD CONSTRAINT "ComplianceReconciliation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ComplianceReconciliationItem" ADD CONSTRAINT "ComplianceReconciliationItem_reconciliationId_fkey" FOREIGN KEY ("reconciliationId") REFERENCES "public"."ComplianceReconciliation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ComplianceReconciliationItem" ADD CONSTRAINT "ComplianceReconciliationItem_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "public"."PayrollEmployeeSnapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ComplianceVerification" ADD CONSTRAINT "ComplianceVerification_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "public"."ComplianceDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ComplianceVerification" ADD CONSTRAINT "ComplianceVerification_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "public"."ComplianceDocumentFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ComplianceVerification" ADD CONSTRAINT "ComplianceVerification_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "public"."ComplianceReconciliationItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ComplianceVerification" ADD CONSTRAINT "ComplianceVerification_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ComplianceNotification" ADD CONSTRAINT "ComplianceNotification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ComplianceNotification" ADD CONSTRAINT "ComplianceNotification_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "public"."ComplianceDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- PostgreSQL allows repeated NULLs in a standard unique key.
CREATE UNIQUE INDEX "ComplianceDocument_company_period"
ON "public"."ComplianceDocument" ("salaryMonth", "type") WHERE "siteId" IS NULL;

ALTER TABLE "public"."ComplianceDocument"
  ADD CONSTRAINT "ComplianceDocument_scope" CHECK (
    ("siteId" IS NOT NULL) = ("type" IN ('SALARY_PAYMENT_PROOF', 'EPF_ECR', 'ESIC_ECR'))
  ),
  ADD CONSTRAINT "ComplianceDocument_months" CHECK (
    EXTRACT(DAY FROM "salaryMonth") = 1 AND EXTRACT(DAY FROM "statutoryMonth") = 1
  );
ALTER TABLE "public"."ComplianceDocumentFile"
  ADD CONSTRAINT "ComplianceFile_metadata" CHECK (
    "version" > 0 AND "byteSize" > 0 AND "sha256" ~ '^[0-9a-f]{64}$'
    AND "replacesId" IS DISTINCT FROM "id"
  );
ALTER TABLE "public"."CompliancePayment"
  ADD CONSTRAINT "CompliancePayment_amount" CHECK ("amount" >= 0),
  ADD CONSTRAINT "CompliancePayment_paidOn" CHECK ("state" <> 'CONFIRMED' OR "paidOn" IS NOT NULL);
ALTER TABLE "public"."ComplianceVerification"
  ADD CONSTRAINT "ComplianceVerification_remarks" CHECK (
    "state" <> 'COMPLETED_WITH_REMARKS' OR length(btrim(coalesce("remarks", ''))) > 0
  );
ALTER TABLE "public"."ComplianceReconciliation"
  ADD CONSTRAINT "ComplianceReconciliation_sources" CHECK (coalesce(cardinality("sourceFileIds"),0) > 0);
COMMIT;
