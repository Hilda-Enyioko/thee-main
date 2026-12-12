import { ApiProperty } from '@nestjs/swagger';
import {
  Prisma,
  ProductStatus,
  ProductType,
} from '../../generated/prisma/client';

export class PlanViewDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'Comprehensive Annual' })
  name!: string;

  @ApiProperty({ example: '5000000.00' })
  coverAmount!: string;

  @ApiProperty({
    example: { kind: 'PERCENT_OF_VALUE', rateBps: 350, min: '25000.00' },
  })
  pricingRule!: Prisma.JsonValue;

  @ApiProperty()
  installmentsOk!: boolean;

  @ApiProperty()
  active!: boolean;

  @ApiProperty()
  createdAt!: Date;
}

export class ProductViewDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: ProductType, enumName: 'ProductType' })
  type!: ProductType;

  @ApiProperty({ example: 'MOTOR-COMP-01' })
  code!: string;

  @ApiProperty({ example: 'Comprehensive Motor Insurance' })
  name!: string;

  @ApiProperty({ enum: ProductStatus, enumName: 'ProductStatus' })
  status!: ProductStatus;

  @ApiProperty({
    example: {
      durationMonths: 12,
      summary: 'Covers accidental damage, fire, and theft',
      exclusions: ['Wear and tear'],
      claimDocuments: ['Police report', 'Repair estimate'],
    },
  })
  terms!: Prisma.JsonValue;

  @ApiProperty({ nullable: true, example: 500 })
  defaultCommissionBps!: number | null;

  @ApiProperty({ type: [PlanViewDto] })
  plans!: PlanViewDto[];

  @ApiProperty()
  createdAt!: Date;
}

export class SellableProductDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: ProductType, enumName: 'ProductType' })
  type!: ProductType;

  @ApiProperty({ example: 'MOTOR-COMP-01' })
  code!: string;

  @ApiProperty({ example: 'Comprehensive Motor Insurance' })
  name!: string;

  @ApiProperty({
    example: {
      durationMonths: 12,
      summary: 'Covers accidental damage, fire, and theft',
      exclusions: ['Wear and tear'],
      claimDocuments: ['Police report', 'Repair estimate'],
    },
  })
  terms!: Prisma.JsonValue;

  @ApiProperty({ type: [PlanViewDto] })
  plans!: PlanViewDto[];
}

export class QuoteResponseDto {
  @ApiProperty()
  productId!: string;

  @ApiProperty()
  planId!: string;

  @ApiProperty({ example: 'internal' })
  adapterKey!: string;

  @ApiProperty({ example: '175000.00' })
  premium!: string;

  @ApiProperty({ example: 'NGN' })
  currency!: string;

  @ApiProperty({ required: false })
  breakdown?: Record<string, unknown>;
}
