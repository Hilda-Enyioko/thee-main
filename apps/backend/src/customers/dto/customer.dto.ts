import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  Equals,
  IsDefined,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { NormalizedEmail } from '../../common/dto/normalized-email.decorator';
import { CONSENT_VERSION } from '../consent';

export class ConsentDto {
  @Equals(true) accepted!: boolean;
  @IsIn([CONSENT_VERSION]) noticeVersion!: string;
}

export class UpsertCustomerDto {
  @NormalizedEmail() email!: string;
  @IsString() @MinLength(2) @MaxLength(120) fullName!: string;
  @IsOptional() @IsString() @MinLength(7) @MaxLength(20) phone?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100) externalId?: string;
  @IsDefined() @ValidateNested() @Type(() => ConsentDto) consent!: ConsentDto;
}

export class CustomerListQueryDto {
  @IsOptional() @NormalizedEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(100) externalId?: string;
  @IsOptional() @IsUUID() cursor?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit = 20;
}

export class CustomerViewDto {
  id!: string;
  fullName!: string;
  email!: string;
  @ApiProperty({ type: String, nullable: true }) phone!: string | null;
  @ApiProperty({ type: String, nullable: true }) externalId!: string | null;
  @ApiProperty({ type: Date, nullable: true }) consentRecordedAt!: Date | null;
  createdAt!: Date;
}

export class CustomerPageDto {
  items!: CustomerViewDto[];
  @ApiProperty({ type: String, nullable: true }) nextCursor!: string | null;
}
