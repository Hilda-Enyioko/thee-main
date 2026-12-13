import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DistributorType,
  GrantStatus,
  ProductType,
} from '../../generated/prisma/enums';

export class GrantProductDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'Comprehensive Motor Insurance' })
  name!: string;

  @ApiProperty({ enum: ProductType, enumName: 'ProductType' })
  type!: ProductType;
}

export class GrantProviderDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'Acme Assurance Ltd' })
  name!: string;
}

export class GrantDistributorDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'Prime Brokers Ltd' })
  name!: string;

  @ApiProperty({ enum: DistributorType, enumName: 'DistributorType' })
  type!: DistributorType;

  @ApiProperty({ nullable: true, example: 'Lagos' })
  city!: string | null;
}

export class GrantViewDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: GrantStatus, enumName: 'GrantStatus' })
  status!: GrantStatus;

  @ApiProperty({ nullable: true, example: 500 })
  commissionBps!: number | null;

  @ApiProperty({ nullable: true })
  reviewNote!: string | null;

  @ApiProperty({ nullable: true })
  reviewedAt!: Date | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ type: GrantProductDto, nullable: true })
  product!: GrantProductDto | null;

  @ApiPropertyOptional({ type: GrantProviderDto, nullable: true })
  provider?: GrantProviderDto | null;

  @ApiPropertyOptional({ type: GrantDistributorDto, nullable: true })
  distributor?: GrantDistributorDto | null;
}

export class CatalogueItemDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: ProductType, enumName: 'ProductType' })
  type!: ProductType;

  @ApiProperty({ example: 'MOTOR-COMP-01' })
  code!: string;

  @ApiProperty({ example: 'Comprehensive Motor Insurance' })
  name!: string;

  @ApiProperty({ type: GrantProviderDto })
  provider!: GrantProviderDto;

  @ApiProperty({ enum: GrantStatus, enumName: 'GrantStatus', nullable: true })
  accessStatus!: GrantStatus | null;
}
