import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Access, CurrentPrincipal } from '../auth/auth.decorators';
import type {
  DistributorPrincipal,
  ProviderPrincipal,
} from '../auth/auth.types';
import { ApiStdErrors } from '../common/swagger/api-error';
import { TeamMemberDto } from './dto/team-view.dto';
import { CreateTeamMemberDto } from './dto/team.dto';
import { TeamService } from './team.service';

@ApiTags('Provider portal')
@Controller('providers/team')
export class ProviderTeamController {
  constructor(private readonly team: TeamService) {}

  @Access({ kind: 'provider', roles: ['ADMIN'] })
  @Get()
  list(@CurrentPrincipal() p: ProviderPrincipal): Promise<TeamMemberDto[]> {
    return this.team.list(p);
  }

  @Access({ kind: 'provider', roles: ['ADMIN'] })
  @Post()
  @ApiStdErrors(400, 409)
  create(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Body() dto: CreateTeamMemberDto,
  ): Promise<TeamMemberDto> {
    return this.team.create(p, dto);
  }

  @Access({ kind: 'provider', roles: ['ADMIN'] })
  @Post(':id/deactivate')
  @HttpCode(200)
  @ApiStdErrors(400, 404, 409)
  deactivate(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TeamMemberDto> {
    return this.team.deactivate(p, id);
  }

  @Access({ kind: 'provider', roles: ['ADMIN'] })
  @Post(':id/reactivate')
  @HttpCode(200)
  @ApiStdErrors(404, 409)
  reactivate(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TeamMemberDto> {
    return this.team.reactivate(p, id);
  }

  @Access({ kind: 'provider', roles: ['ADMIN'] })
  @Post(':id/resend-invite')
  @HttpCode(200)
  @ApiStdErrors(404, 409)
  resendInvite(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ status: 'INVITED' }> {
    return this.team.resendInvite(p, id);
  }
}

@ApiTags('Distributor portal')
@Controller('distributors/team')
export class DistributorTeamController {
  constructor(private readonly team: TeamService) {}

  @Access({ kind: 'distributor', roles: ['ADMIN'] })
  @Get()
  list(@CurrentPrincipal() p: DistributorPrincipal): Promise<TeamMemberDto[]> {
    return this.team.list(p);
  }

  @Access({ kind: 'distributor', roles: ['ADMIN'] })
  @Post()
  @ApiStdErrors(400, 409)
  create(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Body() dto: CreateTeamMemberDto,
  ): Promise<TeamMemberDto> {
    return this.team.create(p, dto);
  }

  @Access({ kind: 'distributor', roles: ['ADMIN'] })
  @Post(':id/deactivate')
  @HttpCode(200)
  @ApiStdErrors(400, 404, 409)
  deactivate(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TeamMemberDto> {
    return this.team.deactivate(p, id);
  }

  @Access({ kind: 'distributor', roles: ['ADMIN'] })
  @Post(':id/reactivate')
  @HttpCode(200)
  @ApiStdErrors(404, 409)
  reactivate(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TeamMemberDto> {
    return this.team.reactivate(p, id);
  }

  @Access({ kind: 'distributor', roles: ['ADMIN'] })
  @Post(':id/resend-invite')
  @HttpCode(200)
  @ApiStdErrors(404, 409)
  resendInvite(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ status: 'INVITED' }> {
    return this.team.resendInvite(p, id);
  }
}
