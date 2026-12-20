-- Add isolated versioned Form IX timesheets. No operational tables are rewritten.
CREATE TABLE "StatutoryTimesheetUpload" (
    "id" SERIAL NOT NULL,
    "siteId" INTEGER NOT NULL,
    "month" DATE NOT NULL,
    "version" INTEGER NOT NULL,
    "uploadedById" INTEGER NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "originalName" VARCHAR(255) NOT NULL,
    "originalBytes" BYTEA NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "employeeCount" INTEGER NOT NULL,
    "recordCount" INTEGER NOT NULL,
    "payrollRunId" INTEGER NOT NULL,
    "payrollVersion" INTEGER NOT NULL,
    "payrollStatus" TEXT NOT NULL,
    "siteName" TEXT NOT NULL,
    "establishment" TEXT NOT NULL,
    "employer" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "registration" TEXT NOT NULL,
    CONSTRAINT "StatutoryTimesheetUpload_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StatutoryTimesheetUpload_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "StatutoryTimesheetUpload_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "StatutoryTimesheetUpload_siteId_month_version_key" ON "StatutoryTimesheetUpload"("siteId","month","version");

CREATE TABLE "StatutoryTimesheetRecord" (
    "id" SERIAL NOT NULL,
    "uploadId" INTEGER NOT NULL,
    "employeeId" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "employeeName" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "shift" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "inTime" TEXT NOT NULL,
    "outTime" TEXT NOT NULL,
    "manMinutes" INTEGER,
    "otMinutes" INTEGER NOT NULL,
    CONSTRAINT "StatutoryTimesheetRecord_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StatutoryTimesheetRecord_uploadId_fkey" FOREIGN KEY ("uploadId") REFERENCES "StatutoryTimesheetUpload"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "StatutoryTimesheetRecord_uploadId_employeeId_date_key" ON "StatutoryTimesheetRecord"("uploadId","employeeId","date");
