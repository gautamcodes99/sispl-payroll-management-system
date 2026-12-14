import { IsBoolean, IsString, Matches, MaxLength } from 'class-validator';

export class SaveCompanyAnnouncementDto {
  @IsString()
  @MaxLength(150)
  title!: string;

  @IsString()
  @MaxLength(1000)
  message!: string;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  displayFrom!: string;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  displayTo!: string;
}

export class CompanyContentPublicationDto {
  @IsBoolean()
  isPublished!: boolean;
}

export class UploadCompanyCustomerLogoDto {
  @IsString()
  @MaxLength(250)
  customerName!: string;
}
