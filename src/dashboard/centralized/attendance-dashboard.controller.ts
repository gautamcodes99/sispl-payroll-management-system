import { Controller, Get, Query } from '@nestjs/common';
import { AttendanceDashboardQueryDto } from './attendance-dashboard-query.dto';
import { AttendanceDashboardService } from './attendance-dashboard.service';

@Controller('dashboard')
export class AttendanceDashboardController {
  constructor(private readonly service: AttendanceDashboardService) {}

  @Get('attendance')
  getAttendance(@Query() query: AttendanceDashboardQueryDto) {
    return this.service.get(query);
  }

  @Get('attendance/overview')
  getOverview(@Query() query: AttendanceDashboardQueryDto) {
    return this.service.get(query, true);
  }
}
