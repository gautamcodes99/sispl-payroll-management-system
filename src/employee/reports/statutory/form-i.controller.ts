import { Controller, Get, Query } from '@nestjs/common';
import { FormIQueryDto } from './form-i-query.dto';
import { FormIService } from './form-i.service';

@Controller('statutory-forms')
export class FormIController {
  constructor(private readonly service: FormIService) {}
  @Get('form-i')
  getReport(@Query() query: FormIQueryDto) { return this.service.getReport(query); }
}
