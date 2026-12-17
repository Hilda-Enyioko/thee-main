import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiParam, ApiTags } from '@nestjs/swagger';
import { Access, CurrentPrincipal } from '../auth/auth.decorators';
import type { StaffPrincipal } from '../auth/auth.types';
import { DistributorViewDto } from '../distributors/dto/distributor-view.dto';
import { ProviderViewDto } from '../providers/dto/provider-view.dto';
import { ApiStdErrors } from '../common/swagger/api-error';
import {
  OrgKind,
  ReinstateOrgDto,
  SetAdapterDto,
  SuspendOrgDto,
} from './dto/organisations.dto';
import {
  OrganisationsAdminService,
  ProviderAdapterDto,
} from './organisations-admin.service';

const ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN'] as const;

@ApiTags('Staff portal')
@Controller('staff')
export class OrganisationsAdminController {
  constructor(private readonly orgs: OrganisationsAdminService) {}

  @Access({ kind: 'staff', roles: ADMIN_ROLES })
  @Post('organisations/:kind/:id/suspend')
  @HttpCode(200)
  @ApiParam({ name: 'kind', enum: OrgKind })
  @ApiStdErrors(400, 404, 409)
  suspend(
    @CurrentPrincipal() a: StaffPrincipal,
    @Param('kind', new ParseEnumPipe(OrgKind)) kind: OrgKind,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SuspendOrgDto,
  ): Promise<ProviderViewDto | DistributorViewDto> {
    return this.orgs.suspend(a, kind, id, dto);
  }

  @Access({ kind: 'staff', roles: ADMIN_ROLES })
  @Post('organisations/:kind/:id/reinstate')
  @HttpCode(200)
  @ApiParam({ name: 'kind', enum: OrgKind })
  @ApiStdErrors(400, 404, 409)
  reinstate(
    @CurrentPrincipal() a: StaffPrincipal,
    @Param('kind', new ParseEnumPipe(OrgKind)) kind: OrgKind,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReinstateOrgDto,
  ): Promise<ProviderViewDto | DistributorViewDto> {
    return this.orgs.reinstate(a, kind, id, dto);
  }

  @Access({ kind: 'staff', roles: ['SUPER_ADMIN'] })
  @Patch('providers/:id/adapter')
  @ApiStdErrors(400, 404)
  setAdapter(
    @CurrentPrincipal() a: StaffPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetAdapterDto,
  ): Promise<ProviderAdapterDto> {
    return this.orgs.setAdapter(a, id, dto);
  }
}
