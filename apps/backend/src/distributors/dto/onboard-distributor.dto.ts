import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { OnboardOrgDto } from '../../common/dto/onboard-org.dto';
import { DistributorType } from '../../generated/prisma/client';

export class OnboardDistributorDto extends OnboardOrgDto {
  @ApiProperty({ enum: DistributorType, enumName: 'DistributorType' })
  @IsEnum(DistributorType)
  type!: DistributorType;

  @ApiPropertyOptional({ example: 'Lagos' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;
}
