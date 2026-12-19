import { Type } from 'class-transformer';
import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';

export class CreateEmployeeDto {
  // Personal Information

  @IsString()
  firstName!: string;

  @IsOptional()
  @IsString()
  lastName?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  placeOfBirth?: string | null;

  @IsOptional()
  @IsString()
  nationality?: string | null;

  @IsOptional()
  @IsString()
  markOfIdentification?: string | null;

  @IsOptional()
  @IsString()
  educationLevel?: string | null;

  @IsOptional()
  @IsString()
  dept?: string | null;

  @IsOptional()
  @IsString()
  photo?: string | null;

  // Employment

  @IsDateString()
  joiningDate!: string;

  @Type(() => Number)
  @IsNumber()
  designationId!: number;

  @Type(() => Number)
  @IsNumber()
  basicSalary!: number;
}
