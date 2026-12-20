import { Injectable } from '@nestjs/common';
import { PayrollRunStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class FormIvRepository {
  constructor(private readonly prisma: PrismaService) {}

  getSite(id: number) {
    return this.prisma.site.findUnique({
      where: { id }, select: { id: true, siteName: true, city: true },
    });
  }
  getCompany() {
    return this.prisma.companyProfile.findUnique({
      where: { id: 1 }, select: { pan: true, gstin: true },
    });
  }
  // Same current-run selection and employee eligibility as Payroll Reports.
  getRun(siteId: number, salaryMonth: Date) {
    return this.prisma.payrollRun.findFirst({
      where: { siteId, salaryMonth, status: { in: [PayrollRunStatus.FINALIZED, PayrollRunStatus.UNLOCKED] } },
      orderBy: [{ version: 'desc' }, { id: 'desc' }],
      select: {
        id: true, version: true, status: true,
        snapshots: {
          where: { OR: [{ payableDays: { gt: 0 } }, { otHours: { gt: 0 } }] },
          orderBy: { employeeId: 'asc' },
          select: {
            employeeId: true, employeeName: true, gender: true, designationName: true,
            payableDays: true, otHours: true, monthlyBasic: true, monthlyDa: true,
            earnedBasic: true, earnedDa: true, conveyance: true, rab: true, arrears: true,
            hra: true, otAmount: true, specialAllowanceAmount: true, gross: true,
            pf: true, esic: true, ptax: true, mlwf: true, advanceRecovery: true,
            fine: true, otherDeduction: true, canteen: true, uniformRecovery: true,
            totalDeductions: true, netSalary: true, bankName: true,
            employee: { select: { dept: true } },
            payment: { select: { paymentDate: true } },
          },
        },
      },
    });
  }
}
