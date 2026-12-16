import {
  BadRequestException,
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
import { IsIn, ValidateIf, Matches } from 'class-validator';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/authenticated-user.type';
import { Roles } from '../auth/decorators/roles.decorator';
import { ScopeDto, MonthDto } from './compliance.dto';
import { ComplianceDashboardService } from './compliance-dashboard.service';
class DashboardDto extends ScopeDto {
  @ValidateIf((_, v) => v !== undefined)
  @Matches(/^\d{4}-\d{4}$/)
  financialYear?: string;

  @ValidateIf((_, v) => v !== undefined)
  @IsIn(['SALARY', 'EPF', 'ESIC', 'PTAX', 'GST', 'MLWF'])
  category?: string;
}
@Controller('dashboard')
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN_HR)
export class ComplianceDashboardController {
  constructor(private readonly service: ComplianceDashboardService) {}
  @Get('legal-compliance')
  @Header('Cache-Control', 'private, no-store')
  async get(@Query() q: DashboardDto) {
    return { success: true, data: await this.service.get(q) };
  }
}
@Controller('legal-compliance/notifications')
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN_HR)
export class ComplianceNotificationController {
  constructor(private readonly service: ComplianceDashboardService) {}
  @Get()
  @Header('Cache-Control', 'private, no-store')
  async list(@CurrentUser() u: AuthenticatedUser) {
    return { success: true, data: await this.service.notifications(u.id) };
  }
  @Post('refresh')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  async refresh(@CurrentUser() u: AuthenticatedUser, @Query() q: MonthDto) {
    return { success: true, data: await this.service.refresh(u.id, q.month) };
  }
  @Patch('read-all')
  async readAll(@CurrentUser() u: AuthenticatedUser) {
    return { success: true, data: await this.service.mark(u.id) };
  }
  @Patch(':id/read')
  async read(
    @CurrentUser() u: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    if (id < 1 || id > 2147483647)
      throw new BadRequestException('Invalid notification ID.');
    return { success: true, data: await this.service.mark(u.id, id) };
  }
}
