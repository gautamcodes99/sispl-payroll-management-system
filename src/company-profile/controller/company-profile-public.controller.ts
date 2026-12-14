import { Controller, Get, Header, Param, ParseIntPipe, Req, UnauthorizedException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CompanyPublicContentService } from '../service/company-public-content.service';

import { Public } from '../../auth/decorators/public.decorator';
import { CompanyProfileService } from '../service/company-profile.service';
import { CompanyProfileGalleryService } from '../service/company-profile-gallery.service';

@Controller('company-profile')
export class CompanyProfilePublicController {
  constructor(
    private readonly companyProfileService: CompanyProfileService,
    private readonly companyProfileGalleryService: CompanyProfileGalleryService,
    private readonly companyPublicContentService: CompanyPublicContentService,
  ) {}

  @Public()
  @Get('public')
  @Header('Cache-Control', 'no-store')
  find() {
    return this.companyProfileService.findPublic();
  }

  @Public()
  @Get('public/gallery/:id')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  publicImage(@Param('id', ParseIntPipe) id: number) {
    return this.companyProfileGalleryService.getImageContent(id, 'public');
  }

  @Public()
  @Get('public/customer-logos/:id')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  publicLogo(@Param('id', ParseIntPipe) id: number) {
    return this.companyPublicContentService.image(id, true);
  }

  @Get('gallery/:id/content')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  privateImage(
    @Param('id', ParseIntPipe) id: number,
    @Req() request: { user?: { role: UserRole } },
  ) {
    if (!request.user) throw new UnauthorizedException();
    return this.companyProfileGalleryService.getImageContent(
      id, request.user.role === UserRole.SUPER_ADMIN ? 'admin' : 'authenticated',
    );
  }
}
