import { Injectable } from '@nestjs/common';
import { PayrollRunStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class DesignationHistoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  findSite(siteId: number) {
    return this.prisma.site.findUnique({
      where: { id: siteId },
      select: { id: true, siteName: true },
    });
  }

  // Select all current candidate runs for each month, including unlocked runs
  // so the service cannot accidentally fall back to an older finalized version.
  // Company-level legacy runs are resolved in the service before site filtering.
  findCurrentRuns(fromMonth: Date, toMonthExclusive: Date) {
    return this.prisma.payrollRun.findMany({
      where: {
        salaryMonth: { gte: fromMonth, lt: toMonthExclusive },
        status: { in: [PayrollRunStatus.FINALIZED, PayrollRunStatus.UNLOCKED] },
      },
      select: {
        id: true,
        siteId: true,
        salaryMonth: true,
        version: true,
        status: true,
        snapshots: {
          select: {
            employeeId: true,
            employeeName: true,
            designationId: true,
            designationName: true,
            siteId: true,
            // Canonical name only; never read the current designation or photo.
            employee: { select: { fullName: true, firstName: true, lastName: true } },
          },
        },
      },
      orderBy: [{ salaryMonth: 'asc' }, { version: 'desc' }, { id: 'desc' }],
    });
  }
}
