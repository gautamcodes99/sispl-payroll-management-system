import { BadRequestException, Injectable } from '@nestjs/common';
import { DashboardRepository } from '../dashboard.repository';
import { AttendanceDashboardService } from './attendance-dashboard.service';
import { parseCalendarDate } from './attendance-dashboard.helpers';
import { ManagementDashboardQueryDto } from './management-dashboard-query.dto';

@Injectable()
export class ManagementDashboardService {
  constructor(
    private readonly dashboardRepository: DashboardRepository,
    private readonly attendanceDashboard: AttendanceDashboardService,
  ) {}

  async get(query: ManagementDashboardQueryDto) {
    const month = parseCalendarDate(`${query.month}-01`);
    const from = parseCalendarDate(query.fromDate);
    const to = parseCalendarDate(query.toDate);
    if (!month || !from || !to || from > to) {
      throw new BadRequestException('Invalid dashboard month or date range.');
    }
    // Same read-only Attendance Dashboard rules and site validation; no second aggregation.
    const { data: attendance } = await this.attendanceDashboard.get(query);
    const nextMonth = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1));
    // Existing Dashboard employee metrics are company-wide. Never invent a site assignment.
    const employees = query.siteId !== undefined
      ? { total: null, active: null, inactive: null, newJoiners: null }
      : await this.companyEmployees(month, nextMonth);
    return { success: true, data: {
      filters: query,
      employees,
      attendance: { daily: attendance.daily, period: attendance.period },
      definitions: {
        employees: 'Existing Dashboard counts: current Employee Master total and active; inactive = total minus active. Site-specific counts unavailable.',
        newJoiners: 'Existing Dashboard joining-date count for the selected calendar month, regardless of current employee status.',
        attendance: 'Existing centralized Attendance Dashboard daily and period definitions; date range affects attendance, not current Employee Master counts.',
        scope: 'Initial Release 7 overview. Payroll detail is available on the Payroll tab. Full management overview is reserved for Release 11.',
      },
    } };
  }

  private async companyEmployees(month: Date, nextMonth: Date) {
    const [total, active, newJoiners] = await Promise.all([
      this.dashboardRepository.countEmployees(),
      this.dashboardRepository.countActiveEmployees(),
      this.dashboardRepository.countNewJoiners(month, nextMonth),
    ]);
    return { total, active, inactive: total - active, newJoiners };
  }
}
