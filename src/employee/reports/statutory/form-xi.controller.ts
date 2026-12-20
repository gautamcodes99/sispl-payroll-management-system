import { Controller, Get, Query } from '@nestjs/common';
import { FormXiQueryDto } from './form-xi-query.dto';
import { FormXiService } from './form-xi.service';

@Controller('statutory-forms')
export class FormXiController {
  constructor(private readonly service: FormXiService) {}
  @Get('form-xi')
  getReport(@Query() query: FormXiQueryDto) { return this.service.getReport(query); }
}
