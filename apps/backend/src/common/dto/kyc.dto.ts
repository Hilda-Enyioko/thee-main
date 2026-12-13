import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PartnerStatus } from '../../generated/prisma/client';
import { KYC_DOCUMENT_KINDS } from '../../uploads/uploads.constants';
import type { KycDocumentKind } from '../../uploads/uploads.constants';

export class KycDocumentDto {
  @ApiProperty({ enum: KYC_DOCUMENT_KINDS, enumName: 'KycDocumentKind' })
  @IsIn([...KYC_DOCUMENT_KINDS])
  kind!: KycDocumentKind;

  @ApiProperty({
    example:
      'kyc/provider/org-uuid/cac_certificate-550e8400-e29b-41d4-a716-446655440000',
  })
  @IsString()
  @MaxLength(300)
  publicId!: string;
}

export class SubmitKycDto {
  @ApiProperty({
    example: { tin: '12345678-0001', naicomLicenceNo: 'RIC-042' },
  })
  @IsObject()
  details!: Record<string, unknown>;

  @ApiProperty({ type: [KycDocumentDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(15)
  @ValidateNested({ each: true })
  @Type(() => KycDocumentDto)
  documents!: KycDocumentDto[];
}

export class ReviewKycDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED'] })
  @IsIn(['APPROVED', 'REJECTED'])
  decision!: 'APPROVED' | 'REJECTED';

  @ApiPropertyOptional({
    example: 'CAC certificate is illegible; please re-upload',
  })
  @IsOptional()
  @IsString()
  note?: string;
}

export class ReviewListQueryDto {
  @ApiPropertyOptional({
    enum: PartnerStatus,
    enumName: 'PartnerStatus',
    default: 'UNDER_REVIEW',
  })
  @IsOptional()
  @IsEnum(PartnerStatus)
  status?: PartnerStatus;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 20;
}

export class SettlementDto {
  @ApiProperty({ example: 'Stanbic IBTC' })
  @IsString()
  bankName!: string;

  @ApiProperty({ example: '0123456789', description: '10-digit NUBAN' })
  @Matches(/^\d{10}$/, { message: 'accountNumber must be a 10-digit NUBAN' })
  accountNumber!: string;

  @ApiProperty({ example: 'Acme Assurance Ltd' })
  @IsString()
  accountName!: string;
}

export class UpdateProfileDto {
  @ApiPropertyOptional({ example: 'Acme' })
  @IsOptional()
  @IsString()
  tradingName?: string;

  @ApiPropertyOptional({ example: '08012345678' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: '12 Marina, Lagos Island' })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional({ type: SettlementDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SettlementDto)
  settlement?: SettlementDto;
}
