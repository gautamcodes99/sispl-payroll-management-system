import {
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/authenticated-user.type';
import { InvoiceFilterDto } from './invoice.dto';
import { BillingDashboardService } from './billing-dashboard.service';

@Controller('dashboard')
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN_HR)
export class BillingDashboardController {
  constructor(private readonly service: BillingDashboardService) {}
  @Get('invoice-billing')
  @Header('Cache-Control', 'private, no-store')
  async get(@Query() query: InvoiceFilterDto) {
    return { success: true, data: await this.service.get(query) };
  }
}
@Controller('invoice-billing/notifications')
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN_HR)
export class BillingNotificationController {
  constructor(private readonly service: BillingDashboardService) {}
  @Get()
  @Header('Cache-Control', 'private, no-store')
  async list(@CurrentUser() u: AuthenticatedUser) {
    return { success: true, data: await this.service.inbox(u.id) };
  }
  @Post('refresh')
  @HttpCode(200)
  async refresh(@CurrentUser() u: AuthenticatedUser) {
    return { success: true, data: await this.service.inbox(u.id, true) };
  }
  @Patch('read-all')
  async all(@CurrentUser() u: AuthenticatedUser) {
    return { success: true, data: await this.service.mark(u.id) };
  }
  @Patch(':id/read')
  async read(
    @CurrentUser() u: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return { success: true, data: await this.service.mark(u.id, id) };
  }
}
