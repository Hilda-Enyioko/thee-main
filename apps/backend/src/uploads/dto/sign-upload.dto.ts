import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { KYC_DOCUMENT_KINDS } from '../uploads.constants';
import type { KycDocumentKind } from '../uploads.constants';

export class SignUploadDto {
  @ApiProperty({ enum: KYC_DOCUMENT_KINDS, enumName: 'KycDocumentKind' })
  @IsIn([...KYC_DOCUMENT_KINDS])
  kind!: KycDocumentKind;
}

export class UploadTicketDto {
  @ApiProperty({ example: 'https://api.cloudinary.com/v1_1/demo/image/upload' })
  uploadUrl!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: { oneOf: [{ type: 'string' }, { type: 'number' }] },
  })
  fields!: Record<string, string | number>;

  @ApiProperty({ example: '2026-11-30T19:53:00.000Z' })
  expiresAt!: string;

  @ApiPropertyOptional({
    enum: KYC_DOCUMENT_KINDS,
    enumName: 'KycDocumentKind',
  })
  kind?: KycDocumentKind;
}
