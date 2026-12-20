import { Type } from 'class-transformer';
import { IsInt, Matches, Min } from 'class-validator';

export const FORM_IV_MONTH_PATTERN = /^(?:19\d{2}|20\d{2}|2100)-(?:0[1-9]|1[0-2])-01$/;

export class FormIvQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  siteId!: number;

  @Matches(FORM_IV_MONTH_PATTERN)
  month!: string;
}
