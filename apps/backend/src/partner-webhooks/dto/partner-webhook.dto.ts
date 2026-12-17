import { IsEnum, IsOptional, IsUrl } from 'class-validator';
import { KeyMode } from '../../generated/prisma/browser';

export class SaveWebhookDto {
  @IsEnum(KeyMode) mode!: KeyMode;
  @IsUrl({ protocols: ['https'], require_protocol: true }) url!: string;
}
export class RotateWebhookDto {
  @IsEnum(KeyMode) mode!: KeyMode;
}

export class WebhookQueryDto {
  @IsOptional()
  @IsEnum(KeyMode)
  mode: KeyMode = 'LIVE';
}
