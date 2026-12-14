import { classifyDaily, dailyCounts, parseCalendarDate } from './attendance-dashboard.helpers';

describe('Attendance dashboard only: daily classification', () => {
  it('counts multiple present shifts once', () => {
    const summary = dailyCounts([{employeeId: 1, status: 'PRESENT'}, {employeeId: 1, status: 'PRESENT'}]);
    expect(summary.markedEmployees).toBe(1);
    expect(summary.counts.PRESENT).toBe(1);
  });
  it('prioritizes P over HD and A, independent of order', () => {
    expect(classifyDaily(['ABSENT', 'HALF_DAY', 'PRESENT'])).toBe('PRESENT');
    expect(classifyDaily(['PRESENT', 'ABSENT'])).toBe('PRESENT');
    expect(classifyDaily(['ABSENT', 'HALF_DAY'])).toBe('HALF_DAY');
  });
  it('preserves uniform non-working codes', () => {
    expect(classifyDaily(['ABSENT','ABSENT'])).toBe('ABSENT');
    expect(classifyDaily(['WEEKLY_OFF'])).toBe('WEEKLY_OFF');
    expect(classifyDaily(['PAID_HOLIDAY'])).toBe('PAID_HOLIDAY');
    expect(classifyDaily(['LEAVE'])).toBe('LEAVE');
    expect(classifyDaily(['HOLIDAY'])).toBe('HOLIDAY');
  });
  it('does not silently classify conflicting non-working codes', () => {
    expect(classifyDaily(['ABSENT','WEEKLY_OFF'])).toBe('MIXED_NON_WORKING');
    expect(classifyDaily(['HOLIDAY','PAID_HOLIDAY'])).toBe('MIXED_NON_WORKING');
  });
  it('does not classify missing attendance as absent', () => {
    expect(dailyCounts([]).markedEmployees).toBe(0);
    expect(dailyCounts([]).counts.ABSENT).toBe(0);
    expect(() => classifyDaily([])).toThrow();
  });
  it('validates real calendar dates', () => {
    expect(parseCalendarDate('2026-02-29')).toBeNull();
    expect(parseCalendarDate('2024-02-29')?.toISOString()).toBe('2024-02-29T00:00:00.000Z');
    expect(parseCalendarDate('2026-04-31')).toBeNull();
    expect(parseCalendarDate('2026-2-01')).toBeNull();
  });
});
