import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { NormalizedEmail } from '../common/dto/normalized-email.decorator';
import type { PartnerStatus } from '../generated/prisma/client';
import type { PrincipalKind } from './auth.types';

export class LoginDto {
  @ApiProperty({ example: 'ada@acme.ng' }) @NormalizedEmail() email!: string;
  @ApiProperty({ example: 'Sup3r-secret-pw' })
  @IsString()
  @MinLength(1)
  password!: string;
}
export class RefreshDto {
  @ApiProperty() @IsString() refreshToken!: string;
}
export class ForgotPasswordDto {
  @ApiProperty({ example: 'ada@acme.ng' }) @NormalizedEmail() email!: string;
}
export class SetPasswordDto {
  @ApiProperty({ description: 'Token from the emailed link' })
  @IsString()
  @MinLength(20)
  token!: string;
  @ApiProperty({ minLength: 10, example: 'Sup3r-secret-pw' })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  password!: string;
}
export class ChangePasswordDto {
  @ApiProperty() @IsString() @MinLength(1) currentPassword!: string;
  @ApiProperty({ minLength: 10 })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  newPassword!: string;
}
export class TokenPairDto {
  @ApiProperty() accessToken!: string;
  @ApiProperty() refreshToken!: string;
  @ApiProperty({
    example: 900,
    description: 'Access token lifetime in seconds',
  })
  expiresIn!: number;
}
export class MessageDto {
  @ApiProperty({ example: 'If an account exists, an email is on its way' })
  message!: string;
}
export class MeOrgDto {
  @ApiProperty() id!: string;
  @ApiProperty({
    enum: ['PENDING_KYC', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'SUSPENDED'],
  })
  status!: PartnerStatus;
}
export class MeDto {
  @ApiProperty({ enum: ['staff', 'provider', 'distributor'] })
  kind!: PrincipalKind;
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'ADMIN' }) role!: string;
  @ApiProperty({ example: 'Ada Obi' }) name!: string;
  @ApiProperty({ example: 'ada@acme.ng' }) email!: string;
  @ApiProperty({
    type: MeOrgDto,
    nullable: true,
    description: 'null for staff',
  })
  org!: MeOrgDto | null;
}
