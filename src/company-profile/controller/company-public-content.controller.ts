import { Body, Controller, Delete, FileTypeValidator, Get, Header, HttpStatus, MaxFileSizeValidator, Param, ParseFilePipe, ParseIntPipe, Patch, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UserRole } from '@prisma/client';
import { Roles } from '../../auth/decorators/roles.decorator';
import { CompanyContentPublicationDto, SaveCompanyAnnouncementDto, UploadCompanyCustomerLogoDto } from '../dto/company-public-content.dto';
import { CompanyPublicContentService, MAX_COMPANY_LOGO_SIZE } from '../service/company-public-content.service';
import type { CompanyLogoFile } from '../service/company-public-content.service';

@Controller('company-profile/content')
@Roles(UserRole.SUPER_ADMIN)
export class CompanyPublicContentController {
  constructor(private readonly service: CompanyPublicContentService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list() { return this.service.list(); }

  @Post('announcements')
  create(@Body() dto: SaveCompanyAnnouncementDto) { return this.service.createAnnouncement(dto); }

  @Patch('announcements/:id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: SaveCompanyAnnouncementDto) { return this.service.updateAnnouncement(id, dto); }

  @Patch('announcements/:id/publication')
  publish(@Param('id', ParseIntPipe) id: number, @Body() dto: CompanyContentPublicationDto) { return this.service.publishAnnouncement(id, dto.isPublished); }

  @Delete('announcements/:id')
  remove(@Param('id', ParseIntPipe) id: number) { return this.service.deleteAnnouncement(id); }

  @Post('logos')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_COMPANY_LOGO_SIZE, files: 1, fields: 1, fieldSize: 1024 } }))
  upload(
    @UploadedFile(new ParseFilePipe({ validators: [new MaxFileSizeValidator({ maxSize: MAX_COMPANY_LOGO_SIZE + 1 }), new FileTypeValidator({ fileType: /^image\/(jpeg|png|webp)$/ })], errorHttpStatusCode: HttpStatus.BAD_REQUEST })) file: CompanyLogoFile,
    @Body() dto: UploadCompanyCustomerLogoDto,
  ) { return this.service.uploadLogo(file, dto); }

  @Patch('logos/:id/publication')
  publishLogo(@Param('id', ParseIntPipe) id: number, @Body() dto: CompanyContentPublicationDto) { return this.service.publishLogo(id, dto.isPublished); }

  @Get('logos/:id/content')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  logo(@Param('id', ParseIntPipe) id: number) { return this.service.image(id, false); }

  @Delete('logos/:id')
  removeLogo(@Param('id', ParseIntPipe) id: number) { return this.service.deleteLogo(id); }
}
