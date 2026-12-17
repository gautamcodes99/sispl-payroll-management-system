import {
  IsBoolean,
  IsInt,
  IsString,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

export class CreateDescriptionDto {
  @IsString() name!: string;
}
export class EditDescriptionDto {
  @ValidateIf((_, v) => v !== undefined) @IsString() name?: string;
  @ValidateIf((_, v) => v !== undefined) @IsBoolean() isActive?: boolean;
}
export class BillingSettingDto {
  @IsBoolean() remindersEnabled!: boolean;
  @ValidateIf((_, v) => v != null)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  reminderDays?: number | null;
}
