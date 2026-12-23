import {
  IsEnum,
  IsInt,
  IsOptional,
  IsUrl,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { DeliveryStatus, KeyMode } from '../../generated/prisma/browser';
import { Type } from 'class-transformer';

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

export class DeliveryQueryDto extends WebhookQueryDto {
  @IsOptional() @IsEnum(DeliveryStatus) status?: DeliveryStatus;
  @IsOptional() @IsUUID() cursor?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit = 20;
}
