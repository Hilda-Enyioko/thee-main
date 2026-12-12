import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { KeyMode } from '../../generated/prisma/enums';

export class CreateApiKeyDto {
  @ApiProperty({ enum: KeyMode }) @IsEnum(KeyMode) mode!: KeyMode;
}

export class ApiKeyViewDto {
  id!: string;
  prefix!: string;
  @ApiProperty({ enum: KeyMode }) mode!: KeyMode;
  scopes!: string[];
  @ApiProperty({ type: Date, nullable: true }) revokedAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) lastUsedAt!: Date | null;
  createdAt!: Date;
}

export class CreatedApiKeyDto extends ApiKeyViewDto {
  /** Shown once.*/
  key!: string;
}
