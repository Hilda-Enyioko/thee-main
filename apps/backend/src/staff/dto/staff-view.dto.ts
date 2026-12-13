import { ApiProperty } from '@nestjs/swagger';
import { StaffRole, UserStatus } from '../../generated/prisma/enums';

export class StaffViewDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'ops@platform.ng' })
  email!: string;

  @ApiProperty({ example: 'Tunde Bakare' })
  fullName!: string;

  @ApiProperty({ enum: StaffRole, enumName: 'StaffRole' })
  role!: StaffRole;

  @ApiProperty({ enum: UserStatus, enumName: 'UserStatus' })
  status!: UserStatus;

  @ApiProperty()
  createdAt!: Date;
}

export class SignedUrlDto {
  @ApiProperty({
    example: 'https://api.cloudinary.com/v1_1/demo/image/download?...',
  })
  url!: string;

  @ApiProperty({ example: '2026-11-30T19:30:00.000Z' })
  expiresAt!: string;
}
