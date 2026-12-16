import { assess, identify } from './extraction';
import type { Result } from './extraction';
import type { UploadItemDto } from './document.dto';
describe('PDF confirmation rules', () => {
  const profile = {
    pfEstablishmentCode: 'EXAMPLE01',
    esicEmployerCode: '1234',
    gstin: null,
    ptaxRegistrationNumber: '123P',
    mlwfRegistrationNumber: null,
  };
  const sample: Result = {
    method: 'TEXT',
    type: 'EPF_ECR',
    registration: 'EXAMPLE01',
    reference: '123',
    statutoryMonth: '2026-11',
    rows: [{ identifier: '123456789012' }],
    kind: 'ORIGINAL',
    warnings: [],
  };
  const item: UploadItemDto = {
    month: '2026-11',
    siteId: 1,
    type: 'EPF_ECR',
    token: 'test',
    kind: 'ORIGINAL',
  };
  const apply = (patch: Partial<Result>) =>
    assess(identify({ ...sample, ...patch }, profile), item);
  it('checks the registration', () =>
    expect(apply({}).confirmedData?.companyMatched).toBe(true));
  it('blocks foreign registrations', () =>
    expect(() => apply({ registration: 'UNRELATED' })).toThrow());
  it('keeps absent identifiers pending', () =>
    expect(apply({ registration: null }).confirmedData).toBeUndefined());
  it('rejects test evidence', () =>
    expect(() => apply({ warnings: ['TEST_DOCUMENT'] })).toThrow());
  it('requires compatible periods', () =>
    expect(() => apply({ statutoryMonth: '2026-12' })).toThrow());
  it('rejects a conflicting category', () =>
    expect(() => apply({ type: 'EPF_CHALLAN' })).toThrow());
  it('protects supplementary classification', () =>
    expect(() => apply({ kind: 'SUPPLEMENTARY' })).toThrow());
  it('leaves unmatched totals pending', () =>
    expect(
      apply({ warnings: ['TOTAL_MISMATCH'] }).confirmedData,
    ).toBeUndefined());
  it('does not infer a period from payment date', () =>
    expect(
      identify(
        { ...sample, statutoryMonth: null, paidOn: '2026-12-15' },
        profile,
      ).salaryMonth,
    ).toBeNull());
  it('maps PTAX January to December salary', () =>
    expect(
      identify(
        { ...sample, type: 'PTAX_RETURN', statutoryMonth: '2027-01' },
        profile,
      ).salaryMonth,
    ).toBe('2026-12'));
  it('preserves the selected site', () =>
    expect(apply({}).confirmedData?.siteId).toBe(1));
  it('does not confirm unrecognized ECRs', () =>
    expect(apply({ type: null }).confirmedData).toBeUndefined());
});
