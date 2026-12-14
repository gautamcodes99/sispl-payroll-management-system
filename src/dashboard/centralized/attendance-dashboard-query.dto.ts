import { Type } from 'class-transformer';
import { IsInt, IsOptional, Matches, Max, Min } from 'class-validator';

export class AttendanceDashboardQueryDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  month!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fromDate!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  toDate!: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647)
  siteId?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647)
  workTypeId?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647)
  departmentId?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647)
  designationId?: number;
}
