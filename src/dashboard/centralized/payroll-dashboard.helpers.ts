// Dashboard presentation/aggregation only. No salary or statutory formula.
export const moneyFields = [
  'wages', 'otAmount', 'hra', 'conveyance', 'specialAllowanceAmount', 'rab', 'arrears',
  'gross', 'pf', 'esic', 'ptax', 'mlwf', 'manualDeductionTotal', 'totalDeductions', 'netSalary',
] as const;
export type MoneyField = typeof moneyFields[number];
export type Snapshot = Record<MoneyField, unknown> & {
  employeeId: number;
  designationId: number;
  payment: { status: 'PAID' | 'UNPAID' } | null;
};
export type Run = { id: number; siteId: number | null; version: number; status: 'FINALIZED' | 'UNLOCKED' | 'SUPERSEDED'; salaryMonth: Date };
export type Site = { id: number; siteName: string; status: string };
export const money = (value: number) => Number(value.toFixed(2));
export const monthKey = (date: Date) => date.toISOString().slice(0, 7);

export function sixMonths(month: string): Date[] {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month < '1900-06' || month > '9999-12') {
    throw new Error('Invalid salary month.');
  }
  const end = new Date(`${month}-01T00:00:00.000Z`);
  return Array.from({ length: 6 }, (_, index) => new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 5 + index, 1)));
}

// Same current-run selection as the locked Dashboard: current versions only,
// latest by site, and legacy only when no site-wise current runs exist.
export function selectRuns<T extends Run>(rows: readonly T[], siteId?: number): T[] {
  const current = rows.filter(row => row.status === 'FINALIZED' || row.status === 'UNLOCKED');
  const scoped = siteId !== undefined
    ? current.filter(row => row.siteId === siteId)
    : current.some(row => row.siteId !== null)
      ? current.filter(row => row.siteId !== null)
      : current.filter(row => row.siteId === null);
  const latest = new Map<number | null, T>();
  for (const row of [...scoped].sort((a, b) => b.version - a.version || b.id - a.id)) {
    if (!latest.has(row.siteId)) latest.set(row.siteId, row);
  }
  return [...latest.values()];
}

export function summarize(rows: readonly Snapshot[]) {
  const raw = Object.fromEntries(moneyFields.map(field => [field, 0])) as Record<MoneyField, number>;
  let paidCount = 0, unpaidCount = 0, paidAmount = 0, unpaidAmount = 0;
  for (const row of rows) {
    for (const field of moneyFields) raw[field] += Number(row[field]);
    // Same per-employee two-decimal presentation as Bank Transfer Statement.
    const amount = money(Number(row.netSalary));
    if (row.payment?.status === 'PAID') { paidCount++; paidAmount += amount; }
    else { unpaidCount++; unpaidAmount += amount; }
  }
  const totals = Object.fromEntries(moneyFields.map(field => [field, money(raw[field])])) as Record<MoneyField, number>;
  const totalNetPayable = money(paidAmount + unpaidAmount);
  return {
    employeeCount: rows.length,
    uniqueEmployeeCount: new Set(rows.map(row => row.employeeId)).size,
    ...totals,
    payment: { paidCount, unpaidCount, paidAmount: money(paidAmount), unpaidAmount: money(unpaidAmount), totalNetPayable,
      paidPercentage: totalNetPayable > 0 && paidAmount >= 0 && unpaidAmount >= 0 ? money(paidAmount / totalNetPayable * 100) : null },
  };
}

export function monthCoverage(runs: readonly Run[], sites: readonly Site[], siteId?: number) {
  const legacy = runs.some(run => run.siteId === null);
  const relevant = sites.filter(site => siteId !== undefined ? site.id === siteId : site.status === 'ACTIVE' || runs.some(run => run.siteId === site.id));
  const statuses = relevant.map(site => ({ siteId: site.id, siteName: site.siteName, status: runs.find(run => run.siteId === site.id)?.status ?? (legacy ? 'UNKNOWN_LEGACY' : 'NOT_PROCESSED') }));
  const unlocked = runs.some(run => run.status === 'UNLOCKED');
  const unprocessed = statuses.filter(site => site.status === 'NOT_PROCESSED').length;
  const coverage = runs.length === 0 ? 'NOT_PROCESSED' : unlocked ? 'UNLOCKED' : legacy ? 'LEGACY' : unprocessed > 0 ? 'PARTIAL_FINALIZED' : 'FINALIZED';
  return { coverage, statuses, legacy, canShowTotals: runs.length > 0 && !unlocked };
}
