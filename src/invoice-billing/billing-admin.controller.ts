import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/authenticated-user.type';
import { BillingAdminService } from './billing-admin.service';
import {
  BillingSettingDto,
  CreateDescriptionDto,
  EditDescriptionDto,
} from './billing-admin.dto';

@Controller('invoice-billing')
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN_HR)
export class BillingAdminController {
  constructor(private readonly service: BillingAdminService) {}
  @Get('descriptions')
  async list() {
    return { success: true, data: await this.service.list() };
  }
  @Post('descriptions')
  async create(@Body() body: CreateDescriptionDto) {
    return { success: true, data: await this.service.create(body.name) };
  }
  @Patch('descriptions/:id')
  async edit(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: EditDescriptionDto,
  ) {
    return { success: true, data: await this.service.edit(id, body) };
  }
  @Get('settings')
  @Roles(UserRole.SUPER_ADMIN)
  async settings() {
    return { success: true, data: await this.service.settings() };
  }
  @Put('settings')
  @Roles(UserRole.SUPER_ADMIN)
  async save(
    @Body() body: BillingSettingDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return { success: true, data: await this.service.save(body, user.id) };
  }
}
