import { Controller, Get, Query } from '@nestjs/common';
import { DesignationHistoryQueryDto } from './dto/designation-history-query.dto';
import { DesignationHistoryService } from './designation-history.service';

@Controller('employee-reports')
export class DesignationHistoryController {
  constructor(private readonly service: DesignationHistoryService) {}

  @Get('designation-history')
  getReport(@Query() query: DesignationHistoryQueryDto) {
    return this.service.getReport(query);
  }
}
