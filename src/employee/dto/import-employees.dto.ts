import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class ImportEmployeeRowDto {
  @Type(() => Number)
  @IsNumber()
  rowNumber!: number;

  @IsString()
  firstName!: string;

  @IsOptional()
  @IsString()
  lastName?: string;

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
  fatherName?: string;

  @IsOptional()
  @IsIn(['MARRIED', 'UNMARRIED'])
  maritalStatus?: 'MARRIED' | 'UNMARRIED';

  @IsOptional()
  @IsString()
  husbandName?: string;

  @IsOptional()
  @IsString()
  wifeName?: string | null;

  @IsOptional()
  @IsString()
  dateOfBirth?: string;

  @IsOptional()
  @IsString()
  gender?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsString()
  joiningDate!: string;

  @IsString()
  designation!: string;

  @Type(() => Number)
  @IsNumber()
  basicSalary!: number;

  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE', 'RESIGNED', 'TERMINATED'])
  status?: 'ACTIVE' | 'INACTIVE' | 'RESIGNED' | 'TERMINATED';

  @IsOptional()
  @IsString()
  leftReason?: string;

  @IsOptional()
  @IsString()
  leftDate?: string;

  @IsOptional()
  @IsString()
  presentAddress?: string;

  @IsOptional()
  @IsString()
  permanentAddress?: string;

  @IsOptional()
  @IsString()
  bankName?: string;

  @IsOptional()
  @IsString()
  bankBranch?: string;

  @IsOptional()
  @IsString()
  accountHolderName?: string;

  @IsOptional()
  @IsString()
  accountNumber?: string;

  @IsOptional()
  @IsString()
  ifscCode?: string;

  @IsOptional()
  @IsString()
  aadhaarNumber?: string;

  @IsOptional()
  @IsString()
  panNumber?: string;

  @IsOptional()
  @IsString()
  uanNumber?: string;

  @IsOptional()
  @IsString()
  esicNumber?: string;

  @IsOptional()
  @IsString()
  nomineeName?: string;

  @IsOptional()
  @IsString()
  nomineeRelationship?: string;

  @IsOptional()
  @IsString()
  nomineeMobile?: string;
}

export class ImportEmployeesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10000)
  @ValidateNested({ each: true })
  @Type(() => ImportEmployeeRowDto)
  employees!: ImportEmployeeRowDto[];
}
