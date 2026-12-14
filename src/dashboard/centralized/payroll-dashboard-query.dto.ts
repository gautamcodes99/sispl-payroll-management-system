import { Type } from 'class-transformer';
import { IsInt, IsOptional, Matches, Max, Min } from 'class-validator';

export class PayrollDashboardQueryDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  month!: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647)
  siteId?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647)
  designationId?: number;
}
