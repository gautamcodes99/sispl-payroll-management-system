BEGIN;
-- CreateTable
CREATE TABLE "public"."InvoiceDescription" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvoiceDescription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."BillingSetting" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "remindersEnabled" BOOLEAN NOT NULL DEFAULT false,
    "reminderDays" INTEGER,
    "updatedById" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BillingSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Invoice" (
    "id" SERIAL NOT NULL,
    "siteId" INTEGER NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "numberKey" TEXT NOT NULL,
    "financialYearStart" INTEGER NOT NULL,
    "billingMonth" DATE NOT NULL,
    "invoiceDate" DATE NOT NULL,
    "descriptionId" INTEGER NOT NULL,
    "descriptionSnapshot" TEXT NOT NULL,
    "remarks" TEXT,
    "taxableAmount" DECIMAL(18,2) NOT NULL,
    "gstAmount" DECIMAL(18,2) NOT NULL,
    "totalAmount" DECIMAL(18,2) NOT NULL,
    "tdsAmount" DECIMAL(18,2) NOT NULL,
    "netReceivable" DECIMAL(18,2) NOT NULL,
    "createdById" INTEGER NOT NULL,
    "updatedById" INTEGER NOT NULL,
    "cancelledAt" TIMESTAMP(3),
    "cancelledById" INTEGER,
    "cancellationReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."InvoicePayment" (
    "id" SERIAL NOT NULL,
    "invoiceId" INTEGER NOT NULL,
    "receivedDate" DATE NOT NULL,
    "utr" TEXT NOT NULL,
    "remarks" TEXT,
    "recordedById" INTEGER NOT NULL,
    "updatedById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvoicePayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."InvoiceNotification" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "invoiceId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "InvoiceNotification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceDescription_nameKey_key" ON "public"."InvoiceDescription"("nameKey");

-- CreateIndex
CREATE INDEX "Invoice_billingMonth_siteId_idx" ON "public"."Invoice"("billingMonth", "siteId");

-- CreateIndex
CREATE INDEX "Invoice_siteId_invoiceDate_idx" ON "public"."Invoice"("siteId", "invoiceDate");

-- CreateIndex
CREATE INDEX "Invoice_descriptionId_billingMonth_idx" ON "public"."Invoice"("descriptionId", "billingMonth");

-- CreateIndex
CREATE INDEX "Invoice_cancelledAt_invoiceDate_idx" ON "public"."Invoice"("cancelledAt", "invoiceDate");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_financialYearStart_numberKey_key" ON "public"."Invoice"("financialYearStart", "numberKey");

-- CreateIndex
CREATE UNIQUE INDEX "InvoicePayment_invoiceId_key" ON "public"."InvoicePayment"("invoiceId");

-- CreateIndex
CREATE INDEX "InvoicePayment_receivedDate_idx" ON "public"."InvoicePayment"("receivedDate");

-- CreateIndex
CREATE INDEX "InvoiceNotification_userId_resolvedAt_readAt_idx" ON "public"."InvoiceNotification"("userId", "resolvedAt", "readAt");

-- CreateIndex
CREATE INDEX "InvoiceNotification_invoiceId_idx" ON "public"."InvoiceNotification"("invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceNotification_userId_invoiceId_key" ON "public"."InvoiceNotification"("userId", "invoiceId");

-- AddForeignKey
ALTER TABLE "public"."BillingSetting" ADD CONSTRAINT "BillingSetting_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Invoice" ADD CONSTRAINT "Invoice_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "public"."Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Invoice" ADD CONSTRAINT "Invoice_descriptionId_fkey" FOREIGN KEY ("descriptionId") REFERENCES "public"."InvoiceDescription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Invoice" ADD CONSTRAINT "Invoice_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Invoice" ADD CONSTRAINT "Invoice_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Invoice" ADD CONSTRAINT "Invoice_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."InvoicePayment" ADD CONSTRAINT "InvoicePayment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "public"."Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."InvoicePayment" ADD CONSTRAINT "InvoicePayment_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."InvoicePayment" ADD CONSTRAINT "InvoicePayment_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."InvoiceNotification" ADD CONSTRAINT "InvoiceNotification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."InvoiceNotification" ADD CONSTRAINT "InvoiceNotification_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "public"."Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Financial year follows the invoice date, independent of billing month.
ALTER TABLE "public"."Invoice" ADD CONSTRAINT "Invoice_keys_check" CHECK (
  "financialYearStart" = EXTRACT(YEAR FROM "invoiceDate" - INTERVAL '3 months')
  AND EXTRACT(DAY FROM "billingMonth") = 1
  AND "numberKey" <> '' AND "numberKey" = upper(btrim("invoiceNumber"))
  AND btrim("descriptionSnapshot") <> ''
  AND ("cancelledAt" IS NULL) = ("cancelledById" IS NULL)
);
ALTER TABLE "public"."Invoice" ADD CONSTRAINT "Invoice_amounts_check" CHECK (
  "taxableAmount" > 0 AND "taxableAmount" <> 'NaN'::numeric
  AND "gstAmount" = round("taxableAmount" * 0.18, 2)
  AND "tdsAmount" = round("taxableAmount" * 0.02, 2)
  AND "totalAmount" = "taxableAmount" + "gstAmount"
  AND "netReceivable" = "totalAmount" - "tdsAmount"
);
ALTER TABLE "public"."InvoiceDescription" ADD CONSTRAINT "InvoiceDescription_key_check"
  CHECK ("nameKey" <> '' AND "nameKey" = upper(btrim("name")));
ALTER TABLE "public"."BillingSetting" ADD CONSTRAINT "BillingSetting_config_check"
  CHECK ("id" = 1 AND (NOT "remindersEnabled" OR "reminderDays" IS NOT NULL)
         AND ("reminderDays" IS NULL OR "reminderDays" > 0));
ALTER TABLE "public"."InvoicePayment" ADD CONSTRAINT "InvoicePayment_utr_check"
  CHECK (btrim("utr") <> '');
COMMIT;
