import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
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
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { IsMoney } from '../../common/dto/money';
import { ProductStatus, ProductType } from '../../generated/prisma/client';

export class ProductTermsDto {
  @ApiProperty({ example: 12, minimum: 1, maximum: 36 })
  @IsInt()
  @Min(1)
  @Max(36)
  durationMonths!: number;

  @ApiPropertyOptional({ example: 'Covers accidental damage, fire, and theft' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  summary?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['Wear and tear', 'Driving under influence'],
  })
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(300, { each: true })
  exclusions: string[] = [];

  @ApiPropertyOptional({
    type: [String],
    example: ['Police report', 'Repair estimate'],
  })
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  claimDocuments: string[] = []; // the Phase 4 claim checklist

  @ApiPropertyOptional({
    example: 1000,
    description: 'Policy excess in basis points',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  excessBps?: number;

  @ApiPropertyOptional({ example: 72 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(720)
  claimSlaHours?: number; // the Phase 4 SLA clock
}

export class CreateProductDto {
  @ApiProperty({ enum: ProductType, enumName: 'ProductType' })
  @IsEnum(ProductType)
  type!: ProductType;

  @ApiProperty({ example: 'MOTOR-COMP-01' })
  @Matches(/^[A-Z0-9][A-Z0-9_-]{1,39}$/, {
    message: 'code must be 2-40 chars: A-Z, 0-9, _ or -',
  })
  code!: string;

  @ApiProperty({ example: 'Comprehensive Motor Insurance' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiProperty({ type: ProductTermsDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => ProductTermsDto)
  terms!: ProductTermsDto;

  @ApiPropertyOptional({
    example: 500,
    description: 'Default distributor share in basis points',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  defaultCommissionBps?: number;
}

export class UpdateProductDto {
  @ApiPropertyOptional({ example: 'Comprehensive Motor Plus' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ type: ProductTermsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ProductTermsDto)
  terms?: ProductTermsDto;

  @ApiPropertyOptional({
    example: 500,
    description: 'Default distributor share in basis points',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  defaultCommissionBps?: number;

  @ApiPropertyOptional({ enum: ProductStatus, enumName: 'ProductStatus' })
  @IsOptional()
  @IsEnum(ProductStatus)
  status?: ProductStatus;
}

export const PRICING_KINDS = ['FLAT', 'PERCENT_OF_VALUE'] as const;

export class PricingRuleDto {
  @ApiProperty({ enum: PRICING_KINDS })
  @IsIn([...PRICING_KINDS])
  kind!: (typeof PRICING_KINDS)[number];

  @ApiPropertyOptional({
    example: '15000.00',
    description: 'Required when kind is FLAT',
  })
  @ValidateIf((o: PricingRuleDto) => o.kind === 'FLAT')
  @IsMoney()
  premium?: string;

  @ApiPropertyOptional({
    example: 350,
    description: 'Required when kind is PERCENT_OF_VALUE (basis points)',
  })
  @ValidateIf((o: PricingRuleDto) => o.kind === 'PERCENT_OF_VALUE')
  @IsInt()
  @Min(1)
  @Max(10000)
  rateBps?: number;

  @ApiPropertyOptional({ example: '25000.00' })
  @ValidateIf(
    (o: PricingRuleDto) => o.kind === 'PERCENT_OF_VALUE' && o.min !== undefined,
  )
  @IsMoney()
  min?: string;

  @ApiPropertyOptional({ example: '500000.00' })
  @ValidateIf(
    (o: PricingRuleDto) => o.kind === 'PERCENT_OF_VALUE' && o.max !== undefined,
  )
  @IsMoney()
  max?: string;
}

export class CreatePlanDto {
  @ApiProperty({ example: 'Comprehensive Annual' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiProperty({ example: '5000000.00' })
  @IsMoney()
  coverAmount!: string;

  @ApiProperty({ type: PricingRuleDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => PricingRuleDto)
  pricingRule!: PricingRuleDto;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  installmentsOk?: boolean;
}

export class SetPlanActiveDto {
  @ApiProperty()
  @IsBoolean()
  active!: boolean;
}

export class QuoteDto {
  @ApiProperty({
    example: {
      vehicleCategory: 'PRIVATE',
      vehicleValue: '8500000.00',
      yearOfManufacture: 2022,
    },
    description: 'Motor or gadget risk attributes matching the product type',
  })
  @IsObject()
  risk!: Record<string, unknown>;
}
