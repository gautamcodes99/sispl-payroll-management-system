import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsString, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';

export const IX_FILE_LIMIT = 10 * 1024 * 1024;
export const IX_ROW_LIMIT = 50000;
export const IX_SHIFTS = ['', '1st', '2nd', '3rd', 'General', 'Out of Shift'];
export const IX_STATUSES = ['P', 'HD', 'SP', 'A', 'WO', 'PH'];

export class IxSavedRecordDto {
  @IsInt() @Min(1) @Max(2147483647) employeeId!: number;
  @IsInt() @Min(1) @Max(31) day!: number;
  @IsIn(IX_SHIFTS) shift!: string;
  @IsIn(IX_STATUSES) status!: string;
  @IsString() @MaxLength(20) inTime!: string;
  @IsString() @MaxLength(20) outTime!: string;
  @ValidateIf((_, value) => value !== null)
  @IsInt() @Min(0) @Max(5999999) manMinutes!: number | null;
  @IsInt() @Min(0) @Max(5999999) otMinutes!: number;
}
export class IxSavePayloadDto {
  @IsInt() @Min(0) @Max(2147483646) expectedVersion!: number;
  @IsInt() @Min(1) @Max(2147483647) payrollRunId!: number;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(IX_ROW_LIMIT)
  @ValidateNested({each:true}) @Type(() => IxSavedRecordDto)
  records!: IxSavedRecordDto[];
}
export class IxMultipartDto {
  @IsString() @MaxLength(16 * 1024 * 1024) data!: string;
}
export type IxOriginalFile = {originalname:string;buffer:Buffer;size:number};
