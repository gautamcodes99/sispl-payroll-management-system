import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';

const PAYROLL_MONTH = /^(?:19\d{2}|20\d{2}|2100)-(?:0[1-9]|1[0-2])-01$/;

export class DesignationHistoryQueryDto {
  @Matches(PAYROLL_MONTH, { message: 'From Month must be in YYYY-MM-01 format.' })
  fromMonth!: string;

  @Matches(PAYROLL_MONTH, { message: 'To Month must be in YYYY-MM-01 format.' })
  toMonth!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  siteId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;
}
