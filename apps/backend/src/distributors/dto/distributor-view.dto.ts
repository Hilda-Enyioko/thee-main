import { ApiProperty } from '@nestjs/swagger';
import { DistributorType } from '../../generated/prisma/enums';
import {
  KycReviewSubmissionDto,
  LatestKycSummaryDto,
  ProviderViewDto,
} from '../../providers/dto/provider-view.dto';

export class DistributorViewDto extends ProviderViewDto {
  @ApiProperty({ enum: DistributorType, enumName: 'DistributorType' })
  type!: DistributorType;

  @ApiProperty({ nullable: true, example: 'Lagos' })
  city!: string | null;
}

export class DistributorMeDto extends DistributorViewDto {
  @ApiProperty({ type: LatestKycSummaryDto, nullable: true })
  latestKyc!: LatestKycSummaryDto | null;
}

export class DistributorReviewItemDto extends DistributorViewDto {
  @ApiProperty({ type: KycReviewSubmissionDto, nullable: true })
  latestKyc!: KycReviewSubmissionDto | null;
}
