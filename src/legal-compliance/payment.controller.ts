import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseIntPipe,
  Post,
  Query,
  BadRequestException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/authenticated-user.type';
import { MonthDto } from './compliance.dto';
import { ReviewPaymentDto } from './payment.dto';
import { PaymentService } from './payment.service';
@Controller('legal-compliance/payments')
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN_HR)
export class PaymentController {
  constructor(private readonly service: PaymentService) {}
  @Get()
  @Header('Cache-Control', 'private, no-store')
  async history(@Query() q: MonthDto) {
    return { success: true, data: await this.service.history(q.month) };
  }
  @Post('files/:id/verify')
  @Header('Cache-Control', 'private, no-store')
  async verify(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReviewPaymentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (id < 1 || id > 2147483647)
      throw new BadRequestException('Invalid file ID.');
    return { success: true, data: await this.service.verify(id, dto, user.id) };
  }
}
