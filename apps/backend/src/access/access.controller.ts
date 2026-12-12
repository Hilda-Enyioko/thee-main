import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Access, CurrentPrincipal } from '../auth/auth.decorators';
import type {
  DistributorPrincipal,
  ProviderPrincipal,
} from '../auth/auth.types';
import {
  ApiPaginatedOk,
  ApiStdErrors,
  type Page,
} from '../common/swagger/api-error';
import { AccessService } from './access.service';
import { CatalogueItemDto, GrantViewDto } from './dto/access-view.dto';
import {
  GrantListQueryDto,
  RequestAccessDto,
  ReviewGrantDto,
  RevokeGrantDto,
} from './dto/access.dto';

@ApiTags('Distributor portal')
@Controller('distributors')
export class DistributorAccessController {
  constructor(private readonly access: AccessService) {}

  @Access({ kind: 'distributor', apiScope: 'catalogue:read' })
  @Get('catalogue')
  catalogue(
    @CurrentPrincipal() d: DistributorPrincipal,
  ): Promise<CatalogueItemDto[]> {
    return this.access.catalogue(d);
  }

  @Access({ kind: 'distributor', roles: ['ADMIN'] })
  @Post('access-requests')
  @ApiStdErrors(400, 403, 404, 409)
  request(
    @CurrentPrincipal() d: DistributorPrincipal,
    @Body() dto: RequestAccessDto,
  ): Promise<GrantViewDto> {
    return this.access.requestAccess(d, dto);
  }

  @Access({ kind: 'distributor' })
  @Get('access-requests')
  @ApiPaginatedOk(GrantViewDto)
  list(
    @CurrentPrincipal() d: DistributorPrincipal,
    @Query() q: GrantListQueryDto,
  ): Promise<Page<GrantViewDto>> {
    return this.access.listForDistributor(d, q);
  }
}

@ApiTags('Provider portal')
@Controller('providers/access-requests')
export class ProviderAccessController {
  constructor(private readonly access: AccessService) {}

  @Access({ kind: 'provider' })
  @Get()
  @ApiPaginatedOk(GrantViewDto)
  list(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Query() q: GrantListQueryDto,
  ): Promise<Page<GrantViewDto>> {
    return this.access.listForProvider(p, q);
  }

  @Access({ kind: 'provider', roles: ['ADMIN'] })
  @Patch(':id')
  @ApiStdErrors(400, 404, 409)
  review(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewGrantDto,
  ): Promise<GrantViewDto> {
    return this.access.review(p, id, dto);
  }

  @Access({ kind: 'provider', roles: ['ADMIN'] })
  @Post(':id/revoke')
  @HttpCode(200)
  @ApiStdErrors(400, 404, 409)
  revoke(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RevokeGrantDto,
  ): Promise<GrantViewDto> {
    return this.access.revoke(p, id, dto);
  }
}
