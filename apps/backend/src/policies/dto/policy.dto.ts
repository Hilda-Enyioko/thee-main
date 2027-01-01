import { Type } from 'class-transformer';
import {
  IsDefined,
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
  ValidateNested,
} from 'class-validator';
import { KeyMode, PolicyStatus } from '../../generated/prisma/enums';

export class AssetDto {
  @IsOptional() @Matches(/^\d{15}$/) imei?: string;
  @IsOptional() @Matches(/^[A-Za-z0-9-]{5,40}$/) serialNumber?: string;
  @IsOptional() @Matches(/^[A-Za-z0-9 -]{5,15}$/) registrationNumber?: string;
  @IsOptional()
  @Matches(/^[A-HJ-NPR-Za-hj-npr-z0-9]{17}$/)
  chassisNumber?: string;
  @IsString() @MinLength(1) @MaxLength(60) make!: string;
  @IsString() @MinLength(1) @MaxLength(60) model!: string;
}
export class CreatePolicyDto {
  @IsUUID() quoteId!: string;
  @IsDefined() @ValidateNested() @Type(() => AssetDto) asset!: AssetDto;
}
export class PolicyListQueryDto {
  @IsOptional() @IsEnum(PolicyStatus) status?: PolicyStatus;
  @IsOptional() @IsEnum(KeyMode) mode?: KeyMode; // dashboard users only
  @IsOptional() @IsUUID() cursor?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit = 20;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(100) search?: string;
}
