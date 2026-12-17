import { Type } from 'class-transformer';
import {
  IsInt,
  IsString,
  IsIn,
  Matches,
  Max,
  Min,
  IsOptional,
} from 'class-validator';

const month = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/;
const day = /^[1-9]\d{3}-\d{2}-\d{2}$/;
export class InvoiceDto {
  @IsInt() @Min(1) @Max(2147483647) siteId!: number;
  @IsString() invoiceNumber!: string;
  @Matches(month) billingMonth!: string;
  @Matches(day) invoiceDate!: string;
  @IsInt() @Min(1) @Max(2147483647) descriptionId!: number;
  @IsOptional() @IsString() remarks?: string | null;
  // Decimal string keeps paise exact across JSON and Excel exports.
  @Matches(/^\d{1,16}(\.\d{1,2})?$/) taxableAmount!: string;
}
export class EditInvoiceDto extends InvoiceDto {
  @IsString() expectedUpdatedAt!: string;
}
export class CancelInvoiceDto {
  @IsString() expectedUpdatedAt!: string;
  @IsOptional() @IsString() reason?: string | null;
}
export class ReceiptDto {
  @IsString() expectedUpdatedAt!: string;
  @Matches(day) receivedDate!: string;
  @IsOptional() @IsString() utr?: string | null;
  @IsOptional() @IsString() remarks?: string | null;
}
export class InvoiceFilterDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  siteId?: number;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  descriptionId?: number;
  @IsOptional() @Matches(month) billingMonth?: string;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(999)
  @Max(9999)
  financialYearStart?: number;
  @IsOptional() @IsIn(['PENDING', 'RECEIVED', 'CANCELLED']) status?:
    'PENDING' | 'RECEIVED' | 'CANCELLED';
}
