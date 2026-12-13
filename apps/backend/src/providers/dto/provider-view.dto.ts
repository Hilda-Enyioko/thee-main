import { ApiProperty } from '@nestjs/swagger';
import { Prisma } from '../../generated/prisma/client';
import { PartnerStatus } from '../../generated/prisma/enums';

export class SettlementViewDto {
  @ApiProperty({ example: 'Stanbic IBTC' }) bankName!: string | null;
  @ApiProperty({ example: 'Acme Ltd' }) accountName!: string | null;
  @ApiProperty({ example: '6789' }) accountNumberLast4!: string;
}

export class ProviderViewDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'Acme Assurance Ltd' }) legalName!: string;
  @ApiProperty({ nullable: true, example: 'Acme' }) tradingName!: string | null;
  @ApiProperty({ example: 'RC1234567' }) rcNumber!: string;
  @ApiProperty({ example: 'ops@acme.ng' }) email!: string;
  @ApiProperty({ example: '08012345678' }) phone!: string;
  @ApiProperty({ nullable: true }) address!: string | null;
  @ApiProperty({ enum: PartnerStatus, enumName: 'PartnerStatus' })
  status!: PartnerStatus;
  @ApiProperty({ type: SettlementViewDto, nullable: true })
  settlement!: SettlementViewDto | null;
  @ApiProperty() createdAt!: Date;
}

export class LatestKycSummaryDto {
  @ApiProperty({ enum: ['SUBMITTED', 'APPROVED', 'REJECTED'] }) status!: string;
  @ApiProperty({ nullable: true }) reviewNote!: string | null;
  @ApiProperty({ nullable: true }) reviewedAt!: Date | null;
}

export class ProviderMeDto extends ProviderViewDto {
  @ApiProperty({ type: LatestKycSummaryDto, nullable: true })
  latestKyc!: LatestKycSummaryDto | null;
}

export class KycSubmittedDto {
  @ApiProperty({ enum: ['UNDER_REVIEW'] }) status!: 'UNDER_REVIEW';
}

export class KycReviewSubmissionDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['SUBMITTED', 'APPROVED', 'REJECTED'] }) status!: string;
  @ApiProperty() details!: Prisma.JsonValue;
  @ApiProperty() documents!: Prisma.JsonValue;
  @ApiProperty() submittedAt!: Date;
}

export class ProviderReviewItemDto extends ProviderViewDto {
  @ApiProperty({ type: KycReviewSubmissionDto, nullable: true })
  latestKyc!: KycReviewSubmissionDto | null;
}
