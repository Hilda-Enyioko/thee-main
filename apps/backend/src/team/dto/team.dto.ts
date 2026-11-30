import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { NormalizedEmail } from '../../common/dto/normalized-email.decorator';
import { OrgUserRole } from '../../generated/prisma/client';

export class CreateTeamMemberDto {
  @ApiProperty({ example: 'ada@acme.ng' })
  @NormalizedEmail()
  email!: string;

  @ApiProperty({ example: 'Ada Lovelace' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ enum: ['ADMIN', 'MEMBER'] })
  @IsIn(['ADMIN', 'MEMBER'])
  role!: OrgUserRole;
}
