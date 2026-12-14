import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ComplianceReportsService } from '../../payroll/reports/compliance/compliance-reports.service';
import { PayrollDashboardQueryDto } from './payroll-dashboard-query.dto';
import { PayrollDashboardRepository } from './payroll-dashboard.repository';
import { money, monthCoverage, Run, sixMonths, Snapshot, summarize } from './payroll-dashboard.helpers';

const unavailable = (reason: string) => ({ employerPf: null, employerEsic: null, edliAdminCharges: null, employerMlwf: null, availableSubtotal: null, reason });

@Injectable()
export class PayrollDashboardService {
  constructor(private readonly repository: PayrollDashboardRepository, private readonly compliance: ComplianceReportsService) {}

  // Call the existing report methods, not a second copy of statutory formulas.
  private async contributions(runs: Run[], snapshots: (Snapshot & { payrollRunId: number })[], canShowTotals: boolean) {
    if (!canShowTotals || runs.length === 0) return unavailable('No finalized totals available for the selected scope.');
    if (runs.some(run => run.siteId === null)) return unavailable('Existing statutory Annexures require a Site; legacy company-wide run is not supported.');
    let employerPf = 0, employerEsic = 0, edliAdminCharges = 0;
    for (const run of runs) {
      const selected = snapshots.filter(row => row.payrollRunId === run.id);
      const ids = new Set(selected.map(row => row.employeeId));
      try {
        const [pf, esic] = await Promise.all([
          this.compliance.getPfAnnexure(run.siteId!, run.salaryMonth),
          this.compliance.getEsicAnnexure(run.siteId!, run.salaryMonth),
        ]);
        if (pf.report.payrollRunId !== run.id || esic.report.payrollRunId !== run.id || pf.report.payrollRunStatus !== 'FINALIZED' || esic.report.payrollRunStatus !== 'FINALIZED') {
          return unavailable('Payroll run changed during report retrieval; refresh the dashboard.');
        }
        const pfRows = pf.employees.filter(row => ids.has(row.employeeId));
        const esicRows = esic.employees.filter(row => ids.has(row.employeeId));
        if (pfRows.length !== ids.size || esicRows.length !== ids.size || new Set(pfRows.map(row => row.employeeId)).size !== ids.size || new Set(esicRows.map(row => row.employeeId)).size !== ids.size) {
          return unavailable('Annexure employees do not match the selected snapshots.');
        }
        for (const row of pfRows) { employerPf += row.pfEmployer; edliAdminCharges += row.edliAdminCharges; }
        for (const row of esicRows) employerEsic += row.esicEmployer;
      } catch (error) {
        if (error instanceof NotFoundException) return unavailable('Current Annexure is no longer available; refresh the dashboard.');
        throw error;
      }
    }
    return { employerPf: money(employerPf), employerEsic: money(employerEsic), edliAdminCharges: money(edliAdminCharges), employerMlwf: null,
      availableSubtotal: money(employerPf + employerEsic + edliAdminCharges), reason: 'Subtotal of existing PF, ESIC and EDLI/Admin Annexure amounts only; employer MLWF unavailable.' };
  }

  async get(query: PayrollDashboardQueryDto) {
    let months: Date[];
    try { months = sixMonths(query.month); } catch { throw new BadRequestException('Invalid salary month.'); }
    const records = await this.repository.records(query, months);
    if (query.siteId !== undefined && !records.sites.some(site => site.id === query.siteId)) throw new NotFoundException('Site not found.');
    if (query.designationId !== undefined && !records.designation) throw new NotFoundException('Designation not found.');
    const grouped = new Map<number, typeof records.snapshots>();
    for (const snapshot of records.snapshots) {
      if (!grouped.has(snapshot.payrollRunId)) grouped.set(snapshot.payrollRunId, []);
      grouped.get(snapshot.payrollRunId)!.push(snapshot);
    }
    const summaries = records.selected.map(item => {
      const coverage = monthCoverage(item.runs, records.sites, query.siteId);
      const snapshots = item.runs.flatMap(run => grouped.get(run.id) ?? []);
      return { month: item.month, runs: item.runs, coverage, snapshots, totals: coverage.canShowTotals ? summarize(snapshots) : null };
    });
    const current = summaries[summaries.length - 1];
    const employer = await this.contributions(current.runs, current.snapshots, current.coverage.canShowTotals);
    const siteRows = current.coverage.statuses.map(site => {
      const run = current.runs.find(row => row.siteId === site.siteId);
      return { ...site, runId: run?.id ?? null, totals: run?.status === 'FINALIZED' ? summarize(grouped.get(run.id) ?? []) : null };
    });
    return { success: true, data: {
      filters: query, coverage: current.coverage.coverage, totals: current.totals,
      processing: { totalSites: siteRows.length, finalized: siteRows.filter(site => site.status === 'FINALIZED').length,
        unlocked: siteRows.filter(site => site.status === 'UNLOCKED').length, notProcessed: siteRows.filter(site => site.status === 'NOT_PROCESSED').length,
        unknownLegacy: siteRows.filter(site => site.status === 'UNKNOWN_LEGACY').length },
      sites: siteRows,
      trend: summaries.map(item => ({ month: item.month, coverage: item.coverage.coverage, gross: item.totals?.gross ?? null, netSalary: item.totals?.netSalary ?? null, otAmount: item.totals?.otAmount ?? null })),
      employer,
      definitions: {
        totals: 'Current finalized snapshots only; null when no current run or any selected current run is unlocked. Partial finalized coverage is not a complete company payroll.',
        processing: 'Current active Site Master plus sites with a current run for the month; historical site eligibility is not reconstructed. Designation does not change run status.',
        sites: 'Finalized site totals are individual subtotals only when company totals are unavailable. Legacy run has no site allocation.',
        employees: 'Employee snapshot count follows existing Dashboard; uniqueEmployeeCount is separately provided for reconciliation.',
        payments: 'Existing Bank Transfer Statement row rounding and missing payment = UNPAID; payment totals can differ from the raw snapshot net salary sum by rounding.',
        employer: 'Existing PF/ESIC Annexure services; designation filter applied using selected snapshot employee IDs. No new statutory formulas.',
      },
    } };
  }
}
