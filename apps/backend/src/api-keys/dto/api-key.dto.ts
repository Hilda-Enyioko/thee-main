import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsString, MaxLength, MinLength } from 'class-validator';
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

export class ApiKeyIdDto {
  @IsString() @MinLength(36) @MaxLength(36) id!: string;
}
