import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/authenticated-user.type';
import { ComplianceService } from './compliance.service';
import {
  ChecklistDto,
  MonthDto,
  MonthlyDto,
  ScopeDto,
  SettingsDto,
} from './compliance.dto';

@Controller('legal-compliance')
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN_HR)
export class ComplianceController {
  constructor(private readonly service: ComplianceService) {}
  @Get('monthly')
  async monthly(@Query() q: MonthlyDto) {
    return { success: true, data: await this.service.monthly(q) };
  }
  @Get('calendar')
  async calendar(@Query() q: ScopeDto) {
    return { success: true, data: await this.service.calendar(q) };
  }
  @Get('settings')
  @Roles(UserRole.SUPER_ADMIN)
  async settings(@Query() q: MonthDto) {
    return { success: true, data: await this.service.settings(q.month) };
  }
  @Post('settings')
  @Roles(UserRole.SUPER_ADMIN)
  async saveSettings(
    @Body() body: SettingsDto,
    @CurrentUser() u: AuthenticatedUser,
  ) {
    return { success: true, data: await this.service.saveSettings(body, u.id) };
  }
  @Get('checklists/:siteId')
  @Roles(UserRole.SUPER_ADMIN)
  async checklist(
    @Param('siteId', ParseIntPipe) siteId: number,
    @Query() q: MonthDto,
  ) {
    return {
      success: true,
      data: await this.service.checklist(siteId, q.month),
    };
  }
  @Post('checklists/:siteId')
  @Roles(UserRole.SUPER_ADMIN)
  async saveChecklist(
    @Param('siteId', ParseIntPipe) siteId: number,
    @Body() body: ChecklistDto,
    @CurrentUser() u: AuthenticatedUser,
  ) {
    return {
      success: true,
      data: await this.service.saveChecklist(siteId, body, u.id),
    };
  }
}
