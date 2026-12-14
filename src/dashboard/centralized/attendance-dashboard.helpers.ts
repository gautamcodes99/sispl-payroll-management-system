export const attendanceStatuses = [
  'PRESENT', 'ABSENT', 'HALF_DAY', 'PAID_HOLIDAY', 'WEEKLY_OFF', 'LEAVE', 'HOLIDAY',
] as const;
export type Status = typeof attendanceStatuses[number];
export type DailyStatus = Status | 'MIXED_NON_WORKING';
export function emptyStatusCounts(): Record<Status, number> {
  return { PRESENT: 0, ABSENT: 0, HALF_DAY: 0, PAID_HOLIDAY: 0, WEEKLY_OFF: 0, LEAVE: 0, HOLIDAY: 0 };
}
export function classifyDaily(statuses: readonly Status[]): DailyStatus {
  if (!statuses.length) throw new Error('Cannot classify an unmarked employee.');
  if (statuses.includes('PRESENT')) return 'PRESENT';
  if (statuses.includes('HALF_DAY')) return 'HALF_DAY';
  const unique = new Set(statuses);
  // Do not invent priority among conflicting non-working codes.
  return unique.size === 1 ? statuses[0] : 'MIXED_NON_WORKING';
}
export function dailyCounts(rows: readonly { employeeId: number; status: Status }[]) {
  const employees = new Map<number, Status[]>();
  for (const row of rows) {
    const group = employees.get(row.employeeId) ?? [];
    group.push(row.status);
    employees.set(row.employeeId, group);
  }
  const counts = { ...emptyStatusCounts(), MIXED_NON_WORKING: 0 };
  for (const group of employees.values()) counts[classifyDaily(group)]++;
  return { markedEmployees: employees.size, counts };
}
export function parseCalendarDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01') return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}
export function dateKey(date: Date) { return date.toISOString().slice(0, 10); }
