import { ApiProperty } from '@nestjs/swagger';
import { IsObject, IsUUID } from 'class-validator';
import { ProductType } from '../../generated/prisma/enums';

export class CreateQuoteDto {
  @IsUUID() productId!: string;
  @IsUUID() planId!: string;
  @IsUUID() customerId!: string;
  @ApiProperty({ type: 'object', additionalProperties: true })
  @IsObject()
  risk!: Record<string, unknown>;
}

export class QuoteViewDto {
  id!: string;
  productId!: string;
  planId!: string;
  customerId!: string;
  currency!: 'NGN';
  premium!: string;
  coverAmount!: string;
  durationMonths!: number;
  commissionBps!: number;
  validUntil!: Date;
  expired!: boolean;
  createdAt!: Date;
}

export class SellablePlanDto {
  id!: string;
  name!: string;
  coverAmount!: string;
  @ApiProperty({ type: 'object', additionalProperties: true })
  pricingRule!: unknown;
  installmentsOk!: boolean;
}

export class SellableProductDto {
  id!: string;
  @ApiProperty({ enum: ProductType }) type!: ProductType;
  code!: string;
  name!: string;
  @ApiProperty({ type: 'object', additionalProperties: true })
  terms!: unknown;
  plans!: SellablePlanDto[];
}
