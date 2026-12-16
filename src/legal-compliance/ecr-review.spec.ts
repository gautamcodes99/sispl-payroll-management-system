import { inspectEcr } from './ecr-review.service';
import type { Prisma } from '@prisma/client';
function sample(pf = true) {
  const type = pf ? ('EPF_ECR' as const) : ('ESIC_ECR' as const);
  const month = '2026-11';
  const rows = [
    {
      name: 'Sample',
      identifier: '01234',
      serial: 1,
      wages: 5000,
      gross: 5000,
      ncpDays: 0,
      days: 15,
      employeeContribution: 50,
      eps: 40,
      er: 10,
      employerContribution: 50,
    },
  ];
  const data = {
    type,
    rows,
    kind: 'ORIGINAL',
    registration: '123-45',
    statutoryMonth: month,
    salaryMonth: month,
    memberCount: 1,
    employee: 50,
    eps: 40,
    er: 10,
    totalWages: 5000,
    employer: 50,
    totalContribution: 100,
    warnings: ['CHECK_COMPANY'],
  };
  const file = {
    id: 5,
    sha256: 'dummy',
    storageKey: 'test',
    originalName: 'demo.pdf',
    kind: 'ORIGINAL' as const,
    version: 1,
    confirmedData: null as Prisma.JsonValue,
    extractedData: data,
  };
  const source = {
    profile: {
      companyName: 'Demo',
      pfEstablishmentCode: '12345',
      esicEmployerCode: '12345',
    },
    document: {
      id: 1,
      siteId: 1,
      site: { siteName: 'Sample' },
      type,
      state: 'REVIEW_REQUIRED' as const,
      salaryMonth: new Date(month + '-01'),
      files: [file],
    },
  };
  return { data, file, source, read: () => inspectEcr(source).files[0] };
}
describe('ECR file review', () => {
  it.each([true, false])(
    'uses current registration and requires separate confirmation, PF=%s',
    (pf) => {
      const { file, read } = sample(pf);
      expect(read().view.warnings).toEqual([]);
      expect(read().view.confirmed).toBe(false);
      file.confirmedData = read().payload as Prisma.JsonValue;
      expect(read().view.confirmed).toBe(true);
      expect(read().view.rows[0].identifier).toBe('01234');
    },
  );
  it('blocks missing profile registration', () => {
    const { source, read } = sample();
    source.profile.pfEstablishmentCode = '';
    expect(read().view.warnings.length).toBeGreaterThan(0);
  });
  it('rejects changed company after confirmation', () => {
    const { source, read, file } = sample();
    file.confirmedData = read().payload as Prisma.JsonValue;
    source.profile.pfEstablishmentCode = '999';
    expect(read().view.confirmed).toBe(false);
  });
  it.each(['TEST_DOCUMENT', 'INCOMPLETE_ROWS', 'TOTAL_MISMATCH', 'CHECK_OCR'])(
    'keeps %s blocked',
    (w) => {
      const { data, read } = sample();
      data.warnings.push(w);
      expect(read().view.warnings.length).toBeGreaterThan(0);
    },
  );
  it('requires a matching month', () => {
    const { data, read } = sample();
    data.statutoryMonth = '2026-10';
    expect(read().view.warnings.length).toBeGreaterThan(0);
  });
  it('checks EPF split', () => {
    const { data, read } = sample();
    data.rows[0].eps = 11;
    expect(read().view.warnings.length).toBeGreaterThan(0);
  });
  it('checks ESIC wages', () => {
    const { data, read } = sample(false);
    data.totalWages = 300;
    expect(read().view.warnings.length).toBeGreaterThan(0);
  });
  it('blocks blank names', () => {
    const { data, read } = sample();
    data.rows[0].name = ' ';
    expect(read().view.warnings.length).toBeGreaterThan(0);
  });
  it('checks row sequence', () => {
    const { data, read } = sample();
    data.rows[0].serial = 2;
    expect(read().view.warnings.length).toBeGreaterThan(0);
  });
  it('rejects missing members', () => {
    const { data, read } = sample();
    data.rows = [];
    expect(read().view.warnings.length).toBeGreaterThan(0);
  });
  it('binds version to site', () => {
    const { source, read } = sample();
    const before = read().view.version;
    source.document.siteId = 2;
    expect(read().view.version).not.toBe(before);
  });
  it('excludes internal storage keys', () => {
    expect(sample().read().view).not.toHaveProperty('storageKey');
  });
});
