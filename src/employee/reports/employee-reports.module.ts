import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma/prisma.module';

import { EmployeeReportsController } from './employee-reports.controller';
import { EmployeeReportsService } from './employee-reports.service';
import { EmployeeReportsRepository } from './repository/employee-reports.repository';

import { DesignationHistoryController } from './designation-history.controller';
import { DesignationHistoryService } from './designation-history.service';
import { DesignationHistoryRepository } from './repository/designation-history.repository';

import { FormIController } from './statutory/form-i.controller';
import { FormIService } from './statutory/form-i.service';
import { FormIRepository } from './statutory/form-i.repository';

@Module({
  imports: [PrismaModule],
  controllers: [EmployeeReportsController, DesignationHistoryController, FormIController],
  providers: [EmployeeReportsService, EmployeeReportsRepository, DesignationHistoryService, DesignationHistoryRepository, FormIService, FormIRepository],
})
export class EmployeeReportsModule {}
