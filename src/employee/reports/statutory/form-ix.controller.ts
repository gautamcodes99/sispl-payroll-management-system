import { Controller, Get, Query } from '@nestjs/common';
import { FormIxQueryDto } from './form-ix-query.dto';
import { FormIxService } from './form-ix.service';

@Controller('statutory-forms')
export class FormIxController {
  constructor(private readonly service: FormIxService) {}
  @Get('form-ix')
  getReport(@Query() query: FormIxQueryDto) { return this.service.getReport(query); }
}
