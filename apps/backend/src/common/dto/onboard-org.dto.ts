import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDefined,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { NormalizedEmail } from './normalized-email.decorator';

export class AdminUserDto {
  @ApiProperty({ example: 'Chidi Obi' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ example: 'chidi@acme.ng' })
  @NormalizedEmail()
  email!: string;

  @ApiProperty({ example: 'StrongPass#2026', minLength: 10 })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  password!: string;
}

export class OnboardOrgDto {
  @ApiProperty({ example: 'Acme Assurance Ltd' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  legalName!: string;

  @ApiPropertyOptional({ example: 'Acme' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  tradingName?: string;

  @ApiProperty({ example: 'RC1234567' })
  @IsString()
  @MinLength(3)
  @MaxLength(30)
  rcNumber!: string;

  @ApiProperty({ example: 'ops@acme.ng' })
  @NormalizedEmail()
  email!: string;

  @ApiProperty({ example: '08012345678' })
  @IsString()
  @MinLength(7)
  @MaxLength(20)
  phone!: string;

  @ApiPropertyOptional({ example: '12 Marina, Lagos Island' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @ApiProperty({ type: AdminUserDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => AdminUserDto)
  admin!: AdminUserDto;
}
