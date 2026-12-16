import { BadRequestException } from '@nestjs/common';
import { Transform, plainToInstance } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsObject,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { ComplianceDocumentType, ComplianceFileKind } from '@prisma/client';
import { MonthDto } from './compliance.dto';

export const maxFiles = 10;
export const maxBytes = 10 * 1024 * 1024;
export type PdfInput = {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
};
export class UploadItemDto extends MonthDto {
  @IsEnum(ComplianceDocumentType) type!: ComplianceDocumentType;
  @IsEnum(ComplianceFileKind) kind!: ComplianceFileKind;
  @ValidateIf((_, v) => v !== undefined)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  siteId?: number;
  @ValidateIf((_, v) => v !== undefined)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  replacesId?: number;
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(1000)
  remarks?: string;
  @Matches(/^\d{13}\.[0-9a-f]{64}$/) token!: string;
}
export class ConfirmDocumentsDto {
  @Transform(({ value }) => {
    try {
      if (typeof value !== 'string') throw new Error();
      const rows = JSON.parse(value);
      if (
        !Array.isArray(rows) ||
        rows.length > maxFiles ||
        rows.some((r) => !r || typeof r !== 'object' || Array.isArray(r))
      )
        throw new Error();
      return rows.map((r) => plainToInstance(UploadItemDto, r));
    } catch {
      throw new BadRequestException('Expected a JSON array of upload items.');
    }
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(maxFiles)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  items!: UploadItemDto[];
}
