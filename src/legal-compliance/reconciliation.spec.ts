import { confirmedRows, reconcile } from './reconciliation.rules';
import type { Entry } from './reconciliation.rules';
describe('Employee ECR comparison', () => {
  const epf: Entry = {
    identifier: '012345678901',
    name: 'Demo Employee',
    gross: 15000,
    wages: 12500,
    employeeContribution: 1500,
    employerContribution: 1500,
    ncpDays: 5,
  };
  const esi: Entry = {
    identifier: '0123456789',
    name: 'Demo Employee',
    wages: 10000,
    days: 24,
    employeeContribution: 75,
  };
  const compare = (a: Entry[], b: Entry[]) => reconcile('EPF_ECR', a, b);
  it('preserves leading zeros', () =>
    expect(compare([epf], [epf]).items[0].identifier).toBe(epf.identifier));
  it('normalizes case and spaces only', () =>
    expect(
      compare([epf], [{ ...epf, name: ' DEMO   employee ' }]).summary.counts
        .MATCHED,
    ).toBe(1));
  it('flags a different name', () =>
    expect(
      compare([epf], [{ ...epf, name: 'Other' }]).items[0].differences,
    ).toEqual(['name']));
  it('keeps missing employees', () =>
    expect(compare([epf], []).summary.counts.MISSING).toBe(1));
  it('keeps additional employees', () =>
    expect(compare([], [epf]).summary.counts.ADDITIONAL).toBe(1));
  it('does not pair by name alone', () =>
    expect(
      compare([epf], [{ ...epf, identifier: '112345678901' }]).items.map(
        (i) => i.result,
      ),
    ).toEqual(['MISSING', 'ADDITIONAL']));
  it('does not pair blank IDs', () =>
    expect(
      compare([{ ...epf, identifier: null }], [{ ...epf, identifier: '' }])
        .summary.counts.UNIDENTIFIED,
    ).toBe(2));
  it('flags repeated IDs across files as a single ambiguous group', () =>
    expect(
      compare(
        [epf],
        [
          { ...epf, fileId: 1 },
          { ...epf, fileId: 2 },
        ],
      ).summary.duplicateGroups,
    ).toBe(1));
  it('retains both payroll candidates for investigation', () =>
    expect(
      compare([epf, epf], [epf]).items.filter((i) => i.expected),
    ).toHaveLength(2));
  it('compares ESIC payable days', () =>
    expect(
      reconcile('ESIC_ECR', [esi], [{ ...esi, days: 22 }]).items[0].differences,
    ).toEqual(['days']));
  it('does not compare EPF NCP with payable days', () =>
    expect(compare([{ ...epf, days: 23 }], [epf]).items[0].result).toBe(
      'MATCHED',
    ));
  it('uses paise precision', () =>
    expect(
      compare([epf], [{ ...epf, wages: 12500.01 }]).items[0].differences,
    ).toEqual(['wages']));
  it('compares employer and employee amounts independently', () =>
    expect(
      compare(
        [epf],
        [{ ...epf, employeeContribution: 1450, employerContribution: 1550 }],
      ).items[0].differences,
    ).toEqual(['employeeContribution', 'employerContribution']));
  const data = {
    companyMatched: true,
    type: 'EPF_ECR',
    month: '2026-11',
    siteId: 1,
    rows: [epf],
  };
  const read = (v: unknown) => confirmedRows(v, 'EPF_ECR', 1, '2026-11', 11);
  it('rejects unconfirmed data', () => expect(() => read(null)).toThrow());
  it('requires matched establishment', () =>
    expect(() => read({ ...data, companyMatched: false })).toThrow());
  it('rejects incorrect period', () =>
    expect(() => read({ ...data, month: '2026-12' })).toThrow());
  it('rejects incorrect site', () =>
    expect(() => read({ ...data, siteId: 2 })).toThrow());
  it('does not assume missing amounts are zero', () =>
    expect(() => read({ ...data, rows: [{ ...epf, wages: null }] })).toThrow());
  it('retains the source reference', () =>
    expect(read(data)[0]).toMatchObject({ fileId: 11, row: 1 }));
});
