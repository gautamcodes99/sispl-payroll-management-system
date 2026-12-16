import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/authenticated-user.type';
import { ConfirmDocumentsDto, maxBytes, maxFiles } from './document.dto';
import type { PdfInput } from './document.dto';
import { DocumentService } from './document.service';
const PDFs = FilesInterceptor('files', maxFiles, {
  limits: {
    fileSize: maxBytes,
    files: maxFiles,
    fields: 1,
    fieldSize: 65536,
    parts: maxFiles + 2,
  },
});
function validId(id: number) {
  if (id < 1 || id > 2147483647) throw new BadRequestException('Invalid ID.');
  return id;
}
@Controller('legal-compliance/documents')
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN_HR)
export class DocumentController {
  constructor(private readonly service: DocumentService) {}
  @Post('preview')
  @HttpCode(200)
  @UseInterceptors(PDFs)
  @Header('Cache-Control', 'private, no-store')
  async preview(
    @UploadedFiles() files: PdfInput[],
    @CurrentUser() u: AuthenticatedUser,
  ) {
    return { success: true, data: await this.service.preview(files, u.id) };
  }
  @Post('confirm')
  @UseInterceptors(PDFs)
  async confirm(
    @UploadedFiles() files: PdfInput[],
    @Body() dto: ConfirmDocumentsDto,
    @CurrentUser() u: AuthenticatedUser,
  ) {
    return {
      success: true,
      data: await this.service.confirm(files, dto.items, u.id),
    };
  }
  @Get(':id/history')
  @Header('Cache-Control', 'private, no-store')
  async history(@Param('id', ParseIntPipe) id: number) {
    return { success: true, data: await this.service.history(validId(id)) };
  }
  @Get('files/:id/download')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async download(@Param('id', ParseIntPipe) id: number) {
    const bytes = await this.service.download(validId(id));
    return new StreamableFile(bytes, {
      type: 'application/pdf',
      length: bytes.length,
      disposition: 'attachment; filename="compliance-' + id + '.pdf"',
    });
  }
}
