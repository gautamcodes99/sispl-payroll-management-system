import { defaults, schedule, shiftMonth, timing } from './compliance.rules';
describe('Release 8 calendar', () => {
  it('maps PTAX to next year', () =>
    expect(schedule('PTAX_RETURN', '2026-12', defaults)).toEqual({
      category: 'PTAX',
      statutoryMonth: '2027-01',
      dueDate: '2027-01-15',
    }));
  it('keeps GST period', () =>
    expect(schedule('GSTR_1', '2026-12', defaults)).toEqual({
      category: 'GST',
      statutoryMonth: '2026-12',
      dueDate: '2027-01-10',
    }));
  it('supports leap years', () =>
    expect(schedule('GSTR_3B', '2028-01', defaults).dueDate).toBe(
      '2028-02-29',
    ));
  it('supports non-leap years', () =>
    expect(schedule('GSTR_3B', '2027-01', defaults).dueDate).toBe(
      '2027-02-28',
    ));
  it('caps the due day for short months', () =>
    expect(
      schedule('EPF_ECR', '2027-01', { ...defaults, epf: 31 }).dueDate,
    ).toBe('2027-02-28'));
  it('applies MLWF in June', () =>
    expect(schedule('MLWF_PAID_CHALLAN', '2026-06', defaults).dueDate).toBe(
      '2026-07-15',
    ));
  it('applies MLWF in December', () =>
    expect(schedule('MLWF_ACKNOWLEDGEMENT', '2026-12', defaults).dueDate).toBe(
      '2027-01-15',
    ));
  it('skips MLWF in May', () =>
    expect(
      schedule('MLWF_PAID_CHALLAN', '2026-05', defaults).dueDate,
    ).toBeNull());
  it('maps January calendar to December', () =>
    expect(shiftMonth('2027-01', -1)).toBe('2026-12'));
  it('tracks review and overdue independently', () =>
    expect(timing('REVIEW_REQUIRED', '2026-12-14', '2026-12-15', 5)).toBe(
      'OVERDUE',
    ));
  it('keeps accepted discrepancies completed', () =>
    expect(
      timing('COMPLETED_WITH_REMARKS', '2026-12-14', '2026-12-15', 5),
    ).toBe('COMPLETED_WITH_REMARKS'));
  it.each([
    ['09', 'PENDING'],
    ['10', 'DUE_SOON'],
    ['15', 'DUE_TODAY'],
    ['16', 'OVERDUE'],
  ])('deadline on day %s', (day, status) =>
    expect(timing('PENDING', '2026-12-15', '2026-12-' + day, 5)).toBe(status),
  );
});
