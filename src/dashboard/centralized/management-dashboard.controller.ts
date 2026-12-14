import { Controller, Get, Query } from '@nestjs/common';
import { ManagementDashboardQueryDto } from './management-dashboard-query.dto';
import { ManagementDashboardService } from './management-dashboard.service';

@Controller('dashboard')
export class ManagementDashboardController {
  constructor(private readonly service: ManagementDashboardService) {}

  @Get('management')
  getManagement(@Query() query: ManagementDashboardQueryDto) {
    return this.service.get(query);
  }
}
