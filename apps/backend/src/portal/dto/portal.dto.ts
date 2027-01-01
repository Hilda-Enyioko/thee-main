import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { NormalizedEmail } from '../../common/dto/normalized-email.decorator';
import { SupportStatus } from '../../generated/prisma/enums';

export class OtpRequestDto {
  @NormalizedEmail() email!: string;
}
export class OtpVerifyDto extends OtpRequestDto {
  @Matches(/^\d{6}$/) code!: string;
}
export class PageDto {
  @IsOptional() @IsUUID() cursor?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit = 20;
}
export class CreateSupportDto {
  @IsString() @MinLength(3) @MaxLength(120) subject!: string;
  @IsString() @MinLength(10) @MaxLength(2000) message!: string;
  @IsOptional() @IsUUID() policyId?: string;
}
export class SupportQueryDto extends PageDto {
  @IsOptional() @IsEnum(SupportStatus) status?: SupportStatus;
}
export class ResolveSupportDto {
  @IsString() @MinLength(5) @MaxLength(2000) response!: string;
}
