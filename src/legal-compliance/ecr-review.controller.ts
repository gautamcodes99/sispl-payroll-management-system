import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { Equals, IsString, Matches } from 'class-validator';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../auth/authenticated-user.type';
import { EcrReviewService } from './ecr-review.service';

class ConfirmEcrDto {
  @Equals(true) reviewed!: boolean;
  @IsString() @Matches(/^[a-f0-9]{64}$/) version!: string;
}
function valid(n: number) {
  if (n < 1 || n > 2147483647) throw new BadRequestException('Invalid ID.');
  return n;
}
@Controller('legal-compliance/ecr-review')
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN_HR)
export class EcrReviewController {
  constructor(private readonly service: EcrReviewService) {}
  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  async view(@Param('id', ParseIntPipe) id: number) {
    return { success: true, data: await this.service.view(valid(id)) };
  }
  @Post(':id/files/:fileId/confirm')
  @Header('Cache-Control', 'private, no-store')
  async confirm(
    @Param('id', ParseIntPipe) id: number,
    @Param('fileId', ParseIntPipe) fileId: number,
    @Body() body: ConfirmEcrDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (
      body.reviewed !== true ||
      Object.keys(body).some((k) => !['version', 'reviewed'].includes(k))
    )
      throw new BadRequestException('Confirm the displayed extraction only.');
    return {
      success: true,
      data: await this.service.confirm(
        valid(id),
        valid(fileId),
        body.version,
        user.id,
      ),
    };
  }
}
