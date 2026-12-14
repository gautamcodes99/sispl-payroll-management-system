import { monthCoverage, moneyFields, Run, selectRuns, sixMonths, Snapshot, summarize } from './payroll-dashboard.helpers';
const date = new Date('2026-11-01T00:00:00.000Z');
const run = (id: number, siteId: number | null, version = 1, status: Run['status'] = 'FINALIZED'): Run => ({ id, siteId, version, status, salaryMonth: date });
const sites = [{ id: 1, siteName: 'One', status: 'ACTIVE' }, { id: 2, siteName: 'Two', status: 'ACTIVE' }];
function snapshot(id: number, netSalary: string, payment: Snapshot['payment']): Snapshot {
  return { ...Object.fromEntries(moneyFields.map(field => [field, '0'])), employeeId: id, designationId: 1, netSalary, payment } as Snapshot;
}
describe('Payroll Dashboard presentation only', () => {
  it('selects latest current version per site and excludes legacy when site-wise exists', () => {
    expect(selectRuns([run(1,null),run(2,1),run(3,1,2,'UNLOCKED'),run(4,1,3,'SUPERSEDED'),run(5,2)]).map(r=>r.id)).toEqual([3,5]);
  });
  it('retains legacy company fallback, never allocates it to an individual site', () => {
    const runs = [run(1,null),run(2,null,2)];
    expect(selectRuns(runs).map(r=>r.id)).toEqual([2]);
    expect(selectRuns(runs,1)).toEqual([]);
    expect(monthCoverage(selectRuns(runs),sites).coverage).toBe('LEGACY');
  });
  it('hides official totals for unlocked or missing runs', () => {
    expect(monthCoverage([run(1,1),run(2,2,1,'UNLOCKED')],sites).canShowTotals).toBe(false);
    expect(monthCoverage([],sites).canShowTotals).toBe(false);
  });
  it('distinguishes partial finalized coverage and unknown historical eligibility', () => {
    expect(monthCoverage([run(1,1)],sites).coverage).toBe('PARTIAL_FINALIZED');
    expect(monthCoverage([run(1,1)],sites,1).coverage).toBe('FINALIZED');
  });
  it('uses snapshot amounts, includes Special Allowance and keeps payment rounding separate', () => {
    const first = { ...snapshot(1,'10.004',{status:'PAID'}), gross: '20.004', specialAllowanceAmount: '2.123' };
    const second = { ...snapshot(2,'10.004',null), gross: '20.004', specialAllowanceAmount: '3.456' };
    const result = summarize([first,second]);
    expect(result.gross).toBe(40.01);
    expect(result.specialAllowanceAmount).toBe(5.58);
    expect(result.netSalary).toBe(20.01);
    expect(result.payment).toEqual({ paidCount:1,unpaidCount:1,paidAmount:10,unpaidAmount:10,totalNetPayable:20,paidPercentage:50 });
  });
  it('does not show a percentage for zero or negative payment totals', () => {
    expect(summarize([]).payment.paidPercentage).toBeNull();
    expect(summarize([snapshot(1,'-10',null)]).payment.paidPercentage).toBeNull();
  });
  it('creates six UTC salary months across a year boundary and rejects invalid months', () => {
    expect(sixMonths('2026-02').map(d=>d.toISOString().slice(0,7))).toEqual(['2025-09','2025-10','2025-11','2025-12','2026-01','2026-02']);
    expect(()=>sixMonths('2026-13')).toThrow();
  });
});
