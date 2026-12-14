import { Controller, Get, Query } from '@nestjs/common';
import { PayrollDashboardQueryDto } from './payroll-dashboard-query.dto';
import { PayrollDashboardService } from './payroll-dashboard.service';

@Controller('dashboard')
export class PayrollDashboardController {
  constructor(private readonly service: PayrollDashboardService) {}

  @Get('payroll')
  getPayroll(@Query() query: PayrollDashboardQueryDto) {
    return this.service.get(query);
  }
}
