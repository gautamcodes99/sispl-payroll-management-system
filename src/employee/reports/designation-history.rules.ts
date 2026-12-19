import { resolveEmployeeFullName } from '../../common/utils/employee-name';

type EmployeeNameSource = Parameters<typeof resolveEmployeeFullName>[0];

export type HistorySnapshot = {
  employeeId: number;
  employeeName: string;
  designationId: number;
  designationName: string;
  siteId: number | null;
  employee: EmployeeNameSource;
};

export type HistoryRun = {
  id: number;
  siteId: number | null;
  salaryMonth: Date;
  version: number;
  status: 'FINALIZED' | 'UNLOCKED' | 'SUPERSEDED';
  snapshots: HistorySnapshot[];
};

export type DesignationHistoryRow = {
  employeeId: number;
  fullName: string;
  designation: string;
  fromMonth: string;
  toMonth: string;
};

export class DesignationHistoryConflict extends Error {}

function payrollMonth(date: Date): string {
  return date.toISOString().slice(0, 7) + '-01';
}

function monthIndex(month: string): number {
  const [year, number] = month.split('-').map(Number);
  return year * 12 + number - 1;
}

/**
 * Same current-run policy as the existing payroll dashboard:
 * current highest version per site/month, and site-wise runs take
 * precedence over company-wide legacy runs. Only FINALIZED contributes.
 */
export function selectFinalizedHistoryRuns(runs: readonly HistoryRun[]): HistoryRun[] {
  const byMonth = new Map<string, HistoryRun[]>();
  for (const run of runs) {
    if (run.status === 'SUPERSEDED') continue;
    const key = payrollMonth(run.salaryMonth);
    const group = byMonth.get(key) ?? [];
    group.push(run);
    byMonth.set(key, group);
  }
  const selected: HistoryRun[] = [];
  for (const group of byMonth.values()) {
    const hasSiteRuns = group.some(run => run.siteId !== null);
    const candidates = group.filter(run => hasSiteRuns ? run.siteId !== null : run.siteId === null);
    const latest = new Map<number | null, HistoryRun>();
    for (const run of candidates) {
      const previous = latest.get(run.siteId);
      if (!previous || run.version > previous.version || (run.version === previous.version && run.id > previous.id)) {
        latest.set(run.siteId, run);
      }
    }
    selected.push(...[...latest.values()].filter(run => run.status === 'FINALIZED'));
  }
  return selected;
}

type MonthlyDesignation = DesignationHistoryRow & { designationId: number };

export function buildDesignationHistory(runs: readonly HistoryRun[], siteId?: number, search?: string): DesignationHistoryRow[] {
  const needle = search?.trim().toLowerCase() ?? '';
  const numericSearch = /^\d+$/.test(needle);
  const unique = new Map<string, MonthlyDesignation>();
  for (const run of selectFinalizedHistoryRuns(runs)) {
    const month = payrollMonth(run.salaryMonth);
    for (const snapshot of run.snapshots) {
      // For historical global payroll, use only the stored snapshot Site.
      // A null Site is never inferred from the current Employee or Designation.
      const historicalSite = run.siteId ?? snapshot.siteId;
      if (siteId !== undefined && historicalSite !== siteId) continue;
      const fullName = resolveEmployeeFullName(snapshot.employee) || snapshot.employeeName.trim();
      if (needle && (numericSearch
        ? String(snapshot.employeeId) !== needle
        : !fullName.toLowerCase().includes(needle))) continue;

      const key = `${snapshot.employeeId}:${month}`;
      const current = {
        employeeId: snapshot.employeeId,
        fullName,
        designationId: snapshot.designationId,
        designation: snapshot.designationName,
        fromMonth: month,
        toMonth: month,
      };
      const previous = unique.get(key);
      if (previous) {
        if (previous.designationId !== current.designationId || previous.designation !== current.designation) {
          throw new DesignationHistoryConflict(`Conflicting finalized designations for Employee ${snapshot.employeeId} in ${month.slice(0, 7)}. Review the payroll snapshots.`);
        }
        continue; // identical employee-month designation, never duplicate it.
      }
      unique.set(key, current);
    }
  }
  const monthly = [...unique.values()].sort((a, b) =>
    a.employeeId - b.employeeId || a.fromMonth.localeCompare(b.fromMonth));
  const periods: MonthlyDesignation[] = [];
  for (const item of monthly) {
    const previous = periods[periods.length - 1];
    if (previous && previous.employeeId === item.employeeId &&
      previous.designationId === item.designationId && previous.designation === item.designation &&
      monthIndex(item.fromMonth) === monthIndex(previous.toMonth) + 1) {
      previous.toMonth = item.toMonth;
    } else {
      periods.push({ ...item });
    }
  }
  return periods.map(({ employeeId, fullName, designation, fromMonth, toMonth }) => ({
    employeeId, fullName, designation, fromMonth, toMonth,
  }));
}
