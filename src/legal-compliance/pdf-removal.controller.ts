import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Equals, IsInt, Min, Max, IsString, Matches } from 'class-validator';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/authenticated-user.type';
import { Roles } from '../auth/decorators/roles.decorator';
import { ScopeDto } from './compliance.dto';
import { PdfRemovalService } from './pdf-removal.service';

class RemoveDto {
  @Equals(true) confirmed!: boolean;
  @IsInt() @Min(1) @Max(2147483647) version!: number;
}
class ArchivedDto extends RemoveDto {
  @IsInt() @Min(1) @Max(2147483647) archiveId!: number;
}
class PurgeDto extends ArchivedDto {
  @IsString() @Matches(/^DELETE$/) phrase!: string;
}
function valid(id: number) {
  if (id < 1 || id > 2147483647)
    throw new BadRequestException('Invalid PDF ID.');
  return id;
}
@Controller('legal-compliance/deleted-pdfs')
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN_HR)
export class PdfRemovalController {
  constructor(private readonly service: PdfRemovalService) {}
  @Get()
  @Header('Cache-Control', 'private, no-store')
  async list(@Query() scope: ScopeDto, @CurrentUser() u: AuthenticatedUser) {
    return { success: true, data: await this.service.list(scope, u.id) };
  }
  @Post(':id/archive')
  async archive(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RemoveDto,
    @CurrentUser() u: AuthenticatedUser,
  ) {
    return {
      success: true,
      data: await this.service.change(valid(id), u.id, 'archive', dto),
    };
  }
  @Post(':id/restore')
  async restore(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ArchivedDto,
    @CurrentUser() u: AuthenticatedUser,
  ) {
    return {
      success: true,
      data: await this.service.change(valid(id), u.id, 'restore', dto),
    };
  }
  @Post(':id/purge')
  @Roles(UserRole.SUPER_ADMIN)
  async purge(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PurgeDto,
    @CurrentUser() u: AuthenticatedUser,
  ) {
    return {
      success: true,
      data: await this.service.change(valid(id), u.id, 'purge', dto),
    };
  }
}
