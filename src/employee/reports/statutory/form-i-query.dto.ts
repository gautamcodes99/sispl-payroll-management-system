import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Matches, Min } from 'class-validator';

export const FORM_I_EMPLOYEE_TYPES = ['NEW_JOINED', 'WORKING'] as const;
export type FormIEmployeeType = typeof FORM_I_EMPLOYEE_TYPES[number];

export class FormIQueryDto {
  @IsOptional()
  @IsIn(FORM_I_EMPLOYEE_TYPES)
  employeeType?: FormIEmployeeType;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  siteId!: number;

  @Matches(/^(?:19\d{2}|20\d{2}|2100)-(?:0[1-9]|1[0-2])-01$/)
  fromMonth!: string;

  @Matches(/^(?:19\d{2}|20\d{2}|2100)-(?:0[1-9]|1[0-2])-01$/)
  toMonth!: string;
}
