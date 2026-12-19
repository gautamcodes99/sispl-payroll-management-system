import { Type } from 'class-transformer';
import { IsInt, Matches, Min } from 'class-validator';

export class FormIQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  siteId!: number;

  @Matches(/^(?:19\d{2}|20\d{2}|2100)-(?:0[1-9]|1[0-2])-01$/)
  fromMonth!: string;

  @Matches(/^(?:19\d{2}|20\d{2}|2100)-(?:0[1-9]|1[0-2])-01$/)
  toMonth!: string;
}
