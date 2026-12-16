import { Prisma } from '@prisma/client';
import {
  alerts,
  financialYear,
  statusRow,
  tally,
  totals,
} from './compliance-dashboard.rules';
import { defaults } from './compliance.rules';
import { summarize } from './compliance-dashboard.service';
describe('Compliance dashboard and notifications', () => {
  const row = statusRow('EPF_ECR', 1, '2026-12', defaults, '2027-01-16');
  const done = {
    ...row,
    state: 'COMPLETED' as const,
    deadlineStatus: 'COMPLETED',
  };
  const review = { ...row, state: 'REVIEW_REQUIRED' as const };
  it('leaves empty completion undefined', () =>
    expect(tally([]).completionPercent).toBeNull());
  it('counts completed with remarks', () =>
    expect(
      tally([{ ...done, state: 'COMPLETED_WITH_REMARKS' }]).completed,
    ).toBe(1));
  it('excludes non-applicable obligations', () =>
    expect(
      tally([done, { ...row, state: 'NOT_APPLICABLE' }]).completionPercent,
    ).toBe(100));
  it('counts a late review only once in the breakdown', () =>
    expect(tally([review])).toMatchObject({
      required: 1,
      reviewRequired: 1,
      overdue: 0,
    }));
  it('retains both deadline and exception alerts', () =>
    expect(alerts(review)).toEqual(['REVIEW_REQUIRED', 'OVERDUE']));
  it('removes alerts on completion', () => expect(alerts(done)).toEqual([]));
  it('shows due today', () =>
    expect(
      alerts(statusRow('EPF_ECR', 1, '2026-12', defaults, '2027-01-15')),
    ).toEqual(['DUE_TODAY']));
  it('shows due soon', () =>
    expect(
      alerts(statusRow('EPF_ECR', 1, '2026-12', defaults, '2027-01-10')),
    ).toEqual(['DUE_SOON']));
  it('does not notify early', () =>
    expect(
      alerts(statusRow('EPF_ECR', 1, '2026-12', defaults, '2027-01-09')),
    ).toEqual([]));
  it('handles December to January', () =>
    expect(row.dueDate).toBe('2027-01-15'));
  it('keeps MLWF outside its cycle unavailable', () =>
    expect(
      alerts(
        statusRow('MLWF_PAID_CHALLAN', null, '2026-08', defaults, '2026-10-01'),
      ),
    ).toEqual([]));
  it('uses April as financial year start', () =>
    expect(financialYear('2026-04')).toBe('2026-2027'));
  it('retains March in the previous financial year', () =>
    expect(financialYear('2027-03')).toBe('2026-2027'));
  it('keeps missing payments distinct from zero', () =>
    expect(totals([], '2026-12').EPF).toBeNull());
  it('totals partial company payments to two decimals', () =>
    expect(
      totals(
        ['0.10', '0.20'].map((v) => ({
          amount: new Prisma.Decimal(v),
          document: {
            type: 'EPF_PAID_CHALLAN',
            salaryMonth: new Date('2026-12-01'),
          },
        })),
        '2026-12',
      ).EPF,
    ).toBe('0.30'));
  const sites = [1, 2].map((id) => ({
    id,
    siteName: 'Example ' + id,
    status: 'ACTIVE',
  }));
  const data = {
    setting: null,
    sites,
    documents: [],
    checklist: sites.flatMap((s) => [
      { siteId: s.id, itemCode: 'EPF_ECR', requirement: 'REQUIRED' as const },
      { siteId: s.id, itemCode: 'ESIC_ECR', requirement: 'OPTIONAL' as const },
      {
        siteId: s.id,
        itemCode: 'EPF_PAID_CHALLAN',
        requirement: 'REQUIRED' as const,
      },
    ]),
  };
  it('counts company documents once overall', () =>
    expect(summarize(data, '2026-12', '2027-01-16').overview.required).toBe(3));
  it('includes shared requirements independently at each site', () =>
    expect(
      summarize(data, '2026-12', '2027-01-16').siteWise.map((s) => s.required),
    ).toEqual([2, 2]));
  it('excludes optional documents from category progress', () =>
    expect(
      summarize(data, '2026-12', '2027-01-16', 'ESIC').overview.required,
    ).toBe(0));
});
