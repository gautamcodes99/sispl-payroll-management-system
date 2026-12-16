import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsObject,
  Matches,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
  IsIn,
} from 'class-validator';
import { ComplianceRequirement, ComplianceDocumentType } from '@prisma/client';

export const documentTypes = Object.values(ComplianceDocumentType);
export const siteTypes: ComplianceDocumentType[] = [
  'SALARY_PAYMENT_PROOF',
  'EPF_ECR',
  'ESIC_ECR',
];
const monthPattern = /^(?:19|20|21)\d{2}-(?:0[1-9]|1[0-2])$/;
export class MonthDto {
  @Matches(monthPattern) month!: string;
}
export class ScopeDto extends MonthDto {
  @ValidateIf((_, v) => v !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  siteId?: number;
}
export class DeadlinesDto {
  @IsInt() @Min(1) @Max(31) salary!: number;
  @IsInt() @Min(1) @Max(31) epf!: number;
  @IsInt() @Min(1) @Max(31) esic!: number;
  @IsInt() @Min(1) @Max(31) ptax!: number;
  @IsInt() @Min(1) @Max(31) mlwf!: number;
  @IsInt() @Min(1) @Max(31) gst!: number;
  @IsInt() @Min(1) @Max(31) gstr1!: number;
  @ValidateIf((_, v) => v !== 'LAST') @IsInt() @Min(1) @Max(31) gstr3b!:
    number | 'LAST';
  @IsInt() @Min(0) @Max(31) reminderDays!: number;
}
export class SettingsDto extends MonthDto {
  @IsObject()
  @ValidateNested()
  @Type(() => DeadlinesDto)
  deadlines!: DeadlinesDto;
}
export class ItemDto {
  @Matches(/^(?:[A-Z][A-Z0-9_]{1,63}|REPORT:[A-Z][A-Z0-9_]{1,63})$/)
  itemCode!: string;
  @IsEnum(ComplianceRequirement) requirement!: ComplianceRequirement;
}
export class ChecklistDto extends MonthDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(150)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ItemDto)
  items!: ItemDto[];
}
export const filters = [
  'PENDING',
  'DUE_SOON',
  'DUE_TODAY',
  'OVERDUE',
  'COMPLETED',
  'COMPLETED_WITH_REMARKS',
  'REVIEW_REQUIRED',
  'NOT_APPLICABLE',
];
export class MonthlyDto extends ScopeDto {
  @ValidateIf((_, v) => v !== undefined) @IsIn(filters) status?: string;
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(['SALARY', 'EPF', 'ESIC', 'GST', 'PTAX', 'MLWF'])
  category?: string;
}
