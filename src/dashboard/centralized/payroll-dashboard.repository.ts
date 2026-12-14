import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PayrollDashboardQueryDto } from './payroll-dashboard-query.dto';
import { monthKey, selectRuns } from './payroll-dashboard.helpers';

const snapshotSelect = {
  payrollRunId: true, employeeId: true, designationId: true,
  wages: true, otAmount: true, hra: true, conveyance: true, specialAllowanceAmount: true, rab: true, arrears: true,
  gross: true, pf: true, esic: true, ptax: true, mlwf: true, manualDeductionTotal: true, totalDeductions: true, netSalary: true,
  payment: { select: { status: true } },
} as const;

@Injectable()
export class PayrollDashboardRepository {
  constructor(private readonly prisma: PrismaService) {}

  async records(query: PayrollDashboardQueryDto, months: Date[]) {
    return this.prisma.$transaction(async tx => {
      const [sites, designation, runs] = await Promise.all([
        tx.site.findMany({ select: { id: true, siteName: true, status: true }, orderBy: { siteName: 'asc' } }),
        query.designationId === undefined ? null : tx.designation.findUnique({ where: { id: query.designationId }, select: { id: true } }),
        tx.payrollRun.findMany({ where: { salaryMonth: { in: months }, status: { in: ['FINALIZED', 'UNLOCKED'] } },
          select: { id: true, siteId: true, version: true, status: true, salaryMonth: true } }),
      ]);
      const selected = months.map(month => ({ month: monthKey(month), runs: selectRuns(runs.filter(run => monthKey(run.salaryMonth) === monthKey(month)), query.siteId) }));
      const ids = selected.flatMap(month => month.runs.filter(run => run.status === 'FINALIZED').map(run => run.id));
      const snapshots = ids.length === 0 ? [] : await tx.payrollEmployeeSnapshot.findMany({
        where: { payrollRunId: { in: ids }, ...(query.designationId === undefined ? {} : { designationId: query.designationId }) },
        select: snapshotSelect, orderBy: [{ payrollRunId: 'asc' }, { employeeId: 'asc' }],
      });
      return { sites, designation, selected, snapshots };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 15000 });
  }
}
