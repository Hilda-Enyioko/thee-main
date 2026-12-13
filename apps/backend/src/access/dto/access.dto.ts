import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { GrantStatus } from '../../generated/prisma/client';

export class RequestAccessDto {
  @ApiProperty()
  @IsUUID()
  productId!: string;
}

export class ReviewGrantDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED'] })
  @IsIn(['APPROVED', 'REJECTED'])
  decision!: 'APPROVED' | 'REJECTED';

  @ApiPropertyOptional({
    example: 500,
    description: 'Distributor share in basis points',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  commissionBps?: number; // falls back to the product default

  @ApiPropertyOptional({ example: 'Approved for Q4 distribution' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class RevokeGrantDto {
  @ApiProperty({ example: 'Distribution agreement terminated' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  note!: string;
}

export class GrantListQueryDto {
  @ApiPropertyOptional({ enum: GrantStatus, enumName: 'GrantStatus' })
  @IsOptional()
  @IsEnum(GrantStatus)
  status?: GrantStatus;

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

export class StaffGrantListQueryDto extends GrantListQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  providerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  distributorId?: string;
}
