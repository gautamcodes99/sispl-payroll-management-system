import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { DashboardController } from './dashboard.controller';
import { DashboardRepository } from './dashboard.repository';
import { DashboardService } from './dashboard.service';
import { AttendanceDashboardController } from './centralized/attendance-dashboard.controller';
import { AttendanceDashboardRepository } from './centralized/attendance-dashboard.repository';
import { AttendanceDashboardService } from './centralized/attendance-dashboard.service';

import { PayrollDashboardController } from './centralized/payroll-dashboard.controller';
import { PayrollDashboardRepository } from './centralized/payroll-dashboard.repository';
import { PayrollDashboardService } from './centralized/payroll-dashboard.service';
import { ComplianceReportsService } from '../payroll/reports/compliance/compliance-reports.service';
import { ComplianceReportsRepository } from '../payroll/reports/compliance/repository/compliance-reports.repository';

import { ManagementDashboardController } from './centralized/management-dashboard.controller';
import { ManagementDashboardService } from './centralized/management-dashboard.service';

@Module({
  imports: [PrismaModule],

  controllers: [DashboardController, AttendanceDashboardController, PayrollDashboardController, ManagementDashboardController],

  providers: [DashboardService, DashboardRepository, AttendanceDashboardService, AttendanceDashboardRepository, PayrollDashboardService, PayrollDashboardRepository, ComplianceReportsService, ComplianceReportsRepository, ManagementDashboardService],
})
export class DashboardModule {}
