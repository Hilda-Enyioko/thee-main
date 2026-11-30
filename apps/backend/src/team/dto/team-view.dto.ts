import { ApiProperty } from '@nestjs/swagger';
import { OrgUserRole, UserStatus } from '../../generated/prisma/enums';

export class TeamMemberDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'ada@acme.ng' })
  email!: string;

  @ApiProperty({ example: 'Ada Lovelace' })
  fullName!: string;

  @ApiProperty({ enum: OrgUserRole, enumName: 'OrgUserRole' })
  role!: OrgUserRole;

  @ApiProperty({ enum: UserStatus, enumName: 'UserStatus' })
  status!: UserStatus;

  @ApiProperty()
  createdAt!: Date;
}
