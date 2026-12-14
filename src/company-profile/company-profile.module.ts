import { Module } from '@nestjs/common';
import { CompanyPublicContentController } from './controller/company-public-content.controller';
import { CompanyPublicContentService } from './service/company-public-content.service';
import { CompanyPublicContentRepository } from './repository/company-public-content.repository';

import { PrismaModule } from '../prisma/prisma.module';
import { CompanyProfileController } from './controller/company-profile.controller';
import { CompanyProfilePublicController } from './controller/company-profile-public.controller';
import { CompanyProfileGalleryController } from './controller/company-profile-gallery.controller';
import { CompanyProfileGalleryRepository } from './repository/company-profile-gallery.repository';
import { CompanyProfileRepository } from './repository/company-profile.repository';
import { CompanyProfileGalleryService } from './service/company-profile-gallery.service';
import { CompanyProfileService } from './service/company-profile.service';

@Module({
  imports: [PrismaModule],
  controllers: [
    CompanyPublicContentController,
    CompanyProfileController,
    CompanyProfilePublicController,
    CompanyProfileGalleryController,
  ],
  providers: [
    CompanyPublicContentService,
    CompanyPublicContentRepository,
    CompanyProfileService,
    CompanyProfileRepository,
    CompanyProfileGalleryService,
    CompanyProfileGalleryRepository,
  ],
  exports: [
    CompanyProfileService,
    CompanyProfileRepository,
    CompanyProfileGalleryService,
    CompanyProfileGalleryRepository,
  ],
})
export class CompanyProfileModule {}
