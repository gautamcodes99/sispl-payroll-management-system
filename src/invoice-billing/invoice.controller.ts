import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/authenticated-user.type';
import {
  CancelInvoiceDto,
  EditInvoiceDto,
  InvoiceDto,
  InvoiceFilterDto,
  ReceiptDto,
} from './invoice.dto';
import { InvoiceService } from './invoice.service';

@Controller('invoice-billing/invoices')
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN_HR)
export class InvoiceController {
  constructor(private readonly service: InvoiceService) {}
  @Get() async list(@Query() q: InvoiceFilterDto) {
    return { success: true, data: await this.service.list(q) };
  }
  @Get(':id') async one(@Param('id', ParseIntPipe) id: number) {
    return { success: true, data: await this.service.one(id) };
  }
  @Post() async create(
    @Body() body: InvoiceDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return { success: true, data: await this.service.create(body, user) };
  }
  @Put(':id') async edit(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: EditInvoiceDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return { success: true, data: await this.service.edit(id, body, user) };
  }
  @Post(':id/cancel') async cancel(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: CancelInvoiceDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return { success: true, data: await this.service.cancel(id, body, user) };
  }
  @Post(':id/payment') async receive(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: ReceiptDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      success: true,
      data: await this.service.receipt(id, body, user, false),
    };
  }
  @Roles(UserRole.SUPER_ADMIN)
  @Put(':id/payment')
  async correct(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: ReceiptDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      success: true,
      data: await this.service.receipt(id, body, user, true),
    };
  }
}
