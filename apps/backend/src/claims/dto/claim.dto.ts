import { Type } from 'class-transformer';
import {
  Equals,
  IsBoolean,
  IsDateString,
  IsDefined,
  IsEmail,
  IsEnum,
  IsIn,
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
import { IsMoney } from '../../common/dto/money';
import { ClaimStatus, KeyMode } from '../../generated/prisma/enums';

export class PayoutDto {
  @IsString() @MinLength(2) @MaxLength(100) bankName!: string;
  @Matches(/^\d{10}$/) accountNumber!: string;
  @IsString() @MinLength(2) @MaxLength(120) accountName!: string;
}

export class FileClaimDto {
  @IsUUID() policyId!: string;
  @IsDateString() incidentAt!: string;
  @IsString() @MinLength(20) @MaxLength(2000) description!: string;
  @IsDefined() @ValidateNested() @Type(() => PayoutDto) payout!: PayoutDto;
  @IsOptional() @IsMoney() repairEstimate?: string;
}

export class AddDocumentDto {
  @IsString() @MaxLength(200) item!: string;
  @IsString() @MaxLength(300) publicId!: string;
}

export class DecideClaimDto {
  @IsIn(['APPROVED', 'DECLINED']) decision!: 'APPROVED' | 'DECLINED';
  @IsOptional() @IsMoney() amount?: string;
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export class RepairShopDto {
  @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @IsString() @MinLength(5) @MaxLength(300) address!: string;
}
export class PayClaimDto {
  @IsString() @MaxLength(300) receiptPublicId!: string;
  @IsString() @MinLength(4) @MaxLength(100) reference!: string;
  /** Staff checked the account name, or the shop's details, before paying. */
  @Equals(true) payeeVerified!: boolean;
  @IsOptional() @IsBoolean() repairConfirmed?: boolean;
}

export class ClaimListQueryDto {
  @IsOptional() @IsEnum(ClaimStatus) status?: ClaimStatus;
  @IsOptional() @IsEnum(KeyMode) mode?: KeyMode;
  @IsOptional() @IsUUID() cursor?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit = 20;
}

export class PreparePayeeDto {
  @Matches(/^\d{3,6}$/) bankCode!: string;
  @IsOptional() @IsEmail() shopEmail?: string;
  @IsOptional() @Matches(/^\d{10}$/) shopAccountNumber?: string;
  @IsOptional() @IsString() @MaxLength(120) shopAccountName?: string;
}
export class ReleasePayoutDto {
  @Equals(true) payeeVerified!: boolean;
  @IsOptional() @IsBoolean() repairConfirmed?: boolean;
}
