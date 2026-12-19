import { Type } from 'class-transformer';
import { IsDateString, IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class UpdateEmployeeEmploymentDto {
  @IsOptional()
  @IsString()
  dept?: string | null;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  designationId!: number;

  @IsDateString()
  joiningDate!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  basicSalary!: number;
}
