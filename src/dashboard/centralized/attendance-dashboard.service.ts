import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AttendanceDashboardRepository } from './attendance-dashboard.repository';
import { AttendanceDashboardQueryDto } from './attendance-dashboard-query.dto';
import { dailyCounts, dateKey, emptyStatusCounts, parseCalendarDate } from './attendance-dashboard.helpers';

@Injectable()
export class AttendanceDashboardService {
  constructor(private readonly repository: AttendanceDashboardRepository) {}

  async get(query: AttendanceDashboardQueryDto, includePeriod = false) {
    const from = parseCalendarDate(query.fromDate);
    const day = parseCalendarDate(query.toDate);
    if (!parseCalendarDate(`${query.month}-01`) || !from || !day || from > day) {
      throw new BadRequestException('Invalid dashboard month or date range.');
    }
    const end = new Date(day.getTime() + 86400000);
    const scope = await this.repository.scope(query);
    if ((query.siteId !== undefined && !scope.site) || (query.workTypeId !== undefined && !scope.workType) ||
        (query.departmentId !== undefined && !scope.department) || (query.designationId !== undefined && !scope.designation)) {
      throw new NotFoundException('Dashboard filter record not found.');
    }
    if ((scope.site && scope.workType && scope.site.id !== scope.workType.siteId) ||
        (scope.site && scope.department && scope.site.id !== scope.department.workType.siteId) ||
        (scope.workType && scope.department && scope.workType.id !== scope.department.workTypeId)) {
      throw new BadRequestException('Dashboard organisation filters do not belong together.');
    }
    const records = await this.repository.records(query, from, end, day);
    const dayKey = query.toDate;
    const dailyRows = records.attendance.filter(row => dateKey(row.attendanceDate) === dayKey);
    const dailyOt = records.ot.filter(row => dateKey(row.attendanceDate) === dayKey);
    const marked = new Set(records.marked?.map(row => row.employeeId) ?? []);
    const activeEmployees = records.active?.length ?? null;
    const pending = records.active === null ? null : records.active.filter(row => !marked.has(row.id)).length;
    type Row = typeof records.attendance[number];
    const statusRecords = emptyStatusCounts();
    const byDate = new Map<string, Row[]>();
    const otByDate = new Map<string, Prisma.Decimal>();
    const shifts = new Map<string, ReturnType<typeof emptyStatusCounts>>();
    for (const row of records.attendance) {
      statusRecords[row.status]++;
      const key = dateKey(row.attendanceDate);
      const rows = byDate.get(key) ?? [];
      rows.push(row); byDate.set(key, rows);
    }
    for (const row of dailyRows) {
      const count = shifts.get(row.shift) ?? emptyStatusCounts();
      count[row.status]++; shifts.set(row.shift, count);
    }
    let totalOt = new Prisma.Decimal(0);
    for (const row of records.ot) {
      const key = dateKey(row.attendanceDate);
      otByDate.set(key, (otByDate.get(key) ?? new Prisma.Decimal(0)).plus(row.otHours));
      totalOt = totalOt.plus(row.otHours);
    }
    const siteOf = (row: Row | typeof records.ot[number]) => row.department?.workType.site ?? null;
    const sites = new Map<number | null, { siteId: number | null; siteName: string; rows: Row[]; otHours: Prisma.Decimal }>();
    const siteGroup = (row: Row | typeof records.ot[number]) => {
      const site = siteOf(row), id = site?.id ?? null;
      let group = sites.get(id);
      if (!group) {
        group = { siteId: id, siteName: site?.siteName ?? 'Unassigned site', rows: [], otHours: new Prisma.Decimal(0) };
        sites.set(id, group);
      }
      return group;
    };
    for (const row of dailyRows) siteGroup(row).rows.push(row);
    for (const row of dailyOt) { const group = siteGroup(row); group.otHours = group.otHours.plus(row.otHours); }
    const periodBreakdown = () => {
      const shiftTotals = new Map<string, ReturnType<typeof emptyStatusCounts>>();
      type Group = {
        siteId: number | null;
        siteName: string;
        days: Map<string, Row[]>;
        hours: Prisma.Decimal;
      };
      const groups = new Map<number | null, Group>();
      function groupFor(row: Row | typeof records.ot[number]): Group {
        const site = siteOf(row);
        const id = site?.id ?? null;
        let group = groups.get(id);
        if (!group) {
          group = { siteId: id, siteName: site?.siteName ?? 'Unassigned site', days: new Map(), hours: new Prisma.Decimal(0) };
          groups.set(id, group);
        }
        return group;
      }
      for (const row of records.attendance) {
        const counts = shiftTotals.get(row.shift) ?? emptyStatusCounts();
        counts[row.status]++;
        shiftTotals.set(row.shift, counts);
        const { days } = groupFor(row);
        const key = dateKey(row.attendanceDate);
        const entries = days.get(key) ?? [];
        entries.push(row);
        days.set(key, entries);
      }
      for (const row of records.ot) {
        const group = groupFor(row);
        group.hours = group.hours.plus(row.otHours);
      }
      return {
        shifts: ['FIRST', 'SECOND', 'THIRD'].map(shift => ({
          shift, statusRecords: shiftTotals.get(shift) ?? emptyStatusCounts(),
        })),
        sites: [...groups.values()].sort((a, b) => a.siteName.localeCompare(b.siteName))
          .map(({ siteId, siteName, days, hours }) => {
            const counts = dailyCounts([]).counts;
            // Apply the existing employee classification separately per site and date.
            for (const rows of days.values()) {
              const daily = dailyCounts(rows).counts;
              for (const key of Object.keys(counts) as (keyof typeof counts)[]) {
                counts[key] += daily[key];
              }
            }
            return { siteId, siteName, counts, otHours: hours.toNumber() };
          }),
      };
    };
    const dates = [...new Set([...byDate.keys(), ...otByDate.keys()])].sort();
    return { success: true, data: {
      filters: query,
      ...(includePeriod ? { periodBreakdown: periodBreakdown() } : {}),
      daily: { ...dailyCounts(dailyRows), activeEmployees, pending, otHours: (otByDate.get(dayKey) ?? new Prisma.Decimal(0)).toNumber() },
      period: { statusRecords, totalOtHours: totalOt.toNumber() },
      dailyTrend: dates.map(date => ({ date, ...dailyCounts(byDate.get(date) ?? []), otHours: (otByDate.get(date) ?? new Prisma.Decimal(0)).toNumber() })),
      shifts: ['FIRST', 'SECOND', 'THIRD'].map(shift => ({ shift, statusRecords: shifts.get(shift) ?? emptyStatusCounts() })),
      sites: [...sites.values()].sort((a,b) => a.siteName.localeCompare(b.siteName)).map(group => ({ siteId: group.siteId, siteName: group.siteName, ...dailyCounts(group.rows), otHours: group.otHours.toNumber() })),
      definitions: {
        daily: 'Unique employees within selected attendance scope; mixed non-working codes reported separately.',
        period: 'Stored attendance status records, including each shift; no wage-day conversion.',
        active: 'Currently ACTIVE Employee Master records joined by selected To Date; not historical employment reconstruction.',
        pending: 'Eligible current active employees with no attendance mark on To Date anywhere in company; null for organisation scope.',
        sites: 'Unique employees per site; cross-site daily counts are not additive.',
        ot: 'Sum of stored manually entered OT attendance hours.',
      },
    } };
  }
}
