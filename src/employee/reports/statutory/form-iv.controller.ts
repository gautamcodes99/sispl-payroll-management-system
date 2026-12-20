import { Controller, Get, Query } from '@nestjs/common';
import { FormIvQueryDto } from './form-iv-query.dto';
import { FormIvService } from './form-iv.service';

@Controller('statutory-forms')
export class FormIvController {
  constructor(private readonly service: FormIvService) {}
  @Get('form-iv')
  getReport(@Query() query: FormIvQueryDto) { return this.service.getReport(query); }
}
