import {
  IsString,
  MaxLength,
  Matches,
  Equals,
  IsBoolean,
} from 'class-validator';
export class ReviewPaymentDto {
  @Matches(/^[a-zA-Z0-9][A-Za-z0-9./_-]{2,79}$/) challanNumber!: string;
  @Matches(/^[a-zA-Z0-9][A-Za-z0-9./_-]{2,79}$/) bankReference!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) paidOn!: string;
  @Matches(/^(0|[1-9]\d{0,11})(\.\d{1,2})?$/) amount!: string;
  @IsBoolean() isPartial!: boolean;
  @Equals(true) verifiedCompanyPeriodAndPayment!: boolean;
  @IsString() @Matches(/\S/) @MaxLength(1000) remarks!: string;
}
