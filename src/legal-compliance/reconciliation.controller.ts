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
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../auth/authenticated-user.type';
import { ReconciliationService } from './reconciliation.service';
class ReviewDto {
  @IsArray()
  @ArrayUnique()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(2147483647, { each: true })
  itemIds!: number[];
  @IsString() @MaxLength(1000) remarks!: string;
}
function valid(id: number) {
  if (id < 1 || id > 2147483647) throw new BadRequestException('Invalid ID.');
  return id;
}
@Controller('legal-compliance/reconciliations')
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN_HR)
export class ReconciliationController {
  constructor(private readonly service: ReconciliationService) {}
  @Post('documents/:id')
  @Header('Cache-Control', 'private, no-store')
  async run(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return { success: true, data: await this.service.run(valid(id), user.id) };
  }
  @Get('documents/:id')
  @Header('Cache-Control', 'private, no-store')
  async history(@Param('id', ParseIntPipe) id: number) {
    return { success: true, data: await this.service.history(valid(id)) };
  }
  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  async detail(@Param('id', ParseIntPipe) id: number) {
    return { success: true, data: await this.service.detail(valid(id)) };
  }
  @Post(':id/accept')
  async accept(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: ReviewDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      success: true,
      data: await this.service.accept(
        valid(id),
        body.itemIds,
        body.remarks,
        user.id,
      ),
    };
  }
}
