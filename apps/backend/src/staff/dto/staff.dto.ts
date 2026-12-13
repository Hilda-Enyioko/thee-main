import { ApiProperty } from '@nestjs/swagger';
import {
  IsEnum,
  IsIn,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { NormalizedEmail } from '../../common/dto/normalized-email.decorator';
import { StaffRole, UserStatus } from '../../generated/prisma/client';
import { KYC_ALLOWED_FORMATS } from '../../uploads/uploads.constants';

export class CreateStaffDto {
  @ApiProperty({ example: 'ops@platform.ng' })
  @NormalizedEmail()
  email!: string;

  @ApiProperty({ example: 'Tunde Bakare' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ example: 'StrongPass#2026', minLength: 10 })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  password!: string;

  @ApiProperty({ enum: StaffRole, enumName: 'StaffRole' })
  @IsEnum(StaffRole)
  role!: StaffRole;
}

export class SetStaffStatusDto {
  @ApiProperty({ enum: UserStatus, enumName: 'UserStatus' })
  @IsEnum(UserStatus)
  status!: UserStatus;
}

export class DocumentUrlQueryDto {
  @ApiProperty({
    example:
      'kyc/provider/550e8400-e29b-41d4-a716-446655440000/cac_certificate-550e8400-e29b-41d4-a716-446655440001',
  })
  @Matches(
    /^kyc\/(provider|distributor)\/[0-9a-f-]{36}\/[a-z_]+-[0-9a-f-]{36}$/,
    {
      message: 'publicId is not a KYC document reference',
    },
  )
  publicId!: string;

  @ApiProperty({ enum: KYC_ALLOWED_FORMATS })
  @IsIn([...KYC_ALLOWED_FORMATS])
  format!: string;
}
